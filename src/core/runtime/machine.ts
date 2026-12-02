import type { CompileResult, InputField, Op } from '../compiler/compile';
import { splitList } from '../compiler/compile';
import { EvalError } from '../language/errors';
import { evaluate, renderTemplate, truthy, type EvalEnv, type Expr, type TemplatePart } from '../language/expr';
import { getSpec } from '../language/registry';
import type { Instruction, Value, ValueRecord } from '../language/types';
import { cloneValue, isRecord, preview, toText, typeName } from '../language/values';
import * as T from './tableops';
import { DEFAULT_LIMITS, type Limits, type Output, type RunOptions, type RunResult, type RunStatus, type RuntimeErrorInfo, type TraceEvent, type VarChange } from './types';

class LimitError extends EvalError {}

interface LoopFrame {
  pc: number;
  i: number;
  n: number;
  items?: Value[];
  name: string;
}

interface CallFrame {
  returnPc: number;
  savedScopes: Array<Map<string, Value>>;
  module: string;
  instructionId: string;
  loopDepth: number;
}

/**
 * Deterministic step-machine interpreter for compiled PaperCode.
 * One `step()` executes one bytecode op. The same machine powers normal runs (inside a
 * Web Worker) and the debugger (main thread, stepping).
 */
export class Machine {
  status: RunStatus = 'ready';
  pc = 0;
  readonly limits: Limits;
  readonly outputs: Output[] = [];
  readonly trace: TraceEvent[] = [];
  traceTruncated = false;
  error?: RuntimeErrorInfo;
  steps = 0;
  instructionsExecuted = 0;
  readonly storeWrites: Record<string, Value> = {};
  readonly breakpoints: Set<string>;
  readonly now: string;
  /** True when the last `run()` stopped because it reached a breakpoint. */
  hitBreakpoint = false;
  private scopes: Array<Map<string, Value>>;
  private readonly globals: Map<string, Value>;
  private readonly calls: CallFrame[] = [];
  private readonly loops: LoopFrame[] = [];
  private readonly ins: Instruction[];
  private readonly code: Op[];
  private readonly inputDefs = new Map<string, InputField>();
  private changes: VarChange[] = [];
  private seq = 0;
  private skipBreakpointOnce = false;
  private readonly env: EvalEnv;

  constructor(
    private readonly compiled: CompileResult,
    private readonly opts: RunOptions = {},
  ) {
    if (!compiled.ok) throw new Error('Cannot run a program that has compile errors.');
    this.limits = { ...DEFAULT_LIMITS, ...(opts.limits ?? {}) };
    this.ins = compiled.program.instructions;
    this.code = compiled.code;
    this.globals = new Map();
    this.scopes = [this.globals];
    this.breakpoints = new Set(opts.breakpoints ?? []);
    this.now = opts.now ?? new Date().toISOString();
    for (const f of compiled.manifest.inputs) this.inputDefs.set(f.instructionId, f);
    this.env = this.makeEnv(() => undefined);
  }

  get currentOp(): Op | undefined {
    return this.code[this.pc];
  }

  get currentInstruction(): Instruction | undefined {
    const op = this.currentOp;
    return op ? this.ins[op.idx] : undefined;
  }

  get done(): boolean {
    return this.status === 'completed' || this.status === 'failed' || this.status === 'cancelled';
  }

  cancel(): void {
    if (!this.done) {
      this.status = 'cancelled';
      this.record({ kind: 'halt', detail: 'Cancelled by user' });
    }
  }

  /** Runs until completion, a breakpoint, or `maxOps` ops. Returns the resulting status. */
  run(maxOps = Infinity): RunStatus {
    if (this.done) return this.status;
    this.status = 'running';
    this.hitBreakpoint = false;
    let n = 0;
    while (!this.done && n < maxOps) {
      const op = this.code[this.pc];
      if (op && !this.skipBreakpointOnce && this.breakpoints.has(this.ins[op.idx].id)) {
        this.status = 'paused';
        this.skipBreakpointOnce = true;
        this.hitBreakpoint = true;
        return this.status;
      }
      this.skipBreakpointOnce = false;
      this.stepOnce();
      n++;
    }
    if (!this.done) this.status = 'paused';
    return this.status;
  }

