import { describe, expect, it } from 'vitest';
import { blockOf, depths, duplicateIds, insertOp, insertionIndex, moveBy, moveTo, removeIds } from '../../src/core/editing/edits';
import { compile } from '../../src/core/compiler/compile';
import { wrap } from '../helpers';

describe('structural edits', () => {
  const p = wrap([['PARAMETER', { name: 'x', value: '1' }], ['IF', { condition: 'x > 0' }], ['DISPLAY', { value: '1' }], ['ELSE'], ['DISPLAY', { value: '2' }], ['END_IF'], ['DISPLAY', { value: '3' }]]);
  const ins = p.instructions;

  it('finds matching delimiters from any delimiter', () => {
    expect(blockOf(ins, 2)).toEqual({ open: 2, middle: 4, close: 6 });
    expect(blockOf(ins, 6)).toEqual({ open: 2, middle: 4, close: 6 });
    expect(blockOf(ins, 4)).toEqual({ open: 2, middle: 4, close: 6 });
    expect(depths(ins)).toEqual([0, 0, 0, 1, 0, 1, 0, 0, 0]);
  });
  it('inserting an opener adds its closer and stays valid', () => {
    const { list } = insertOp(ins, insertionIndex(ins), 'REPEAT', { times: '2' });
    expect(list.map((i) => i.op).slice(-3)).toEqual(['REPEAT', 'END_REPEAT', 'END']);
    expect(compile({ ...p, instructions: list }).ok).toBe(true);
  });
  it('deleting a delimiter unwraps the block', () => {
    const list = removeIds(ins, [ins[6].id]);
    expect(list.map((i) => i.op)).toEqual(['START', 'PARAMETER', 'DISPLAY', 'DISPLAY', 'DISPLAY', 'END']);
    expect(compile({ ...p, instructions: list }).ok).toBe(true);
  });
  it('duplicating an opener duplicates the whole block with new ids', () => {
    const { list } = duplicateIds(ins, [ins[2].id]);
    expect(list.length).toBe(ins.length + 5);
    expect(new Set(list.map((i) => i.id)).size).toBe(list.length);
    expect(compile({ ...p, instructions: list }).ok).toBe(true);
  });
  it('moving an opener moves its block', () => {
    const list = moveTo(ins, ins[2].id, ins.length - 1);
    expect(list.map((i) => i.op)).toEqual(['START', 'PARAMETER', 'DISPLAY', 'IF', 'DISPLAY', 'ELSE', 'DISPLAY', 'END_IF', 'END']);
    const up = moveBy(ins, ins[7].id, -1);
    expect(up[6].id).toBe(ins[7].id);
    expect(up[7].op).toBe('END_IF');
  });
});
