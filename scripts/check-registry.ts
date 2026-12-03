/**
 * Instruction consistency check (used by the Kiro "Instruction Consistency" hook and CI).
 * For every registry op verifies: runtime handler, example parses to that op, a default card
 * prints within payload limits, card payload round-trips, docs are current, tests mention it.
 * Exit code 1 on any problem. Run: npx tsx scripts/check-registry.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OPCODES, REGISTRY, defaultArgs } from '../src/core/language/registry';
import { parseSource } from '../src/core/serialization/source';
import { cardMarkup } from '../src/core/print/cards';
import { decodeCard, encodeCard } from '../src/core/optical/payload';
import { normalizeInstruction } from '../src/core/serialization/canonical';
import { renderReference } from './gen-instruction-docs';

const problems: string[] = [];
const machine = readFileSync('src/core/runtime/machine.ts', 'utf8');
const compiler = readFileSync('src/core/compiler/compile.ts', 'utf8');
const CONTROL = new Set(['IF', 'ELSE', 'END_IF', 'REPEAT', 'END_REPEAT', 'FOR_EACH', 'END_FOR_EACH', 'CALL', 'END', 'END_MODULE']);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}
const testText = walk('tests').map((f) => readFileSync(f, 'utf8')).join('\n') + readFileSync('src/core/library/templates.ts', 'utf8');

for (const op of OPCODES) {
  const spec = REGISTRY[op];
  if (CONTROL.has(op)) {
    if (!compiler.includes(`case '${op}'`)) problems.push(`${op}: control op has no bytecode emission in compile.ts`);
  } else if (!machine.includes(`case '${op}'`)) problems.push(`${op}: no runtime handler in machine.ts`);
  const parsed = parseSource(spec.example);
  if (parsed.errors.length || parsed.instructions[0]?.op !== op) problems.push(`${op}: example does not parse: ${spec.example} ${parsed.errors.map((e) => e.message).join('; ')}`);
  for (const p of spec.params) if (!p.description || !p.label) problems.push(`${op}.${p.name}: missing label/description`);
  if (spec.params.some((p) => p.kind === 'enum' && !p.options?.length)) problems.push(`${op}: enum param without options`);
  const ins = { id: 'chk0001', op, args: { ...defaultArgs(op), ...parsed.instructions[0]?.args } };
  const card = cardMarkup(ins, { programId: 'pcheck000000', deckSize: 40 });
  if (!card.ok) problems.push(`${op}: example card not printable: ${card.problem}`);
  const rt = decodeCard(encodeCard({ instruction: ins }));
  if (!rt.ok || JSON.stringify(rt.value.instruction) !== JSON.stringify(normalizeInstruction(ins))) problems.push(`${op}: card payload does not round-trip`);
  if (!new RegExp(`['"\`]${op}['"\`]`).test(testText)) problems.push(`${op}: not referenced by any test or template`);
}
let docs = '';
try {
  docs = readFileSync('docs/INSTRUCTION_REFERENCE.md', 'utf8');
} catch {
  /* missing */
}
// Git on Windows (core.autocrlf=true) may check the file out with CRLF; compare content, not line endings.
const lf = (s: string) => s.replace(/\r\n?/g, '\n');
if (lf(docs) !== lf(renderReference())) problems.push('docs/INSTRUCTION_REFERENCE.md is out of date — run: npm run docs:instructions');

if (problems.length) {
  console.error(`Instruction consistency check FAILED (${problems.length}):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log(`Instruction consistency check passed for ${OPCODES.length} instructions.`);
