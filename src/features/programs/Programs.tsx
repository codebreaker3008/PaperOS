import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Download, FilePlus2, FolderOpen, Search, Trash2, Upload, Printer, Bug } from 'lucide-react';
import { newProgram } from '@/core/language/types';
import { compile } from '@/core/compiler/compile';
import { createPackage, importPackage, serializePackage } from '@/core/serialization/package';
import { db, type ProgramRow } from '@/db/db';
import { createProgram, deleteProgram, duplicateProgram } from '@/db/repo';
import { downloadText, timeAgo } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, Dialog, EmptyState, IconButton, Input, PageHeader, Select } from '@/components/ui';
import { CATEGORIES, getSpec } from '@/core/language/registry';

export async function createAndOpen(nav: (p: string) => void, name = 'Untitled program') {
  const p = await createProgram(newProgram(name));
  nav(`/app/studio/${p.id}`);
}

export function MiniStrip({ row }: { row: ProgramRow }) {
  const ins = row.program.instructions;
  return (
    <div className="flex h-2 overflow-hidden rounded-sm" aria-hidden>
      {ins.slice(0, 60).map((i) => (
        <span key={i.id} className="h-full flex-1" style={{ background: `var(${CATEGORIES[getSpec(i.op)?.category ?? 'structure'].colorVar})` }} />
      ))}
    </div>
  );
}

function ProgramActions({ row, onDelete }: { row: ProgramRow; onDelete: () => void }) {
  const nav = useNavigate();
  return (
    <>
      <IconButton label={`Debug ${row.name}`} onClick={() => nav(`/app/debug/${row.id}`)}>
        <Bug className="size-4" />
      </IconButton>
      <IconButton label={`Print ${row.name}`} onClick={() => nav(`/app/print/${row.id}`)}>
        <Printer className="size-4" />
      </IconButton>
      <IconButton label={`Duplicate ${row.name}`} onClick={async () => (await duplicateProgram(row.program), toast('success', 'Program duplicated'))}>
        <Copy className="size-4" />
      </IconButton>
      <IconButton label={`Export ${row.name}`} onClick={() => downloadText(`${row.name.replace(/[^\w-]+/g, '_')}.paperos`, serializePackage(createPackage(row.program)), 'application/json')}>
        <Download className="size-4" />
      </IconButton>
      <IconButton label={`Delete ${row.name}`} onClick={onDelete}>
        <Trash2 className="size-4" />
      </IconButton>
    </>
  );
}