  /** Executes exactly one op (debugger "step"). */
  step(): RunStatus {
    if (this.done) return this.status;
    this.skipBreakpointOnce = false;
    this.stepOnce();
    if (!this.done) this.status = 'paused';
    return this.status;
  }

  /** Steps until the next op belongs to a different instruction at the same or shallower call depth. */
  stepOver(): RunStatus {
    const depth = this.calls.length;
    this.step();
    while (!this.done && this.calls.length > depth) this.stepOnce();
    if (!this.done) this.status = 'paused';
    return this.status;
  }

  variables(): Array<{ name: string; value: Value; scope: string }> {
    const out: Array<{ name: string; value: Value; scope: string }> = [];
    const seen = new Set<string>();
    for (let k = this.scopes.length - 1; k >= 0; k--) {
      const label = this.scopes[k] === this.globals ? 'global' : this.calls.length && k === 1 ? `module ${this.calls[this.calls.length - 1].module}` : `block ${k}`;
      for (const [name, value] of this.scopes[k]) {
        if (seen.has(name)) continue;
        seen.add(name);
        out.push({ name, value, scope: label });
      }
    }
    return out;
  }

  callStack(): Array<{ module: string; instructionId: string }> {
    return this.calls.map((c) => ({ module: c.module, instructionId: c.instructionId }));
  }

  loopStack(): Array<{ instructionId: string; iteration: number; total: number }> {
    return this.loops.map((l) => ({ instructionId: this.ins[this.code[l.pc].idx].id, iteration: l.i + 1, total: l.n }));
  }

  result(): RunResult {
    const variables: Record<string, Value> = {};
    for (const [k, v] of this.globals) variables[k] = v;
    return {
      status: this.status,
      outputs: this.outputs,
      trace: this.trace,
      traceTruncated: this.traceTruncated,
      error: this.error,
      steps: this.steps,
      instructionsExecuted: this.instructionsExecuted,
      variables,
      storeWrites: this.storeWrites,
      now: this.now,
    };
  }

  // ── internals ────────────────────────────────────────────────

  private makeEnv(extra: (name: string) => Value | undefined): EvalEnv {
    return {
      lookup: (name) => {
        const x = extra(name);
        if (x !== undefined) return x;
        for (let k = this.scopes.length - 1; k >= 0; k--) if (this.scopes[k].has(name)) return this.scopes[k].get(name);
        return undefined;
      },
      tick: (n = 1) => this.tick(n),
      now: this.now,
      maxText: this.limits.maxTextLength,
      maxList: this.limits.maxListSize,
    };
  }

  private tick(n: number) {
    this.steps += n;
    if (this.steps > this.limits.maxSteps)
      throw new LimitError(`The program used more than ${this.limits.maxSteps.toLocaleString('en-US')} steps and was stopped`, 'STEP_LIMIT', 'Check for loops that run more often than intended.');
  }

  private record(e: Omit<TraceEvent, 'seq' | 'instructionId' | 'op' | 'index' | 'depth' | 'steps'> & { idx?: number }) {
    const idx = e.idx ?? this.code[Math.min(this.pc, this.code.length - 1)]?.idx ?? 0;
    const ins = this.ins[idx];
    const ev: TraceEvent = { seq: this.seq++, instructionId: ins?.id ?? '', op: ins?.op ?? '', index: idx, depth: this.calls.length, steps: this.steps, kind: e.kind, detail: e.detail, changes: e.changes };
    if (this.trace.length < this.limits.maxTraceEvents || e.kind === 'error' || e.kind === 'halt') this.trace.push(ev);
    else this.traceTruncated = true;
  }

  private stepOnce() {
    const op = this.code[this.pc];
    if (!op) {
      this.status = 'completed';
      return;
    }
    this.status = 'running';
    this.changes = [];
    const ins = this.ins[op.idx];
    try {
      this.tick(1);
      this.instructionsExecuted++;
      this.execOp(op, ins);
    } catch (e) {
      this.fail(e, op, ins);
    }
  }

