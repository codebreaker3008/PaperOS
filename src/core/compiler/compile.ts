import { BLOCK_CLOSERS, getSpec, IDENT_RE, RESERVED_WORDS, type InstructionSpec, type ParamSpec } from '../language/registry';
import { ExprError, freeVariables, guessType, parseExpr, parseTemplate, type Expr, type TemplatePart } from '../language/expr';
import { FUNCTIONS } from '../language/functions';
import type { Diagnostic, Instruction, Program, StaticType, Value } from '../language/types';
import { normalizeProgram } from '../serialization/canonical';

// ── Output types ───────────────────────────────────────────────

export type Op =
  | { t: 'exec'; idx: number }
  | { t: 'if'; idx: number; falseTarget: number }
  | { t: 'else'; idx: number; end: number }
  | { t: 'endif'; idx: number }
  | { t: 'repeat'; idx: number; end: number }
  | { t: 'endrepeat'; idx: number; start: number }
  | { t: 'foreach'; idx: number; end: number }
  | { t: 'endforeach'; idx: number; start: number }
  | { t: 'call'; idx: number; module: string }
  | { t: 'ret'; idx: number }
  | { t: 'halt'; idx: number };

export interface InputField {
  instructionId: string;
  op: string;
  name: string;
  type: 'number' | 'text' | 'bool';
  label: string;
  default: Value;
  min?: number;
  max?: number;
  options?: string[];
}

export interface DatasetRequirement {
  instructionId: string;
  variable: string;
  source: string;
  kind: 'csv' | 'json';
}

export interface FormRequirement {
  instructionId: string;
  variable: string;
  formId: string;
}

export interface Manifest {
  inputs: InputField[];
  datasets: DatasetRequirement[];
  forms: FormRequirement[];
  capabilities: Array<'notify' | 'storage' | 'export'>;
  modules: string[];
  app?: { title: string; description: string; button: string; instructionId: string };
  outputs: number;
}

/** Parsed expressions per instruction, keyed by param name. */
export type ParsedArgs = Record<string, Expr | TemplatePart[] | string[]>;

export interface CompileResult {
  ok: boolean;
  program: Program;
  diagnostics: Diagnostic[];
  code: Op[];
  modules: Record<string, number>;
  parsed: ParsedArgs[];
  manifest: Manifest;
  /** Variable types known after the main flow (for inspectors). */
  symbols: Record<string, StaticType>;
}

// ── Helpers ────────────────────────────────────────────────────

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1].toLowerCase() === b[j - 1].toLowerCase() ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

