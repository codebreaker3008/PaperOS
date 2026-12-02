// Kiro Stop hook: typecheck + lint. On failure, prints the problems to stderr and exits 1 so
// the agent keeps working and fixes them. Shell-agnostic (works from cmd, PowerShell, bash).
import { spawnSync } from 'node:child_process';

const steps = [
  ['TypeScript', 'npx', ['tsc', '-b']],
  ['ESLint', 'npx', ['eslint', '.', '--max-warnings', '0']],
];
const failures = [];
for (const [name, cmd, args] of steps) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', shell: true });
  if (r.status !== 0) failures.push(`${name} failed:\n${(r.stdout + r.stderr).trim().split('\n').slice(0, 40).join('\n')}`);
}
if (failures.length) {
  process.stderr.write(`Quality gate: fix these before finishing.\n\n${failures.join('\n\n')}\n`);
  process.exit(1);
}
process.stdout.write('Quality gate passed (tsc, eslint).\n');
