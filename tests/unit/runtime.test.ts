import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compiler/compile';
import { Machine } from '../../src/core/runtime/machine';
import { run, wrap } from '../helpers';

describe('runtime', () => {
  it('evaluates IF/ELSE branches', () => {
    const p = (x: number) => wrap([['PARAMETER', { name: 'x', value: String(x) }], ['IF', { condition: 'x > 5' }], ['DISPLAY', { value: '"big"' }], ['ELSE'], ['DISPLAY', { value: '"small"' }], ['END_IF']]);
    expect(run(p(9)).outputs).toMatchObject([{ kind: 'display', value: 'big' }]);
    expect(run(p(1)).outputs).toMatchObject([{ kind: 'display', value: 'small' }]);
  });
  it('runs REPEAT with a counter and nested loops', () => {
    const r = run(wrap([
      ['DECLARE', { name: 's', type: 'number', value: '0' }],
      ['REPEAT', { times: '3', counter: 'i' }],
      ['REPEAT', { times: '2', counter: 'j' }],
      ['SET', { name: 's', value: 's + i * j' }],
      ['END_REPEAT'],
      ['END_REPEAT'],
      ['DISPLAY', { value: 's' }],
    ]));
    // sum over i=1..3, j=1..2 of i*j = (1+2+3)*(1+2) = 18
    expect(r.status).toBe('completed');
    expect(r.outputs[0]).toMatchObject({ value: 18 });
  });
  it('iterates FOR_EACH over lists', () => {
    const r = run(wrap([['ARRAY', { name: 'xs', items: '2, 3, 4' }], ['DECLARE', { name: 'p', type: 'number', value: '1' }], ['FOR_EACH', { item: 'x', in: 'xs' }], ['SET', { name: 'p', value: 'p * x' }], ['END_FOR_EACH'], ['DISPLAY', { value: 'p' }]]));
    expect(r.outputs[0]).toMatchObject({ value: 24 });
  });
  it('handles zero-iteration loops and empty lists', () => {
    const r = run(wrap([['ARRAY', { name: 'xs', items: '' + '1' }], ['FILTER', { into: 'none', from: 'xs', where: 'false' }], ['FOR_EACH', { item: 'x', in: 'none' }], ['DISPLAY', { value: 'x' }], ['END_FOR_EACH'], ['REPEAT', { times: '0' }], ['DISPLAY', { value: '1' }], ['END_REPEAT'], ['DISPLAY', { value: '"done"' }]]));
    expect(r.outputs).toHaveLength(1);
  });
  it('calls modules that update globals', () => {
    const r = run(wrap([['DECLARE', { name: 'n', type: 'number', value: '1' }], ['MODULE', { name: 'dbl' }], ['SET', { name: 'n', value: 'n * 2' }], ['END_MODULE'], ['CALL', { name: 'dbl' }], ['CALL', { name: 'dbl' }], ['DISPLAY', { value: 'n' }]]));
    expect(r.outputs[0]).toMatchObject({ value: 4 });
  });
  it('produces a structured division-by-zero error mapped to the card', () => {
    const p = wrap([['PARAMETER', { name: 'd', value: '0' }], ['CALCULATE', { into: 'x', expr: '10 / d' }]]);
    const r = run(p);
    expect(r.status).toBe('failed');
    expect(r.error).toMatchObject({ code: 'DIVISION_BY_ZERO', instructionId: p.instructions[2].id, index: 2 });
  });
  it('stops runaway recursion and step budgets', () => {
    const rec = run(wrap([['MODULE', { name: 'r' }], ['CALL', { name: 'r' }], ['END_MODULE'], ['CALL', { name: 'r' }]]));
    expect(rec.error?.code).toBe('CALL_DEPTH');
    const big = run(wrap([['REPEAT', { times: '1000' }], ['REPEAT', { times: '1000' }], ['CALCULATE', { into: 'x', expr: '1 + 1' }], ['END_REPEAT'], ['END_REPEAT']]), { limits: { maxSteps: 50_000 } });
    expect(big.error?.code).toBe('STEP_LIMIT');
    const loop = run(wrap([['REPEAT', { times: '1000000' }], ['END_REPEAT']]));
    expect(loop.error?.code).toBe('LOOP_LIMIT');
  });
  it('uses provided inputs and validates them', () => {
    const p = wrap([['NUMBER_INPUT', { name: 'h', label: 'H', default: 1, min: 0, max: 10 }], ['DISPLAY', { value: 'h * 2' }]]);
    expect(run(p, { inputs: { h: 4 } }).outputs[0]).toMatchObject({ value: 8 });
    expect(run(p).outputs[0]).toMatchObject({ value: 2 });
    expect(run(p, { inputs: { h: 99 } }).error?.code).toBe('INVALID_INPUT');
  });
  it('requires attached datasets', () => {
    const r = run(wrap([['READ_CSV', { into: 't', source: 'x.csv' }]]));
    expect(r.error?.code).toBe('MISSING_DATASET');
  });
  it('defers storage writes and reads previous values', () => {
    const p = wrap([['LOAD', { into: 'prev', key: 'k', default: '0' }], ['SAVE', { key: 'k', value: 'prev + 1' }], ['DISPLAY', { value: 'prev' }]]);
    const r1 = run(p);
    expect(r1.storeWrites).toEqual({ k: 1 });
    const r2 = run(p, { store: r1.storeWrites });
    expect(r2.outputs[0]).toMatchObject({ value: 1 });
  });
  it('pauses at breakpoints and steps', () => {
    const p = wrap([['CALCULATE', { into: 'a', expr: '1' }], ['CALCULATE', { into: 'b', expr: 'a + 1' }], ['DISPLAY', { value: 'b' }]]);
    const m = new Machine(compile(p), { breakpoints: [p.instructions[2].id] });
    expect(m.run()).toBe('paused');
    expect(m.currentInstruction?.id).toBe(p.instructions[2].id);
    expect(m.variables().map((v) => v.name)).toEqual(['a']);
    m.step();
    expect(m.variables().find((v) => v.name === 'b')?.value).toBe(2);
    expect(m.run()).toBe('completed');
    expect(m.outputs[0]).toMatchObject({ value: 2 });
  });
  it('supports cancellation', () => {
    const m = new Machine(compile(wrap([['REPEAT', { times: '50000' }], ['CALCULATE', { into: 'x', expr: '1' }], ['END_REPEAT']])));
    m.run(100);
    m.cancel();
    expect(m.status).toBe('cancelled');
    expect(m.run()).toBe('cancelled');
  });
  it('records a trace with variable changes and branch details', () => {
    const r = run(wrap([['CALCULATE', { into: 'a', expr: '2' }], ['IF', { condition: 'a > 1' }], ['END_IF']]));
    expect(r.trace.find((e) => e.op === 'CALCULATE')?.changes?.[0]).toMatchObject({ name: 'a', preview: '2' });
    expect(r.trace.find((e) => e.op === 'IF')?.kind).toBe('branch');
  });
  it('is deterministic for the same inputs', () => {
    const p = wrap([['CALCULATE', { into: 'd', expr: 'today()' }], ['DISPLAY', { value: 'd' }]]);
    expect(run(p).outputs).toEqual(run(p).outputs);
  });
  it('neutralizes CSV formula injection in exports', () => {
    const r = run(wrap([['OBJECT', { name: 'r', fields: 'cmd: "=HYPERLINK(1)"' }], ['ARRAY', { name: 't', items: 'r' }], ['EXPORT', { from: 't', format: 'csv', filename: '../evil' }]]));
    const f = r.outputs[0] as { content: string; filename: string };
    expect(f.content).toContain("'=HYPERLINK");
    expect(f.filename).toBe('_evil.csv');
  });
});