export function closest(name: string, candidates: Iterable<string>): string | undefined {
  let best: string | undefined;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = levenshtein(name, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best !== undefined && bestD <= Math.max(2, Math.floor(name.length / 3)) ? best : undefined;
}

export function splitList(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter((x) => x.length > 0);
}

const TABLE_LIKE: StaticType[] = ['table', 'list', 'any'];

// ── Compiler ───────────────────────────────────────────────────

export function compile(input: Program): CompileResult {
  const diagnostics: Diagnostic[] = [];
  let program: Program;
  try {
    program = normalizeProgram(input);
  } catch {
    program = { ...input, instructions: [] };
    diagnostics.push({ severity: 'error', code: 'MALFORMED_PROGRAM', message: 'The program data is malformed and could not be read.' });
  }
  const ins = program.instructions;
  const emptyManifest: Manifest = { inputs: [], datasets: [], forms: [], capabilities: [], modules: [], outputs: 0 };
  const result: CompileResult = { ok: false, program, diagnostics, code: [], modules: {}, parsed: [], manifest: emptyManifest, symbols: {} };

  const err = (index: number, code: string, message: string, hint?: string, param?: string) =>
    diagnostics.push({ severity: 'error', code, message, hint, index, instructionId: ins[index]?.id, param });
  const warn = (index: number, code: string, message: string, hint?: string, param?: string) =>
    diagnostics.push({ severity: 'warning', code, message, hint, index, instructionId: ins[index]?.id, param });

  try {
    if (ins.length > 2000) {
      err(0, 'PROGRAM_TOO_LARGE', `Programs are limited to 2000 instructions (this one has ${ins.length}).`);
      return finish(result);
    }

    // Pass 0: identities
    const seen = new Map<string, number>();
    ins.forEach((i, idx) => {
      if (!i.id || !/^[A-Za-z0-9_-]{1,24}$/.test(i.id)) err(idx, 'INVALID_ID', `Card ${idx + 1} has an invalid id “${i.id}”.`, 'Ids are 1–24 letters, digits, “-” or “_”.');
      const prev = seen.get(i.id);
      if (prev !== undefined) err(idx, 'DUPLICATE_ID', `Card ${idx + 1} has the same id (${i.id}) as card ${prev + 1}.`, 'A physical card was probably duplicated. Give one of them a new id.');
      else seen.set(i.id, idx);
    });

    // Pass 1: arguments
    const specs: Array<InstructionSpec | undefined> = ins.map((i) => getSpec(i.op));
    // Unknown settings are checked on the raw input, because normalization drops them.
    (Array.isArray(input?.instructions) ? input.instructions : []).forEach((raw, idx) => {
      const spec = specs[idx];
      if (!spec || !raw || typeof raw.args !== 'object' || raw.args === null) return;
      for (const extra of Object.keys(raw.args))
        if (!spec.params.some((p) => p.name === extra)) err(idx, 'UNKNOWN_ARG', `Card ${idx + 1} (${spec.name}): unknown setting “${extra}”.`, `Valid settings: ${spec.params.map((p) => p.name).join(', ') || 'none'}.`, extra);
    });
    result.parsed = ins.map((i, idx) => {
      const spec = specs[idx];
      if (!spec) {
        err(idx, 'UNKNOWN_OP', `Card ${idx + 1}: “${i.op}” is not a PaperCode instruction.`, 'Check the card was printed by a compatible PaperOS version.');
        return {};
      }
      return validateArgs(i, spec, idx, err);
    });

    // Pass 2: structure
    const structure = checkStructure(ins, specs, err, warn);
    if (diagnostics.some((d) => d.severity === 'error')) {
      result.manifest = extractManifest(ins, specs, warn);
      return finish(result);
    }

    // Pass 3: scope & types
    result.symbols = checkScopes(ins, specs, result.parsed, structure.moduleRanges, err, warn);

    // Pass 4: manifest
    result.manifest = extractManifest(ins, specs, warn);

    // Pass 5: code
    if (!diagnostics.some((d) => d.severity === 'error')) {
      const { code, modules } = emit(ins, structure.moduleRanges);
      result.code = code;
      result.modules = modules;
    }
  } catch (e) {
    diagnostics.push({ severity: 'error', code: 'INTERNAL', message: 'The compiler hit an unexpected problem.', hint: e instanceof Error ? e.message : String(e) });
  }
  return finish(result);
}

function finish(r: CompileResult): CompileResult {
  r.diagnostics.sort((a, b) => (a.index ?? -1) - (b.index ?? -1) || (a.severity === 'error' ? -1 : 1));
  r.ok = !r.diagnostics.some((d) => d.severity === 'error');
  if (!r.ok) {
    r.code = [];
    r.modules = {};
  }
  return r;
}

type Reporter = (index: number, code: string, message: string, hint?: string, param?: string) => void;

function validateArgs(i: Instruction, spec: InstructionSpec, idx: number, err: Reporter): ParsedArgs {
  const parsed: ParsedArgs = {};
  const where = `Card ${idx + 1} (${spec.name})`;
  for (const prm of spec.params) {
    const raw = i.args[prm.name];
    const missing = raw === undefined || (typeof raw === 'string' && raw.trim() === '');
    if (missing) {
      if (prm.required) err(idx, 'MISSING_ARG', `${where}: “${prm.label}” is required.`, prm.description, prm.name);
      continue;
    }
    if (prm.maxLength !== undefined && typeof raw === 'string' && raw.length > prm.maxLength)
      err(idx, 'ARG_TOO_LONG', `${where}: “${prm.label}” is longer than ${prm.maxLength} characters.`, 'Shorter values keep the card readable and the code scannable.', prm.name);
    validateArg(prm, raw, i, spec, idx, where, err, parsed);
  }
  if (i.op === 'NUMBER_INPUT') {
    const { min, max, default: def } = i.args as Record<string, number | undefined>;
    if (typeof min === 'number' && typeof max === 'number' && min > max) err(idx, 'INVALID_RANGE', `${where}: minimum is larger than maximum.`, undefined, 'min');
    if (typeof def === 'number' && ((typeof min === 'number' && def < min) || (typeof max === 'number' && def > max)))
      err(idx, 'INVALID_RANGE', `${where}: default is outside the allowed range.`, undefined, 'default');
  }
  if (i.op === 'SELECT' && typeof i.args.options === 'string') {
    const opts = splitList(i.args.options);
    if (typeof i.args.default === 'string' && i.args.default && !opts.includes(i.args.default))
      err(idx, 'INVALID_ENUM', `${where}: default “${i.args.default}” is not one of the options.`, `Options: ${opts.join(', ')}`, 'default');
  }
  if (i.op === 'GROUP_BY' && i.args.measure !== 'count' && !i.args.field)
    err(idx, 'MISSING_ARG', `${where}: “Field” is required for measure “${i.args.measure}”.`, 'Name the numeric column to aggregate.', 'field');
  return parsed;
}

function validateArg(prm: ParamSpec, raw: unknown, i: Instruction, spec: InstructionSpec, idx: number, where: string, err: Reporter, parsed: ParsedArgs) {
  const label = `“${prm.label}”`;
  switch (prm.kind) {
    case 'ident':
    case 'var': {
      const v = String(raw);
      if (!IDENT_RE.test(v)) err(idx, 'INVALID_NAME', `${where}: ${label} “${v}” is not a valid name.`, 'Use letters, digits and _, starting with a letter (max 32).', prm.name);
      else if (RESERVED_WORDS.has(v)) err(idx, 'RESERVED_NAME', `${where}: “${v}” is a reserved word.`, undefined, prm.name);
      else if (Object.prototype.hasOwnProperty.call(FUNCTIONS, v) && prm.kind === 'ident' && spec.op !== 'MODULE' && spec.op !== 'CALL')
        err(idx, 'RESERVED_NAME', `${where}: “${v}” is the name of a built-in function.`, 'Choose another name.', prm.name);
      break;
    }
    case 'expr':
    case 'rowexpr': {
      let src = String(raw);
      if (spec.op === 'ARRAY' && prm.name === 'items') src = `[${src}]`;
      if (spec.op === 'OBJECT' && prm.name === 'fields') src = `{${src}}`;
      try {
        parsed[prm.name] = parseExpr(src);
      } catch (e) {
        if (e instanceof ExprError) {
          const offset = spec.op === 'ARRAY' || spec.op === 'OBJECT' ? 1 : 0;
          err(idx, e.code === 'EXPR_UNKNOWN_FUNCTION' ? 'UNKNOWN_FUNCTION' : e.code === 'EXPR_FORBIDDEN' ? 'FORBIDDEN_NAME' : 'EXPR_SYNTAX',
            `${where}: ${label} — ${e.message}.`, `At character ${Math.max(1, e.pos - offset + 1)} of “${String(raw)}”.`, prm.name);
        } else throw e;
      }
      break;
    }
    case 'template':
      try {
        parsed[prm.name] = parseTemplate(String(raw));
      } catch (e) {
        if (e instanceof ExprError) err(idx, 'EXPR_SYNTAX', `${where}: ${label} — ${e.message}.`, `At character ${e.pos + 1}. Put expressions inside {braces}.`, prm.name);
        else throw e;
      }
      break;
    case 'enum':
      if (!prm.options?.includes(String(raw))) err(idx, 'INVALID_ENUM', `${where}: ${label} must be one of ${prm.options?.join(', ')}, not “${raw}”.`, undefined, prm.name);
      break;
    case 'number':
      if (typeof raw !== 'number' || !Number.isFinite(raw)) err(idx, 'INVALID_NUMBER', `${where}: ${label} must be a number.`, undefined, prm.name);
      break;
    case 'int':
      if (typeof raw !== 'number' || !Number.isInteger(raw)) err(idx, 'INVALID_NUMBER', `${where}: ${label} must be a whole number.`, undefined, prm.name);
      break;
    case 'bool':
      if (typeof raw !== 'boolean') err(idx, 'INVALID_BOOL', `${where}: ${label} must be true or false.`, undefined, prm.name);
      break;
    case 'column':
      if (/[\u0000-\u001f]/.test(String(raw))) err(idx, 'INVALID_COLUMN', `${where}: ${label} contains control characters.`, undefined, prm.name);
      break;
    case 'columns': {
      const cols = splitList(String(raw));
      if (cols.length === 0) err(idx, 'MISSING_ARG', `${where}: ${label} needs at least one entry.`, 'Separate entries with commas.', prm.name);
      parsed[prm.name] = cols;
      break;
    }
    case 'text':
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(String(raw))) err(idx, 'INVALID_TEXT', `${where}: ${label} contains control characters.`, undefined, prm.name);
      break;
  }
  void i;
}

