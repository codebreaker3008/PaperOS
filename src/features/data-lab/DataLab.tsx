import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Database, FileUp, Trash2, Plus, Workflow, Printer, Download, Table2, X, ArrowUp, ArrowDown } from 'lucide-react';
import { db, type DatasetRow } from '@/db/db';
import { createProgram, importDataset, loadSampleDataset, retypeDataset } from '@/db/repo';
import { SAMPLE_DATASETS } from '@/core/library/samples';
import { REGISTRY, defaultArgs, getSpec } from '@/core/language/registry';
import { makeId, newProgram, type ArgValue, type Instruction, type Value, type ValueRecord } from '@/core/language/types';
import { compile } from '@/core/compiler/compile';
import { runProgram } from '@/core/runtime/machine';
import { toCSV } from '@/core/runtime/tableops';
import type { ColumnType } from '@/core/data/datasets';
import { downloadText, formatBytes, readFileText } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, EmptyState, IconButton, PageHeader, Select, cx } from '@/components/ui';
import { DiagnosticsList, OutputsView, TableView, instructionSummary } from '@/components/program';
import { Inspector } from '@/features/workflow-studio/Inspector';

const STEP_OPS = ['FILTER', 'SORT', 'GROUP_BY', 'TRANSFORM', 'VALIDATE', 'DEDUPLICATE', 'FILL_MISSING', 'SELECT_COLUMNS', 'LIMIT', 'SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX', 'CHART'];

/** Builds a canonical program from the pipeline steps, wiring each step's input to the previous table. */
function buildPipeline(source: string, steps: Instruction[]): Instruction[] {
  const out: Instruction[] = [{ id: 'dl-start', op: 'START', args: {} }, { id: 'dl-read', op: 'READ_CSV', args: { into: 'data', source } }];
  let last = 'data';
  for (const s of steps) {
    const spec = getSpec(s.op)!;
    const args = { ...s.args };
    if (spec.params.some((p) => p.name === 'from')) args.from = last;
    out.push({ ...s, args });
    if (spec.declares?.type === 'table') last = String(args.into);
    else if (spec.declares?.type === 'number') out.push({ id: `${s.id}-d`, op: 'DISPLAY', args: { value: String(args.into), label: `${s.op} ${args.field ?? ''}`.trim() } });
  }
  out.push({ id: 'dl-table', op: 'TABLE', args: { from: last, title: 'Result' } });
  out.push({ id: 'dl-end', op: 'END', args: {} });
  return out;
}

