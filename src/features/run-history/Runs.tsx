import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { Activity, Trash2, RotateCcw, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { db, type RunRow } from '@/db/db';
import { semanticHash } from '@/core/serialization/canonical';
import { formatDuration, timeAgo } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, Dialog, EmptyState, IconButton, Input, PageHeader, RunStatusBadge, Select, cx } from '@/components/ui';
import { OutputsView } from '@/components/program';
import { RunDialog } from '@/features/run/RunDialog';
import { preview } from '@/core/language/values';
import type { Program } from '@/core/language/types';

export default function Runs() {
  const runs = useLiveQuery(() => db.runs.orderBy('startedAt').reverse().toArray(), []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [sel, setSel] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [rerun, setRerun] = useState<{ program: Program; inputs: RunRow['inputs']; changed: boolean } | null>(null);
  const list = useMemo(() => (runs ?? []).filter((r) => (status === 'all' || r.status === status) && (!q || r.programName.toLowerCase().includes(q.toLowerCase()) || r.error?.message.toLowerCase().includes(q.toLowerCase()))), [runs, q, status]);
  const run = runs?.find((r) => r.id === sel) ?? list[0];
  const stats = useMemo(() => {
    const r = runs ?? [];
    const done = r.filter((x) => x.status === 'completed');
    return { total: r.length, completed: done.length, failed: r.filter((x) => x.status === 'failed').length, cancelled: r.filter((x) => x.status === 'cancelled').length, median: done.length ? [...done].sort((a, b) => a.durationMs - b.durationMs)[done.length >> 1].durationMs : 0 };
  }, [runs]);

  const startRerun = async (r: RunRow) => {
    const row = await db.programs.get(r.programId);
    if (!row) return toast('error', 'The program no longer exists on this device');
    const changed = semanticHash(row.program) !== r.semanticHash;
    if (changed) toast('info', 'The program changed since this run', 'The current version will run with the same inputs. Data files are re-read from the Data Lab.');
    setRerun({ program: row.program, inputs: r.inputs, changed });
  };

  return (
    <>
      <PageHeader
        title="Run history"
        description="Every run and debug session recorded on this device: status, duration, the exact program version, inputs, outputs and the execution trace."
        actions={
          runs && runs.length > 0 ? (
            <Button variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmClear(true)}>
              Clear history
            </Button>
          ) : undefined
        }
      />
      {runs && runs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface">
          <EmptyState icon={<Activity className="size-8" />} title="No runs yet" action={<Link to="/app/library"><Button variant="primary">Run a template</Button></Link>}>
            Runs appear here after you run a program, use a PaperApp or finish a debug session. Nothing is invented to fill this page.
          </EmptyState>
        </div>
      ) : (
        <>
          <p className="mb-3 flex flex-wrap gap-2 text-[12.5px] text-muted">
            <Badge>{stats.total} runs</Badge>
            <Badge tone="exec">{stats.completed} completed</Badge>
            <Badge tone="error">{stats.failed} failed</Badge>
            <Badge tone="warn">{stats.cancelled} cancelled</Badge>
            {stats.completed > 0 && <Badge>median {formatDuration(stats.median)}</Badge>}
          </p>
          <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
            <section className="rounded-lg border border-line bg-surface">
              <div className="flex gap-2 border-b border-line p-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
                  <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Program or error" aria-label="Search runs" className="pl-7" />
                </div>
                <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-32">
                  <option value="all">All</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
              <ol className="max-h-[70vh] overflow-y-auto">
                {list.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSel(r.id)} className={cx('w-full border-b border-line/60 px-3 py-2 text-left', run?.id === r.id ? 'bg-surface-3' : 'hover:bg-surface-2')}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[13px] font-medium">{r.programName}</span>
                        <RunStatusBadge status={r.status} />
                      </span>
                      <span className="block text-[11.5px] text-muted">
                        {timeAgo(r.startedAt)} · {formatDuration(r.durationMs)} · {r.instructionsExecuted.toLocaleString()} instr. · {r.mode}
                      </span>
                      {r.error && <span className="block truncate text-[11.5px] text-error">{r.error.message}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </section>
            {run && <RunDetail run={run} onRerun={() => startRerun(run)} />}
          </div>
        </>
      )}
      {rerun && <RunDialog program={rerun.program} open persisted initialInputs={rerun.inputs} onClose={() => setRerun(null)} onResult={(_, r) => (r && setSel(r.id), setRerun(null))} />}
      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Clear run history?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={async () => (await db.runs.clear(), setConfirmClear(false), toast('success', 'Run history cleared'))}>
              Clear all runs
            </Button>
          </>
        }
      >
        <p className="text-[13px]">All recorded runs, outputs and traces on this device will be deleted. Programs are not affected.</p>
      </Dialog>
    </>
  );
}

