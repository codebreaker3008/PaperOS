import { getSpec, type ParamSpec } from '../language/registry';
import { PROGRAM_FORMAT, PROGRAM_SCHEMA_VERSION, type ArgValue, type Instruction, type Program } from '../language/types';
import { sha256Hex } from './sha256';

/** Coerces a raw argument to the registry kind. Returns undefined when it cannot be represented. */
export function coerceArg(spec: ParamSpec, raw: unknown): ArgValue | undefined {
  if (raw === undefined || raw === null) return undefined;
  switch (spec.kind) {
    case 'number':
    case 'int': {
      if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
      if (typeof raw === 'string' && raw.trim() !== '') {
        const v = Number(raw.trim());
        return Number.isFinite(v) ? v : undefined;
      }
      return undefined;
    }
    case 'bool':
      if (typeof raw === 'boolean') return raw;
      if (raw === 'true' || raw === 1 || raw === '1') return true;
      if (raw === 'false' || raw === 0 || raw === '0') return false;
      return undefined;
    default: {
      if (typeof raw === 'string') return spec.kind === 'ident' || spec.kind === 'var' || spec.kind === 'enum' || spec.kind === 'column' ? raw.trim() : raw;
      if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
      return undefined;
    }
  }
}

/** Normalizes one instruction against the registry: known params only, coerced, sorted keys. */
export function normalizeInstruction(ins: Instruction): Instruction {
  const spec = getSpec(ins.op);
  if (!spec) return { id: String(ins.id), op: String(ins.op), args: sortArgs(ins.args ?? {}) };
  const args: Record<string, ArgValue> = {};
  for (const prm of spec.params) {
    const v = coerceArg(prm, ins.args?.[prm.name]);
    if (v === undefined) continue;
    // Optional params equal to their default and empty optional text are dropped, so
    // "unset" and "set to default" serialize identically.
    if (!prm.required && (v === '' || (prm.default !== undefined && v === prm.default))) continue;
    args[prm.name] = v;
  }
  return { id: String(ins.id), op: ins.op, args: sortArgs(args) };
}

function sortArgs(a: Record<string, ArgValue>): Record<string, ArgValue> {
  const out: Record<string, ArgValue> = {};
  for (const k of Object.keys(a).sort()) out[k] = a[k];
  return out;
}

export function normalizeProgram(p: Program): Program {
  return {
    format: PROGRAM_FORMAT,
    schemaVersion: PROGRAM_SCHEMA_VERSION,
    id: String(p.id),
    name: String(p.name ?? '').slice(0, 120),
    description: String(p.description ?? '').slice(0, 1000),
    instructions: (p.instructions ?? []).map(normalizeInstruction),
    createdAt: String(p.createdAt ?? ''),
    updatedAt: String(p.updatedAt ?? ''),
  };
}

/** Deterministic JSON: object keys sorted recursively. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(o[k])).join(',') + '}';
}

/** Hash of everything that defines the program including instruction ids (not timestamps). */
export function programHash(p: Program): string {
  const n = normalizeProgram(p);
  return sha256Hex(stableStringify({ id: n.id, name: n.name, instructions: n.instructions }));
}

/** Hash of execution semantics only: op sequence + args. Ignores ids, names and layout. */
export function semanticHash(p: Program | Instruction[]): string {
  const list = Array.isArray(p) ? p : p.instructions;
  return sha256Hex(stableStringify(list.map((i) => { const n = normalizeInstruction(i); return [n.op, n.args]; })));
}

export function semanticallyEqual(a: Program | Instruction[], b: Program | Instruction[]): boolean {
  return semanticHash(a) === semanticHash(b);
}

/** Hash of the normalized instruction list including ids. Printed in package manifests. */
export function instructionsHash(list: Instruction[]): string {
  return sha256Hex(stableStringify(list.map(normalizeInstruction)));
}
