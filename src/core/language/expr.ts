import type { StaticType, Value, ValueRecord } from './types';
import { FUNCTIONS } from './functions';
import { ExprError, EvalError } from './errors';
import { isRecord, preview, toText, typeName, valuesEqual } from './values';

export { isRecord, preview, toText, typeName, valuesEqual };

/**
 * Constrained expression language for PaperCode.
 * Grammar (lowest → highest precedence):
 *   or      := and ( ("or" | "||") and )*
 *   and     := eq ( ("and" | "&&") eq )*
 *   eq      := cmp ( ("==" | "!=") cmp )*
 *   cmp     := add ( ("<" | "<=" | ">" | ">=") add )*
 *   add     := mul ( ("+" | "-") mul )*
 *   mul     := unary ( ("*" | "/" | "%") unary )*
 *   unary   := ("-" | "!" | "not") unary | postfix
 *   postfix := primary ( "." ident | "[" or "]" )*
 *   primary := number | string | true | false | null | ident | call | list | record | "(" or ")"
 * Calls are only allowed to names in FUNCTIONS. No host code is ever executed.
 */

export type Expr =
  | { t: 'num'; v: number; pos: number }
  | { t: 'str'; v: string; pos: number }
  | { t: 'bool'; v: boolean; pos: number }
  | { t: 'null'; pos: number }
  | { t: 'var'; name: string; pos: number }
  | { t: 'list'; items: Expr[]; pos: number }
  | { t: 'rec'; entries: Array<[string, Expr]>; pos: number }
  | { t: 'member'; obj: Expr; prop: string; pos: number }
  | { t: 'index'; obj: Expr; index: Expr; pos: number }
  | { t: 'call'; fn: string; args: Expr[]; pos: number }
  | { t: 'unary'; op: '-' | '!'; arg: Expr; pos: number }
  | { t: 'bin'; op: BinOp; left: Expr; right: Expr; pos: number };

type BinOp = '+' | '-' | '*' | '/' | '%' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or';

export { ExprError, EvalError };

export const FORBIDDEN_MEMBERS = new Set(['__proto__', 'constructor', 'prototype', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
export const MAX_EXPR_LENGTH = 600;
const MAX_DEPTH = 40;

interface Token {
  k: 'num' | 'str' | 'id' | 'op' | 'eof';
  v: string;
  pos: number;
}

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const ops = ['<=', '>=', '==', '!=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!', '(', ')', '[', ']', '{', '}', ',', '.', ':'];
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!m) throw new ExprError('Invalid number', i);
      out.push({ k: 'num', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    if (c === '"' || c === "'") {
      const start = i;
      let s = '';
      i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') {
          const n = src[i + 1];
          if (n === undefined) break;
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
          i += 2;
        } else s += src[i++];
      }
      if (src[i] !== c) throw new ExprError('Text is missing its closing quote', start);
      i++;
      out.push({ k: 'str', v: s, pos: start });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ k: 'id', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    const op = ops.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError(`Unexpected character “${c}”`, i);
    out.push({ k: 'op', v: op, pos: i });
    i += op.length;
  }
  out.push({ k: 'eof', v: '', pos: src.length });
  return out;
}

