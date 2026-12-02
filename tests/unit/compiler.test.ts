import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compiler/compile';
import { errorsOf, prog, wrap } from '../helpers';

describe('compiler structure', () => {
  it('accepts a minimal program', () => {
    expect(errorsOf(wrap([]))).toEqual([]);
  });
  it('requires START first and END last', () => {
    expect(errorsOf(prog([['DISPLAY', { value: '1' }], ['END']]))).toContain('MISSING_START');
    expect(errorsOf(prog([['DISPLAY', { value: '1' }], ['START'], ['END']]))).toContain('START_NOT_FIRST');
    expect(errorsOf(prog([['START'], ['END'], ['DISPLAY', { value: '1' }]]))).toContain('END_NOT_LAST');
  });
  it('detects unbalanced and mismatched blocks', () => {
    expect(errorsOf(wrap([['IF', { condition: 'true' }]]))).toContain('UNCLOSED_BLOCK');
    expect(errorsOf(wrap([['END_IF']]))).toContain('UNMATCHED_CLOSE');
    expect(errorsOf(wrap([['IF', { condition: 'true' }], ['REPEAT', { times: '2' }], ['END_IF'], ['END_REPEAT']]))).toContain('MISMATCHED_CLOSE');
    expect(errorsOf(wrap([['ELSE']]))).toContain('ELSE_WITHOUT_IF');
    expect(errorsOf(wrap([['IF', { condition: 'true' }], ['ELSE'], ['ELSE'], ['END_IF']]))).toContain('DUPLICATE_ELSE');
  });
  it('reports undefined variables with suggestions and the offending card', () => {
    const p = wrap([['DECLARE', { name: 'total', type: 'number', value: '1' }], ['DISPLAY', { value: 'totl + 1' }]]);
    const c = compile(p);
    const d = c.diagnostics.find((x) => x.code === 'UNDEFINED_VARIABLE')!;
    expect(d.instructionId).toBe(p.instructions[2].id);
    expect(d.index).toBe(2);
    expect(d.hint).toContain('total');
  });
  it('scopes block-local variables', () => {
    expect(errorsOf(wrap([['IF', { condition: 'true' }], ['CALCULATE', { into: 'x', expr: '1' }], ['END_IF'], ['DISPLAY', { value: 'x' }]]))).toContain('UNDEFINED_VARIABLE');
    expect(errorsOf(wrap([['REPEAT', { times: '3', counter: 'k' }], ['DISPLAY', { value: 'k' }], ['END_REPEAT']]))).toEqual([]);
  });
  it('enforces placement rules', () => {
    expect(errorsOf(wrap([['IF', { condition: 'true' }], ['INPUT', { name: 'a', type: 'number' }], ['END_IF']]))).toContain('NOT_TOP_LEVEL');
    expect(errorsOf(wrap([['IF', { condition: 'true' }], ['MODULE', { name: 'm' }], ['END_MODULE'], ['END_IF']]))).toContain('NESTED_MODULE');
    expect(errorsOf(prog([['START'], ['START'], ['END']]))).toContain('DUPLICATE_UNIQUE');
  });
  it('validates arguments against the registry', () => {
    expect(errorsOf(wrap([['DISPLAY', {}]]))).toContain('MISSING_ARG');
    expect(errorsOf(wrap([['SORT', { into: 'x', from: 'y', by: 'a', order: 'sideways' }]]))).toContain('INVALID_ENUM');
    expect(errorsOf(wrap([['DECLARE', { name: '1bad', type: 'number' }]]))).toContain('INVALID_NAME');
    expect(errorsOf(wrap([['DISPLAY', { value: '1 +' }]]))).toContain('EXPR_SYNTAX');
    expect(errorsOf(wrap([['DISPLAY', { value: 'fetch("x")' }]]))).toContain('UNKNOWN_FUNCTION');
    expect(errorsOf(wrap([['DISPLAY', { value: '1', bogus: 'x' }]]))).toContain('UNKNOWN_ARG');
    expect(errorsOf(wrap([['FROBNICATE']]))).toContain('UNKNOWN_OP');
  });
  it('checks static types where known', () => {
    expect(errorsOf(wrap([['IF', { condition: '1 + 1' }], ['END_IF']]))).toContain('TYPE_MISMATCH');
    expect(errorsOf(wrap([['DECLARE', { name: 'n', type: 'number', value: '"x"' }]]))).toContain('TYPE_MISMATCH');
    expect(errorsOf(wrap([['DECLARE', { name: 'n', type: 'number' }], ['FILTER', { into: 'f', from: 'n', where: 'true' }]]))).toContain('TYPE_MISMATCH');
  });
  it('detects duplicate ids and declarations', () => {
    const p = wrap([['DISPLAY', { value: '1' }], ['DISPLAY', { value: '2' }]]);
    p.instructions[2].id = p.instructions[1].id;
    expect(errorsOf(p)).toContain('DUPLICATE_ID');
    expect(errorsOf(wrap([['DECLARE', { name: 'a', type: 'number' }], ['DECLARE', { name: 'a', type: 'number' }]]))).toContain('DUPLICATE_DECLARATION');
  });
  it('checks modules and calls', () => {
    expect(errorsOf(wrap([['CALL', { name: 'nope' }]]))).toContain('UNKNOWN_MODULE');
    const ok = compile(wrap([['MODULE', { name: 'm' }], ['DISPLAY', { value: '1' }], ['END_MODULE'], ['CALL', { name: 'm' }]]));
    expect(ok.ok).toBe(true);
    expect(ok.manifest.modules).toEqual(['m']);
  });
  it('builds a manifest of inputs, datasets and capabilities', () => {
    const c = compile(
      wrap([
        ['FORM', { title: 'App' }],
        ['NUMBER_INPUT', { name: 'h', label: 'Hours', default: 2, min: 0 }],
        ['READ_CSV', { into: 't', source: 'data.csv' }],
        ['EXPORT', { from: 't', format: 'csv', filename: 'o.csv' }],
        ['BUTTON', { label: 'Go' }],
      ]),
    );
    expect(c.ok).toBe(true);
    expect(c.manifest.inputs[0]).toMatchObject({ name: 'h', type: 'number', default: 2, min: 0 });
    expect(c.manifest.datasets[0]).toMatchObject({ variable: 't', source: 'data.csv', kind: 'csv' });
    expect(c.manifest.capabilities).toEqual(['export']);
    expect(c.manifest.app).toMatchObject({ title: 'App', button: 'Go' });
  });
  it('never throws on malformed input', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bad: any = { instructions: [{ id: 'x', op: 'IF', args: { condition: 42 } }, null] };
    expect(() => compile(bad)).not.toThrow();
    expect(compile(bad).ok).toBe(false);
  });
});
