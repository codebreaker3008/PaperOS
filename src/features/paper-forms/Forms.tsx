import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Printer, ScanLine, Plus, Trash2, Download, Images, Save, Copy, ImageUp, Camera, Play } from 'lucide-react';
import { db } from '@/db/db';
import { createProgram, normalizeSubmission, saveForm } from '@/db/repo';
import { formSVG, validateFormSchema, type FieldKind, type FormField, type FormSchema } from '@/core/forms/forms';
import { readForm, type FieldReading, type FormReading } from '@/core/forms/omr';
import { makeId, type Value, type ValueRecord } from '@/core/language/types';
import { toCSV } from '@/core/runtime/tableops';
import { getTemplate, instantiateTemplate } from '@/core/library/templates';
import { detectInWorker } from '@/lib/workers';
import { downloadText, imageDataFromBlob, printPages, svgDataUrl, timeAgo } from '@/lib/files';
import { useCamera } from '@/hooks/useCamera';
import { toast } from '@/stores/ui';
import { Badge, Button, EmptyState, Field, IconButton, Input, PageHeader, Select, Tabs, cx } from '@/components/ui';
import { TableView } from '@/components/program';
import { Overlay } from '@/features/scanner/Overlay';
import { SAMPLE_IMAGES, fetchSample } from '@/features/scanner/samples';

type Tab = 'forms' | 'scan' | 'submissions';

export default function Forms() {
  const forms = useLiveQuery(() => db.forms.toArray(), []);
  const [tab, setTab] = useState<Tab>('forms');
  const [formId, setFormId] = useState('survey-v1');
  const form = forms?.find((f) => f.id === formId) ?? forms?.[0];
  return (
    <>
      <PageHeader
        title="PaperForms"
        description="Printable forms whose filled bubbles become program input. Checkboxes, choices, numbers and dates are read optically; handwriting is typed in during verification."
        actions={
          <Tabs<Tab>
            label="PaperForms section"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'forms', label: 'Forms', icon: <ClipboardList className="size-3.5" /> },
              { id: 'scan', label: 'Scan filled form', icon: <ScanLine className="size-3.5" /> },
              { id: 'submissions', label: 'Submissions', icon: <Save className="size-3.5" /> },
            ]}
          />
        }
      />
      {tab === 'forms' && <FormsTab forms={forms?.map((f) => ({ schema: f.schema, builtin: f.builtin })) ?? []} selected={form?.schema} onSelect={setFormId} />}
      {tab === 'scan' && <ScanTab forms={forms?.map((f) => f.schema) ?? []} onSaved={() => setTab('submissions')} />}
      {tab === 'submissions' && <SubmissionsTab forms={forms?.map((f) => f.schema) ?? []} selected={form?.schema} onSelect={setFormId} />}
    </>
  );
}