export function parseExpr(src: string): Expr {
  if (typeof src !== 'string') throw new ExprError('Expression must be text', 0);
  if (src.length > MAX_EXPR_LENGTH) throw new ExprError(`Expression is longer than ${MAX_EXPR_LENGTH} characters`, 0, 'EXPR_TOO_LONG');
  if (src.trim() === '') throw new ExprError('Expression is empty', 0, 'EXPR_EMPTY');
  const toks = tokenize(src);
  let p = 0;
  let depth = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const isOp = (v: string) => peek().k === 'op' && peek().v === v;
  const isWord = (v: string) => peek().k === 'id' && peek().v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`Expected “${v}”`, peek().pos);
    return next();
  };
  const enter = () => {
    if (++depth > MAX_DEPTH) throw new ExprError('Expression is nested too deeply', peek().pos, 'EXPR_TOO_DEEP');
  };

  function or(): Expr {
    enter();
    let left = and();
    while (isOp('||') || isWord('or')) {
      const t = next();
      left = { t: 'bin', op: 'or', left, right: and(), pos: t.pos };
    }
    depth--;
    return left;
  }
  function and(): Expr {
    let left = eq();
    while (isOp('&&') || isWord('and')) {
      const t = next();
      left = { t: 'bin', op: 'and', left, right: eq(), pos: t.pos };
    }
    return left;
  }
  function eq(): Expr {
    let left = cmp();
    while (isOp('==') || isOp('!=')) {
      const t = next();
      left = { t: 'bin', op: t.v as BinOp, left, right: cmp(), pos: t.pos };
    }
    return left;
  }
  function cmp(): Expr {
    let left = add();
    while (isOp('<') || isOp('<=') || isOp('>') || isOp('>=')) {
      const t = next();
      left = { t: 'bin', op: t.v as BinOp, left, right: add(), pos: t.pos };
    }
    return left;
  }
  function add(): Expr {
    let left = mul();
    while (isOp('+') || isOp('-')) {
      const t = next();
      left = { t: 'bin', op: t.v as BinOp, left, right: mul(), pos: t.pos };
    }
    return left;
  }
  function mul(): Expr {
    let left = unary();
    while (isOp('*') || isOp('/') || isOp('%')) {
      const t = next();
      left = { t: 'bin', op: t.v as BinOp, left, right: unary(), pos: t.pos };
    }
    return left;
  }
  function unary(): Expr {
    if (isOp('-')) {
      const t = next();
      enter();
      const arg = unary();
      depth--;
      return { t: 'unary', op: '-', arg, pos: t.pos };
    }
    if (isOp('!') || isWord('not')) {
      const t = next();
      enter();
      const arg = unary();
      depth--;
      return { t: 'unary', op: '!', arg, pos: t.pos };
    }
    return postfix();
  }
  function postfix(): Expr {
    let e = primary();
    for (;;) {
      if (isOp('.')) {
        const dot = next();
        const id = next();
        if (id.k !== 'id') throw new ExprError('Expected a field name after “.”', dot.pos);
        if (FORBIDDEN_MEMBERS.has(id.v)) throw new ExprError(`Field “${id.v}” is not allowed`, id.pos, 'EXPR_FORBIDDEN');
        e = { t: 'member', obj: e, prop: id.v, pos: id.pos };
      } else if (isOp('[')) {
        const b = next();
        const index = or();
        expect(']');
        if (index.t === 'str' && FORBIDDEN_MEMBERS.has(index.v)) throw new ExprError(`Field “${index.v}” is not allowed`, b.pos, 'EXPR_FORBIDDEN');
        e = { t: 'index', obj: e, index, pos: b.pos };
      } else return e;
    }
  }
  function primary(): Expr {
    const t = next();
    switch (t.k) {
      case 'num': {
        const v = Number(t.v);
        if (!Number.isFinite(v)) throw new ExprError('Number is out of range', t.pos);
        return { t: 'num', v, pos: t.pos };
      }
      case 'str':
        return { t: 'str', v: t.v, pos: t.pos };
      case 'id': {
        if (t.v === 'true' || t.v === 'false') return { t: 'bool', v: t.v === 'true', pos: t.pos };
        if (t.v === 'null') return { t: 'null', pos: t.pos };
        if (t.v === 'and' || t.v === 'or' || t.v === 'not') throw new ExprError(`“${t.v}” needs a value on each side`, t.pos);
        if (isOp('(')) {
          next();
          if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, t.v))
            throw new ExprError(`Unknown function “${t.v}”`, t.pos, 'EXPR_UNKNOWN_FUNCTION');
          const args: Expr[] = [];
          if (!isOp(')')) {
            do args.push(or());
            while (isOp(',') && next());
          }
          expect(')');
          const f = FUNCTIONS[t.v];
          if (args.length < f.min || args.length > f.max)
            throw new ExprError(
              `${t.v}() takes ${f.min === f.max ? f.min : `${f.min}–${f.max === Infinity ? 'many' : f.max}`} argument${f.max === 1 ? '' : 's'}, got ${args.length}`,
              t.pos,
              'EXPR_ARITY',
            );
          return { t: 'call', fn: t.v, args, pos: t.pos };
        }
        if (FORBIDDEN_MEMBERS.has(t.v)) throw new ExprError(`Name “${t.v}” is not allowed`, t.pos, 'EXPR_FORBIDDEN');
        return { t: 'var', name: t.v, pos: t.pos };
      }
      case 'op': {
        if (t.v === '(') {
          const e = or();
          expect(')');
          return e;
        }
        if (t.v === '[') {
          const items: Expr[] = [];
          if (!isOp(']')) {
            do items.push(or());
            while (isOp(',') && next());
          }
          expect(']');
          return { t: 'list', items, pos: t.pos };
        }
        if (t.v === '{') {
          const entries: Array<[string, Expr]> = [];
          if (!isOp('}')) {
            do {
              const k = next();
              if (k.k !== 'id' && k.k !== 'str') throw new ExprError('Expected a field name', k.pos);
              if (FORBIDDEN_MEMBERS.has(k.v)) throw new ExprError(`Field “${k.v}” is not allowed`, k.pos, 'EXPR_FORBIDDEN');
              expect(':');
              entries.push([k.v, or()]);
            } while (isOp(',') && next());
          }
          expect('}');
          return { t: 'rec', entries, pos: t.pos };
        }
        throw new ExprError(`Unexpected “${t.v}”`, t.pos);
      }
      case 'eof':
        throw new ExprError('Expression ends too early', t.pos);
    }
  }

  const e = or();
  if (peek().k !== 'eof') throw new ExprError(`Unexpected “${peek().v}”`, peek().pos);
  return e;
}

