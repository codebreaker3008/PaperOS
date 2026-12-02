import { db, type DatasetRow, type DeckRow, type FormRow, type KVRow, type ProgramRow, type RevisionKind, type RevisionRow, type RunRow, type SubmissionRow } from './db';
import { makeId, type Program, type Value, type ValueRecord } from '@/core/language/types';
import { normalizeProgram, semanticHash } from '@/core/serialization/canonical';
import { programSchema } from '@/core/serialization/package';
import { buildTable, parseCSVText, parseJSONText, type ColumnType } from '@/core/data/datasets';
import { SAMPLE_DATASETS } from '@/core/library/samples';
import { BUILTIN_FORMS, validateFormSchema, type FormSchema } from '@/core/forms/forms';

// ── Programs & revisions ───────────────────────────────────────

export async function saveProgram(program: Program, extra: Partial<ProgramRow> = {}): Promise<Program> {
  const p = { ...normalizeProgram(program), updatedAt: new Date().toISOString() };
  const prev = await db.programs.get(p.id);
  await db.programs.put({ ...(prev ?? {}), ...extra, id: p.id, name: p.name, updatedAt: p.updatedAt, program: p });
  return p;
}

export async function createProgram(program: Program, kind: RevisionKind = 'created', label = 'Created', extra: Partial<ProgramRow> = {}): Promise<Program> {
  const p = await saveProgram(program, extra);
  await createRevision(p, kind, label, true);
  return p;
}

export async function latestRevision(programId: string): Promise<RevisionRow | undefined> {
  return db.revisions.where('[programId+createdAt]').between([programId, ''], [programId, '\uffff']).last();
}

/** Stores a revision. Automatic kinds are skipped when semantics did not change. */
export async function createRevision(program: Program, kind: RevisionKind, label: string, force = false): Promise<RevisionRow> {
  const hash = semanticHash(program);
  const last = await latestRevision(program.id);
  if (!force && last && last.semanticHash === hash && (kind === 'auto' || kind === 'run')) return last;
  const row: RevisionRow = { id: makeId('r'), programId: program.id, createdAt: new Date().toISOString(), label, kind, program: normalizeProgram(program), semanticHash: hash, instructionCount: program.instructions.length };
  await db.revisions.add(row);
  return row;
}

export async function deleteProgram(id: string): Promise<void> {
  await db.transaction('rw', [db.programs, db.revisions, db.sourcemaps, db.kv], async () => {
    await db.programs.delete(id);
    await db.revisions.where('programId').equals(id).delete();
    await db.sourcemaps.delete(id);
    await db.kv.where('programId').equals(id).delete();
  });
}

export async function duplicateProgram(p: Program, name?: string): Promise<Program> {
  const copy: Program = { ...normalizeProgram(p), id: makeId('p'), name: name ?? `${p.name} (copy)`, createdAt: new Date().toISOString(), instructions: p.instructions.map((i) => ({ ...i, id: makeId(), args: { ...i.args } })) };
  return createProgram(copy, 'created', `Duplicated from “${p.name}”`);
}

// ── Program-local storage (SAVE / LOAD) ────────────────────────

