import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

/** Synthetic optical benchmark (slow). Writes docs/benchmarks/optical-synthetic.json. */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['tests/optical/benchmark.test.ts'], environment: 'node', env: { PAPEROS_BENCH: '1' }, testTimeout: 1_200_000 },
});
