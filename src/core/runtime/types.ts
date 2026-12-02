import type { Value, ValueRecord } from '../language/types';

export interface Limits {
  /** Evaluation budget: one tick per instruction plus one per expression node. */
  maxSteps: number;
  /** Iterations allowed for a single REPEAT/FOR_EACH execution. */
  maxLoopIterations: number;
  maxListSize: number;
  maxTextLength: number;
  maxCallDepth: number;
  maxOutputs: number;
  maxTraceEvents: number;
}

export const DEFAULT_LIMITS: Limits = {
  maxSteps: 2_000_000,
  maxLoopIterations: 100_000,
  maxListSize: 200_000,
  maxTextLength: 200_000,
  maxCallDepth: 16,
  maxOutputs: 300,
  maxTraceEvents: 4000,
};

export type RunStatus = 'ready' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export type Output =
  | { kind: 'display'; instructionId: string; label: string; value: Value }
  | { kind: 'table'; instructionId: string; title: string; columns: string[]; rows: ValueRecord[]; totalRows: number }
  | { kind: 'chart'; instructionId: string; title: string; chart: 'bar' | 'line' | 'pie'; x: string; y: string; data: Array<{ label: string; value: number }> }
  | { kind: 'report'; instructionId: string; title: string; body: string }
  | { kind: 'notify'; instructionId: string; level: 'info' | 'success' | 'warning'; message: string }
  | { kind: 'file'; instructionId: string; source: 'EXPORT' | 'DOWNLOAD'; filename: string; mime: string; content: string; label: string };

export interface VarChange {
  name: string;
  preview: string;
  type: string;
}

export interface TraceEvent {
  seq: number;
  instructionId: string;
  op: string;
  index: number;
  kind: 'step' | 'branch' | 'loop' | 'call' | 'return' | 'output' | 'error' | 'halt';
  detail?: string;
  changes?: VarChange[];
  depth: number;
  steps: number;
}

export interface RuntimeErrorInfo {
  code: string;
  message: string;
  hint?: string;
  instructionId?: string;
  index?: number;
}

export interface RunOptions {
  inputs?: Record<string, Value>;
  datasets?: Record<string, Value>;
  forms?: Record<string, Value>;
  /** Program-local key/value store snapshot (SAVE/LOAD). */
  store?: Record<string, Value>;
  /** ISO timestamp used by today(); recorded with the run for reproducibility. */
  now?: string;
  limits?: Partial<Limits>;
  breakpoints?: Iterable<string>;
}

export interface RunResult {
  status: RunStatus;
  outputs: Output[];
  trace: TraceEvent[];
  traceTruncated: boolean;
  error?: RuntimeErrorInfo;
  steps: number;
  instructionsExecuted: number;
  variables: Record<string, Value>;
  storeWrites: Record<string, Value>;
  now: string;
}