  private fail(e: unknown, op: Op, ins: Instruction) {
    const spec = getSpec(ins.op);
    const err: RuntimeErrorInfo =
      e instanceof EvalError
        ? { code: e.code, message: `Card ${op.idx + 1} (${spec?.name ?? ins.op}): ${e.message}.`, hint: e.hint, instructionId: ins.id, index: op.idx }
        : { code: 'INTERNAL', message: `Card ${op.idx + 1} (${spec?.name ?? ins.op}): unexpected runtime problem.`, hint: e instanceof Error ? e.message : String(e), instructionId: ins.id, index: op.idx };
    this.error = err;
    this.status = 'failed';
    this.record({ kind: 'error', idx: op.idx, detail: err.message });
  }

  private parsed(idx: number, name: string): Expr {
    return this.compiled.parsed[idx][name] as Expr;
  }

  private evalArg(idx: number, name: string, row?: Value): Value {
    const e = this.parsed(idx, name);
    if (!e) return null;
    return evaluate(e, row !== undefined ? this.makeEnv((n) => (n === 'row' ? row : undefined)) : this.env);
  }

  private lookupVar(name: string): Value {
    for (let k = this.scopes.length - 1; k >= 0; k--) if (this.scopes[k].has(name)) return this.scopes[k].get(name)!;
    throw new EvalError(`Variable “${name}” is not defined`, 'UNDEFINED_VARIABLE');
  }

  private checkSize(v: Value) {
    if (Array.isArray(v) && v.length > this.limits.maxListSize) throw new LimitError(`Result has ${v.length} items; the limit is ${this.limits.maxListSize}`, 'LIMIT_LIST');
    if (typeof v === 'string' && v.length > this.limits.maxTextLength) throw new LimitError('Text result is too long', 'LIMIT_TEXT');
  }

  private noteChange(name: string, v: Value) {
    this.changes.push({ name, preview: preview(v, 80), type: typeName(v) });
  }

  private define(name: string, v: Value) {
    this.checkSize(v);
    this.scopes[this.scopes.length - 1].set(name, v);
    this.noteChange(name, v);
  }

  private assign(name: string, v: Value) {
    this.checkSize(v);
    for (let k = this.scopes.length - 1; k >= 0; k--)
      if (this.scopes[k].has(name)) {
        this.scopes[k].set(name, v);
        this.noteChange(name, v);
        return;
      }
    this.define(name, v);
  }

  private output(o: Output) {
    if (this.outputs.length >= this.limits.maxOutputs) throw new LimitError(`More than ${this.limits.maxOutputs} outputs were produced`, 'LIMIT_OUTPUTS', 'Move DISPLAY cards out of loops, or use TABLE.');
    this.outputs.push(o);
  }

  private stepEvent(kind: TraceEvent['kind'] = 'step', detail?: string, idx?: number) {
    this.record({ kind, detail, changes: this.changes.length ? this.changes : undefined, idx });
  }