function FormsTab({ forms, selected, onSelect }: { forms: Array<{ schema: FormSchema; builtin: boolean }>; selected?: FormSchema; onSelect: (id: string) => void }) {
  const [draft, setDraft] = useState<FormSchema | null>(null);
  const svg = useMemo(() => (draft ?? selected ? formSVG((draft ?? selected)!) : ''), [draft, selected]);
  const validation = draft ? validateFormSchema(draft) : null;
  const builtin = forms.find((f) => f.schema.id === selected?.id)?.builtin;
  const setField = (k: number, patch: Partial<FormField>) => draft && setDraft({ ...draft, fields: draft.fields.map((f, i) => (i === k ? { ...f, ...patch } : f)) });
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <aside className="space-y-3">
        <section className="rounded-lg border border-line bg-surface">
          <header className="flex h-10 items-center justify-between border-b border-line px-3 text-[13px] font-semibold">
            Forms
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setDraft({ id: `form-${makeId().slice(0, 4)}`, version: 1, title: 'New form', description: '', fields: [{ id: 'answer', label: 'Your answer', kind: 'choice', options: ['Yes', 'No'] }] })}>
              New
            </Button>
          </header>
          <ul className="p-1">
            {forms.map((f) => (
              <li key={f.schema.id}>
                <button type="button" onClick={() => (setDraft(null), onSelect(f.schema.id))} className={cx('w-full rounded px-2 py-1.5 text-left', selected?.id === f.schema.id && !draft ? 'bg-surface-3' : 'hover:bg-surface-2')}>
                  <span className="block text-[13px] font-medium">{f.schema.title}</span>
                  <span className="block font-mono text-[11px] text-muted">
                    {f.schema.id} v{f.schema.version} · {f.schema.fields.length} fields {f.builtin && '· built-in'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        {selected && !draft && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<Printer className="size-3.5" />} onClick={() => printPages([{ svg, widthMM: 210, heightMM: 297 }])}>
              Print form
            </Button>
            <Button icon={<Download className="size-3.5" />} onClick={() => downloadText(`${selected.id}.svg`, svg, 'image/svg+xml')}>
              SVG
            </Button>
            <Button icon={builtin ? <Copy className="size-3.5" /> : undefined} onClick={() => setDraft(builtin ? { ...selected, id: `${selected.id}-copy`, title: `${selected.title} (copy)` } : { ...selected, version: selected.version + 1 })}>
              {builtin ? 'Duplicate to edit' : 'Edit (new version)'}
            </Button>
          </div>
        )}
      </aside>
      <section className="grid min-w-0 gap-4 xl:grid-cols-[1fr_420px]">
        {draft && (
          <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
            <div className="grid grid-cols-[1fr_120px_70px] gap-2">
              <Field label="Title" htmlFor="fm-title">
                <Input id="fm-title" value={draft.title} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </Field>
              <Field label="Form id" htmlFor="fm-id">
                <Input id="fm-id" className="font-mono" value={draft.id} maxLength={40} onChange={(e) => setDraft({ ...draft, id: e.target.value.replace(/[^A-Za-z0-9_-]/g, '') })} />
              </Field>
              <Field label="Version" htmlFor="fm-v">
                <Input id="fm-v" type="number" min={1} value={draft.version} onChange={(e) => setDraft({ ...draft, version: Math.max(1, Number(e.target.value) || 1) })} />
              </Field>
            </div>
            <Field label="Description" htmlFor="fm-desc">
              <Input id="fm-desc" value={draft.description ?? ''} maxLength={140} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </Field>
            <ol className="space-y-2">
              {draft.fields.map((f, k) => (
                <li key={k} className="rounded-md border border-line bg-bg/40 p-2">
                  <div className="grid grid-cols-[1fr_110px_120px_auto] items-end gap-2">
                    <Field label="Label" htmlFor={`ff-l-${k}`}>
                      <Input id={`ff-l-${k}`} value={f.label} maxLength={60} onChange={(e) => setField(k, { label: e.target.value })} />
                    </Field>
                    <Field label="Field id" htmlFor={`ff-i-${k}`}>
                      <Input id={`ff-i-${k}`} className="font-mono" value={f.id} onChange={(e) => setField(k, { id: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })} />
                    </Field>
                    <Field label="Kind" htmlFor={`ff-k-${k}`}>
                      <Select id={`ff-k-${k}`} value={f.kind} onChange={(e) => setField(k, { kind: e.target.value as FieldKind, options: e.target.value === 'choice' ? f.options ?? ['A', 'B'] : undefined, digits: e.target.value === 'number' ? 2 : undefined, year: e.target.value === 'date' ? new Date().getFullYear() : undefined })}>
                        <option value="choice">Choice</option>
                        <option value="checkbox">Checkbox</option>
                        <option value="number">Number (bubbles)</option>
                        <option value="date">Date (bubbles)</option>
                        <option value="text">Text (typed in)</option>
                      </Select>
                    </Field>
                    <IconButton label={`Remove field ${f.label}`} onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, i) => i !== k) })}>
                      <Trash2 className="size-4" />
                    </IconButton>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[12.5px]">
                    {f.kind === 'choice' && (
                      <label className="flex-1">
                        Options (comma-separated, 2–6)
                        <Input value={(f.options ?? []).join(', ')} onChange={(e) => setField(k, { options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6) })} />
                      </label>
                    )}
                    {f.kind === 'number' && (
                      <label>
                        Digits{' '}
                        <Select value={f.digits ?? 2} onChange={(e) => setField(k, { digits: Number(e.target.value) })} className="inline-block w-16">
                          {[1, 2, 3, 4].map((d) => (
                            <option key={d}>{d}</option>
                          ))}
                        </Select>
                      </label>
                    )}
                    {f.kind === 'date' && (
                      <label>
                        Year{' '}
                        <Input type="number" value={f.year ?? 2026} onChange={(e) => setField(k, { year: Number(e.target.value) })} className="inline-block w-24" />
                      </label>
                    )}
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" className="accent-[var(--accent)]" checked={!!f.required} onChange={(e) => setField(k, { required: e.target.checked })} /> Required
                    </label>
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setDraft({ ...draft, fields: [...draft.fields, { id: `field${draft.fields.length + 1}`, label: 'New question', kind: 'checkbox' }] })}>
                Add field
              </Button>
              <div className="flex-1" />
              {validation && !validation.ok && <span className="text-[12.5px] text-error">{validation.error}</span>}
              <Button variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!validation?.ok}
                onClick={async () => {
                  try {
                    await saveForm(draft);
                    onSelect(draft.id);
                    setDraft(null);
                    toast('success', 'Form saved');
                  } catch (e) {
                    toast('error', 'Could not save', e instanceof Error ? e.message : String(e));
                  }
                }}
              >
                Save form
              </Button>
            </div>
          </div>
        )}
        {svg && (
          <figure className={cx(!draft && 'xl:col-span-2')}>
            <img src={svgDataUrl(svg)} alt="Form preview" className="mx-auto w-full max-w-[520px] rounded-sm border border-line bg-white shadow-[var(--shadow)]" style={{ aspectRatio: '210 / 297' }} />
            <figcaption className="mt-1 text-center text-[12px] text-muted">Four corner codes align the page; the schema code lets another PaperOS read the form without this device.</figcaption>
          </figure>
        )}
      </section>
    </div>
  );
}

