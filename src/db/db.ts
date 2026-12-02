import Dexie, { type EntityTable } from 'dexie';
import type { Instruction, Program, Value, ValueRecord } from '@/core/language/types';
import type { ColumnInfo, ColumnType } from '@/core/data/datasets';
import type { Output, RunStatus, RuntimeErrorInfo, TraceEvent } from '@/core/runtime/types';
import type { FormSchema } from '@/core/forms/forms';
import type { FieldReading } from '@/core/forms/omr';
import type { SourceMapEntry } from '@/core/optical/reconstruct';

export interface ProgramRow {
  id: string;
  name: string;
  updatedAt: string;
  program: Program;
  isTemplate?: boolean;
  /** Template id this program was created from, if any. */
  origin?: string;
}

export type RevisionKind = 'snapshot' | 'auto' | 'scan' | 'restore' | 'import' | 'run' | 'created';

export interface RevisionRow {
  id: string;
  programId: string;
  createdAt: string;
  label: string;
  kind: RevisionKind;
  program: Program;
  semanticHash: string;
  instructionCount: number;
}

export interface RunRow {
  id: string;
  programId: string;
  programName: string;
  revisionId?: string;
  semanticHash: string;
  startedAt: string;
  durationMs: number;
  status: RunStatus;
  steps: number;
  instructionsExecuted: number;
  outputs: Output[];
  trace: TraceEvent[];
  traceTruncated: boolean;
  error?: RuntimeErrorInfo;
  inputs: Record<string, Value>;
  datasets: Array<{ source: string; name: string; rows: number }>;
  now: string;
  mode: 'run' | 'debug' | 'app';
  sample?: boolean;
}

export interface DatasetRow {
  id: string;
  name: string;
  /** Slot name programs refer to (READ_CSV source). */
  source: string;
  kind: 'csv' | 'json';
  raw: string;
  rows: ValueRecord[] | Value;
  columns: ColumnInfo[];
  overrides: Record<string, ColumnType>;
  rowCount: number;
  bytes: number;
  sample: boolean;
  createdAt: string;
  warnings: string[];
}

export interface FormRow {
  id: string;
  schema: FormSchema;
  updatedAt: string;
  builtin: boolean;
}

export interface SubmissionRow {
  id: string;
  formId: string;
  formVersion: number;
  values: ValueRecord;
  fields: Array<Pick<FieldReading, 'fieldId' | 'status' | 'confidence'>>;
  createdAt: string;
  source: 'scan' | 'manual' | 'sample';
  scanId?: string;
}

export interface KVRow {
  programId: string;
  key: string;
  value: Value;
  updatedAt: string;
}

export interface ScanRow {
  id: string;
  createdAt: string;
  image: Blob;
  width: number;
  height: number;
  mode: 'cards' | 'sheet' | 'form' | 'empty';
  cardCount: number;
  programId?: string;
  sample: boolean;
  label: string;
}

export interface SourceMapRow {
  programId: string;
  scanId: string;
  map: Record<string, SourceMapEntry>;
  updatedAt: string;
}

export interface DeckRow {
  id: string;
  name: string;
  cards: Instruction[];
  updatedAt: string;
}

export class PaperDB extends Dexie {
  programs!: EntityTable<ProgramRow, 'id'>;
  revisions!: EntityTable<RevisionRow, 'id'>;
  runs!: EntityTable<RunRow, 'id'>;
  datasets!: EntityTable<DatasetRow, 'id'>;
  forms!: EntityTable<FormRow, 'id'>;
  submissions!: EntityTable<SubmissionRow, 'id'>;
  kv!: Dexie.Table<KVRow, [string, string]>;
  scans!: EntityTable<ScanRow, 'id'>;
  sourcemaps!: EntityTable<SourceMapRow, 'programId'>;
  decks!: EntityTable<DeckRow, 'id'>;

  constructor(name = 'paperos') {
    super(name);
    this.version(1).stores({
      programs: '&id, name, updatedAt, isTemplate',
      revisions: '&id, programId, createdAt, [programId+createdAt]',
      runs: '&id, programId, startedAt, status',
      datasets: '&id, source, name, createdAt',
      forms: '&id, updatedAt',
      submissions: '&id, formId, createdAt',
      kv: '&[programId+key], programId',
      scans: '&id, createdAt, programId',
      sourcemaps: '&programId',
      decks: '&id, updatedAt',
    });
  }
}

export const db = new PaperDB();

export async function storageAvailable(): Promise<boolean> {
  try {
    await db.open();
    return true;
  } catch {
    return false;
  }
}