  private execOp(op: Op, ins: Instruction) {
    const a = ins.args;
    switch (op.t) {
      case 'halt':
        this.status = 'completed';
        this.record({ kind: 'halt', detail: 'Program finished' });
        return;
      case 'if': {
        const cond = truthy(this.evalArg(op.idx, 'condition'));
        this.scopes.push(new Map());
        this.stepEvent('branch', cond ? 'Condition is true → running the IF cards' : 'Condition is false → skipping to ELSE / END_IF');
        this.pc = cond ? this.pc + 1 : op.falseTarget;
        return;
      }
      case 'else':
        this.stepEvent('branch', 'IF branch finished → skipping the ELSE cards');
        this.pc = op.end;
        return;
      case 'endif':
        this.scopes.pop();
        this.stepEvent();
        this.pc++;
        return;
      case 'repeat': {
        const times = this.evalArg(op.idx, 'times');
        if (typeof times !== 'number' || !Number.isInteger(times) || times < 0) throw new EvalError(`“Times” must be a whole number ≥ 0, got ${preview(times)}`, 'INVALID_ARGUMENT');
        if (times > this.limits.maxLoopIterations) throw new LimitError(`REPEAT asked for ${times} iterations; the limit is ${this.limits.maxLoopIterations}`, 'LOOP_LIMIT');
        if (times === 0) {
          this.stepEvent('loop', 'Repeat 0 times → skipping the block');
          this.pc = op.end + 1;
          return;
        }
        const name = String(a.counter ?? 'i');
        this.loops.push({ pc: this.pc, i: 0, n: times, name });
        this.scopes.push(new Map());
        this.define(name, 1);
        this.stepEvent('loop', `Iteration 1 of ${times}`);
        this.pc++;
        return;
      }
      case 'endrepeat':
      case 'endforeach': {
        const f = this.loops[this.loops.length - 1];
        f.i++;
        this.scopes.pop();
        if (f.i < f.n) {
          this.scopes.push(new Map());
          this.define(f.name, f.items ? f.items[f.i] : f.i + 1);
          this.stepEvent('loop', `Iteration ${f.i + 1} of ${f.n}`);
          this.pc = op.start + 1;
        } else {
          this.loops.pop();
          this.stepEvent('loop', `Loop finished after ${f.n} iteration${f.n === 1 ? '' : 's'}`);
          this.pc++;
        }
        return;
      }
      case 'foreach': {
        const items = T.asList(this.evalArg(op.idx, 'in'), 'For each');
        if (items.length > this.limits.maxLoopIterations) throw new LimitError(`FOR_EACH over ${items.length} items exceeds the loop limit of ${this.limits.maxLoopIterations}`, 'LOOP_LIMIT');
        if (items.length === 0) {
          this.stepEvent('loop', 'List is empty → skipping the block');
          this.pc = op.end + 1;
          return;
        }
        const name = String(a.item);
        this.loops.push({ pc: this.pc, i: 0, n: items.length, items, name });
        this.scopes.push(new Map());
        this.define(name, items[0]);
        this.stepEvent('loop', `Item 1 of ${items.length}`);
        this.pc++;
        return;
      }
      case 'call': {
        if (this.calls.length >= this.limits.maxCallDepth) throw new LimitError(`Modules are nested more than ${this.limits.maxCallDepth} deep`, 'CALL_DEPTH', 'A module is probably calling itself without stopping.');
        this.calls.push({ returnPc: this.pc + 1, savedScopes: this.scopes, module: op.module, instructionId: ins.id, loopDepth: this.loops.length });
        this.scopes = [this.globals, new Map()];
        this.stepEvent('call', `Calling module ${op.module}`);
        this.pc = this.compiled.modules[op.module];
        return;
      }
      case 'ret': {
        const f = this.calls.pop();
        if (!f) throw new EvalError('END_MODULE reached outside a module call', 'INTERNAL');
        this.scopes = f.savedScopes;
        this.stepEvent('return', `Returning from module ${f.module}`);
        this.pc = f.returnPc;
        return;
      }
      case 'exec':
        this.exec(op.idx, ins);
        this.pc++;
        return;
    }
  }

