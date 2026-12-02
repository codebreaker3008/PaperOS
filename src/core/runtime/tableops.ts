import { EvalError } from '../language/errors';
import { isRecord, preview, toText, typeName, valuesEqual } from '../language/values';
import type { Value, ValueRecord } from '../language/types';

/** Pure table/list operations used by the runtime handlers. */

export function asList(v: Value, what: string): Value[] {
  if (Array.isArray(v)) return v;
  throw new EvalError(`${what} needs a table or list, but got ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR');
}

export function asRows(v: Value, what: string): ValueRecord[] {
  const list = asList(v, what);
  list.forEach((r, k) => {
    if (!isRecord(r)) throw new EvalError(`${what} needs rows with columns, but item ${k} is ${typeName(r)}`, 'TYPE_ERROR', 'Use a table read from CSV/JSON, or a list of records.');
  });
  return list as ValueRecord[];
}

export function field(row: ValueRecord, col: string, what: string): Value {
  if (!Object.prototype.hasOwnProperty.call(row, col)) {
    const cols = Object.keys(row).slice(0, 10).join(', ');
    throw new EvalError(`${what}: column “${col}” does not exist`, 'MISSING_COLUMN', cols ? `Columns are: ${cols}` : undefined);
  }
  return row[col];
}

/** Numbers for aggregation. Empty cells (null/"") are skipped; other non-numbers are errors. */
export function numbers(v: Value, col: string | undefined, what: string): number[] {
  const list = asList(v, what);
  const out: number[] = [];
  list.forEach((item, k) => {
    let x: Value = item;
    if (col) {
      if (!isRecord(item)) throw new EvalError(`${what}: item ${k} has no columns`, 'TYPE_ERROR');
      x = field(item, col, what);
    } else if (isRecord(item)) throw new EvalError(`${what}: the rows have columns; set “Field” to the column to use`, 'MISSING_ARG');
    if (x === null || x === '') return;
    if (typeof x !== 'number') throw new EvalError(`${what}: value ${preview(x)} in row ${k + 1}${col ? ` (column “${col}”)` : ''} is not a number`, 'TYPE_ERROR', 'Fix the data, or clean it with VALIDATE or TRANSFORM first.');
    out.push(x);
  });
  return out;
}

export function aggregate(kind: 'sum' | 'average' | 'min' | 'max' | 'count', xs: number[], what: string): number {
  switch (kind) {
    case 'count':
      return xs.length;
    case 'sum':
      return roundFloat(xs.reduce((a, b) => a + b, 0));
    case 'average':
      if (!xs.length) throw new EvalError(`${what}: cannot average an empty set of values`, 'EMPTY_INPUT', 'Check the filter before it, or guard with IF.');
      return roundFloat(xs.reduce((a, b) => a + b, 0) / xs.length);
    case 'min':
      if (!xs.length) throw new EvalError(`${what}: no values to take the minimum of`, 'EMPTY_INPUT');
      return xs.reduce((a, b) => (b < a ? b : a));
    case 'max':
      if (!xs.length) throw new EvalError(`${what}: no values to take the maximum of`, 'EMPTY_INPUT');
      return xs.reduce((a, b) => (b > a ? b : a));
  }
}

/** Removes binary floating point noise such as 0.1 + 0.2 = 0.30000000000000004. */
export function roundFloat(n: number): number {
  return Math.round(n * 1e9) / 1e9;
}

function isEmptyCell(v: Value): boolean {
  return v === null || v === '';
}

function cmpValues(a: Value, b: Value): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return toText(a).localeCompare(toText(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** Stable sort; empty cells always go last, in either order. */
export function sortRows(rows: Value[], col: string, order: 'asc' | 'desc', what: string): Value[] {
  const keyed = rows.map((r, k) => ({ r, k, v: isRecord(r) ? field(r, col, what) : r }));
  keyed.sort((x, y) => {
    const ex = isEmptyCell(x.v), ey = isEmptyCell(y.v);
    if (ex || ey) return ex === ey ? x.k - y.k : ex ? 1 : -1;
    const c = cmpValues(x.v, y.v);
    return (order === 'desc' ? -c : c) || x.k - y.k;
  });
  return keyed.map((x) => x.r);
}

export function groupBy(rows: ValueRecord[], by: string, measure: 'count' | 'sum' | 'average' | 'min' | 'max', fieldName: string | undefined, as: string, what: string): ValueRecord[] {
  const groups = new Map<string, { key: Value; xs: number[]; n: number }>();
  for (const row of rows) {
    const key = field(row, by, what);
    const id = JSON.stringify(key);
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { key, xs: [], n: 0 }));
    g.n++;
    if (measure !== 'count') {
      const x = field(row, fieldName!, what);
      if (x === null || x === '') continue;
      if (typeof x !== 'number') throw new EvalError(`${what}: value ${preview(x)} in column “${fieldName}” is not a number`, 'TYPE_ERROR');
      g.xs.push(x);
    }
  }
  const out: ValueRecord[] = [];
  for (const g of groups.values()) {
    const value = measure === 'count' ? g.n : g.xs.length ? aggregate(measure, g.xs, what) : null;
    out.push({ [by]: g.key, [as]: value });
  }
  return out;
}

export function dedupe(rows: Value[], keys: string[], what: string): Value[] {
  const seen: Value[] = [];
  const seenKeys = new Set<string>();
  const out: Value[] = [];
  for (const r of rows) {
    let k: Value = r;
    if (keys.length) {
      if (!isRecord(r)) throw new EvalError(`${what}: key columns need rows with columns`, 'TYPE_ERROR');
      k = keys.map((c) => normalizeKey(field(r, c, what)));
    }
    const sig = JSON.stringify(k);
    if (seenKeys.has(sig) && seen.some((s) => valuesEqual(s, k))) continue;
    seenKeys.add(sig);
    seen.push(k);
    out.push(r);
  }
  return out;
}

function normalizeKey(v: Value): Value {
  return typeof v === 'string' ? v.trim().toLowerCase() : v;
}

export function selectColumns(rows: ValueRecord[], cols: string[], what: string): ValueRecord[] {
  return rows.map((r) => {
    const o: ValueRecord = {};
    for (const c of cols) o[c] = field(r, c, what);
    return o;
  });
}

export function columnsOf(rows: Value[]): string[] {
  const cols: string[] = [];
  const set = new Set<string>();
  for (const r of rows.slice(0, 500)) {
    if (!isRecord(r)) continue;
    for (const k of Object.keys(r)) if (!set.has(k)) { set.add(k); cols.push(k); }
  }
  return cols;
}

export function toCSV(v: Value): string {
  const list = Array.isArray(v) ? v : [v];
  const rows = list.map((r) => (isRecord(r) ? r : { value: r }));
  const cols = columnsOf(rows);
  const esc = (x: Value) => {
    let s = x === null ? '' : typeof x === 'object' ? JSON.stringify(x) : toText(x);
    // Neutralize spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [cols.map((c) => esc(c)).join(','), ...rows.map((r) => cols.map((c) => esc(r[c] ?? null)).join(','))].join('\r\n') + '\r\n';
}
