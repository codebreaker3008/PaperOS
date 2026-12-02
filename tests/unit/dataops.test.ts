import { describe, expect, it } from 'vitest';
import { run, wrap } from '../helpers';

const rows = [
  { name: 'a', cat: 'x', v: 5 },
  { name: 'b', cat: 'y', v: 2 },
  { name: 'c', cat: 'x', v: null },
  { name: 'b', cat: 'y', v: 2 },
];
const ds = { 'd.csv': rows };

describe('data instructions', () => {
  it('MIN, MAX, SUM, AVERAGE skip empty cells', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['MIN', { into: 'lo', from: 't', field: 'v' }], ['MAX', { into: 'hi', from: 't', field: 'v' }], ['SUM', { into: 's', from: 't', field: 'v' }], ['AVERAGE', { into: 'm', from: 't', field: 'v' }]]), { datasets: ds });
    expect(r.variables).toMatchObject({ lo: 2, hi: 5, s: 9, m: 3 });
  });
  it('MIN of an empty set is a structured error', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['FILTER', { into: 'none', from: 't', where: 'false' }], ['MIN', { into: 'lo', from: 'none', field: 'v' }]]), { datasets: ds });
    expect(r.error?.code).toBe('EMPTY_INPUT');
  });
  it('LIMIT keeps the first N rows and rejects negatives', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['LIMIT', { into: 'two', from: 't', count: '2' }], ['COUNT', { into: 'n', from: 'two' }]]), { datasets: ds });
    expect(r.variables.n).toBe(2);
    const bad = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['LIMIT', { into: 'x', from: 't', count: '-1' }]]), { datasets: ds });
    expect(bad.error?.code).toBe('INVALID_ARGUMENT');
  });
  it('GET_FIELD reads list items and record fields', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['GET_FIELD', { into: 'first', from: 't', field: '0' }], ['GET_FIELD', { into: 'nm', from: 'first', field: 'name' }]]), { datasets: ds });
    expect(r.variables.nm).toBe('a');
    const miss = run(wrap([['OBJECT', { name: 'o', fields: 'a: 1' }], ['GET_FIELD', { into: 'z', from: 'o', field: 'b' }]]));
    expect(miss.error?.code).toBe('MISSING_COLUMN');
    const oob = run(wrap([['ARRAY', { name: 'l', items: '1' }], ['GET_FIELD', { into: 'z', from: 'l', field: '3' }]]));
    expect(oob.error?.code).toBe('INDEX_OUT_OF_RANGE');
  });
  it('READ_JSON loads structured data', () => {
    const r = run(wrap([['READ_JSON', { into: 'cfg', source: 'c.json' }], ['GET_FIELD', { into: 'rate', from: 'cfg', field: 'rate' }]]), { datasets: { 'c.json': { rate: 0.2 } } });
    expect(r.variables.rate).toBe(0.2);
  });
  it('GROUP_BY count/sum, SORT desc stable, DEDUPLICATE by key', () => {
    const r = run(
      wrap([
        ['READ_CSV', { into: 't', source: 'd.csv' }],
        ['GROUP_BY', { into: 'g', from: 't', by: 'cat', measure: 'count' }],
        ['GROUP_BY', { into: 's', from: 't', by: 'cat', measure: 'sum', field: 'v', as: 'total' }],
        ['SORT', { into: 'sorted', from: 't', by: 'v', order: 'desc' }],
        ['DEDUPLICATE', { into: 'u', from: 't', by: 'name' }],
      ]),
      { datasets: ds },
    );
    expect(r.variables.g).toEqual([{ cat: 'x', value: 2 }, { cat: 'y', value: 2 }]);
    expect(r.variables.s).toEqual([{ cat: 'x', total: 5 }, { cat: 'y', total: 4 }]);
    expect((r.variables.sorted as Array<{ v: unknown }>).map((x) => x.v)).toEqual([5, 2, 2, null]);
    expect((r.variables.u as unknown[]).length).toBe(3);
  });
  it('TRANSFORM, FILL_MISSING, SELECT_COLUMNS and VALIDATE stop', () => {
    const r = run(
      wrap([
        ['READ_CSV', { into: 't', source: 'd.csv' }],
        ['FILL_MISSING', { into: 'f', from: 't', column: 'v', value: '0' }],
        ['TRANSFORM', { into: 'd', from: 'f', column: 'double', value: 'row.v * 2' }],
        ['SELECT_COLUMNS', { into: 'sel', from: 'd', columns: 'name, double' }],
      ]),
      { datasets: ds },
    );
    expect((r.variables.sel as unknown[])[2]).toEqual({ name: 'c', double: 0 });
    const v = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['VALIDATE', { into: 'ok', from: 't', rule: 'row.v != null', action: 'stop', message: 'v required' }]]), { datasets: ds });
    expect(v.error).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(v.error?.message).toContain('v required');
  });
  it('reports a missing column with the available columns', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'd.csv' }], ['SUM', { into: 's', from: 't', field: 'price' }]]), { datasets: ds });
    expect(r.error?.code).toBe('MISSING_COLUMN');
    expect(r.error?.hint).toContain('name, cat, v');
  });
});