export async function loadStore(programId: string): Promise<Record<string, Value>> {
  const rows = await db.kv.where('programId').equals(programId).toArray();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function applyStoreWrites(programId: string, writes: Record<string, Value>): Promise<void> {
  const now = new Date().toISOString();
  await db.kv.bulkPut(Object.entries(writes).map(([key, value]) => ({ programId, key, value, updatedAt: now })));
}

// ── Datasets ───────────────────────────────────────────────────

export async function importDataset(name: string, source: string, text: string, kind: 'csv' | 'json', sample = false, overrides: Record<string, ColumnType> = {}): Promise<DatasetRow> {
  let row: DatasetRow;
  const base = { id: makeId('d'), name, source, kind, raw: text, overrides, bytes: text.length, sample, createdAt: new Date().toISOString() };
  if (kind === 'csv') {
    const raw = parseCSVText(text);
    const t = buildTable(raw, overrides);
    row = { ...base, rows: t.rows, columns: t.columns, rowCount: t.rows.length, warnings: raw.warnings };
  } else {
    const j = parseJSONText(text);
    row = { ...base, rows: j.value, columns: j.columns, rowCount: Array.isArray(j.value) ? j.value.length : 1, warnings: j.warnings };
  }
  // Replace an existing dataset in the same slot.
  const existing = await db.datasets.where('source').equals(source).first();
  if (existing) row.id = existing.id;
  await db.datasets.put(row);
  return row;
}

export async function retypeDataset(id: string, overrides: Record<string, ColumnType>): Promise<DatasetRow | undefined> {
  const d = await db.datasets.get(id);
  if (!d || d.kind !== 'csv') return d;
  const t = buildTable(parseCSVText(d.raw), overrides);
  const next = { ...d, overrides, rows: t.rows, columns: t.columns, rowCount: t.rows.length };
  await db.datasets.put(next);
  return next;
}

export async function loadSampleDataset(source: string): Promise<DatasetRow | undefined> {
  const s = SAMPLE_DATASETS.find((x) => x.source === source);
  if (!s) return undefined;
  return importDataset(s.title, s.source, s.csv, 'csv', true);
}

export async function datasetsForSources(sources: string[]): Promise<Record<string, DatasetRow | undefined>> {
  const out: Record<string, DatasetRow | undefined> = {};
  for (const s of sources) out[s] = await db.datasets.where('source').equals(s).first();
  return out;
}

// ── Forms ──────────────────────────────────────────────────────

export async function ensureBuiltinForms(): Promise<void> {
  for (const f of BUILTIN_FORMS) {
    const ex = await db.forms.get(f.id);
    if (!ex) await db.forms.put({ id: f.id, schema: f, updatedAt: new Date().toISOString(), builtin: true });
  }
}

export async function saveForm(schema: FormSchema): Promise<void> {
  const v = validateFormSchema(schema);
  if (!v.ok) throw new Error(v.error);
  await db.forms.put({ id: schema.id, schema: v.schema, updatedAt: new Date().toISOString(), builtin: false });
}

export async function formRows(formId: string): Promise<ValueRecord[]> {
  const subs = await db.submissions.where('formId').equals(formId).sortBy('createdAt');
  return subs.map((s) => ({ ...s.values }));
}

/** PaperForms choice fields produce text; numeric-looking choices become numbers for programs. */
export function normalizeSubmission(schema: FormSchema, values: ValueRecord): ValueRecord {
  const out: ValueRecord = {};
  for (const f of schema.fields) {
    const v = values[f.id] ?? null;
    if (f.kind === 'choice' && typeof v === 'string' && f.options?.every((o) => /^-?\d+(\.\d+)?$/.test(o))) out[f.id] = Number(v);
    else out[f.id] = v;
  }
  return out;
}

// ── Runs ───────────────────────────────────────────────────────

export async function saveRun(run: RunRow): Promise<void> {
  // Keep stored runs bounded: trim large outputs.
  const outputs = run.outputs.map((o) => (o.kind === 'table' && o.rows.length > 200 ? { ...o, rows: o.rows.slice(0, 200) } : o.kind === 'file' && o.content.length > 1_000_000 ? { ...o, content: '' } : o));
  await db.runs.put({ ...run, outputs });
  const count = await db.runs.count();
  if (count > 500) {
    const old = await db.runs.orderBy('startedAt').limit(count - 500).primaryKeys();
    await db.runs.bulkDelete(old);
  }
}

// ── Backup ─────────────────────────────────────────────────────

export interface Backup {
  format: 'paperos.backup';
  version: 1;
  createdAt: string;
  programs: ProgramRow[];
  revisions: RevisionRow[];
  datasets: DatasetRow[];
  forms: FormRow[];
  submissions: SubmissionRow[];
  kv: KVRow[];
  decks: DeckRow[];
}

export async function exportBackup(): Promise<Backup> {
  return {
    format: 'paperos.backup',
    version: 1,
    createdAt: new Date().toISOString(),
    programs: await db.programs.toArray(),
    revisions: await db.revisions.toArray(),
    datasets: await db.datasets.toArray(),
    forms: await db.forms.toArray(),
    submissions: await db.submissions.toArray(),
    kv: await db.kv.toArray(),
    decks: await db.decks.toArray(),
  };
}

export async function importBackup(text: string): Promise<{ programs: number }> {
  if (text.length > 60 * 1024 * 1024) throw new Error('Backup file is too large.');
  const b = JSON.parse(text) as Backup;
  if (b?.format !== 'paperos.backup' || b.version !== 1) throw new Error('This is not a PaperOS backup file.');
  const programs = (b.programs ?? []).filter((r) => programSchema.safeParse(r.program).success);
  const revisions = (b.revisions ?? []).filter((r) => programSchema.safeParse(r.program).success);
  const forms = (b.forms ?? []).filter((f) => validateFormSchema(f.schema).ok);
  await db.transaction('rw', [db.programs, db.revisions, db.datasets, db.forms, db.submissions, db.kv, db.decks], async () => {
    await db.programs.bulkPut(programs.map((r) => ({ ...r, program: normalizeProgram(r.program) })));
    await db.revisions.bulkPut(revisions);
    if (Array.isArray(b.datasets)) await db.datasets.bulkPut(b.datasets);
    await db.forms.bulkPut(forms);
    if (Array.isArray(b.submissions)) await db.submissions.bulkPut(b.submissions);
    if (Array.isArray(b.kv)) await db.kv.bulkPut(b.kv);
    if (Array.isArray(b.decks)) await db.decks.bulkPut(b.decks);
  });
  return { programs: programs.length };
}

export async function clearAllData(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()));
}
