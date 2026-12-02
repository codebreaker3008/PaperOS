/** Generates docs/INSTRUCTION_REFERENCE.md from the registry. Run: npx tsx scripts/gen-instruction-docs.ts */
import { writeFileSync } from 'node:fs';
import { opsByCategory, OPCODES } from '../src/core/language/registry';
import { FUNCTIONS } from '../src/core/language/functions';

export function renderReference(): string {
  let md = `# PaperCode instruction reference\n\n> Generated from \`src/core/language/registry.ts\` by \`scripts/gen-instruction-docs.ts\`. Do not edit by hand.\n\n${OPCODES.length} instructions in ${opsByCategory().length} categories.\n\n`;
  for (const g of opsByCategory()) {
    md += `## ${g.category.glyph} ${g.category.label}\n\n${g.category.description}\n\n`;
    for (const o of g.ops) {
      md += `### \`${o.op}\` — ${o.name}\n\n${o.summary}\n\n`;
      if (o.params.length) {
        md += `| Setting | Kind | Required | Description |\n|---|---|---|---|\n`;
        for (const p of o.params) md += `| \`${p.name}\` | ${p.kind}${p.options ? ` (${p.options.join(' \\| ')})` : ''} | ${p.required ? 'yes' : `no${p.default !== undefined ? `, default \`${String(p.default)}\`` : ''}`} | ${p.description}${p.maxLength ? ` Max ${p.maxLength} chars.` : ''} |\n`;
        md += '\n';
      }
      const notes = [o.block && `Block card: ${o.block.role} of ${o.block.family}.`, o.topLevelOnly && 'Top level only.', o.unique && 'At most one per program.', o.isInput && 'Value is supplied before the run starts.', o.sideEffect && `Side effect: ${o.sideEffect}.`, o.declares && `Declares/updates the variable in \`${o.declares.param}\`.`].filter(Boolean);
      if (notes.length) md += notes.join(' ') + '\n\n';
      md += '```\n' + o.example + '\n```\n\n';
    }
  }
  md += `## Expression functions\n\n`;
  for (const f of Object.values(FUNCTIONS)) md += `- \`${f.doc.split(' — ')[0]}\` — ${f.doc.split(' — ')[1] ?? ''}\n`;
  return md;
}

if (process.argv[1]?.includes('gen-instruction-docs')) {
  writeFileSync('docs/INSTRUCTION_REFERENCE.md', renderReference());
  console.log(`Wrote docs/INSTRUCTION_REFERENCE.md (${OPCODES.length} instructions).`);
}
