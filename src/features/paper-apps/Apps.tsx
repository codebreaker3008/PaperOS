import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { AppWindow, Play, Plus, Workflow } from 'lucide-react';
import { db } from '@/db/db';
import { compile } from '@/core/compiler/compile';
import { createProgram } from '@/db/repo';
import { getTemplate, instantiateTemplate } from '@/core/library/templates';
import { Button, EmptyState, PageHeader } from '@/components/ui';

export default function Apps() {
  const nav = useNavigate();
  const rows = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().toArray(), []);
  const apps = useMemo(() => (rows ?? []).map((r) => ({ r, c: compile(r.program) })).filter((x) => x.c.manifest.app), [rows]);
  const fromTemplate = async () => {
    const p = await createProgram(instantiateTemplate(getTemplate('quote-generator')!), 'created', 'From template');
    nav(`/app/apps/${p.id}`);
  };
  return (
    <>
      <PageHeader
        title="PaperApps"
        description="Any program with a FORM card becomes an interactive app: its input cards become fields, its BUTTON runs the program, and its outputs and downloads appear below. Apps can be printed and scanned like any program."
        actions={
          <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={fromTemplate}>
            New app from Quote generator
          </Button>
        }
      />
      {apps.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface">
          <EmptyState icon={<AppWindow className="size-8" />} title="No apps yet" action={<Button onClick={fromTemplate}>Create the Quote generator app</Button>}>
            Add a FORM card, some NUMBER_INPUT / TEXT_INPUT / SELECT / CHECKBOX cards and a BUTTON to any program.
          </EmptyState>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map(({ r, c }) => (
            <li key={r.id} className="flex flex-col rounded-lg border border-line bg-surface p-3">
              <p className="flex items-center gap-2 font-display text-[15px] font-semibold">
                <AppWindow className="size-4 text-cat-app" aria-hidden />
                {c.manifest.app!.title}
              </p>
              <p className="mt-0.5 flex-1 text-[12.5px] text-muted">{c.manifest.app!.description || r.program.description}</p>
              <p className="mt-2 text-[11.5px] text-faint">
                {c.manifest.inputs.length} fields · {c.manifest.outputs} outputs · program “{r.name}”
              </p>
              <div className="mt-3 flex gap-2">
                <Link to={`/app/apps/${r.id}`}>
                  <Button size="sm" variant="exec" icon={<Play className="size-3.5" />}>
                    Open app
                  </Button>
                </Link>
                <Link to={`/app/studio/${r.id}`}>
                  <Button size="sm" icon={<Workflow className="size-3.5" />}>
                    Edit cards
                  </Button>
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