export default function Programs() {
  const nav = useNavigate();
  const rows = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().toArray(), []);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'updated' | 'name' | 'size'>('updated');
  const [filter, setFilter] = useState<'all' | 'valid' | 'errors' | 'apps' | 'templates'>('all');
  const [confirm, setConfirm] = useState<ProgramRow | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    if (!rows) return [];
    const s = q.trim().toLowerCase();
    let r = rows.map((row) => ({ row, c: compile(row.program) }));
    if (s) r = r.filter(({ row }) => row.name.toLowerCase().includes(s) || row.program.description.toLowerCase().includes(s) || row.program.instructions.some((i) => i.op.toLowerCase().includes(s)));
    if (filter === 'valid') r = r.filter((x) => x.c.ok);
    if (filter === 'errors') r = r.filter((x) => !x.c.ok);
    if (filter === 'apps') r = r.filter((x) => x.c.manifest.app);
    if (filter === 'templates') r = r.filter((x) => x.row.isTemplate);
    if (sort === 'name') r.sort((a, b) => a.row.name.localeCompare(b.row.name));
    if (sort === 'size') r.sort((a, b) => b.row.program.instructions.length - a.row.program.instructions.length);
    return r;
  }, [rows, q, sort, filter]);

  const importFile = async (f?: File) => {
    if (!f) return;
    const r = importPackage(await f.text());
    if (!r.ok) return toast('error', 'Could not import', r.error);
    const exists = await db.programs.get(r.program.id);
    const p = exists ? { ...r.program, id: `${r.program.id.slice(0, 20)}${Math.random().toString(36).slice(2, 6)}`, name: `${r.program.name} (imported)` } : r.program;
    await createProgram(p, 'import', `Imported from ${f.name}`);
    toast('success', `Imported “${p.name}”`, r.warnings.join(' '));
    nav(`/app/studio/${p.id}`);
  };

  return (
    <>
      <PageHeader
        title="My programs"
        description="Every program here can be edited on screen, printed as cards or sheets, scanned back and run. Stored only in this browser."
        actions={
          <>
            <input ref={fileRef} type="file" accept=".paperos,.json" className="hidden" onChange={(e) => (importFile(e.target.files?.[0]), (e.target.value = ''))} />
            <Button icon={<Upload className="size-3.5" />} onClick={() => fileRef.current?.click()}>
              Import .paperos
            </Button>
            <Button variant="primary" icon={<FilePlus2 className="size-3.5" />} onClick={() => createAndOpen(nav)}>
              New program
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, description or instruction" aria-label="Search programs" className="pl-7" />
        </div>
        <Select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} className="w-36">
          <option value="all">All programs</option>
          <option value="valid">Valid</option>
          <option value="errors">With errors</option>
          <option value="apps">PaperApps</option>
          <option value="templates">My templates</option>
        </Select>
        <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="w-40">
          <option value="updated">Last modified</option>
          <option value="name">Name</option>
          <option value="size">Most cards</option>
        </Select>
      </div>
      {rows && rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-surface">
          <EmptyState icon={<FolderOpen className="size-8" />} title="No programs yet" action={<div className="flex gap-2"><Button variant="primary" onClick={() => createAndOpen(nav)}>New program</Button><Link to="/app/library"><Button>Browse templates</Button></Link></div>}>
            Start from a template, scan printed cards, or create an empty program.
          </EmptyState>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          <table className="w-full text-[13px]">
            <caption className="sr-only">Programs</caption>
            <thead className="bg-surface-2 text-left text-[12px] text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Program</th>
                <th scope="col" className="px-3 py-2 font-medium max-md:hidden">Cards</th>
                <th scope="col" className="px-3 py-2 font-medium max-md:hidden">Status</th>
                <th scope="col" className="px-3 py-2 font-medium max-sm:hidden">Modified</th>
                <th scope="col" className="px-3 py-2 text-right font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ row, c }) => (
                <tr key={row.id} className="border-t border-line hover:bg-surface-2/60">
                  <td className="max-w-0 px-3 py-2 max-sm:px-2">
                    <Link to={`/app/studio/${row.id}`} className="block truncate font-medium hover:text-accent" title={row.name}>
                      {row.name}
                    </Link>
                    <p className="line-clamp-1 text-[12px] break-all text-muted">{row.program.description || 'No description'}</p>
                    <div className="mt-1 w-full max-w-48">
                      <MiniStrip row={row} />
                    </div>
                    <div className="mt-1 -ml-2 flex flex-wrap sm:hidden">
                      <ProgramActions row={row} onDelete={() => setConfirm(row)} />
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono max-md:hidden">{row.program.instructions.length}</td>
                  <td className="px-3 py-2 max-md:hidden">
                    <span className="flex flex-wrap gap-1">
                      {c.ok ? <Badge tone="exec">✓ Valid</Badge> : <Badge tone="error">✕ {c.diagnostics.filter((d) => d.severity === 'error').length} errors</Badge>}
                      {c.manifest.app && <Badge tone="info">App</Badge>}
                      {row.isTemplate && <Badge tone="accent">Template</Badge>}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted max-sm:hidden">{timeAgo(row.updatedAt)}</td>
                  <td className="w-px px-3 py-2 max-sm:hidden">
                    <div className="flex justify-end">
                      <ProgramActions row={row} onDelete={() => setConfirm(row)} />
                    </div>
                  </td>
                </tr>
              ))}
              {rows && list.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted">
                    No programs match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Delete program?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                await deleteProgram(confirm!.id);
                toast('success', `Deleted “${confirm!.name}”`);
                setConfirm(null);
              }}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-[13px]">
          “{confirm?.name}” and its version history will be removed from this browser. Printed copies and exported .paperos files are not affected. Run history is kept.
        </p>
      </Dialog>
    </>
  );
}
