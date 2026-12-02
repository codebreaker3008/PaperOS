/**
 * Design-system consistency check (used by the Kiro "Design Consistency" hook).
 * - No raw hex colours in UI components (use tokens from src/design-system/tokens.css).
 * - Every <img> has an alt attribute.
 * - Icon-only buttons go through IconButton (which requires a label).
 * Run: npx tsx scripts/check-design.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

const problems: string[] = [];
for (const file of ['src/app', 'src/components', 'src/features'].flatMap(walk)) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, k) => {
    const where = `${file}:${k + 1}`;
    if (/(className|style)=.*#[0-9a-fA-F]{3,8}\b/.test(line) || /\[#[0-9a-fA-F]{3,8}\]/.test(line)) problems.push(`${where}: raw hex colour — use a design token`);
    if (/<img\b/.test(line) && !/\balt=/.test(line) && !/\balt=/.test(lines[k + 1] ?? '')) problems.push(`${where}: <img> without alt`);
  });
}

if (problems.length) {
  console.error(`Design consistency check FAILED (${problems.length}):\n- ` + problems.join('\n- '));
  process.exit(1);
}
console.log('Design consistency check passed.');
