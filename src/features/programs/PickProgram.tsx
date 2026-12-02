import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { FolderOpen } from 'lucide-react';
import { db } from '@/db/db';
import { timeAgo } from '@/lib/files';
import { Button, EmptyState, PageHeader } from '@/components/ui';
import { MiniStrip } from './Programs';

/** Chooser used by pages that act on one program (debugger, history, print, studio). */
export default function PickProgram({ target, title, description }: { target: 'debug' | 'history' | 'studio' | 'print'; title: string; description: string }) {
  const rows = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().limit(50).toArray(), []);
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={title} description={description} />
      {rows && rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface">
          <EmptyState icon={<FolderOpen className="size-8" />} title="No programs yet" action={<Link to="/app/library"><Button variant="primary">Open a template</Button></Link>}>
            Create or scan a program first.
          </EmptyState>
        </div>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {rows?.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => nav(`/app/${target}/${r.id}`)} className="w-full rounded-lg border border-line bg-surface p-3 text-left hover:border-line-strong hover:bg-surface-2">
                <p className="font-medium">{r.name}</p>
                <p className="mb-2 text-[12px] text-muted">
                  {r.program.instructions.length} cards · {timeAgo(r.updatedAt)}
                </p>
                <MiniStrip row={r} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
