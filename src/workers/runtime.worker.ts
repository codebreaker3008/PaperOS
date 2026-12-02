/// <reference lib="webworker" />
import { compile } from '@/core/compiler/compile';
import { runProgram } from '@/core/runtime/machine';
import type { Program } from '@/core/language/types';
import type { RunOptions } from '@/core/runtime/types';

/** Executes programs off the main thread so long runs never freeze the UI. */
self.onmessage = (e: MessageEvent<{ id: number; program: Program; options: RunOptions }>) => {
  const { id, program, options } = e.data;
  const t0 = performance.now();
  const c = compile(program);
  if (!c.ok) {
    (self as unknown as Worker).postMessage({ id, ok: false, diagnostics: c.diagnostics });
    return;
  }
  const result = runProgram(c, options);
  (self as unknown as Worker).postMessage({ id, ok: true, result, durationMs: performance.now() - t0 });
};
