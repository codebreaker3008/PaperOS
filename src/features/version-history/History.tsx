import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, Camera, FilePlus2, History as HistoryIcon, Play, RotateCcw, Upload, Workflow, GitCompare } from 'lucide-react';
import { db, type RevisionRow } from '@/db/db';
import { createRevision, saveProgram } from '@/db/repo';
import { diffPrograms } from '@/core/versioning/diff';
import { semanticHash } from '@/core/serialization/canonical';
import { timeAgo } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, Dialog, EmptyState, PageHeader, Select, cx } from '@/components/ui';
import { DiffList } from './DiffList';

const KIND_ICON = { snapshot: Bookmark, auto: Workflow, scan: Camera, restore: RotateCcw, import: Upload, run: Play, created: FilePlus2 } as const;
const KIND_LABEL = { snapshot: 'Save point', auto: 'Edit', scan: 'Scan', restore: 'Restore', import: 'Import', run: 'Run', created: 'Created' } as const;

export default function History() {
  const { id } = useParams();
  const row = useLiveQuery(() => db.programs.get(id!), [id]);
  const revs = useLiveQuery(() => db.revisions.where('programId').equals(id!).reverse().sortBy('createdAt'), [id]);
  const [a, setA] = useState<string>('current');
  const [b, setB] = useState<string>('');
  const [onlyChanges, setOnlyChanges] = useState(true);
  const [restore, setRestore] = useState<RevisionRow | null>(null);

  useEffect(() => {
    if (!revs?.length || b || !row) return;
    // Default: compare the newest revision that differs from the current version.
    const cur = semanticHash(row.program);
    setB((revs.find((r) => r.semanticHash !== cur) ?? revs[0]).id);
  }, [revs, b, row]);

  const pick = (key: string) => (key === 'current' ? row?.program : revs?.find((r) => r.id === key)?.program);
  const before = pick(b);
  const after = pick(a);
  const diff = useMemo(() => (before && after ? diffPrograms(before.instructions, after.instructions) : null), [before, after]);

  if (row === undefined) return <p className="text-muted">Loading…</p>;
  if (row === null) return <p>Program not found.</p>;
  const currentHash = semanticHash(row.program);

  const doRestore = async () => {
    if (!restore) return;
    await createRevision(row.program, 'snapshot', 'Before restore', true);
    const p = await saveProgram({ ...row.program, instructions: restore.program.instructions });
    await createRevision(p, 'restore', `Restored “${restore.label}” from ${new Date(restore.createdAt).toLocaleString()}`, true);
    setRestore(null);
    toast('success', 'Version restored', 'The version you replaced is kept as a save point.');
  };

  const label = (r: RevisionRow) => `${new Date(r.createdAt).toLocaleString()} · ${KIND_LABEL[r.kind]} · ${r.label}`;
  return (
    <>
      <PageHeader
        title={`Version history · ${row.name}`}
        description="Every save point, scan, restore and run keeps the exact cards used. Compare any two versions; restoring never overwrites without a save point."
        actions={
          <>
            <Link to={`/app/studio/${row.id}`}>
              <Button icon={<Workflow className="size-3.5" />}>Open in Studio</Button>
            </Link>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <section aria-label="Revisions" className="rounded-lg border border-line bg-surface">
          <header className="flex h-10 items-center border-b border-line px-3 text-[13px] font-semibold">
            <HistoryIcon className="mr-2 size-4 text-muted" aria-hidden /> {revs?.length ?? 0} revisions
          </header>
          {revs && revs.length === 0 ? (
            <EmptyState title="No revisions yet">Revisions are created when you save, scan, import or run.</EmptyState>
          ) : (
            <ol className="max-h-[70vh] overflow-y-auto">
              {revs?.map((r) => {
                const Icon = KIND_ICON[r.kind];
                return (
                  <li key={r.id} className={cx('border-b border-line/60 px-3 py-2 last:border-0', (b === r.id || a === r.id) && 'bg-surface-2')}>
                    <div className="flex items-start gap-2">
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{r.label}</p>
                        <p className="text-[11.5px] text-muted">
                          {KIND_LABEL[r.kind]} · {timeAgo(r.createdAt)} · {r.instructionCount} cards · <span className="font-mono">{r.semanticHash.slice(0, 8)}</span>
                          {r.semanticHash === currentHash && <Badge tone="exec" className="ml-1">= current</Badge>}
                        </p>
                        <div className="mt-1 flex gap-1">
                          <Button size="sm" variant="ghost" icon={<GitCompare className="size-3.5" />} onClick={() => (setB(r.id), setA('current'))}>
                            Compare with current
                          </Button>
                          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} disabled={r.semanticHash === currentHash} onClick={() => setRestore(r)}>
                            Restore
                          </Button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <section aria-label="Comparison" className="rounded-lg border border-line bg-surface p-3">
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <label className="text-[12px] text-muted">
              Older (before)
              <Select value={b} onChange={(e) => setB(e.target.value)}>
                <option value="current">Current version</option>
                {revs?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {label(r)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-[12px] text-muted">
              Newer (after)
              <Select value={a} onChange={(e) => setA(e.target.value)}>
                <option value="current">Current version</option>
                {revs?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {label(r)}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <label className="mb-2 flex items-center gap-2 text-[12.5px] text-muted">
            <input type="checkbox" className="accent-[var(--accent)]" checked={onlyChanges} onChange={(e) => setOnlyChanges(e.target.checked)} /> Show only changed cards
          </label>
          {diff ? <DiffList diff={diff} hideUnchanged={onlyChanges} /> : <p className="text-[13px] text-muted">Choose two versions to compare.</p>}
          <p className="mt-3 text-[11.5px] text-faint">Cards are matched by their printed id, so moves and edits are detected even after a physical rearrangement. Positions on screen are not part of a program and never count as changes.</p>
        </section>
      </div>
      <Dialog
        open={!!restore}
        onClose={() => setRestore(null)}
        title="Restore this version?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRestore(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={doRestore}>
              Restore
            </Button>
          </>
        }
      >
        {restore && (
          <div className="space-y-3 text-[13px]">
            <p>
              The program will be replaced by “{restore.label}” ({restore.instructionCount} cards). The current version is saved first as a save point.
            </p>
            <DiffList diff={diffPrograms(row.program.instructions, restore.program.instructions)} hideUnchanged />
          </div>
        )}
      </Dialog>
    </>
  );
}