export default function DataLab() {
  const nav = useNavigate();
  const datasets = useLiveQuery(() => db.datasets.orderBy('createdAt').reverse().toArray(), []);
  const [sel, setSel] = useState('');
  const [steps, setSteps] = useState<Instruction[]>([]);
  const [selStep, setSelStep] = useState<string | null>(null);
  const [addOp, setAddOp] = useState('FILTER');
  const fileRef = useRef<HTMLInputElement>(null);
  const ds = datasets?.find((d) => d.id === sel) ?? datasets?.[0];

  useEffect(() => {
    setSteps([]);
  }, [ds?.id]);

  const pipeline = useMemo(() => (ds ? buildPipeline(ds.source, steps) : []), [ds, steps]);
  const compiled = useMemo(() => (ds ? compile(newProgram('Data Lab pipeline', pipeline)) : null), [ds, pipeline]);
  const result = useMemo(() => {
    if (!ds || !compiled?.ok || ds.kind !== 'csv') return null;
    return runProgram(compiled, { datasets: { [ds.source]: ds.rows as Value }, limits: { maxSteps: 3_000_000 } });
  }, [ds, compiled]);
  const finalTable = result?.outputs.filter((o) => o.kind === 'table').pop();

  const upload = async (f?: File) => {
    if (!f) return;
    try {
      const kind = /\.json$/i.test(f.name) ? 'json' : 'csv';
      const row = await importDataset(f.name, f.name, await readFileText(f), kind);
      setSel(row.id);
      toast('success', `Imported ${f.name}`, `${row.rowCount.toLocaleString()} rows · available to programs as “${row.source}”`);
    } catch (e) {
      toast('error', 'Could not import the file', e instanceof Error ? e.message : String(e));
    }
  };

  const addStep = () => {
    const n = steps.filter((s) => getSpec(s.op)?.declares).length + 1;
    const args: Record<string, ArgValue> = { ...defaultArgs(addOp) };
    const spec = REGISTRY[addOp];
    if (spec.params.some((p) => p.name === 'into')) args.into = `step${n}`;
    const firstCol = ds?.columns[0]?.name;
    const numCol = ds?.columns.find((c) => c.type === 'number')?.name;
    if (addOp === 'FILTER') args.where = numCol ? `coalesce(${fieldRef(numCol)}, 0) > 0` : 'true';
    if (addOp === 'VALIDATE') args.rule = numCol ? `${fieldRef(numCol)} != null` : 'true';
    if (addOp === 'TRANSFORM') Object.assign(args, { column: 'newColumn', value: numCol ? `coalesce(${fieldRef(numCol)}, 0) * 2` : '""' });
    if (addOp === 'FILL_MISSING') Object.assign(args, { column: firstCol ?? '', value: '""' });
    if (['SORT', 'GROUP_BY'].includes(addOp)) args.by = firstCol ?? '';
    if (addOp === 'GROUP_BY' && numCol) args.field = numCol;
    if (['SUM', 'AVERAGE', 'MIN', 'MAX'].includes(addOp) && numCol) args.field = numCol;
    if (addOp === 'SELECT_COLUMNS') args.columns = ds?.columns.slice(0, 3).map((c) => c.name).join(', ') ?? '';
    if (addOp === 'LIMIT') args.count = '10';
    if (addOp === 'CHART') Object.assign(args, { kind: 'bar', x: firstCol ?? '', y: 'value', title: 'Chart' });
    const s = { id: makeId(), op: addOp, args };
    setSteps((xs) => [...xs, s]);
    setSelStep(s.id);
  };

  const selected = steps.find((s) => s.id === selStep);
  const stepDiags = compiled?.diagnostics.filter((d) => steps.some((s) => s.id === d.instructionId)) ?? [];

  const saveAsProgram = async (thenPrint: boolean) => {
    if (!ds) return;
    const p = newProgram(`Pipeline on ${ds.source}`, buildPipeline(ds.source, steps).map((i) => ({ ...i, id: makeId() })));
    p.description = `Built in the Data Lab from ${steps.length} step${steps.length === 1 ? '' : 's'}.`;
    await createProgram(p, 'created', 'Created in Data Lab');
    nav(thenPrint ? `/app/print/${p.id}?mode=deck` : `/app/studio/${p.id}`);
  };

  return (
    <>
      <PageHeader
        title="Data Lab"
        description="Import CSV or JSON, inspect columns, and build a transformation pipeline. Every step is a PaperCode card — the same pipeline can be printed, scanned and run."
        actions={
          <>
            <input ref={fileRef} type="file" accept=".csv,.json,text/csv,application/json" className="hidden" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ''))} />
            <Button variant="primary" icon={<FileUp className="size-3.5" />} onClick={() => fileRef.current?.click()}>
              Import CSV / JSON
            </Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside className="space-y-3">
          <section className="rounded-lg border border-line bg-surface">
            <header className="flex h-10 items-center border-b border-line px-3 text-[13px] font-semibold">Datasets on this device</header>
            <ul className="max-h-72 overflow-y-auto p-1">
              {datasets?.map((d) => (
                <li key={d.id}>
                  <div className={cx('group flex items-center gap-2 rounded px-2 py-1.5', ds?.id === d.id ? 'bg-surface-3' : 'hover:bg-surface-2')}>
                    <button type="button" onClick={() => setSel(d.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate font-mono text-[12.5px] font-medium">{d.source}</span>
                      <span className="block text-[11px] text-muted">
                        {d.rowCount.toLocaleString()} rows · {formatBytes(d.bytes)} {d.sample && '· sample'}
                      </span>
                    </button>
                    <IconButton label={`Delete ${d.source}`} className="size-6 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => db.datasets.delete(d.id)}>
                      <Trash2 className="size-3.5" />
                    </IconButton>
                  </div>
                </li>
              ))}
              {datasets?.length === 0 && <li className="px-3 py-2 text-[12.5px] text-muted">No datasets yet.</li>}
            </ul>
          </section>
          <section className="rounded-lg border border-line bg-surface p-3">
            <p className="mb-2 text-[12px] font-semibold text-muted">Sample datasets (fictional)</p>
            <ul className="space-y-1.5">
              {SAMPLE_DATASETS.map((s) => (
                <li key={s.source}>
                  <button type="button" onClick={async () => setSel((await loadSampleDataset(s.source))!.id)} className="w-full rounded px-2 py-1 text-left hover:bg-surface-2">
                    <span className="block font-mono text-[12px]">{s.source}</span>
                    <span className="block text-[11px] text-muted">{s.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </aside>
        {!ds ? (
          <div className="rounded-lg border border-dashed border-line bg-surface">
            <EmptyState icon={<Database className="size-8" />} title="Import a dataset to begin" action={<Button onClick={() => fileRef.current?.click()}>Import CSV / JSON</Button>}>
              Files stay on this device. Up to 10 MB / 100,000 rows. Or load a sample dataset on the left.
            </EmptyState>
          </div>
        ) : (
          <div className="min-w-0 space-y-4">
            <DatasetInspector ds={ds} />
            {ds.kind === 'csv' ? (
              <section className="rounded-lg border border-line bg-surface">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
                  <h2 className="flex items-center gap-2 text-[13px] font-semibold">
                    <Workflow className="size-4 text-muted" aria-hidden /> Pipeline · {steps.length} step{steps.length === 1 ? '' : 's'}
                    {compiled && (compiled.ok ? <Badge tone="exec">✓ Valid</Badge> : <Badge tone="error">✕ Fix steps</Badge>)}
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    <Select aria-label="Step to add" value={addOp} onChange={(e) => setAddOp(e.target.value)} className="w-40">
                      {STEP_OPS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                    <Button size="sm" icon={<Plus className="size-3.5" />} onClick={addStep}>
                      Add step
                    </Button>
                    <Button size="sm" icon={<Workflow className="size-3.5" />} disabled={!compiled?.ok} onClick={() => saveAsProgram(false)}>
                      Open in Studio
                    </Button>
                    <Button size="sm" icon={<Printer className="size-3.5" />} disabled={!compiled?.ok} onClick={() => saveAsProgram(true)}>
                      Print as cards
                    </Button>
                  </div>
                </header>
                <div className="grid gap-0 md:grid-cols-[1fr_280px]">
                  <div className="min-w-0 p-3">
                    <ol className="mb-3 flex flex-wrap items-center gap-1 text-[12px]">
                      <li className="rounded border border-line bg-bg px-2 py-1 font-mono">READ_CSV {ds.source}</li>
                      {steps.map((s, k) => (
                        <li key={s.id} className="flex items-center gap-1">
                          <span className="text-faint" aria-hidden>
                            →
                          </span>
                          <span className={cx('flex items-center gap-1 rounded border px-2 py-1', selStep === s.id ? 'border-accent bg-surface-3' : 'border-line bg-bg', stepDiags.some((d) => d.instructionId === s.id && d.severity === 'error') && 'border-error')}>
                            <button type="button" className="font-mono" onClick={() => setSelStep(s.id)} title={instructionSummary(s)}>
                              {s.op}
                            </button>
                            <button type="button" aria-label={`Move ${s.op} earlier`} onClick={() => k > 0 && setSteps((xs) => (([xs[k - 1], xs[k]] = [xs[k], xs[k - 1]]), [...xs]))} className="text-faint hover:text-text">
                              <ArrowUp className="size-3" />
                            </button>
                            <button type="button" aria-label={`Move ${s.op} later`} onClick={() => k < steps.length - 1 && setSteps((xs) => (([xs[k + 1], xs[k]] = [xs[k], xs[k + 1]]), [...xs]))} className="text-faint hover:text-text">
                              <ArrowDown className="size-3" />
                            </button>
                            <button type="button" aria-label={`Remove ${s.op}`} onClick={() => setSteps((xs) => xs.filter((x) => x.id !== s.id))} className="text-faint hover:text-error">
                              <X className="size-3" />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ol>
                    {stepDiags.length > 0 && <DiagnosticsList diagnostics={stepDiags} onSelect={setSelStep} />}
                    {result?.error && (
                      <p role="alert" className="mb-2 rounded border border-error/40 bg-error-bg p-2 text-[12.5px] text-error">
                        {result.error.message} {result.error.hint && <span className="block text-muted">{result.error.hint}</span>}
                      </p>
                    )}
                    {result && <OutputsView outputs={result.outputs.filter((o) => o.kind !== 'table' || o === finalTable)} instructions={pipeline} onSelect={setSelStep} />}
                    {finalTable && finalTable.kind === 'table' && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => downloadText('result.csv', toCSV(finalTable.rows as Value), 'text/csv')}>
                          Result as CSV
                        </Button>
                        <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => downloadText('result.json', JSON.stringify(finalTable.rows, null, 2), 'application/json')}>
                          Result as JSON
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="border-l border-line max-md:border-t max-md:border-l-0">
                    {selected ? (
                      <Inspector
                        ins={pipeline.find((i) => i.id === selected.id)}
                        index={pipeline.findIndex((i) => i.id === selected.id)}
                        diagnostics={compiled?.diagnostics ?? []}
                        programId=""
                        onArg={(id, name, v) =>
                          setSteps((xs) =>
                            xs.map((s) => {
                              if (s.id !== id || name === 'from') return s;
                              const args = { ...s.args };
                              if (v === undefined || v === '') delete args[name];
                              else args[name] = v;
                              return { ...s, args };
                            }),
                          )
                        }
                      />
                    ) : (
                      <p className="p-3 text-[12.5px] text-muted">Add a step, then select it to edit. Each step reads the previous step’s table automatically. Column names: {ds.columns.map((c) => <span key={c.name} className="mr-1 font-mono">{c.name}</span>)}</p>
                    )}
                  </div>
                </div>
              </section>
            ) : (
              <p className="rounded-lg border border-line bg-surface p-3 text-[13px] text-muted">
                JSON datasets are read with READ_JSON in programs. The pipeline builder works with CSV tables.
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function fieldRef(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `row.${name}` : `row[${JSON.stringify(name)}]`;
}

function DatasetInspector({ ds }: { ds: DatasetRow }) {
  const [tab, setTab] = useState<'preview' | 'columns'>('preview');
  const rows = Array.isArray(ds.rows) ? (ds.rows as ValueRecord[]) : [];
  return (
    <section className="rounded-lg border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div>
          <h2 className="flex items-center gap-2 text-[13px] font-semibold">
            <Table2 className="size-4 text-muted" aria-hidden /> <span className="font-mono">{ds.source}</span>
            {ds.sample && <Badge tone="accent">sample data · fictional</Badge>}
          </h2>
          <p className="text-[11.5px] text-muted">
            {ds.rowCount.toLocaleString()} rows · {ds.columns.length} columns · {ds.columns.reduce((s, c) => s + c.missing, 0)} empty cells · programs read it with <span className="font-mono">READ_CSV source="{ds.source}"</span>
          </p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant={tab === 'preview' ? 'secondary' : 'ghost'} onClick={() => setTab('preview')}>
            Preview
          </Button>
          <Button size="sm" variant={tab === 'columns' ? 'secondary' : 'ghost'} onClick={() => setTab('columns')}>
            Columns
          </Button>
        </div>
      </header>
      {ds.warnings.length > 0 && (
        <ul className="border-b border-line bg-warn-bg/50 px-3 py-1.5 text-[12px] text-warn">
          {ds.warnings.map((w, k) => (
            <li key={k}>⚠ {w}</li>
          ))}
        </ul>
      )}
      <div className="p-3">
        {tab === 'preview' ? (
          <TableView columns={ds.columns.map((c) => c.name)} rows={rows} caption={`Preview of ${ds.source}`} pageSize={25} />
        ) : (
          <table className="w-full text-[12.5px]">
            <caption className="sr-only">Columns</caption>
            <thead className="text-left text-muted">
              <tr>
                <th className="py-1 font-medium">Column</th>
                <th className="py-1 font-medium">Type</th>
                <th className="py-1 font-medium">Empty</th>
                <th className="py-1 font-medium">Not matching type</th>
                <th className="py-1 font-medium">Examples</th>
              </tr>
            </thead>
            <tbody>
              {ds.columns.map((c) => (
                <tr key={c.name} className="border-t border-line/60">
                  <td className="py-1 font-mono">{c.name}</td>
                  <td className="py-1">
                    {ds.kind === 'csv' ? (
                      <Select aria-label={`Type of ${c.name}`} value={c.type} className="h-7 w-28" onChange={(e) => retypeDataset(ds.id, { ...ds.overrides, [c.name]: e.target.value as ColumnType })}>
                        <option value="number">number</option>
                        <option value="text">text</option>
                        <option value="bool">true/false</option>
                        <option value="date">date</option>
                      </Select>
                    ) : (
                      c.type
                    )}
                  </td>
                  <td className={cx('py-1', c.missing > 0 && 'text-warn')}>{c.missing}</td>
                  <td className={cx('py-1', c.invalid > 0 && 'text-error')}>{c.invalid}</td>
                  <td className="max-w-[240px] truncate py-1 text-muted">{c.sample.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
