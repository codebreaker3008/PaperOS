import type { Program } from '@/core/language/types';
import type { RunOptions, RunResult } from '@/core/runtime/types';
import type { Diagnostic } from '@/core/language/types';
import type { Detection } from '@/core/optical/reconstruct';
import { compile } from '@/core/compiler/compile';
import { runProgram } from '@/core/runtime/machine';

// ── Runtime worker ─────────────────────────────────────────────

export type WorkerRunResult = { ok: true; result: RunResult; durationMs: number } | { ok: false; diagnostics: Diagnostic[] };

export interface RunHandle {
  promise: Promise<WorkerRunResult>;
  cancel: () => void;
}

let seq = 0;

/** Runs a program in a dedicated worker. `cancel()` terminates the worker immediately. */
export function runInWorker(program: Program, options: RunOptions, timeoutMs = 60_000): RunHandle {
  let worker: Worker | undefined;
  let done = false;
  let cancelFn: () => void = () => {};
  const promise = new Promise<WorkerRunResult>((resolve, reject) => {
    const started = performance.now();
    const cancelled = (reason: string): WorkerRunResult => ({
      ok: true,
      durationMs: performance.now() - started,
      result: { status: 'cancelled', outputs: [], trace: [], traceTruncated: false, steps: 0, instructionsExecuted: 0, variables: {}, storeWrites: {}, now: options.now ?? new Date().toISOString(), error: { code: 'CANCELLED', message: reason } },
    });
    try {
      worker = new Worker(new URL('../workers/runtime.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      // Workers unavailable: run on the main thread with the same engine.
      const t0 = performance.now();
      const c = compile(program);
      resolve(c.ok ? { ok: true, result: runProgram(c, options), durationMs: performance.now() - t0 } : { ok: false, diagnostics: c.diagnostics });
      return;
    }
    const id = ++seq;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      worker?.terminate();
      resolve(cancelled(`Stopped after ${Math.round(timeoutMs / 1000)} s without finishing.`));
    }, timeoutMs);
    worker.onmessage = (e) => {
      if (e.data.id !== id || done) return;
      done = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(e.data as WorkerRunResult);
    };
    worker.onerror = (e) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker?.terminate();
      reject(new Error(e.message || 'The runtime worker failed to start.'));
    };
    cancelFn = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker?.terminate();
      resolve(cancelled('Cancelled by you.'));
    };
    worker.postMessage({ id, program, options });
  });
  return { promise, cancel: () => cancelFn() };
}

// ── Vision worker ──────────────────────────────────────────────

let vision: Worker | undefined;
const pending = new Map<number, (r: { ok: boolean; detections?: Detection[]; ms?: number; error?: string }) => void>();
let vseq = 0;

function visionWorker(): Worker {
  if (!vision) {
    vision = new Worker(new URL('../workers/vision.worker.ts', import.meta.url), { type: 'module' });
    vision.onmessage = (e) => {
      const cb = pending.get(e.data.id);
      if (cb) {
        pending.delete(e.data.id);
        cb(e.data);
      }
    };
    vision.onerror = () => {
      for (const cb of pending.values()) cb({ ok: false, error: 'The code reader failed to load.' });
      pending.clear();
      vision?.terminate();
      vision = undefined;
    };
  }
  return vision;
}

export function detectInWorker(img: ImageData, imageIndex = 0, thorough = true): Promise<{ detections: Detection[]; ms: number }> {
  return new Promise((resolve, reject) => {
    const id = ++vseq;
    pending.set(id, (r) => (r.ok ? resolve({ detections: r.detections ?? [], ms: r.ms ?? 0 }) : reject(new Error(r.error))));
    const data = new Uint8ClampedArray(img.data);
    visionWorker().postMessage({ id, data, width: img.width, height: img.height, imageIndex, thorough }, [data.buffer]);
  });
}

export function visionBusy(): boolean {
  return pending.size > 0;
}