function RunDetail({ run, onRerun }: { run: RunRow; onRerun: () => void }) {
  const revision = useLiveQuery(() => (run.revisionId ? db.revisions.get(run.revisionId) : undefined), [run.revisionId]);
  const [pos, setPos] = useState(run.trace.length - 1);
  const ev = run.trace[Math.max(0, Math.min(run.trace.length - 1, pos))];
  const ins = revision?.program.instructions;
  return (
    <section className="min-w-0 space-y-4 rounded-lg border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold">{run.programName}</h2>
          <p className="text-[12px] text-muted">
            {new Date(run.startedAt).toLocaleString()} · {formatDuration(run.durationMs)} · {run.steps.toLocaleString()} steps · version <span className="font-mono">{run.semanticHash.slice(0, 8)}</span> {revision && <>(“{revision.label}”)</>}
          </p>
        </div>
        <div className="flex gap-1.5">
          <RunStatusBadge status={run.status} />
          <Button size="sm" icon={<RotateCcw className="size-3.5" />} onClick={onRerun}>
            Run again
          </Button>
          <Link to={`/app/debug/${run.programId}`}>
            <Button size="sm">Debug</Button>
          </Link>
          <IconButton label="Delete this run" onClick={() => db.runs.delete(run.id)}>
            <Trash2 className="size-4" />
          </IconButton>
        </div>
      </div>
      {run.error && (
        <div role="alert" className="rounded-md border border-error/40 bg-error-bg p-2 text-[13px]">
          <p className="font-medium text-error">{run.error.message}</p>
          {run.error.hint && <p className="text-muted">{run.error.hint}</p>}
          <p className="font-mono text-[10.5px] text-faint">{run.error.code}</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-[12px] font-semibold text-muted">Inputs</p>
          {Object.keys(run.inputs).length ? (
            <ul className="font-mono text-[12px]">
              {Object.entries(run.inputs).map(([k, v]) => (
                <li key={k}>
                  {k} = {preview(v, 50)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-faint">None</p>
          )}
        </div>
        <div>
          <p className="mb-1 text-[12px] font-semibold text-muted">Datasets</p>
          {run.datasets.length ? (
            <ul className="text-[12px]">
              {run.datasets.map((d) => (
                <li key={d.source}>
                  <span className="font-mono">{d.source}</span> · {d.name} · {d.rows} rows
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-faint">None</p>
          )}
        </div>
      </div>
      {run.trace.length > 0 && (
        <div className="rounded-md border border-line bg-bg/40 p-2">
          <p className="mb-1 flex items-center justify-between text-[12px] font-semibold text-muted">
            Trace replay <span className="font-normal text-faint">recorded events only — nothing is executed again{run.traceTruncated ? ' · trace was truncated' : ''}</span>
          </p>
          <div className="flex items-center gap-2">
            <IconButton label="Previous event" onClick={() => setPos((p) => Math.max(0, p - 1))}>
              <ChevronLeft className="size-4" />
            </IconButton>
            <input type="range" min={0} max={run.trace.length - 1} value={Math.min(pos, run.trace.length - 1)} onChange={(e) => setPos(Number(e.target.value))} className="flex-1 accent-[var(--accent)]" aria-label="Trace position" />
            <IconButton label="Next event" onClick={() => setPos((p) => Math.min(run.trace.length - 1, p + 1))}>
              <ChevronRight className="size-4" />
            </IconButton>
          </div>
          {ev && (
            <p className="mt-1 font-mono text-[12px]">
              #{ev.seq} · card {ev.index + 1} {ev.op} · {ev.kind} {ev.detail && `· ${ev.detail}`}
              {ev.changes?.map((c) => (
                <span key={c.name} className="block text-exec">
                  {c.name} = {c.preview}
                </span>
              ))}
            </p>
          )}
        </div>
      )}
      <div>
        <p className="mb-1 text-[12px] font-semibold text-muted">Outputs</p>
        <OutputsView outputs={run.outputs} instructions={ins} />
      </div>
    </section>
  );
}