interface Structure {
  moduleRanges: Array<{ name: string; start: number; end: number }>;
}

function checkStructure(ins: Instruction[], specs: Array<InstructionSpec | undefined>, err: Reporter, warn: Reporter): Structure {
  const moduleRanges: Structure['moduleRanges'] = [];
  if (ins.length === 0) {
    err(0, 'MISSING_START', 'The program is empty.', 'Every program starts with a START card and ends with an END card.');
    return { moduleRanges };
  }
  const startIdx = ins.findIndex((i) => i.op === 'START');
  const endIdx = ins.map((i) => i.op).lastIndexOf('END');
  if (startIdx === -1) err(0, 'MISSING_START', 'The program has no START card.', 'Place a START card first.');
  else if (startIdx !== 0) err(startIdx, 'START_NOT_FIRST', `START is card ${startIdx + 1}; it must be the first card.`, 'Move START to the beginning.');
  if (endIdx === -1) err(ins.length - 1, 'MISSING_END', 'The program has no END card.', 'Place an END card last.');
  else if (endIdx !== ins.length - 1) err(endIdx, 'END_NOT_LAST', `END is card ${endIdx + 1} of ${ins.length}; it must be the last card.`, 'Move END to the end, or remove the cards after it.');

  const uniqueSeen = new Map<string, number>();
  const stack: Array<{ op: string; idx: number; sawElse: boolean }> = [];
  ins.forEach((ins_, idx) => {
    const spec = specs[idx];
    if (!spec) return;
    if (spec.unique) {
      const prev = uniqueSeen.get(spec.op);
      if (prev !== undefined) err(idx, 'DUPLICATE_UNIQUE', `Card ${idx + 1}: a program can have only one ${spec.op} card (another is card ${prev + 1}).`);
      else uniqueSeen.set(spec.op, idx);
    }
    if (spec.topLevelOnly && stack.length > 0 && spec.op !== 'MODULE') {
      const top = stack[stack.length - 1];
      err(idx, 'NOT_TOP_LEVEL', `Card ${idx + 1} (${spec.name}) cannot be inside ${top.op} (card ${top.idx + 1}).`, `${spec.name} cards must sit at the top level of the program.`);
    }
    const block = spec.block;
    if (!block) return;
    if (block.role === 'open') {
      if (spec.op === 'MODULE' && stack.length > 0) err(idx, 'NESTED_MODULE', `Card ${idx + 1}: MODULE cannot be placed inside ${stack[stack.length - 1].op}.`, 'Define modules at the top level.');
      stack.push({ op: spec.op, idx, sawElse: false });
    } else if (block.role === 'middle') {
      const top = stack[stack.length - 1];
      if (!top || top.op !== 'IF') err(idx, 'ELSE_WITHOUT_IF', `Card ${idx + 1}: ELSE must be inside an IF block.`, top ? `It is inside ${top.op} (card ${top.idx + 1}); close that first with ${BLOCK_CLOSERS[top.op]}.` : 'Add an IF card before it.');
      else if (top.sawElse) err(idx, 'DUPLICATE_ELSE', `Card ${idx + 1}: this IF (card ${top.idx + 1}) already has an ELSE.`);
      else top.sawElse = true;
    } else {
      const top = stack[stack.length - 1];
      const opener = Object.keys(BLOCK_CLOSERS).find((k) => BLOCK_CLOSERS[k] === spec.op)!;
      if (!top) err(idx, 'UNMATCHED_CLOSE', `Card ${idx + 1}: ${spec.op} has no matching ${opener}.`, `Add a ${opener} card before it or remove it.`);
      else if (top.op !== opener) {
        err(idx, 'MISMATCHED_CLOSE', `Card ${idx + 1}: expected ${BLOCK_CLOSERS[top.op]} to close ${top.op} (card ${top.idx + 1}), found ${spec.op}.`, `Blocks must close in reverse order of opening.`);
        stack.pop();
      } else {
        const open = stack.pop()!;
        if (open.op === 'MODULE') moduleRanges.push({ name: String(ins[open.idx].args.name ?? ''), start: open.idx, end: idx });
        if (idx === open.idx + 1 || (open.op === 'IF' && ins[idx - 1]?.op === 'ELSE' && idx - 1 === open.idx + 1))
          warn(open.idx, 'EMPTY_BLOCK', `Card ${open.idx + 1}: this ${open.op} block contains no cards.`);
      }
    }
    void ins_;
  });
  for (const open of stack) err(open.idx, 'UNCLOSED_BLOCK', `Card ${open.idx + 1}: ${open.op} is never closed.`, `Add an ${BLOCK_CLOSERS[open.op]} card after the cards it contains.`);

  const names = new Map<string, number>();
  for (const m of moduleRanges) {
    if (names.has(m.name)) err(m.start, 'DUPLICATE_MODULE', `Card ${m.start + 1}: module “${m.name}” is defined twice.`);
    names.set(m.name, m.start);
  }
  return { moduleRanges };
}

