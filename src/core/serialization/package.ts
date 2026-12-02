import { z } from 'zod';
import { compile, type Manifest } from '../compiler/compile';
import { PROGRAM_FORMAT, PROGRAM_SCHEMA_VERSION, type Program } from '../language/types';
import { instructionsHash, normalizeProgram, programHash } from './canonical';

/** Digital `.paperos` package. Same canonical program as printed packages. */
export const PACKAGE_FORMAT = 'paperos.package';
export const PACKAGE_VERSION = 1;
export const MAX_PACKAGE_BYTES = 2 * 1024 * 1024;

export interface PaperPackage {
  format: typeof PACKAGE_FORMAT;
  formatVersion: typeof PACKAGE_VERSION;
  program: Program;
  manifest: Pick<Manifest, 'inputs' | 'datasets' | 'forms' | 'capabilities' | 'modules'> & { app?: Manifest['app'] };
  programHash: string;
  instructionsHash: string;
  createdAt: string;
  generator: string;
}

const argValue = z.union([z.string().max(2000), z.number().finite(), z.boolean()]);
const instructionSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,24}$/), op: z.string().regex(/^[A-Z_]{2,24}$/), args: z.record(z.string().max(40), argValue) });
export const programSchema = z.object({
  format: z.literal(PROGRAM_FORMAT),
  schemaVersion: z.literal(PROGRAM_SCHEMA_VERSION),
  id: z.string().min(1).max(40),
  name: z.string().max(120),
  description: z.string().max(1000),
  instructions: z.array(instructionSchema).max(2000),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});
const packageSchema = z.object({
  format: z.literal(PACKAGE_FORMAT),
  formatVersion: z.number().int(),
  program: programSchema,
  programHash: z.string().regex(/^[0-9a-f]{64}$/),
  instructionsHash: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: z.string().max(40),
  generator: z.string().max(80),
  manifest: z.unknown(),
});

export function createPackage(p: Program): PaperPackage {
  const program = normalizeProgram(p);
  const c = compile(program);
  const { inputs, datasets, forms, capabilities, modules, app } = c.manifest;
  return {
    format: PACKAGE_FORMAT,
    formatVersion: PACKAGE_VERSION,
    program,
    manifest: { inputs, datasets, forms, capabilities, modules, app },
    programHash: programHash(program),
    instructionsHash: instructionsHash(program.instructions),
    createdAt: new Date().toISOString(),
    generator: 'PaperOS 1.0',
  };
}

export function serializePackage(pkg: PaperPackage): string {
  return JSON.stringify(pkg, null, 2);
}

export type ImportResult = { ok: true; program: Program; pkg: PaperPackage; warnings: string[] } | { ok: false; error: string };

/** Validates untrusted package text. The program is re-derived; the embedded manifest is ignored. */
export function importPackage(text: string): ImportResult {
  if (text.length > MAX_PACKAGE_BYTES) return { ok: false, error: 'The file is larger than 2 MB, which is too large for a PaperOS package.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The file is not valid JSON.' };
  }
  // A bare program file is also accepted.
  if (raw && typeof raw === 'object' && (raw as { format?: unknown }).format === PROGRAM_FORMAT) {
    const pr = programSchema.safeParse(raw);
    if (!pr.success) return { ok: false, error: `The program file is malformed: ${pr.error.issues[0]?.path.join('.')} ${pr.error.issues[0]?.message}` };
    const program = normalizeProgram(pr.data as Program);
    return { ok: true, program, pkg: createPackage(program), warnings: ['Imported a bare program file (no package checksum to verify).'] };
  }
  const r = packageSchema.safeParse(raw);
  if (!r.success) {
    const f = (raw as { formatVersion?: unknown })?.formatVersion;
    if ((raw as { format?: unknown })?.format === PACKAGE_FORMAT && typeof f === 'number' && f > PACKAGE_VERSION)
      return { ok: false, error: `This package uses format version ${f}; this PaperOS supports version ${PACKAGE_VERSION}. Update PaperOS to open it.` };
    const iss = r.error.issues[0];
    return { ok: false, error: `The package is malformed: ${iss?.path.join('.') || 'file'} — ${iss?.message}` };
  }
  if (r.data.formatVersion !== PACKAGE_VERSION) return { ok: false, error: `Unsupported package version ${r.data.formatVersion}.` };
  const program = normalizeProgram(r.data.program as Program);
  if (instructionsHash(program.instructions) !== r.data.instructionsHash)
    return { ok: false, error: 'The package checksum does not match its instructions. The file was changed or damaged after it was created.' };
  const warnings: string[] = [];
  if (programHash(program) !== r.data.programHash) warnings.push('The program name or id differs from when the package was created.');
  return { ok: true, program, pkg: { ...(r.data as unknown as PaperPackage), program }, warnings };
}
