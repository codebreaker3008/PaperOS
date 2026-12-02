import { getSpec } from '../language/registry';
import { makeId, type ArgValue, type Instruction } from '../language/types';
import { normalizeInstruction } from './canonical';

/**
 * PaperCode source text: one instruction per line.
 *   @k3f9a2 FILTER into=large from=expenses where="row.amount > 100"
 * Bare values are allowed for names and simple tokens; anything else is a JSON string.
 * Indentation is cosmetic. Lines starting with "--" are comments.
 */

const BARE = /^[A-Za-z0-9_.\-]+$/;

function formatValue(v: ArgValue): string {
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return BARE.test(v) && v !== 'true' && v !== 'false' && !/^-?\d/.test(v) ? v : JSON.stringify(v);
}

export function printSource(instructions: Instruction[], opts: { ids?: boolean } = {}): string {
  const ids = opts.ids ?? true;
  let depth = 0;
  return instructions
    .map((raw) => {
      const i = normalizeInstruction(raw);
      const spec = getSpec(i.op);
      const role = spec?.block?.role;
      if (role === 'close' || role === 'middle') depth = Math.max(0, depth - 1);
      const order = spec ? spec.params.map((p) => p.name).filter((n) => n in i.args) : Object.keys(i.args);
      const args = order.map((k) => `${k}=${formatValue(i.args[k])}`).join(' ');
      const line = `${'  '.repeat(depth)}${ids ? `@${i.id} ` : ''}${i.op}${args ? ' ' + args : ''}`;
      if (role === 'open' || role === 'middle') depth++;
      return line;
    })
    .join('\n');
}

export interface SourceError {
  line: number;
  message: string;
}

export function parseSource(text: string): { instructions: Instruction[]; errors: SourceError[] } {
  const instructions: Instruction[] = [];
  const errors: SourceError[] = [];
  const lines = text.split(/\r?\n/);
  if (lines.length > 4000) return { instructions, errors: [{ line: 1, message: 'Source is longer than 4000 lines.' }] };
  lines.forEach((rawLine, n) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('--')) return;
    let p = 0;
    const skipWs = () => {
      while (p < line.length && /\s/.test(line[p])) p++;
    };
    let id: string | undefined;
    if (line[p] === '@') {
      const m = /^@([A-Za-z0-9_-]{1,24})/.exec(line.slice(p));
      if (!m) {
        errors.push({ line: n + 1, message: 'Invalid instruction id after “@”.' });
        return;
      }
      id = m[1];
      p += m[0].length;
      skipWs();
    }
    const opm = /^[A-Z_]+/.exec(line.slice(p));
    if (!opm) {
      errors.push({ line: n + 1, message: 'Expected an instruction name in CAPITALS.' });
      return;
    }
    const op = opm[0];
    p += op.length;
    const spec = getSpec(op);
    if (!spec) {
      errors.push({ line: n + 1, message: `Unknown instruction “${op}”.` });
      return;
    }
    const args: Record<string, ArgValue> = {};
    for (;;) {
      skipWs();
      if (p >= line.length) break;
      const km = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line.slice(p));
      if (!km) {
        errors.push({ line: n + 1, message: `Expected name=value at column ${p + 1}.` });
        return;
      }
      const key = km[1];
      p += km[0].length;
      let value: ArgValue;
      if (line[p] === '"') {
        let j = p + 1;
        while (j < line.length && line[j] !== '"') j += line[j] === '\\' ? 2 : 1;
        if (j >= line.length) {
          errors.push({ line: n + 1, message: `Unclosed quote for “${key}”.` });
          return;
        }
        try {
          value = JSON.parse(line.slice(p, j + 1)) as string;
        } catch {
          errors.push({ line: n + 1, message: `Invalid quoted text for “${key}”.` });
          return;
        }
        p = j + 1;
      } else {
        const vm = /^\S+/.exec(line.slice(p));
        const tok = vm ? vm[0] : '';
        p += tok.length;
        const prm = spec.params.find((x) => x.name === key);
        if (prm && (prm.kind === 'number' || prm.kind === 'int') && tok !== '' && Number.isFinite(Number(tok))) value = Number(tok);
        else if (prm && prm.kind === 'bool' && (tok === 'true' || tok === 'false')) value = tok === 'true';
        else value = tok;
      }
      if (key in args) {
        errors.push({ line: n + 1, message: `“${key}” is given twice.` });
        return;
      }
      args[key] = value;
    }
    instructions.push({ id: id ?? makeId(), op, args });
  });
  return { instructions, errors };
}