type Scope = Map<string, StaticType>;

function checkScopes(
  ins: Instruction[],
  specs: Array<InstructionSpec | undefined>,
  parsed: ParsedArgs[],
  modules: Structure['moduleRanges'],
  err: Reporter,
  warn: Reporter,
): Record<string, StaticType> {
  const moduleNames = new Set(modules.map((m) => m.name));
  const inModule = new Array<boolean>(ins.length).fill(false);
  for (const m of modules) for (let k = m.start; k <= m.end; k++) inModule[k] = true;

  // Flow-insensitive globals for module bodies: everything declared at top level of main.
  const allGlobals: Scope = new Map();
  ins.forEach((i, idx) => {
    if (inModule[idx]) return;
    const spec = specs[idx];
    if (spec?.declares) allGlobals.set(String(i.args[spec.declares.param]), declaredType(i, spec));
  });

  const analyze = (from: number, to: number, scopes: Scope[]) => {
    const lookup = (n: string): StaticType | undefined => {
      for (let k = scopes.length - 1; k >= 0; k--) if (scopes[k].has(n)) return scopes[k].get(n);
      return undefined;
    };
    const allNames = () => new Set(scopes.flatMap((s) => [...s.keys()]));
    const checkExpr = (idx: number, param: string, e: Expr, rowCtx: boolean) => {
      for (const v of freeVariables(e)) {
        if (rowCtx && v.name === 'row') continue;
        if (lookup(v.name) === undefined) {
          const sugg = closest(v.name, allNames());
          const spec = specs[idx]!;
          err(idx, 'UNDEFINED_VARIABLE', `Card ${idx + 1} (${spec.name}) uses “${v.name}”, which is not defined at this point.`,
            sugg ? `Did you mean “${sugg}”?` : rowCtx ? `Declare it first, or use row.${v.name} to read a column.` : 'Declare it with DECLARE, INPUT or CALCULATE before this card.', param);
        }
      }
    };
    const exprType = (e: Expr, rowCtx: boolean): StaticType => guessType(e, (n) => (rowCtx && n === 'row' ? 'record' : lookup(n)));
    const assign = (name: string, t: StaticType) => {
      for (let k = scopes.length - 1; k >= 0; k--) if (scopes[k].has(name)) { scopes[k].set(name, t); return; }
      scopes[scopes.length - 1].set(name, t);
    };

    for (let idx = from; idx <= to; idx++) {
      if (scopes === mainScopes && inModule[idx]) continue;
      const i = ins[idx];
      const spec = specs[idx]!;
      const pa = parsed[idx];
      // expression references
      for (const prm of spec.params) {
        const p = pa[prm.name];
        if (prm.kind === 'var' && i.args[prm.name] !== undefined && i.args[prm.name] !== '') {
          const name = String(i.args[prm.name]);
          const t = lookup(name);
          if (t === undefined) {
            const sugg = closest(name, allNames());
            err(idx, 'UNDEFINED_VARIABLE', `Card ${idx + 1} (${spec.name}) reads “${name}”, which is not defined at this point.`, sugg ? `Did you mean “${sugg}”?` : 'Create it on an earlier card.', prm.name);
          } else if (prm.name === 'from' && spec.category === 'data' && !TABLE_LIKE.includes(t)) {
            err(idx, 'TYPE_MISMATCH', `Card ${idx + 1} (${spec.name}) needs a table or list, but “${name}” is ${t}.`, 'Read a dataset with READ_CSV or build a list first.', prm.name);
          } else if ((spec.op === 'TABLE' || spec.op === 'CHART') && !TABLE_LIKE.includes(t)) {
            err(idx, 'TYPE_MISMATCH', `Card ${idx + 1} (${spec.name}) needs a table, but “${name}” is ${t}.`, undefined, prm.name);
          }
          continue;
        }
        if (!p || (Array.isArray(p) && p.length > 0 && typeof p[0] === 'string')) continue;
        if (prm.kind === 'expr' || prm.kind === 'rowexpr') checkExpr(idx, prm.name, p as Expr, prm.kind === 'rowexpr');
        if (prm.kind === 'template') for (const part of p as TemplatePart[]) if ('expr' in part) checkExpr(idx, prm.name, part.expr, false);
      }
      // specific checks
      switch (i.op) {
        case 'IF': {
          const t = pa.condition ? exprType(pa.condition as Expr, false) : 'any';
          if (!['bool', 'any'].includes(t)) err(idx, 'TYPE_MISMATCH', `Card ${idx + 1} (If): the condition is ${t}, not true/false.`, 'Compare values, e.g. total > 100.', 'condition');
          scopes.push(new Map());
          break;
        }
        case 'ELSE':
          scopes.pop();
          scopes.push(new Map());
          break;
        case 'END_IF':
        case 'END_REPEAT':
        case 'END_FOR_EACH':
          scopes.pop();
          break;
        case 'REPEAT': {
          const t = pa.times ? exprType(pa.times as Expr, false) : 'any';
          if (!['number', 'any'].includes(t)) err(idx, 'TYPE_MISMATCH', `Card ${idx + 1} (Repeat): “Times” must be a number.`, undefined, 'times');
          scopes.push(new Map([[String(i.args.counter ?? 'i'), 'number']]));
          break;
        }
        case 'FOR_EACH': {
          const t = pa.in ? exprType(pa.in as Expr, false) : 'any';
          if (!TABLE_LIKE.includes(t)) err(idx, 'TYPE_MISMATCH', `Card ${idx + 1} (For each): “In” must be a list or table, not ${t}.`, undefined, 'in');
          scopes.push(new Map([[String(i.args.item), t === 'table' ? 'record' : 'any']]));
          break;
        }
        case 'CALL': {
          const name = String(i.args.name);
          if (!moduleNames.has(name)) {
            const sugg = closest(name, moduleNames);
            err(idx, 'UNKNOWN_MODULE', `Card ${idx + 1}: there is no module named “${name}”.`, sugg ? `Did you mean “${sugg}”?` : 'Define it with MODULE … END_MODULE.', 'name');
          }
          break;
        }
        case 'DECLARE': {
          const name = String(i.args.name);
          if (scopes[scopes.length - 1].has(name))
            err(idx, 'DUPLICATE_DECLARATION', `Card ${idx + 1}: “${name}” is already declared here.`, 'Use a SET card to change its value.', 'name');
          const declared = String(i.args.type) as StaticType;
          if (pa.value) {
            const vt = exprType(pa.value as Expr, false);
            if (!compatible(declared, vt)) err(idx, 'TYPE_MISMATCH', `Card ${idx + 1}: “${name}” is declared as ${declared} but its value is ${vt}.`, undefined, 'value');
          }
          scopes[scopes.length - 1].set(name, declared);
          break;
        }
        case 'SET': {
          const name = String(i.args.name);
          const cur = lookup(name);
          if (cur !== undefined && pa.value) {
            const vt = exprType(pa.value as Expr, false);
            if (!compatible(cur, vt)) err(idx, 'TYPE_MISMATCH', `Card ${idx + 1}: “${name}” holds ${cur}, but the new value is ${vt}.`, 'Keep the same type, or declare a new variable.', 'value');
          }
          break;
        }
        case 'INPUT':
        case 'NUMBER_INPUT':
        case 'TEXT_INPUT':
        case 'SELECT':
        case 'CHECKBOX':
        case 'READ_CSV':
        case 'READ_JSON':
        case 'READ_FORM': {
          const name = String(i.args[spec.declares!.param]);
          if (lookup(name) !== undefined) err(idx, 'DUPLICATE_DECLARATION', `Card ${idx + 1}: “${name}” is already defined by an earlier card.`, 'Input and dataset names must be unique.', spec.declares!.param);
          break;
        }
      }
      if (spec.declares) {
        const name = String(i.args[spec.declares.param]);
        let t = declaredType(i, spec);
        if (i.op === 'CALCULATE' && pa.expr) t = exprType(pa.expr as Expr, false);
        if (i.op === 'PARAMETER' && pa.value) t = exprType(pa.value as Expr, false);
        if (i.op !== 'DECLARE') assign(name, t);
      }
      if (i.op === 'VALIDATE' && i.args.rejected) assign(String(i.args.rejected), 'table');
    }
  };

  const mainScopes: Scope[] = [new Map()];
  analyze(0, ins.length - 1, mainScopes);
  for (const m of modules) {
    const scopes: Scope[] = [new Map(allGlobals), new Map()];
    analyze(m.start + 1, m.end - 1, scopes);
    if (modules.length && ins.slice(m.start + 1, m.end).some((x) => x.op === 'CALL' && x.args.name === m.name))
      warn(m.start, 'RECURSIVE_MODULE', `Module “${m.name}” calls itself. It will stop with an error after ${16} nested calls.`);
  }
  return Object.fromEntries(mainScopes[0]);
}

