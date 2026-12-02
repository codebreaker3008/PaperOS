import { compile } from '../src/core/compiler/compile';
import { runProgram } from '../src/core/runtime/machine';
import { newProgram, type ArgValue, type Instruction, type Program } from '../src/core/language/types';
import type { RunOptions } from '../src/core/runtime/types';
import { buildTable, parseCSVText } from '../src/core/data/datasets';
import { SAMPLE_DATASETS } from '../src/core/library/samples';

let counter = 0;
export function prog(rows: Array<[string, Record<string, ArgValue>?]>): Program {
  const ins: Instruction[] = rows.map(([op, args]) => ({ id: `t${++counter}`, op, args: args ?? {} }));
  return newProgram('test', ins);
}

export function wrap(rows: Array<[string, Record<string, ArgValue>?]>): Program {
  return prog([['START'], ...rows, ['END']]);
}

export function run(p: Program, opts: RunOptions = {}) {
  const c = compile(p);
  if (!c.ok) throw new Error('compile failed: ' + c.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
  return runProgram(c, { now: '2026-12-02T00:00:00.000Z', ...opts });
}

export function errorsOf(p: Program): string[] {
  return compile(p).diagnostics.filter((d) => d.severity === 'error').map((d) => d.code);
}

export function sampleTable(source: string) {
  const s = SAMPLE_DATASETS.find((d) => d.source === source)!;
  return buildTable(parseCSVText(s.csv)).rows;
}

export function sampleDatasets() {
  return Object.fromEntries(SAMPLE_DATASETS.map((d) => [d.source, sampleTable(d.source)]));
}