/** Variable names an expression reads (excluding function names). */
export function freeVariables(e: Expr, out: Array<{ name: string; pos: number }> = []): Array<{ name: string; pos: number }> {
  switch (e.t) {
    case 'var':
      out.push({ name: e.name, pos: e.pos });
      break;
    case 'list':
      e.items.forEach((x) => freeVariables(x, out));
      break;
    case 'rec':
      e.entries.forEach(([, x]) => freeVariables(x, out));
      break;
    case 'member':
      freeVariables(e.obj, out);
      break;
    case 'index':
      freeVariables(e.obj, out);
      freeVariables(e.index, out);
      break;
    case 'call':
      e.args.forEach((x) => freeVariables(x, out));
      break;
    case 'unary':
      freeVariables(e.arg, out);
      break;
    case 'bin':
      freeVariables(e.left, out);
      freeVariables(e.right, out);
      break;
  }
  return out;
}

/** Best-effort static type of an expression. */
export function guessType(e: Expr, typeOf: (name: string) => StaticType | undefined): StaticType {
  switch (e.t) {
    case 'num':
      return 'number';
    case 'str':
      return 'text';
    case 'bool':
      return 'bool';
    case 'null':
      return 'null';
    case 'var':
      return typeOf(e.name) ?? 'any';
    case 'list':
      return 'list';
    case 'rec':
      return 'record';
    case 'call':
      return FUNCTIONS[e.fn].returns;
    case 'unary':
      return e.op === '-' ? 'number' : 'bool';
    case 'bin': {
      if (['==', '!=', '<', '<=', '>', '>=', 'and', 'or'].includes(e.op)) return 'bool';
      const l = guessType(e.left, typeOf);
      const r = guessType(e.right, typeOf);
      if (e.op === '+' && (l === 'text' || r === 'text')) return 'text';
      if (l === 'number' && r === 'number') return 'number';
      return e.op === '+' ? 'any' : 'number';
    }
    default:
      return 'any';
  }
}

// ── Evaluation ─────────────────────────────────────────────────

export interface EvalEnv {
  lookup(name: string): Value | undefined;
  /** Shared step counter; throws when exhausted. */
  tick(n?: number): void;
  now: string;
  maxText: number;
  maxList: number;
}

