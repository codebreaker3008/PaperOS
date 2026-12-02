import type { StaticType, Value } from './types';
import type { EvalEnv } from './expr';
import { EvalError } from './errors';
import { isRecord, preview, toText, typeName } from './values';

export interface FunctionSpec {
  min: number;
  max: number;
  returns: StaticType;
  doc: string;
  fn: (args: Value[], env: EvalEnv) => Value;
}

const n = (v: Value, fn: string): number => {
  if (typeof v === 'number') return v;
  throw new EvalError(`${fn}() needs a number but got ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR');
};
const s = (v: Value, fn: string): string => {
  if (typeof v === 'string') return v;
  throw new EvalError(`${fn}() needs text but got ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR', 'Convert with text(x).');
};
const l = (v: Value, fn: string): Value[] => {
  if (Array.isArray(v)) return v;
  throw new EvalError(`${fn}() needs a list but got ${typeName(v)}`, 'TYPE_ERROR');
};
const finite = (x: number): number => {
  if (!Number.isFinite(x)) throw new EvalError('Calculation produced a number that is too large or undefined', 'NUMBER_OVERFLOW');
  return x;
};
const parseDate = (v: Value, fn: string): number => {
  const t = Date.parse(s(v, fn));
  if (Number.isNaN(t)) throw new EvalError(`${fn}() could not read the date ${preview(v)}`, 'TYPE_ERROR', 'Use YYYY-MM-DD.');
  return t;
};

const numbersOf = (args: Value[], fn: string): number[] => {
  const list = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
  return list.map((x) => n(x, fn));
};

/** Whitelisted, pure functions callable from expressions. */
export const FUNCTIONS: Record<string, FunctionSpec> = {
  round: {
    min: 1, max: 2, returns: 'number', doc: 'round(x, digits?) — rounds to a number of decimal places.',
    fn: ([x, d]) => {
      const digits = d === undefined ? 0 : n(d, 'round');
      if (!Number.isInteger(digits) || digits < 0 || digits > 10) throw new EvalError('round() digits must be 0–10', 'INVALID_ARGUMENT');
      const f = 10 ** digits;
      return finite(Math.round(n(x, 'round') * f + Number.EPSILON * Math.sign(n(x, 'round'))) / f);
    },
  },
  floor: { min: 1, max: 1, returns: 'number', doc: 'floor(x) — rounds down.', fn: ([x]) => Math.floor(n(x, 'floor')) },
  ceil: { min: 1, max: 1, returns: 'number', doc: 'ceil(x) — rounds up.', fn: ([x]) => Math.ceil(n(x, 'ceil')) },
  abs: { min: 1, max: 1, returns: 'number', doc: 'abs(x) — absolute value.', fn: ([x]) => Math.abs(n(x, 'abs')) },
  sqrt: {
    min: 1, max: 1, returns: 'number', doc: 'sqrt(x) — square root.',
    fn: ([x]) => {
      const v = n(x, 'sqrt');
      if (v < 0) throw new EvalError('sqrt() of a negative number', 'INVALID_ARGUMENT');
      return Math.sqrt(v);
    },
  },
  pow: { min: 2, max: 2, returns: 'number', doc: 'pow(x, y) — x to the power y.', fn: ([x, y]) => finite(n(x, 'pow') ** n(y, 'pow')) },
  min: {
    min: 1, max: Infinity, returns: 'number', doc: 'min(a, b, …) or min(list) — smallest number.',
    fn: (args) => {
      const xs = numbersOf(args, 'min');
      if (!xs.length) throw new EvalError('min() of an empty list', 'EMPTY_INPUT');
      return Math.min(...xs);
    },
  },
  max: {
    min: 1, max: Infinity, returns: 'number', doc: 'max(a, b, …) or max(list) — largest number.',
    fn: (args) => {
      const xs = numbersOf(args, 'max');
      if (!xs.length) throw new EvalError('max() of an empty list', 'EMPTY_INPUT');
      return Math.max(...xs);
    },
  },
  sum: { min: 1, max: 1, returns: 'number', doc: 'sum(list) — total of a list of numbers.', fn: ([x]) => finite(numbersOf([l(x, 'sum')], 'sum').reduce((a, b) => a + b, 0)) },
  len: {
    min: 1, max: 1, returns: 'number', doc: 'len(x) — length of a text, list or record.',
    fn: ([x]) => {
      if (typeof x === 'string' || Array.isArray(x)) return x.length;
      if (isRecord(x)) return Object.keys(x).length;
      throw new EvalError(`len() needs text, a list or a record, got ${typeName(x)}`, 'TYPE_ERROR');
    },
  },
  upper: { min: 1, max: 1, returns: 'text', doc: 'upper(t) — uppercase text.', fn: ([x]) => s(x, 'upper').toUpperCase() },
  lower: { min: 1, max: 1, returns: 'text', doc: 'lower(t) — lowercase text.', fn: ([x]) => s(x, 'lower').toLowerCase() },
  trim: { min: 1, max: 1, returns: 'text', doc: 'trim(t) — removes surrounding spaces.', fn: ([x]) => s(x, 'trim').trim() },
  concat: { min: 1, max: Infinity, returns: 'text', doc: 'concat(a, b, …) — joins values as text.', fn: (args) => args.map(toText).join('') },
  contains: {
    min: 2, max: 2, returns: 'bool', doc: 'contains(textOrList, x) — true when x occurs in it.',
    fn: ([h, x]) => {
      if (typeof h === 'string') return h.includes(toText(x));
      if (Array.isArray(h)) return h.some((y) => y === x);
      throw new EvalError('contains() needs text or a list', 'TYPE_ERROR');
    },
  },
  startsWith: { min: 2, max: 2, returns: 'bool', doc: 'startsWith(t, prefix).', fn: ([a, b]) => s(a, 'startsWith').startsWith(s(b, 'startsWith')) },
  replace: { min: 3, max: 3, returns: 'text', doc: 'replace(t, find, with) — replaces every occurrence.', fn: ([a, b, c]) => s(a, 'replace').split(s(b, 'replace')).join(s(c, 'replace')) },
  split: { min: 2, max: 2, returns: 'list', doc: 'split(t, separator) — list of parts.', fn: ([a, b]) => s(a, 'split').split(s(b, 'split')) },
  join: { min: 2, max: 2, returns: 'text', doc: 'join(list, separator).', fn: ([a, b]) => l(a, 'join').map(toText).join(s(b, 'join')) },
  number: {
    min: 1, max: 1, returns: 'number', doc: 'number(x) — converts text to a number.',
    fn: ([x]) => {
      if (typeof x === 'number') return x;
      if (typeof x === 'boolean') return x ? 1 : 0;
      if (typeof x === 'string' && x.trim() !== '') {
        const v = Number(x.trim().replace(/,/g, ''));
        if (Number.isFinite(v)) return v;
      }
      throw new EvalError(`Cannot convert ${preview(x)} to a number`, 'TYPE_ERROR');
    },
  },
  text: { min: 1, max: 1, returns: 'text', doc: 'text(x) — converts a value to text.', fn: ([x]) => toText(x) },
  fixed: {
    min: 2, max: 2, returns: 'text', doc: 'fixed(x, digits) — number as text with fixed decimals.',
    fn: ([x, d]) => {
      const digits = n(d, 'fixed');
      if (!Number.isInteger(digits) || digits < 0 || digits > 10) throw new EvalError('fixed() digits must be 0–10', 'INVALID_ARGUMENT');
      return n(x, 'fixed').toFixed(digits);
    },
  },
  if: { min: 3, max: 3, returns: 'any', doc: 'if(condition, a, b) — a when true, otherwise b.', fn: () => null },
  coalesce: { min: 2, max: Infinity, returns: 'any', doc: 'coalesce(a, b, …) — first value that is not empty.', fn: () => null },
  isEmpty: { min: 1, max: 1, returns: 'bool', doc: 'isEmpty(x) — true for empty value, "" or empty list.', fn: ([x]) => x === null || x === '' || (Array.isArray(x) && x.length === 0) },
  keys: { min: 1, max: 1, returns: 'list', doc: 'keys(record) — field names.', fn: ([x]) => { if (!isRecord(x)) throw new EvalError('keys() needs a record', 'TYPE_ERROR'); return Object.keys(x); } },
  today: { min: 0, max: 0, returns: 'text', doc: 'today() — run date as YYYY-MM-DD (fixed for the whole run).', fn: (_a, env) => env.now.slice(0, 10) },
  year: { min: 1, max: 1, returns: 'number', doc: 'year(date) — year of a YYYY-MM-DD date.', fn: ([x]) => new Date(parseDate(x, 'year')).getUTCFullYear() },
  month: { min: 1, max: 1, returns: 'number', doc: 'month(date) — month 1–12.', fn: ([x]) => new Date(parseDate(x, 'month')).getUTCMonth() + 1 },
  daysBetween: { min: 2, max: 2, returns: 'number', doc: 'daysBetween(a, b) — whole days from date a to date b.', fn: ([a, b]) => Math.round((parseDate(b, 'daysBetween') - parseDate(a, 'daysBetween')) / 86_400_000) },
};
