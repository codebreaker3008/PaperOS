import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, ScanLine, Library, Table2, Activity, Camera, FolderOpen, HardDrive, Printer, Bug, Play } from 'lucide-react';
import { db } from '@/db/db';
import { formatBytes, formatDuration, timeAgo } from '@/lib/files';
import { Button, EmptyState, Panel, RunStatusBadge } from '@/components/ui';
import { createAndOpen, MiniStrip } from '@/features/programs/Programs';

export default function Overview() {
  const nav = useNavigate();
  const programs = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().limit(6).toArray(), []);
  const runs = useLiveQuery(() => db.runs.orderBy('startedAt').reverse().limit(6).toArray(), []);
  const scans = useLiveQuery(() => db.scans.orderBy('createdAt').reverse().limit(4).toArray(), []);
  const counts = useLiveQuery(async () => ({ programs: await db.programs.count(), runs: await db.runs.count(), datasets: await db.datasets.count(), submissions: await db.submissions.count() }), []);
  const [quota, setQuota] = useState<{ usage: number; quota: number } | null>(null);
  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setQuota({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, []);
  const empty = counts && counts.programs === 0;
  const LOOP = [
    { n: 1, icon: Printer, title: 'Print cards or forms', body: 'Each card holds one instruction in a checked code.', to: '/app/print', cta: 'Print Studio' },
    { n: 2, icon: ScanLine, title: 'Scan the desk', body: 'Webcam or phone photo → cards ordered row by row.', to: '/app/scan', cta: 'Scan & Compile' },
    { n: 3, icon: Bug, title: 'Debug the red card', body: 'Errors are outlined on your photo, with a fix.', to: '/app/debug', cta: 'Debugger' },
    { n: 4, icon: Play, title: 'Swap, rescan, run', body: 'See what changed, then run it for real.', to: '/app/studio', cta: 'Workflow Studio' },
  ];

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-semibold">Overview</h1>
          <p className="text-[13px] text-muted">Your programs, scans and runs on this device.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={<ScanLine className="size-3.5" />} onClick={() => nav('/app/scan')}>
            Scan cards
          </Button>
          <Button icon={<Library className="size-3.5" />} onClick={() => nav('/app/library')}>
            Templates
          </Button>
          <Button variant="primary" icon={<FilePlus2 className="size-3.5" />} onClick={() => createAndOpen(nav)}>
            New program
          </Button>
        </div>
      </div>

      <section aria-label="The paper loop" className="rounded-lg border border-line bg-surface p-3">
        <p className="mb-2 text-[11px] font-semibold tracking-wider text-accent uppercase">The paper loop</p>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LOOP.map((s) => (
            <li key={s.n} className="min-w-0">
              <Link to={s.to} className="flex h-full gap-3 rounded-md border border-line bg-bg/40 p-3 hover:border-accent">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[12px] font-semibold">{s.n}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium">
                    <s.icon className="size-3.5 shrink-0 text-accent" aria-hidden /> {s.title}
                  </span>
                  <span className="block text-[12px] text-muted">{s.body}</span>
                  <span className="mt-1 block text-[11.5px] text-accent">{s.cta} →</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {empty && (
        <div className="rounded-lg border border-accent/40 bg-surface p-4">
          <p className="font-display text-[15px] font-semibold">Welcome to PaperOS</p>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">Start with the guided tour: open the starter deck, compile a sample photo of printed cards, run it, fix a deliberate mistake, and print it back to paper. No printer or camera needed.</p>
          <Link to="/app/start" className="mt-3 inline-block">
            <Button variant="primary">Start the 3-minute tour</Button>
          </Link>
        </div>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <Panel title="Recent programs" className="lg:col-span-2" actions={<Link to="/app/programs" className="text-[12px] text-accent">All programs</Link>}>
          {programs?.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {programs.map((p) => (
                <li key={p.id} className="min-w-0">
                  <Link to={`/app/studio/${p.id}`} className="block rounded-md border border-line p-2.5 hover:border-line-strong hover:bg-surface-2">
                    <p className="truncate text-[13px] font-medium">{p.name}</p>
                    <p className="mb-1.5 text-[11.5px] text-muted">
                      {p.program.instructions.length} cards · {timeAgo(p.updatedAt)}
                    </p>
                    <MiniStrip row={p} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<FolderOpen className="size-7" />} title="No programs yet">
              Create one, scan printed cards, or open a template.
            </EmptyState>
          )}
        </Panel>
        <Panel title="Local storage">
          <dl className="grid grid-cols-2 gap-y-1.5 text-[13px]">
            <dt className="text-muted">Programs</dt>
            <dd className="text-right font-mono">{counts?.programs ?? '–'}</dd>
            <dt className="text-muted">Runs recorded</dt>
            <dd className="text-right font-mono">{counts?.runs ?? '–'}</dd>
            <dt className="text-muted">Datasets</dt>
            <dd className="text-right font-mono">{counts?.datasets ?? '–'}</dd>
            <dt className="text-muted">Form submissions</dt>
            <dd className="text-right font-mono">{counts?.submissions ?? '–'}</dd>
          </dl>
          {quota && (
            <p className="mt-3 flex items-start gap-1.5 border-t border-line pt-2 text-[12px] break-words text-muted">
              <HardDrive className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span className="min-w-0">{formatBytes(quota.usage)} used of {formatBytes(quota.quota)} available to this site</span>
            </p>
          )}
          <p className="mt-1 text-[11.5px] text-faint">Everything stays in this browser. Back up from Settings.</p>
        </Panel>
        <Panel title="Recent runs" className="lg:col-span-2" actions={<Link to="/app/runs" className="text-[12px] text-accent">Run history</Link>}>
          {runs?.length ? (
            <table className="w-full table-fixed text-[13px]">
              <caption className="sr-only">Recent runs</caption>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0">
                    <td className="truncate py-1.5 pr-2">{r.programName}</td>
                    <td className="w-[118px] py-1.5 pr-2">
                      <RunStatusBadge status={r.status} />
                    </td>
                    <td className="w-20 py-1.5 pr-2 text-muted max-sm:hidden">{formatDuration(r.durationMs)}</td>
                    <td className="w-20 py-1.5 text-right text-muted max-sm:hidden">{timeAgo(r.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState icon={<Activity className="size-7" />} title="No runs yet">
              Runs appear here once you execute a program.
            </EmptyState>
          )}
        </Panel>
        <Panel title="Recent scans" actions={<Link to="/app/scan" className="text-[12px] text-accent">Scan</Link>}>
          {scans?.length ? (
            <ul className="space-y-2">
              {scans.map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-[12.5px]">
                  <Camera className="size-3.5 shrink-0 text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={s.label}>{s.label}</span>
                  <span className="shrink-0 text-muted">{s.cardCount} cards</span>
                  {s.programId && (
                    <Link to={`/app/debug/${s.programId}`} className="text-accent">
                      open
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Table2 className="size-7" />} title="No scans yet">
              Photos you compile are kept so the debugger can highlight cards.
            </EmptyState>
          )}
        </Panel>
      </div>
    </div>
  );
}
