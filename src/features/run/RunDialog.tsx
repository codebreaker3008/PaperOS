import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, FileUp, Play, Square, ClipboardList } from 'lucide-react';
import type { Program, Value } from '@/core/language/types';
import type { RunResult } from '@/core/runtime/types';
import type { InputField } from '@/core/compiler/compile';
import { SAMPLE_DATASETS } from '@/core/library/samples';
import { importDataset, loadSampleDataset } from '@/db/repo';
import type { RunRow } from '@/db/db';
import { readFileText } from '@/lib/files';
import { Badge, Button, Dialog, Field, Input, Select } from '@/components/ui';
import { DiagnosticsList } from '@/components/program';
import { execute, gatherRequirements, type Requirements } from './runService';
import { toast } from '@/stores/ui';

export function InputControl({ f, value, onChange, id }: { f: InputField; value: Value; onChange: (v: Value) => void; id: string }) {
  if (f.type === 'bool')
    return (
      <label className="flex h-8 items-center gap-2 text-[13px]">
        <input id={id} type="checkbox" className="size-4 accent-[var(--accent)]" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        {f.label}
      </label>
    );
  if (f.options?.length)
    return (
      <Select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
        {f.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    );
  if (f.type === 'number')
    return <Input id={id} type="number" inputMode="decimal" min={f.min} max={f.max} step="any" value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
  return <Input id={id} value={String(value ?? '')} maxLength={2000} onChange={(e) => onChange(e.target.value)} />;
}

export function RunDialog({ program, open, onClose, onResult, persisted, initialInputs }: { program: Program; open: boolean; onClose: () => void; onResult: (r: RunResult, run?: RunRow) => void; persisted: boolean; initialInputs?: Record<string, Value> }) {
  const [req, setReq] = useState<Requirements | null>(null);
  const [inputs, setInputs] = useState<Record<string, Value>>({});
  const [phase, setPhase] = useState<'loading' | 'waiting' | 'running'>('loading');
  const cancelRef = useRef<() => void>(() => {});
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const refresh = async () => {
    const r = await gatherRequirements(program);
    setReq(r);
    return r;
  };

  useEffect(() => {
    if (!open) return;
    setPhase('loading');
    refresh().then((r) => {
      setInputs(Object.fromEntries(r.compiled.manifest.inputs.map((f) => [f.name, initialInputs && f.name in initialInputs ? initialInputs[f.name] : f.default])));
      setPhase('waiting');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, program]);

  if (!open) return null;
  const m = req?.compiled.manifest;
  const missingData = m?.datasets.filter((d) => !req!.datasets[d.source]) ?? [];
  const missingForms = m?.forms.filter((f) => !req!.forms[f.formId]) ?? [];
  const ok = req?.compiled.ok && !missingData.length && !missingForms.length;

  const run = async () => {
    setPhase('running');
    try {
      const ex = await execute({ program, inputs, mode: 'run', persisted });
      cancelRef.current = ex.handle.cancel;
      const out = await ex.done;
      if ('diagnostics' in out) {
        toast('error', 'Program has errors', out.diagnostics[0]?.message);
        setPhase('waiting');
        return;
      }
      onResult(out.result, out.run);
      onClose();
    } catch (e) {
      toast('error', 'Run failed to start', e instanceof Error ? e.message : String(e));
      setPhase('waiting');
    }
  };

  const upload = async (source: string, kind: 'csv' | 'json', file?: File) => {
    if (!file) return;
    try {
      await importDataset(file.name, source, await readFileText(file), kind);
      toast('success', `Attached ${file.name} as “${source}”`);
      await refresh();
    } catch (e) {
      toast('error', 'Could not read the file', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (phase === 'running') cancelRef.current();
        onClose();
      }}
      title={`Run “${program.name}”`}
      footer={
        phase === 'running' ? (
          <Button variant="danger" icon={<Square className="size-3.5" />} onClick={() => cancelRef.current()}>
            Cancel run
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button variant="exec" icon={<Play className="size-3.5" />} disabled={!ok || phase !== 'waiting'} onClick={run}>
              Run program
            </Button>
          </>
        )
      }
    >
      <div aria-live="polite" className="sr-only">
        {phase === 'running' ? 'Running' : phase === 'waiting' ? 'Waiting for input' : 'Validating'}
      </div>
      {phase === 'loading' || !req ? (
        <p className="text-muted">Validating…</p>
      ) : !req.compiled.ok ? (
        <div className="space-y-2">
          <p className="text-[13px]">The program has problems that must be fixed before it can run:</p>
          <DiagnosticsList diagnostics={req.compiled.diagnostics.filter((d) => d.severity === 'error')} instructions={req.compiled.program.instructions} />
        </div>
      ) : (
        <div className="space-y-5">
          <p className="flex items-center gap-2 text-[12.5px] text-muted">
            <Badge tone="exec">✓ Valid</Badge> {req.compiled.program.instructions.length} instructions · runs locally in your browser
            {m!.capabilities.length > 0 && <> · may {m!.capabilities.map((c) => (c === 'notify' ? 'show notifications' : c === 'storage' ? 'save values on this device' : 'prepare files to download')).join(', ')}</>}
          </p>
          {m!.inputs.length > 0 && (
            <fieldset className="space-y-3">
              <legend className="mb-2 text-[13px] font-semibold">Inputs</legend>
              {m!.inputs.map((f) => (
                <Field key={f.name} label={f.type === 'bool' ? 'Option' : f.label} htmlFor={`in-${f.name}`} hint={<span className="font-mono">{f.name}</span>}>
                  <InputControl id={`in-${f.name}`} f={f} value={inputs[f.name]} onChange={(v) => setInputs((s) => ({ ...s, [f.name]: v }))} />
                </Field>
              ))}
            </fieldset>
          )}
          {m!.datasets.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-[13px] font-semibold">Datasets</legend>
              {m!.datasets.map((d) => {
                const row = req.datasets[d.source];
                const sample = SAMPLE_DATASETS.find((s) => s.source === d.source);
                return (
                  <div key={d.source} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-bg/40 px-3 py-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-[13px] font-medium">
                        <Database className="size-3.5 text-cat-data" aria-hidden /> <span className="font-mono">{d.source}</span>
                      </p>
                      <p className="text-[12px] text-muted">
                        {row ? (
                          <>
                            {row.name} · {row.rowCount.toLocaleString()} rows {row.sample && <Badge tone="accent">sample data</Badge>}
                          </>
                        ) : (
                          <span className="text-warn">No file attached yet</span>
                        )}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {sample && !row && (
                        <Button size="sm" onClick={async () => (await loadSampleDataset(d.source), refresh())}>
                          Use sample (fictional)
                        </Button>
                      )}
                      <input ref={(el) => void (fileRefs.current[d.source] = el)} type="file" accept={d.kind === 'csv' ? '.csv,text/csv' : '.json,application/json'} className="hidden" onChange={(e) => upload(d.source, d.kind, e.target.files?.[0])} />
                      <Button size="sm" icon={<FileUp className="size-3.5" />} onClick={() => fileRefs.current[d.source]?.click()}>
                        {row ? 'Replace' : 'Attach file'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </fieldset>
          )}
          {m!.forms.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-[13px] font-semibold">Form submissions</legend>
              {m!.forms.map((f) => (
                <div key={f.formId} className="flex items-center justify-between rounded-md border border-line bg-bg/40 px-3 py-2 text-[13px]">
                  <span className="flex items-center gap-1.5">
                    <ClipboardList className="size-3.5 text-cat-input" aria-hidden /> <span className="font-mono">{f.formId}</span> · {req.forms[f.formId] ?? 0} verified submission{req.forms[f.formId] === 1 ? '' : 's'}
                  </span>
                  {!req.forms[f.formId] && (
                    <Link to="/app/forms" className="text-[12.5px] text-accent underline">
                      Scan forms
                    </Link>
                  )}
                </div>
              ))}
            </fieldset>
          )}
          {m!.inputs.length === 0 && m!.datasets.length === 0 && m!.forms.length === 0 && <p className="text-[13px] text-muted">This program needs no inputs.</p>}
          {phase === 'running' && <p className="text-[13px] text-info">Running in a background worker…</p>}
        </div>
      )}
    </Dialog>
  );
}
