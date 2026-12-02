import Papa from 'papaparse';
import type { Value, ValueRecord } from '../language/types';
import { toValue } from '../language/values';

export type ColumnType = 'number' | 'text' | 'bool' | 'date';

export interface ColumnInfo {
  name: string;
  type: ColumnType;
  /** How many cells are empty. */
  missing: number;
  /** Cells that did not match the column type (left as text). */
  invalid: number;
  sample: string[];
}

export interface Dataset {
  id: string;
  name: string;
  kind: 'csv' | 'json';
  rows: ValueRecord[] | Value;
  columns: ColumnInfo[];
  rowCount: number;
  bytes: number;
  /** True for datasets shipped with PaperOS as demonstrations. */
  sample: boolean;
  createdAt: string;
  warnings: string[];
}

export const MAX_DATASET_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 100_000;

const NUM_RE = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?([eE][-+]?\d+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;

function parseNumber(s: string): number | null {
  const t = s.trim();
  if (t === '' || !NUM_RE.test(t) || t === '.' || t === '+' || t === '-') return null;
  const v = Number(t.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
}

export function inferType(values: string[]): ColumnType {
  const filled = values.filter((v) => v.trim() !== '');
  if (!filled.length) return 'text';
  if (filled.every((v) => parseNumber(v) !== null)) return 'number';
  if (filled.every((v) => /^(true|false|yes|no)$/i.test(v.trim()))) return 'bool';
  if (filled.every((v) => DATE_RE.test(v.trim()))) return 'date';
  return 'text';
}

export function convertCell(raw: string, type: ColumnType): { value: Value; ok: boolean } {
  const s = raw ?? '';
  if (s.trim() === '') return { value: null, ok: true };
  switch (type) {
    case 'number': {
      const v = parseNumber(s);
      return v === null ? { value: s, ok: false } : { value: v, ok: true };
    }
    case 'bool': {
      const t = s.trim().toLowerCase();
      if (t === 'true' || t === 'yes') return { value: true, ok: true };
      if (t === 'false' || t === 'no') return { value: false, ok: true };
      return { value: s, ok: false };
    }
    case 'date':
      return DATE_RE.test(s.trim()) ? { value: s.trim().slice(0, 10), ok: true } : { value: s, ok: false };
    default:
      return { value: s, ok: true };
  }
}

export interface RawTable {
  header: string[];
  rows: string[][];
  warnings: string[];
}

export function parseCSVText(text: string): RawTable {
  if (text.length > MAX_DATASET_BYTES) throw new Error(`The file is larger than ${MAX_DATASET_BYTES / 1024 / 1024} MB.`);
  const clean = text.replace(/^\uFEFF/, '');
  if (clean.trim() === '') throw new Error('The file is empty.');
  const res = Papa.parse<string[]>(clean, { skipEmptyLines: 'greedy' });
  const warnings: string[] = [];
  for (const e of res.errors.slice(0, 5)) warnings.push(`Row ${(e.row ?? 0) + 1}: ${e.message}`);
  const data = res.data;
  if (!data.length) throw new Error('No rows were found.');
  const header = data[0].map((h, k) => (h ?? '').trim() || `column${k + 1}`);
  const dupes = new Map<string, number>();
  const uniqueHeader = header.map((h) => {
    const c = dupes.get(h) ?? 0;
    dupes.set(h, c + 1);
    return c ? `${h}_${c + 1}` : h;
  });
  if (uniqueHeader.some((h, k) => h !== header[k])) warnings.push('Some column names were repeated and have been renamed.');
  const rows = data.slice(1);
  if (rows.length > MAX_ROWS) throw new Error(`The file has ${rows.length.toLocaleString('en-US')} rows; the limit is ${MAX_ROWS.toLocaleString('en-US')}.`);
  let ragged = 0;
  for (const r of rows) if (r.length !== uniqueHeader.length) ragged++;
  if (ragged) warnings.push(`${ragged} row${ragged === 1 ? '' : 's'} had a different number of cells than the header.`);
  return { header: uniqueHeader, rows, warnings };
}

export function buildTable(raw: RawTable, overrides: Record<string, ColumnType> = {}): { rows: ValueRecord[]; columns: ColumnInfo[] } {
  const columns: ColumnInfo[] = raw.header.map((name, k) => {
    const values = raw.rows.map((r) => r[k] ?? '');
    const type = overrides[name] ?? inferType(values);
    return { name, type, missing: values.filter((v) => v.trim() === '').length, invalid: 0, sample: values.filter((v) => v.trim() !== '').slice(0, 3) };
  });
  const rows = raw.rows.map((r) => {
    const o: ValueRecord = {};
    columns.forEach((c, k) => {
      const { value, ok } = convertCell(r[k] ?? '', c.type);
      if (!ok) c.invalid++;
      o[c.name] = value;
    });
    return o;
  });
  return { rows, columns };
}

export function parseJSONText(text: string): { value: Value; columns: ColumnInfo[]; warnings: string[] } {
  if (text.length > MAX_DATASET_BYTES) throw new Error(`The file is larger than ${MAX_DATASET_BYTES / 1024 / 1024} MB.`);
  if (text.trim() === '') throw new Error('The file is empty.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error(`The file is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const warnings: string[] = [];
  // Accept {"rows":[...]} / {"data":[...]} wrappers.
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const o = parsed as Record<string, unknown>;
    const key = ['rows', 'data', 'items', 'records'].find((k) => Array.isArray(o[k]));
    if (key) {
      warnings.push(`Using the “${key}” array inside the file.`);
      parsed = o[key];
    }
  }
  const value = toValue(parsed);
  if (Array.isArray(value) && value.length > MAX_ROWS) throw new Error(`The file has ${value.length} items; the limit is ${MAX_ROWS}.`);
  const columns: ColumnInfo[] = [];
  if (Array.isArray(value)) {
    const names = new Set<string>();
    for (const r of value.slice(0, 1000)) if (r && typeof r === 'object' && !Array.isArray(r)) Object.keys(r).forEach((k) => names.add(k));
    for (const name of names) {
      const vals = value.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? (r as ValueRecord)[name] : undefined));
      const filled = vals.filter((v) => v !== undefined && v !== null && v !== '');
      const type: ColumnType = filled.every((v) => typeof v === 'number') ? 'number' : filled.every((v) => typeof v === 'boolean') ? 'bool' : 'text';
      columns.push({ name, type, missing: vals.length - filled.length, invalid: 0, sample: filled.slice(0, 3).map((v) => JSON.stringify(v)) });
    }
    if (value.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) warnings.push('Some items are not records; table operations will need records.');
  } else warnings.push('The file holds a single value rather than a list of rows.');
  return { value, columns, warnings };
}
