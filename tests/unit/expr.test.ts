import { describe, expect, it } from 'vitest';
import { evaluate, freeVariables, parseExpr, parseTemplate, renderTemplate, type EvalEnv } from '../../src/core/language/expr';
import type { Value } from '../../src/core/language/types';

function env(vars: Record<string, Value> = {}): EvalEnv {
  let steps = 0;
  return {
    lookup: (n) => (Object.prototype.hasOwnProperty.call(vars, n) ? vars[n] : undefined),
    tick: (k = 1) => {
      steps += k;
      if (steps > 10_000) throw new Error('budget');
    },
    now: '2026-12-02T10:00:00Z',
    maxText: 10_000,
    maxList: 10_000,
  };
}
const ev = (src: string, vars?: Record<string, Value>) => evaluate(parseExpr(src), env(vars));

describe('expression parser and evaluator', () => {
  it('respects arithmetic precedence', () => {
    expect(ev('1 + 2 * 3')).toBe(7);
    expect(ev('(1 + 2) * 3')).toBe(9);
    expect(ev('-2 * -3')).toBe(6);
    expect(ev('10 % 4')).toBe(2);
  });
  it('compares and combines booleans with short-circuit', () => {
    expect(ev('1 < 2 and 2 < 3')).toBe(true);
    expect(ev('not (1 > 2) or x', { x: true })).toBe(true);
    // right side would fail (null >= 0) but is never evaluated
    expect(ev('a != null and a >= 0', { a: null })).toBe(false);
  });
  it('joins text with +', () => {
    expect(ev('"a" + 1')).toBe('a1');
    expect(ev("'it''s'".replace("''", "\\'"))).toBe("it's");
  });
  it('reads members and indexes', () => {
    expect(ev('row.amount * 2', { row: { amount: 21 } })).toBe(42);
    expect(ev('row["Unit Price"]', { row: { 'Unit Price': 3 } })).toBe(3);
    expect(ev('xs[1]', { xs: [5, 6] })).toBe(6);
  });
  it('builds list and record literals', () => {
    expect(ev('[1, 2, 3]')).toEqual([1, 2, 3]);
    expect(ev('{ a: 1, "b c": "x" }')).toEqual({ a: 1, 'b c': 'x' });
  });
  it('calls whitelisted functions only', () => {
    expect(ev('round(2.345, 2)')).toBe(2.35);
    expect(ev('upper("ab")')).toBe('AB');
    expect(ev('if(x > 1, "big", "small")', { x: 2 })).toBe('big');
    expect(ev('today()')).toBe('2026-12-02');
    expect(() => parseExpr('alert(1)')).toThrow(/Unknown function/);
    expect(() => parseExpr('eval("1")')).toThrow(/Unknown function/);
  });
  it('rejects prototype access at parse time', () => {
    expect(() => parseExpr('x.__proto__')).toThrow(/not allowed/);
    expect(() => parseExpr('x["constructor"]')).toThrow(/not allowed/);
    expect(() => parseExpr('constructor')).toThrow(/not allowed/);
  });
  it('rejects dynamic prototype access at runtime', () => {
    expect(() => ev('x[k]', { x: {}, k: '__proto__' })).toThrow(/not allowed/);
  });
  it('raises structured errors', () => {
    expect(() => ev('1 / 0')).toThrow(/Division by zero/);
    expect(() => ev('"a" * 2')).toThrow(/needs numbers/);
    expect(() => ev('y')).toThrow(/not defined/);
    expect(() => ev('xs[5]', { xs: [1] })).toThrow(/outside the list/);
  });
  it('reports syntax error positions', () => {
    try {
      parseExpr('1 + * 2');
      expect.fail('should throw');
    } catch (e) {
      expect((e as { pos: number }).pos).toBe(4);
    }
    expect(() => parseExpr('"open')).toThrow(/closing quote/);
    expect(() => parseExpr('')).toThrow(/empty/);
  });
  it('lists free variables', () => {
    expect(freeVariables(parseExpr('a + round(b.c, d)')).map((v) => v.name)).toEqual(['a', 'b', 'd']);
  });
  it('renders templates', () => {
    const t = parseTemplate('Total {a + 1} of {b}; braces {{ok}}');
    expect(renderTemplate(t, env({ a: 1, b: 'x' }))).toBe('Total 2 of x; braces {ok}');
    expect(() => parseTemplate('oops {a')).toThrow(/not closed/);
  });
  it('limits nesting depth', () => {
    expect(() => parseExpr('('.repeat(60) + '1' + ')'.repeat(60))).toThrow(/nested too deeply/);
  });
});