  private exec(idx: number, ins: Instruction) {
    const a = ins.args;
    const what = getSpec(ins.op)?.name ?? ins.op;
    const fromRows = () => T.asRows(this.lookupVar(String(a.from)), what);
    const fromList = () => T.asList(this.lookupVar(String(a.from)), what);
    const into = (v: Value) => this.assign(String(a.into), v);
    let detail: string | undefined;

    switch (ins.op) {
      case 'START':
      case 'FORM':
      case 'BUTTON':
      case 'MODULE':
        break;
      case 'INPUT':
      case 'NUMBER_INPUT':
      case 'TEXT_INPUT':
      case 'SELECT':
      case 'CHECKBOX': {
        const def = this.inputDefs.get(ins.id)!;
        const provided = this.opts.inputs && Object.prototype.hasOwnProperty.call(this.opts.inputs, def.name) ? this.opts.inputs[def.name] : undefined;
        const v = coerceInput(def, provided === undefined ? def.default : provided);
        this.assign(def.name, v);
        detail = provided === undefined ? 'Used default value' : 'Value provided by user';
        break;
      }
      case 'PARAMETER':
        this.assign(String(a.name), this.evalArg(idx, 'value'));
        break;
      case 'READ_CSV':
      case 'READ_JSON': {
        const src = String(a.source);
        const ds = this.opts.datasets;
        if (!ds || !Object.prototype.hasOwnProperty.call(ds, src))
          throw new EvalError(`No dataset is attached for “${src}”`, 'MISSING_DATASET', `Attach a ${ins.op === 'READ_CSV' ? 'CSV' : 'JSON'} file for “${src}” before running.`);
        const v = cloneValue(ds[src]);
        if (ins.op === 'READ_CSV') T.asRows(v, what);
        into(v);
        detail = Array.isArray(v) ? `Loaded ${v.length} rows` : 'Loaded value';
        break;
      }
      case 'READ_FORM': {
        const fid = String(a.form);
        const forms = this.opts.forms;
        if (!forms || !Object.prototype.hasOwnProperty.call(forms, fid)) throw new EvalError(`No submissions are available for form “${fid}”`, 'MISSING_FORM_DATA', 'Scan and verify at least one filled form in PaperForms.');
        const v = cloneValue(forms[fid]);
        into(v);
        detail = Array.isArray(v) ? `Loaded ${v.length} submissions` : undefined;
        break;
      }
      case 'DECLARE': {
        const t = String(a.type);
        let v: Value;
        if (a.value !== undefined && a.value !== '') v = this.evalArg(idx, 'value');
        else v = t === 'number' ? 0 : t === 'text' ? '' : t === 'bool' ? false : t === 'list' ? [] : t === 'record' ? {} : null;
        checkType(t, v, String(a.name));
        this.define(String(a.name), v);
        break;
      }
      case 'SET': {
        const name = String(a.name);
        const cur = this.lookupVar(name);
        const v = this.evalArg(idx, 'value');
        if (cur !== null && v !== null && typeName(cur) !== typeName(v) && !(Array.isArray(cur) && Array.isArray(v)))
          throw new EvalError(`“${name}” holds ${typeName(cur)} but the new value is ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR');
        this.assign(name, v);
        break;
      }
      case 'CALCULATE':
        into(this.evalArg(idx, 'expr'));
        break;
      case 'ARRAY':
        this.assign(String(a.name), this.evalArg(idx, 'items'));
        break;
      case 'OBJECT':
        this.assign(String(a.name), this.evalArg(idx, 'fields'));
        break;
      case 'GET_FIELD': {
        const obj = this.evalArg(idx, 'from');
        const f = String(a.field);
        if (Array.isArray(obj)) {
          const k = Number(f);
          if (!Number.isInteger(k)) throw new EvalError(`Lists are indexed with whole numbers, got “${f}”`, 'TYPE_ERROR');
          if (k < 0 || k >= obj.length) throw new EvalError(`Index ${k} is outside the list (size ${obj.length})`, 'INDEX_OUT_OF_RANGE', 'Indexes start at 0.');
          into(obj[k]);
        } else if (isRecord(obj)) into(T.field(obj, f, what));
        else throw new EvalError(`Cannot read “${f}” from ${typeName(obj)}`, 'TYPE_ERROR');
        break;
      }
      case 'FILTER': {
        const rows = fromList();
        const out = rows.filter((r) => truthy(this.evalArg(idx, 'where', r)));
        into(out);
        detail = `${out.length} of ${rows.length} rows kept`;
        break;
      }
      case 'SORT':
        into(T.sortRows(fromList(), String(a.by), (a.order as 'asc' | 'desc') ?? 'asc', what));
        break;
      case 'GROUP_BY': {
        const out = T.groupBy(fromRows(), String(a.by), (a.measure as 'sum') ?? 'sum', a.field ? String(a.field) : undefined, String(a.as ?? 'value'), what);
        into(out);
        detail = `${out.length} groups`;
        break;
      }
      case 'SUM':
      case 'AVERAGE':
      case 'MIN':
      case 'MAX': {
        const kind = ins.op.toLowerCase() as 'sum' | 'average' | 'min' | 'max';
        const xs = T.numbers(this.lookupVar(String(a.from)), a.field ? String(a.field) : undefined, what);
        into(T.aggregate(kind, xs, what));
        detail = `${xs.length} values`;
        break;
      }
      case 'COUNT': {
        const rows = fromList();
        into(a.where ? rows.filter((r) => truthy(this.evalArg(idx, 'where', r))).length : rows.length);
        break;
      }
      case 'DEDUPLICATE': {
        const rows = fromList();
        const out = T.dedupe(rows, a.by ? splitList(String(a.by)) : [], what);
        into(out);
        detail = `${rows.length - out.length} duplicates removed`;
        break;
      }
      case 'TRANSFORM': {
        const col = String(a.column);
        into(fromRows().map((r) => ({ ...r, [col]: this.evalArg(idx, 'value', r) })));
        break;
      }
      case 'VALIDATE': {
        const rows = fromRows();
        const good: ValueRecord[] = [];
        const bad: ValueRecord[] = [];
        for (const r of rows) (truthy(this.evalArg(idx, 'rule', r)) ? good : bad).push(r);
        if (bad.length && a.action === 'stop')
          throw new EvalError(`${bad.length} row${bad.length === 1 ? '' : 's'} failed validation${a.message ? `: ${a.message}` : ''}`, 'VALIDATION_FAILED', `First failing row: ${preview(bad[0], 120)}`);
        into(good);
        if (a.rejected) this.assign(String(a.rejected), bad);
        detail = `${good.length} valid, ${bad.length} rejected`;
        break;
      }
      case 'FILL_MISSING': {
        const col = String(a.column);
        let filled = 0;
        into(
          fromRows().map((r) => {
            const cur = Object.prototype.hasOwnProperty.call(r, col) ? r[col] : null;
            if (cur !== null && cur !== '') return r;
            filled++;
            return { ...r, [col]: this.evalArg(idx, 'value', r) };
          }),
        );
        detail = `${filled} cells filled`;
        break;
      }
      case 'SELECT_COLUMNS':
        into(T.selectColumns(fromRows(), splitList(String(a.columns)), what));
        break;
      case 'LIMIT': {
        const n = this.evalArg(idx, 'count');
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new EvalError(`“Count” must be a whole number ≥ 0, got ${preview(n)}`, 'INVALID_ARGUMENT');
        into(fromList().slice(0, n));
        break;
      }
      case 'NOTIFY': {
        const message = renderTemplate(this.compiled.parsed[idx].message as TemplatePart[], this.env);
        this.output({ kind: 'notify', instructionId: ins.id, level: (a.level as 'info') ?? 'info', message });
        detail = message;
        break;
      }
      case 'SAVE': {
        const v = this.evalArg(idx, 'value');
        const size = JSON.stringify(v).length;
        if (size > 100_000) throw new EvalError('Value is too large to save (limit 100 KB)', 'LIMIT_STORAGE');
        this.storeWrites[String(a.key)] = cloneValue(v);
        detail = `Saved “${a.key}” (applied after the run finishes)`;
        break;
      }
      case 'LOAD': {
        const key = String(a.key);
        const store = { ...(this.opts.store ?? {}), ...this.storeWrites };
        into(Object.prototype.hasOwnProperty.call(store, key) ? cloneValue(store[key]) : a.default !== undefined ? this.evalArg(idx, 'default') : null);
        break;
      }
      case 'EXPORT':
      case 'DOWNLOAD': {
        const v = this.lookupVar(String(a.from));
        const fmt = String(a.format);
        const content = fmt === 'csv' ? T.toCSV(v) : fmt === 'json' ? JSON.stringify(v, null, 2) : typeof v === 'string' ? v : toText(v);
        if (content.length > 5_000_000) throw new EvalError('The file would be larger than 5 MB', 'LIMIT_FILE');
        const mime = fmt === 'csv' ? 'text/csv' : fmt === 'json' ? 'application/json' : 'text/plain';
        const filename = safeFilename(String(a.filename), fmt);
        this.output({ kind: 'file', instructionId: ins.id, source: ins.op as 'EXPORT', filename, mime, content, label: String(a.label ?? `Download ${filename}`) });
        detail = `Prepared ${filename} (${content.length.toLocaleString('en-US')} characters)`;
        break;
      }
      case 'DISPLAY': {
        const v = this.evalArg(idx, 'value');
        this.output({ kind: 'display', instructionId: ins.id, label: String(a.label ?? ''), value: v });
        detail = preview(v, 80);
        break;
      }
      case 'TABLE': {
        const v = this.lookupVar(String(a.from));
        const list = T.asList(v, what);
        const rows = list.slice(0, 1000).map((r) => (isRecord(r) ? r : { value: r }));
        this.output({ kind: 'table', instructionId: ins.id, title: String(a.title ?? a.from), columns: T.columnsOf(rows), rows, totalRows: list.length });
        break;
      }
      case 'CHART': {
        const rows = fromRows();
        const x = String(a.x);
        const y = String(a.y);
        if (rows.length > 500) throw new EvalError(`Charts are limited to 500 points; this table has ${rows.length} rows`, 'LIMIT_CHART', 'Group or limit the data first.');
        const data = rows.map((r, k) => {
          const val = T.field(r, y, what);
          if (typeof val !== 'number') throw new EvalError(`Chart value column “${y}” has a non-number in row ${k + 1}: ${preview(val)}`, 'TYPE_ERROR');
          return { label: toText(T.field(r, x, what)), value: val };
        });
        this.output({ kind: 'chart', instructionId: ins.id, title: String(a.title ?? ''), chart: (a.kind as 'bar') ?? 'bar', x, y, data });
        break;
      }
      case 'REPORT': {
        const body = renderTemplate(this.compiled.parsed[idx].body as TemplatePart[], this.env);
        this.output({ kind: 'report', instructionId: ins.id, title: String(a.title), body });
        break;
      }
      default:
        throw new EvalError(`No runtime handler for ${ins.op}`, 'INTERNAL');
    }
    const spec = getSpec(ins.op);
    this.stepEvent(spec?.category === 'output' || ins.op === 'NOTIFY' || ins.op === 'EXPORT' || ins.op === 'DOWNLOAD' ? 'output' : 'step', detail, idx);
  }
}

function checkType(t: string, v: Value, name: string) {
  if (t === 'any' || v === null) return;
  const actual = typeName(v);
  const ok = (t === 'number' && actual === 'number') || (t === 'text' && actual === 'text') || (t === 'bool' && actual === 'true/false') || (t === 'list' && actual === 'list') || (t === 'record' && actual === 'record');
  if (!ok) throw new EvalError(`“${name}” is declared as ${t} but the value is ${actual} (${preview(v)})`, 'TYPE_ERROR');
}

export function coerceInput(def: InputField, raw: Value): Value {
  const label = `Input “${def.label || def.name}”`;
  if (def.type === 'number') {
    const v = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN;
    if (!Number.isFinite(v)) throw new EvalError(`${label} must be a number, got ${preview(raw)}`, 'INVALID_INPUT');
    if (def.min !== undefined && v < def.min) throw new EvalError(`${label} must be at least ${def.min}`, 'INVALID_INPUT');
    if (def.max !== undefined && v > def.max) throw new EvalError(`${label} must be at most ${def.max}`, 'INVALID_INPUT');
    return v;
  }
  if (def.type === 'bool') {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true' || raw === 'false') return raw === 'true';
    throw new EvalError(`${label} must be true or false`, 'INVALID_INPUT');
  }
  const s = raw === null ? '' : typeof raw === 'string' ? raw : toText(raw);
  if (s.length > 2000) throw new EvalError(`${label} is too long (max 2000 characters)`, 'INVALID_INPUT');
  if (def.options && def.options.length && !def.options.includes(s)) throw new EvalError(`${label} must be one of: ${def.options.join(', ')}`, 'INVALID_INPUT');
  return s;
}

export function safeFilename(name: string, ext: string): string {
  let n = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 80) || 'export';
  if (!n.toLowerCase().endsWith('.' + ext)) n += '.' + ext;
  return n;
}

/** Convenience: run a compiled program to completion (used by worker and tests). */
export function runProgram(compiled: CompileResult, opts: RunOptions = {}): RunResult {
  const m = new Machine(compiled, { ...opts, breakpoints: [] });
  m.run();
  return m.result();
}
