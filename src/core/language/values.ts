import type { Value, ValueRecord } from './types';

export function typeName(v: Value): string {
  if (v === null) return 'empty';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'object') return 'record';
  if (typeof v === 'string') return 'text';
  if (typeof v === 'boolean') return 'true/false';
  return 'number';
}

export function isRecord(v: Value | undefined): v is ValueRecord {
  return v !== null && v !== undefined && typeof v === 'object' && !Array.isArray(v);
}

export function preview(v: Value, max = 60): string {
  let s: string;
  try {
    s = JSON.stringify(v) ?? 'empty';
  } catch {
    s = String(v);
  }
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

export function valuesEqual(a: Value, b: Value): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => valuesEqual(x, b[i]));
  if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && valuesEqual(a[k], b[k]));
  }
  return false;
}

export function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e10) / 1e10);
}

export function toText(v: Value): string {
  if (v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return formatNumber(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return JSON.stringify(v);
}

/** Deep clone of a runtime value (values are JSON-safe by construction). */
export function cloneValue<T extends Value>(v: T): T {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => cloneValue(x)) as T;
  const out: ValueRecord = {};
  for (const k of Object.keys(v)) out[k] = cloneValue((v as ValueRecord)[k]);
  return out as T;
}

/** Converts arbitrary parsed JSON into a Value, rejecting unsafe keys. */
export function toValue(x: unknown, depth = 0): Value {
  if (depth > 32) throw new Error('Data is nested too deeply');
  if (x === null || x === undefined) return null;
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  if (typeof x === 'string' || typeof x === 'boolean') return x;
  if (Array.isArray(x)) return x.map((y) => toValue(y, depth + 1));
  if (typeof x === 'object') {
    const out: ValueRecord = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = toValue(v, depth + 1);
    }
    return out;
  }
  return null;
}