function compatible(declared: StaticType, actual: StaticType): boolean {
  if (declared === 'any' || actual === 'any' || actual === 'null' || declared === actual) return true;
  if (declared === 'list' && actual === 'table') return true;
  if (declared === 'table' && actual === 'list') return true;
  return false;
}

function declaredType(i: Instruction, spec: InstructionSpec): StaticType {
  const d = spec.declares!;
  if (typeof d.type === 'string') return d.type;
  return (String(i.args[d.type.fromParam] ?? 'any') as StaticType) || 'any';
}

function extractManifest(ins: Instruction[], specs: Array<InstructionSpec | undefined>, warn: Reporter): Manifest {
  const m: Manifest = { inputs: [], datasets: [], forms: [], capabilities: [], modules: [], outputs: 0 };
  const caps = new Set<'notify' | 'storage' | 'export'>();
  let form: Instruction | undefined;
  let button: Instruction | undefined;
  ins.forEach((i, idx) => {
    const spec = specs[idx];
    if (!spec) return;
    if (spec.sideEffect) caps.add(spec.sideEffect);
    if (spec.category === 'output' || i.op === 'DOWNLOAD') m.outputs++;
    switch (i.op) {
      case 'INPUT': {
        const type = (String(i.args.type ?? 'number') as InputField['type']);
        m.inputs.push({ instructionId: i.id, op: i.op, name: String(i.args.name), type, label: String(i.args.label ?? i.args.name), default: parseInputDefault(type, i.args.default) });
        break;
      }
      case 'NUMBER_INPUT':
        m.inputs.push({
          instructionId: i.id, op: i.op, name: String(i.args.name), type: 'number', label: String(i.args.label ?? i.args.name),
          default: typeof i.args.default === 'number' ? i.args.default : 0,
          min: typeof i.args.min === 'number' ? i.args.min : undefined, max: typeof i.args.max === 'number' ? i.args.max : undefined,
        });
        break;
      case 'TEXT_INPUT':
        m.inputs.push({ instructionId: i.id, op: i.op, name: String(i.args.name), type: 'text', label: String(i.args.label ?? i.args.name), default: String(i.args.default ?? '') });
        break;
      case 'SELECT': {
        const options = splitList(String(i.args.options ?? ''));
        m.inputs.push({ instructionId: i.id, op: i.op, name: String(i.args.name), type: 'text', label: String(i.args.label ?? i.args.name), default: String(i.args.default || options[0] || ''), options });
        break;
      }
      case 'CHECKBOX':
        m.inputs.push({ instructionId: i.id, op: i.op, name: String(i.args.name), type: 'bool', label: String(i.args.label ?? i.args.name), default: i.args.default === true });
        break;
      case 'READ_CSV':
      case 'READ_JSON':
        m.datasets.push({ instructionId: i.id, variable: String(i.args.into), source: String(i.args.source), kind: i.op === 'READ_CSV' ? 'csv' : 'json' });
        break;
      case 'READ_FORM':
        m.forms.push({ instructionId: i.id, variable: String(i.args.into), formId: String(i.args.form) });
        break;
      case 'MODULE':
        m.modules.push(String(i.args.name));
        break;
      case 'FORM':
        form = i;
        break;
      case 'BUTTON':
        button = i;
        break;
    }
  });
  m.capabilities = [...caps].sort();
  if (form) {
    m.app = { title: String(form.args.title ?? 'PaperApp'), description: String(form.args.description ?? ''), button: String(button?.args.label ?? 'Run'), instructionId: form.id };
    if (!button) warn(ins.indexOf(form), 'APP_WITHOUT_BUTTON', 'This app has no BUTTON card; the run button will be labelled “Run”.');
  } else if (button) {
    warn(ins.indexOf(button), 'BUTTON_WITHOUT_FORM', 'BUTTON only has an effect in apps. Add a FORM card to turn this program into an app.');
  }
  return m;
}

