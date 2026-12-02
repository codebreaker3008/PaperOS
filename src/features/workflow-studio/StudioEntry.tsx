import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, Library, ScanLine } from 'lucide-react';
import { db } from '@/db/db';
import { timeAgo } from '@/lib/files';
import { Button, PageHeader } from '@/components/ui';
import { createAndOpen, MiniStrip } from '@/features/programs/Programs';

export default function StudioEntry() {
  const nav = useNavigate();
  const rows = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().limit(9).toArray(), []);
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-5">
      <PageHeader title="Workflow Studio" description="Open a program to edit it as a flow, as an ordered list, or as PaperCode source." />
      <div className="mb-5 grid gap-2 sm:grid-cols-3">
        <button type="button" onClick={() => createAndOpen(nav)} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:border-accent">
          <FilePlus2 className="size-5 text-accent" aria-hidden />
          <span>
            <span className="block font-medium">New empty program</span>
            <span className="text-[12px] text-muted">START and END cards, ready to fill</span>
          </span>
        </button>
        <Link to="/app/library" className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 hover:border-accent">
          <Library className="size-5 text-accent" aria-hidden />
          <span>
            <span className="block font-medium">From a template</span>
            <span className="text-[12px] text-muted">Six runnable examples</span>
          </span>
        </Link>
        <Link to="/app/scan" className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 hover:border-accent">
          <ScanLine className="size-5 text-accent" aria-hidden />
          <span>
            <span className="block font-medium">From paper</span>
            <span className="text-[12px] text-muted">Scan printed cards or sheets</span>
          </span>
        </Link>
      </div>
      <h2 className="mb-2 text-[13px] font-semibold text-muted">Recent programs</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {rows?.map((r) => (
          <li key={r.id}>
            <Link to={`/app/studio/${r.id}`} className="block rounded-lg border border-line bg-surface p-3 hover:border-line-strong hover:bg-surface-2">
              <p className="font-medium">{r.name}</p>
              <p className="mb-2 text-[12px] text-muted">
                {r.program.instructions.length} cards · {timeAgo(r.updatedAt)}
              </p>
              <MiniStrip row={r} />
            </Link>
          </li>
        ))}
        {rows && rows.length === 0 && <p className="text-[13px] text-muted">No programs yet.</p>}
      </ul>
      {rows && rows.length > 0 && (
        <Link to="/app/programs" className="mt-3 inline-block">
          <Button size="sm" variant="ghost">
            All programs →
          </Button>
        </Link>
      )}
    </div>
  );
}
