/** Canonical PaperCode program model. Every authoring path produces this. */

export const PROGRAM_FORMAT = 'paperos.program' as const;
export const PROGRAM_SCHEMA_VERSION = 1 as const;

export type ArgValue = string | number | boolean;

export interface Instruction {
  /** Stable occurrence identity. Unique within a program. Survives print/scan. */
  id: string;
  op: string;
  args: Record<string, ArgValue>;
}

export interface Program {
  format: typeof PROGRAM_FORMAT;
  schemaVersion: typeof PROGRAM_SCHEMA_VERSION;
  id: string;
  name: string;
  description: string;
  instructions: Instruction[];
  createdAt: string;
  updatedAt: string;
}

/** Runtime values. Records are plain objects; lists are arrays. */
export type Value = null | number | string | boolean | Value[] | { [key: string]: Value };
export type ValueRecord = { [key: string]: Value };

export type StaticType = 'number' | 'text' | 'bool' | 'list' | 'table' | 'record' | 'any' | 'null';

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: Severity;
  code: string;
  message: string;
  hint?: string;
  instructionId?: string;
  /** Zero-based position of the instruction in the program. */
  index?: number;
  param?: string;
}

export function makeId(prefix = ''): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return prefix + out;
}

export function newProgram(name = 'Untitled program', instructions?: Instruction[]): Program {
  const now = new Date().toISOString();
  return {
    format: PROGRAM_FORMAT,
    schemaVersion: PROGRAM_SCHEMA_VERSION,
    id: makeId('p'),
    name,
    description: '',
    instructions: instructions ?? [
      { id: makeId(), op: 'START', args: {} },
      { id: makeId(), op: 'END', args: {} },
    ],
    createdAt: now,
    updatedAt: now,
  };
}