export function parseInputDefault(type: InputField['type'], raw: unknown): Value {
  if (type === 'number') {
    const v = Number(raw);
    return raw === undefined || raw === '' || !Number.isFinite(v) ? 0 : v;
  }
  if (type === 'bool') return raw === true || raw === 'true';
  return raw === undefined ? '' : String(raw);
}

function emit(ins: Instruction[], modules: Structure['moduleRanges']): { code: Op[]; modules: Record<string, number> } {
  const code: Op[] = [];
  const inModule = new Array<boolean>(ins.length).fill(false);
  for (const m of modules) for (let k = m.start; k <= m.end; k++) inModule[k] = true;

  const emitRange = (indices: number[]) => {
    const stack: Array<{ op: string; pc: number; elsePc?: number }> = [];
    for (const idx of indices) {
      const i = ins[idx];
      switch (i.op) {
        case 'IF':
          stack.push({ op: 'IF', pc: code.length });
          code.push({ t: 'if', idx, falseTarget: -1 });
          break;
        case 'ELSE': {
          const top = stack[stack.length - 1];
          top.elsePc = code.length;
          code.push({ t: 'else', idx, end: -1 });
          (code[top.pc] as Extract<Op, { t: 'if' }>).falseTarget = code.length;
          break;
        }
        case 'END_IF': {
          const top = stack.pop()!;
          const endPc = code.length;
          code.push({ t: 'endif', idx });
          if (top.elsePc !== undefined) (code[top.elsePc] as Extract<Op, { t: 'else' }>).end = endPc;
          else (code[top.pc] as Extract<Op, { t: 'if' }>).falseTarget = endPc;
          break;
        }
        case 'REPEAT':
        case 'FOR_EACH':
          stack.push({ op: i.op, pc: code.length });
          code.push(i.op === 'REPEAT' ? { t: 'repeat', idx, end: -1 } : { t: 'foreach', idx, end: -1 });
          break;
        case 'END_REPEAT':
        case 'END_FOR_EACH': {
          const top = stack.pop()!;
          const endPc = code.length;
          code.push(i.op === 'END_REPEAT' ? { t: 'endrepeat', idx, start: top.pc } : { t: 'endforeach', idx, start: top.pc });
          (code[top.pc] as Extract<Op, { t: 'repeat' | 'foreach' }>).end = endPc;
          break;
        }
        case 'CALL':
          code.push({ t: 'call', idx, module: String(i.args.name) });
          break;
        case 'END':
          code.push({ t: 'halt', idx });
          break;
        case 'END_MODULE':
          code.push({ t: 'ret', idx });
          break;
        default:
          code.push({ t: 'exec', idx });
      }
    }
  };

  emitRange(ins.map((_, k) => k).filter((k) => !inModule[k]));
  const entry: Record<string, number> = {};
  for (const m of modules) {
    entry[m.name] = code.length;
    const body: number[] = [];
    for (let k = m.start + 1; k <= m.end; k++) body.push(k);
    emitRange(body);
  }
  return { code, modules: entry };
}
