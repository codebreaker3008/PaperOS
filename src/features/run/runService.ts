import { compile, type CompileResult } from '@/core/compiler/compile';
import type { Program, Value } from '@/core/language/types';
import type { RunOptions, RunResult } from '@/core/runtime/types';
import { makeId } from '@/core/language/types';
import { semanticHash } from '@/core/serialization/canonical';
import { db, type DatasetRow, type RunRow } from '@/db/db';
import { applyStoreWrites, createRevision, datasetsForSources, formRows, loadStore, saveRun } from '@/db/repo';
import { runInWorker, type RunHandle } from '@/lib/workers';
import { toast } from '@/stores/ui';

export interface Requirements {
  compiled: CompileResult;
  datasets: Record<string, DatasetRow | undefined>;
  forms: Record<string, number>;
}

export async function gatherRequirements(program: Program): Promise<Requirements> {
  const compiled = compile(program);
  const datasets = await datasetsForSources(compiled.manifest.datasets.map((d) => d.source));
  const forms: Record<string, number> = {};
  for (const f of compiled.manifest.forms) forms[f.formId] = await db.submissions.where('formId').equals(f.formId).count();
  return { compiled, datasets, forms };
}

export interface ExecuteArgs {
  program: Program;
  inputs: Record<string, Value>;
  mode: RunRow['mode'];
  /** Persist the program first (only for saved programs). */
  persisted: boolean;
}

export interface Execution {
  handle: RunHandle;
  done: Promise<{ run: RunRow; result: RunResult } | { diagnostics: CompileResult['diagnostics'] }>;
}

/** Runs a program with all attached data, records the run, applies SAVE writes. */
export async function execute({ program, inputs, mode, persisted }: ExecuteArgs): Promise<Execution> {
  const req = await gatherRequirements(program);
  const datasets: Record<string, Value> = {};
  for (const d of req.compiled.manifest.datasets) {
    const row = req.datasets[d.source];
    if (row) datasets[d.source] = row.rows as Value;
  }
  const forms: Record<string, Value> = {};
  for (const f of req.compiled.manifest.forms) forms[f.formId] = await formRows(f.formId);
  const store = persisted ? await loadStore(program.id) : {};
  const now = new Date().toISOString();
  const options: RunOptions = { inputs, datasets, forms, store, now };
  const startedAt = now;
  const handle = runInWorker(program, options);
  const done = handle.promise.then(async (r) => {
    if (!r.ok) return { diagnostics: r.diagnostics };
    const result = r.result;
    let revisionId: string | undefined;
    if (persisted) {
      try {
        revisionId = (await createRevision(program, 'run', 'Version used by a run')).id;
      } catch {
        /* storage failure must not hide results */
      }
    }
    const run: RunRow = {
      id: makeId('x'),
      programId: program.id,
      programName: program.name,
      revisionId,
      semanticHash: semanticHash(program),
      startedAt,
      durationMs: r.durationMs,
      status: result.status,
      steps: result.steps,
      instructionsExecuted: result.instructionsExecuted,
      outputs: result.outputs,
      trace: result.trace,
      traceTruncated: result.traceTruncated,
      error: result.error,
      inputs,
      datasets: req.compiled.manifest.datasets.map((d) => ({ source: d.source, name: req.datasets[d.source]?.name ?? '(missing)', rows: req.datasets[d.source]?.rowCount ?? 0 })),
      now: result.now,
      mode,
    };
    try {
      await saveRun(run);
      if (persisted && result.status === 'completed' && Object.keys(result.storeWrites).length) await applyStoreWrites(program.id, result.storeWrites);
    } catch {
      toast('warning', 'Run finished but could not be saved', 'Local storage is unavailable. Export your results.');
    }
    for (const o of result.outputs) if (o.kind === 'notify') toast(o.level === 'warning' ? 'warning' : o.level === 'success' ? 'success' : 'info', o.message);
    return { run, result };
  });
  return { handle, done };
}
