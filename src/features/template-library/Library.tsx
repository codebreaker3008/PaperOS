import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Play, Printer, Workflow, Search, Star, Download } from 'lucide-react';
import { TEMPLATES, instantiateTemplate, type Template } from '@/core/library/templates';
import { compile } from '@/core/compiler/compile';
import { createPackage, serializePackage } from '@/core/serialization/package';
import { CATEGORIES, getSpec } from '@/core/language/registry';
import { db } from '@/db/db';
import { createProgram, duplicateProgram } from '@/db/repo';
import { downloadText } from '@/lib/files';
import { Badge, Button, Input, PageHeader, Select } from '@/components/ui';
import { RunDialog } from '@/features/run/RunDialog';
import type { Program } from '@/core/language/types';

export default function Library() {
  const nav = useNavigate();
  const mine = useLiveQuery(() => db.programs.filter((p) => !!p.isTemplate).toArray(), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [runP, setRunP] = useState<Program | null>(null);
  const list = useMemo(() => TEMPLATES.filter((t) => (cat === 'all' || t.category === cat) && (!q || `${t.title} ${t.summary} ${t.demonstrates.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [q, cat]);

  const open = async (t: Template, then: 'studio' | 'print' | 'run' | 'app') => {
    const p = await createProgram(instantiateTemplate(t), 'created', `From template “${t.title}”`, { origin: t.id });
    if (then === 'run') setRunP(p);
    else nav(then === 'studio' ? `/app/studio/${p.id}` : then === 'app' ? `/app/apps/${p.id}` : `/app/print/${p.id}?mode=deck`);
  };

  return (
    <>
      <PageHeader title="Template library" description="Runnable example programs. Opening one makes your own copy with fresh card ids; the template itself never changes." />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" aria-label="Search templates" className="pl-7" />
        </div>
        <Select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="w-40">
          <option value="all">All categories</option>
          {['Starter', 'Data', 'Forms', 'Apps', 'Exchange'].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </div>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((t) => {
          const c = compile(instantiateTemplate(t));
          return (
            <li key={t.id} className="flex flex-col rounded-lg border border-line bg-surface">
              <div className="flex-1 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <Badge tone="accent">{t.category}</Badge>
                  <span className="text-[11.5px] text-faint">{t.instructions.length} cards</span>
                </div>
                <h2 className="font-display text-[15px] font-semibold">{t.title}</h2>
                <p className="mt-0.5 text-[12.5px] text-muted">{t.summary}</p>
                <div className="mt-2 flex h-2 overflow-hidden rounded-sm" aria-hidden>
                  {t.instructions.map((i) => (
                    <span key={i.id} className="h-full flex-1" style={{ background: `var(${CATEGORIES[getSpec(i.op)?.category ?? 'structure'].colorVar})` }} />
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] text-faint">Demonstrates: {t.demonstrates.join(' · ')}</p>
                <p className="mt-1 text-[11.5px] text-faint">
                  Needs: {[...c.manifest.inputs.map((i) => `input “${i.label}”`), ...c.manifest.datasets.map((d) => `${d.source} (sample included)`), ...c.manifest.forms.map((f) => `form ${f.formId} submissions`)].join(', ') || 'nothing'}
                </p>
                <p className="mt-1 text-[11.5px] text-faint">Produces: {[...new Set(t.instructions.filter((i) => ['DISPLAY', 'TABLE', 'CHART', 'REPORT', 'EXPORT', 'DOWNLOAD', 'NOTIFY'].includes(i.op)).map((i) => i.op.toLowerCase()))].join(', ')}</p>
              </div>
              <div className="flex flex-wrap gap-1.5 border-t border-line p-2">
                <Button size="sm" variant="exec" icon={<Play className="size-3.5" />} onClick={() => open(t, c.manifest.app ? 'app' : 'run')}>
                  {c.manifest.app ? 'Open app' : 'Run'}
                </Button>
                <Button size="sm" icon={<Workflow className="size-3.5" />} onClick={() => open(t, 'studio')}>
                  Customize
                </Button>
                <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => open(t, 'print')}>
                  Print
                </Button>
                <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => downloadText(`${t.id}.paperos`, serializePackage(createPackage(instantiateTemplate(t))), 'application/json')}>
                  .paperos
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <h2 className="mt-8 mb-2 flex items-center gap-2 text-[14px] font-semibold">
        <Star className="size-4 text-accent" aria-hidden /> My templates
      </h2>
      {mine && mine.length ? (
        <ul className="grid gap-2 md:grid-cols-3">
          {mine.map((r) => (
            <li key={r.id} className="flex items-center justify-between rounded-lg border border-line bg-surface p-3">
              <span className="text-[13px] font-medium">{r.name}</span>
              <Button size="sm" onClick={async () => nav(`/app/studio/${(await duplicateProgram(r.program, r.name.replace(/ \(template\)$/, ''))).id}`)}>
                Use
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">None yet. In Workflow Studio, open the command palette (Ctrl+K) and choose “Save a copy as my template”.</p>
      )}
      {runP && <RunDialog program={runP} open persisted onClose={() => setRunP(null)} onResult={() => nav(`/app/runs`)} />}
    </>
  );
}