export function truthy(v: Value): boolean {
  if (typeof v === 'boolean') return v;
  throw new EvalError(`Expected true/false but got ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR', 'Use a comparison such as x > 0.');
}

function num(v: Value, op: string): number {
  if (typeof v === 'number') return v;
  throw new EvalError(`“${op}” needs numbers but got ${typeName(v)} (${preview(v)})`, 'TYPE_ERROR', 'Convert with number(x) or check the column type.');
}

function checkNumber(n: number): number {
  if (!Number.isFinite(n)) throw new EvalError('Calculation produced a number that is too large or undefined', 'NUMBER_OVERFLOW');
  return n;
}

function compare(a: Value, b: Value, op: string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  throw new EvalError(`Cannot compare ${typeName(a)} with ${typeName(b)} using “${op}”`, 'TYPE_ERROR', 'Both sides must be numbers or both text.');
}

export function getMember(obj: Value, key: string | number): Value {
  if (typeof key === 'string' && FORBIDDEN_MEMBERS.has(key)) throw new EvalError(`Field “${key}” is not allowed`, 'FORBIDDEN');
  if (Array.isArray(obj)) {
    if (typeof key !== 'number' || !Number.isInteger(key)) throw new EvalError(`Lists are indexed with whole numbers, got ${preview(key)}`, 'TYPE_ERROR');
    if (key < 0 || key >= obj.length) throw new EvalError(`Index ${key} is outside the list (size ${obj.length})`, 'INDEX_OUT_OF_RANGE', 'Indexes start at 0.');
    return obj[key];
  }
  if (isRecord(obj)) {
    const k = String(key);
    if (!Object.prototype.hasOwnProperty.call(obj, k)) {
      const fields = Object.keys(obj).slice(0, 8).join(', ');
      throw new EvalError(`Field “${k}” does not exist`, 'MISSING_FIELD', fields ? `Available fields: ${fields}` : undefined);
    }
    return obj[k];
  }
  if (typeof obj === 'string' && typeof key === 'number') {
    if (key < 0 || key >= obj.length) throw new EvalError(`Index ${key} is outside the text (length ${obj.length})`, 'INDEX_OUT_OF_RANGE');
    return obj[key];
  }
  throw new EvalError(`Cannot read “${key}” from ${typeName(obj)}`, 'TYPE_ERROR');
}

export function evaluate(e: Expr, env: EvalEnv): Value {
  env.tick();
  switch (e.t) {
    case 'num':
      return e.v;
    case 'str':
      return e.v;
    case 'bool':
      return e.v;
    case 'null':
      return null;
    case 'var': {
      const v = env.lookup(e.name);
      if (v === undefined) throw new EvalError(`Variable “${e.name}” is not defined`, 'UNDEFINED_VARIABLE');
      return v;
    }
    case 'list': {
      if (e.items.length > env.maxList) throw new EvalError('List literal is too large', 'LIMIT_LIST');
      return e.items.map((x) => evaluate(x, env));
    }
    case 'rec': {
      const out: ValueRecord = {};
      for (const [k, x] of e.entries) out[k] = evaluate(x, env);
      return out;
    }
    case 'member':
      return getMember(evaluate(e.obj, env), e.prop);
    case 'index': {
      const obj = evaluate(e.obj, env);
      const idx = evaluate(e.index, env);
      if (typeof idx !== 'number' && typeof idx !== 'string') throw new EvalError('Index must be a number or text', 'TYPE_ERROR');
      return getMember(obj, idx);
    }
    case 'call': {
      const f = FUNCTIONS[e.fn];
      if (e.fn === 'if') {
        // Lazy: only evaluate the chosen branch.
        return truthy(evaluate(e.args[0], env)) ? evaluate(e.args[1], env) : evaluate(e.args[2], env);
      }
      if (e.fn === 'coalesce') {
        let last: Value = null;
        for (const a of e.args) {
          const v = evaluate(a, env);
          if (v !== null && v !== '') return v;
          last = v;
        }
        return last;
      }
      const args = e.args.map((x) => evaluate(x, env));
      const r = f.fn(args, env);
      if (typeof r === 'string' && r.length > env.maxText) throw new EvalError('Text result is too long', 'LIMIT_TEXT');
      if (Array.isArray(r) && r.length > env.maxList) throw new EvalError('List result is too long', 'LIMIT_LIST');
      return r;
    }
    case 'unary': {
      const v = evaluate(e.arg, env);
      return e.op === '-' ? -num(v, '-') : !truthy(v);
    }
    case 'bin': {
      if (e.op === 'and') return truthy(evaluate(e.left, env)) ? truthy(evaluate(e.right, env)) : false;
      if (e.op === 'or') return truthy(evaluate(e.left, env)) ? true : truthy(evaluate(e.right, env));
      const a = evaluate(e.left, env);
      const b = evaluate(e.right, env);
      switch (e.op) {
        case '+': {
          if (typeof a === 'number' && typeof b === 'number') return checkNumber(a + b);
          if (typeof a === 'string' || typeof b === 'string') {
            const s = toText(a) + toText(b);
            if (s.length > env.maxText) throw new EvalError('Text result is too long', 'LIMIT_TEXT');
            return s;
          }
          throw new EvalError(`Cannot add ${typeName(a)} and ${typeName(b)}`, 'TYPE_ERROR', 'Use numbers, or text to join.');
        }
        case '-':
          return checkNumber(num(a, '-') - num(b, '-'));
        case '*':
          return checkNumber(num(a, '*') * num(b, '*'));
        case '/': {
          const d = num(b, '/');
          if (d === 0) throw new EvalError('Division by zero', 'DIVISION_BY_ZERO', 'Guard the division with an IF, e.g. IF count > 0.');
          return checkNumber(num(a, '/') / d);
        }
        case '%': {
          const d = num(b, '%');
          if (d === 0) throw new EvalError('Division by zero in “%”', 'DIVISION_BY_ZERO');
          return checkNumber(num(a, '%') % d);
        }
        case '==':
          return valuesEqual(a, b);
        case '!=':
          return !valuesEqual(a, b);
        case '<':
          return compare(a, b, '<') < 0;
        case '<=':
          return compare(a, b, '<=') <= 0;
        case '>':
          return compare(a, b, '>') > 0;
        case '>=':
          return compare(a, b, '>=') >= 0;
      }
    }
  }
  throw new EvalError('Unsupported expression', 'INTERNAL');
}

// ── Templates: "Total is {total}" ──────────────────────────────

export type TemplatePart = { text: string } | { expr: Expr; src: string; offset: number };

export function parseTemplate(src: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let i = 0;
  let buf = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '{' && src[i + 1] === '{') {
      buf += '{';
      i += 2;
      continue;
    }
    if (c === '}' && src[i + 1] === '}') {
      buf += '}';
      i += 2;
      continue;
    }
    if (c === '{') {
      let depth = 1;
      let j = i + 1;
      let quote: string | null = null;
      while (j < src.length && depth > 0) {
        const d = src[j];
        if (quote) {
          if (d === '\\') j++;
          else if (d === quote) quote = null;
        } else if (d === '"' || d === "'") quote = d;
        else if (d === '{') depth++;
        else if (d === '}') depth--;
        j++;
      }
      if (depth !== 0) throw new ExprError('A “{” placeholder is not closed', i);
      if (buf) parts.push({ text: buf });
      buf = '';
      const inner = src.slice(i + 1, j - 1);
      try {
        parts.push({ expr: parseExpr(inner), src: inner, offset: i + 1 });
      } catch (err) {
        if (err instanceof ExprError) throw new ExprError(err.message, err.pos + i + 1, err.code);
        throw err;
      }
      i = j;
      continue;
    }
    if (c === '}') throw new ExprError('Unexpected “}” (use }} for a literal brace)', i);
    buf += c;
    i++;
  }
  if (buf) parts.push({ text: buf });
  return parts;
}

export function renderTemplate(parts: TemplatePart[], env: EvalEnv): string {
  let out = '';
  for (const p of parts) {
    out += 'text' in p ? p.text : toText(evaluate(p.expr, env));
    if (out.length > env.maxText) throw new EvalError('Text result is too long', 'LIMIT_TEXT');
  }
  return out;
}