function ScanTab({ forms, onSaved }: { forms: FormSchema[]; onSaved: () => void }) {
  const [img, setImg] = useState<{ url: string; w: number; h: number; sample: boolean } | null>(null);
  const [reading, setReading] = useState<FormReading | null>(null);
  const [values, setValues] = useState<ValueRecord>({});
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const cam = useCamera();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!camOn) cam.stop();
  }, [camOn, cam]);

  const process = async (blob: Blob, sample: boolean) => {
    setBusy(true);
    try {
      const { data, blob: stored } = await imageDataFromBlob(blob);
      const { detections } = await detectInWorker(data, 0, true);
      const r = readForm(data, detections, forms);
      setImg({ url: URL.createObjectURL(stored), w: data.width, h: data.height, sample });
      setReading(r);
      setValues({ ...r.values });
      setConfirmed(new Set());
    } catch (e) {
      toast('error', 'Could not read the form', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const needs = (f: FieldReading) => (f.status === 'uncertain' || f.status === 'multiple' || f.status === 'manual') && !confirmed.has(f.fieldId);
  const schema = reading?.schema;
  const requiredMissing = schema?.fields.filter((f) => f.required && (values[f.id] === null || values[f.id] === undefined || values[f.id] === '')) ?? [];
  const pending = reading?.fields.filter((f) => needs(f) && f.status !== 'manual') ?? [];

  const save = async () => {
    if (!schema || !reading) return;
    await db.submissions.add({ id: makeId('f'), formId: schema.id, formVersion: schema.version, values: normalizeSubmission(schema, values), fields: reading.fields.map((f) => ({ fieldId: f.fieldId, status: confirmed.has(f.fieldId) ? 'ok' : f.status, confidence: f.confidence })), createdAt: new Date().toISOString(), source: img?.sample ? 'sample' : 'scan' });
    if (!forms.some((f) => f.id === schema.id)) await saveForm(schema).catch(() => undefined);
    toast('success', 'Submission saved', `Available to programs through READ_FORM form="${schema.id}".`);
    setReading(null);
    setImg(null);
    onSaved();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
      <section className="min-w-0 rounded-lg border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => (e.target.files?.[0] && process(e.target.files[0], false), (e.target.value = ''))} />
          <Button size="sm" variant="primary" icon={<ImageUp className="size-3.5" />} onClick={() => fileRef.current?.click()} busy={busy}>
            Upload photo
          </Button>
          <Button size="sm" icon={<Camera className="size-3.5" />} onClick={() => (setCamOn(true), cam.start())}>
            Camera
          </Button>
          {SAMPLE_IMAGES.filter((s) => s.mode === 'form').map((s) => (
            <Button key={s.file} size="sm" variant="ghost" icon={<Images className="size-3.5" />} onClick={async () => process(await fetchSample(s.file), true)}>
              Sample: {s.title} (synthetic)
            </Button>
          ))}
        </div>
        <div className="relative flex min-h-[360px] items-center justify-center p-3">
          {camOn && cam.state === 'live' && !img ? (
            <div className="text-center">
              <video ref={cam.videoRef} playsInline muted className="max-h-[60vh] rounded" />
              <Button className="mt-2" variant="exec" onClick={async () => {
                const f = await cam.grab(2600);
                if (f) {
                  setCamOn(false);
                  process(f.blob, false);
                }
              }}>
                Capture form
              </Button>
            </div>
          ) : img ? (
            <div className="relative inline-block">
              <img src={img.url} alt="Filled form" className="block max-h-[70vh] max-w-full rounded" />
              {reading?.ok && (
                <Overlay
                  width={img.w}
                  height={img.h}
                  items={reading.fields.filter((f) => f.region).map((f) => ({ key: f.fieldId, quad: f.region!, tone: f.status === 'ok' || f.status === 'empty' || confirmed.has(f.fieldId) ? 'ok' : f.status === 'manual' ? 'muted' : f.status === 'multiple' ? 'error' : 'warn', label: f.label }))}
                />
              )}
            </div>
          ) : (
            <div className="text-center text-[13px] text-muted">
              {camOn && cam.error ? <p className="text-warn">{cam.error}</p> : <video ref={cam.videoRef} className="hidden" />}
              <p>Photograph the whole page flat, with all four corner codes visible.</p>
            </div>
          )}
        </div>
      </section>
      <aside className="rounded-lg border border-line bg-surface">
        {!reading ? (
          <EmptyState icon={<ScanLine className="size-7" />} title="No form scanned yet">
            Fill a printed form with a dark pen, then upload a photo. Uncertain marks are never guessed — you confirm them.
          </EmptyState>
        ) : !reading.ok ? (
          <div className="p-3 text-[13px]">
            <p className="font-medium text-error">The form could not be read</p>
            <ul className="mt-1 list-disc pl-4 text-muted">
              {reading.issues.map((i, k) => (
                <li key={k}>{i}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div>
            <div className="border-b border-line p-3">
              <p className="text-[13px] font-semibold">
                {schema!.title} <span className="font-mono text-[11px] text-muted">{schema!.id} v{schema!.version}</span>
              </p>
              <p className="text-[12px] text-muted">
                {img?.sample && <Badge tone="accent">synthetic sample</Badge>} {reading.fields.filter((f) => f.status === 'ok').length} fields read · {pending.length} to confirm · {reading.fields.filter((f) => f.status === 'manual').length} to type
              </p>
            </div>
            <ol className="divide-y divide-line/60">
              {reading.fields.map((f) => {
                const def = schema!.fields.find((x) => x.id === f.fieldId)!;
                return (
                  <li key={f.fieldId} className={cx('p-3', needs(f) && f.status !== 'manual' && 'bg-warn-bg/40')}>
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor={`fv-${f.fieldId}`} className="text-[13px] font-medium">
                        {f.label}
                        {def.required && <span className="text-error"> *</span>}
                      </label>
                      <Badge tone={f.status === 'ok' || confirmed.has(f.fieldId) ? 'exec' : f.status === 'manual' ? 'neutral' : f.status === 'empty' ? 'neutral' : f.status === 'multiple' ? 'error' : 'warn'}>
                        {confirmed.has(f.fieldId) ? 'confirmed' : f.status} {f.status !== 'manual' && `· ${Math.round(f.confidence * 100)}%`}
                      </Badge>
                    </div>
                    <FieldValueInput id={`fv-${f.fieldId}`} field={def} value={values[f.fieldId] ?? null} onChange={(v) => (setValues((s) => ({ ...s, [f.fieldId]: v })), setConfirmed((s) => new Set(s).add(f.fieldId)))} />
                    {f.message && <p className="mt-1 text-[11.5px] text-muted">{f.message}</p>}
                    {needs(f) && f.status !== 'manual' && (
                      <Button size="sm" variant="ghost" className="mt-1" onClick={() => setConfirmed((s) => new Set(s).add(f.fieldId))}>
                        Value is correct
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="space-y-2 border-t border-line p-3">
              {requiredMissing.length > 0 && <p className="text-[12px] text-error">Required: {requiredMissing.map((f) => f.label).join(', ')}</p>}
              <Button variant="primary" className="w-full" icon={<Save className="size-3.5" />} disabled={pending.length > 0 || requiredMissing.length > 0} onClick={save}>
                Save verified submission
              </Button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function FieldValueInput({ field, value, onChange, id }: { field: FormField; value: Value; onChange: (v: Value) => void; id: string }) {
  switch (field.kind) {
    case 'checkbox':
      return (
        <label className="flex items-center gap-2 text-[13px]">
          <input id={id} type="checkbox" className="size-4 accent-[var(--accent)]" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> Yes
        </label>
      );
    case 'choice':
      return (
        <Select id={id} value={value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">(no answer)</option>
          {field.options!.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      );
    case 'number':
      return <Input id={id} type="number" value={value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'date':
      return <Input id={id} type="date" value={value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value || null)} />;
    default:
      return <Input id={id} value={value === null ? '' : String(value)} maxLength={200} placeholder="Type what is written" onChange={(e) => onChange(e.target.value || null)} />;
  }
}

function SubmissionsTab({ forms, selected, onSelect }: { forms: FormSchema[]; selected?: FormSchema; onSelect: (id: string) => void }) {
  const nav = useNavigate();
  const subs = useLiveQuery(() => (selected ? db.submissions.where('formId').equals(selected.id).sortBy('createdAt') : []), [selected?.id]);
  const rows = (subs ?? []).map((s) => ({ ...s.values, _source: s.source, _when: timeAgo(s.createdAt) }));
  const columns = selected ? [...selected.fields.map((f) => f.id), '_source', '_when'] : [];
  const addSamples = async () => {
    if (!selected || selected.id !== 'survey-v1') return;
    const sample: ValueRecord[] = [
      { satisfaction: 'Good', rating: 4, recommend: true, visits: 3, visited: '2026-11-02', comment: 'Friendly staff' },
      { satisfaction: 'Excellent', rating: 5, recommend: true, visits: 12, visited: '2026-11-05', comment: null },
      { satisfaction: 'Fair', rating: 3, recommend: false, visits: 1, visited: '2026-11-07', comment: 'Long queue' },
      { satisfaction: 'Good', rating: 4, recommend: true, visits: 6, visited: '2026-11-11', comment: null },
      { satisfaction: 'Poor', rating: 2, recommend: false, visits: 2, visited: '2026-11-19', comment: 'Too noisy' },
    ];
    await db.submissions.bulkAdd(sample.map((v) => ({ id: makeId('f'), formId: 'survey-v1', formVersion: 1, values: v, fields: [], createdAt: new Date().toISOString(), source: 'sample' as const })));
    toast('success', 'Added 5 sample submissions', 'They are marked “sample” and can be deleted.');
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Form" value={selected?.id ?? ''} onChange={(e) => onSelect(e.target.value)} className="w-64">
          {forms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title} ({f.id})
            </option>
          ))}
        </Select>
        <Button size="sm" icon={<Download className="size-3.5" />} disabled={!rows.length} onClick={() => downloadText(`${selected!.id}-submissions.csv`, toCSV((subs ?? []).map((s) => s.values) as Value), 'text/csv')}>
          Export CSV
        </Button>
        {selected?.id === 'survey-v1' && (
          <>
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={addSamples}>
              Add 5 sample submissions
            </Button>
            <Button size="sm" variant="exec" icon={<Play className="size-3.5" />} onClick={async () => {
              const p = await createProgram(instantiateTemplate(getTemplate('survey-processor')!), 'created', 'From PaperForms');
              nav(`/app/studio/${p.id}`);
            }}>
              Process with Survey processor
            </Button>
          </>
        )}
        {rows.length > 0 && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => selected && db.submissions.where('formId').equals(selected.id).delete()}>
            Delete all
          </Button>
        )}
      </div>
      {rows.length ? (
        <TableView columns={columns} rows={rows} caption="Verified submissions" />
      ) : (
        <div className="rounded-lg border border-dashed border-line bg-surface">
          <EmptyState icon={<ClipboardList className="size-8" />} title="No submissions for this form yet">
            Scan a filled form and verify it. Programs read verified submissions with <span className="font-mono">READ_FORM form="{selected?.id}"</span>.
          </EmptyState>
        </div>
      )}
    </div>
  );
}
