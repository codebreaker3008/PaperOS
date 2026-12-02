import { describe, expect, it } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { detectCodes } from '../../src/core/optical/decode';
import { reconstruct } from '../../src/core/optical/reconstruct';
import { encodeCard } from '../../src/core/optical/payload';
import { TEMPLATES, instantiateTemplate } from '../../src/core/library/templates';
import { Scene, photograph, rng } from './synth';

/**
 * SYNTHETIC optical benchmark. Run with:  $env:PAPEROS_BENCH=1; npx vitest --run tests/optical/benchmark.test.ts
 * Writes docs/benchmarks/optical-synthetic.json. These numbers describe generated images only.
 */
const RUN = !!process.env.PAPEROS_BENCH;

describe.runIf(RUN)('synthetic optical benchmark', () => {
  it('measures card identification and reconstruction over 50 layouts', async () => {
    const rand = rng(20261202);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    const conditions = ['clean', 'perspective', 'shadow', 'dim-uneven', 'noise-blur'] as const;
    const layouts: Array<{ n: number; condition: string; template: string; cards: number; cols: number; found: number; orderOk: boolean; warned: boolean; issues: string[]; detectMs: number }> = [];
    let observations = 0, identified = 0, misidentified = 0;
    let correctOrder = 0, flagged = 0, silentWrong = 0;
    const latencies: number[] = [];
    for (let n = 0; n < 50; n++) {
      const cond = conditions[n % conditions.length];
      const t = TEMPLATES[n % TEMPLATES.length];
      const p = instantiateTemplate(t);
      const count = 9 + Math.floor(rand() * 4); // 9–12 cards per photo
      const start = Math.floor(rand() * Math.max(1, p.instructions.length - count));
      const ins = p.instructions.slice(start, start + count);
      const cols = pick([3, 3, 4]);
      const gap = 12 + rand() * 8;
      const rows = Math.ceil(ins.length / cols);
      const scene = new Scene(cols * 90 + (cols + 1) * gap, rows * 55 + (rows + 1) * gap, 110 + rand() * 40);
      ins.forEach((i, k) => {
        const x = gap + (k % cols) * (90 + gap) + (rand() - 0.5) * 8;
        const y = gap + Math.floor(k / cols) * (55 + gap) + (rand() - 0.5) * 8;
        scene.card(x, y, (rand() - 0.5) * 10, encodeCard({ instruction: i, programId: p.id, deckSize: ins.length }));
      });
      const cam = {
        px: [1920, 1440] as [number, number],
        rotate: (rand() - 0.5) * 30,
        perspective: cond === 'perspective' ? 0.08 + rand() * 0.06 : rand() * 0.03,
        light: (cond === 'dim-uneven' ? [0.45, 0.8] : [0.92, 1.03]) as [number, number],
        shadows: cond === 'shadow' ? [{ x: scene.width * rand() * 0.5, y: 0, w: scene.width * 0.45, h: scene.height, factor: 0.55 }] : [],
        noise: cond === 'noise-blur' ? 22 : 6,
        blur: cond === 'noise-blur',
        seed: n + 11,
        supersample: 1,
      };
      const { image } = photograph(scene, cam);
      const { detections, ms } = await detectCodes(image);
      latencies.push(ms);
      const r = reconstruct(detections);
      const expectIds = ins.map((i) => i.id);
      const gotIds = r.instructions.map((i) => i.id);
      observations += ins.length;
      const correctSet = new Set(expectIds);
      const found = new Set(r.cards.filter((c) => c.payload).map((c) => c.payload!.instruction.id));
      for (const id of expectIds) if (found.has(id)) identified++;
      for (const id of found) if (!correctSet.has(id)) misidentified++;
      const orderOk = JSON.stringify(gotIds) === JSON.stringify(expectIds);
      if (orderOk) correctOrder++;
      const warned = r.blocking || r.needsReview;
      if (!orderOk && warned) flagged++;
      if (!orderOk && !warned) silentWrong++;
      layouts.push({ n, condition: cond, template: t.id, cards: ins.length, cols, found: found.size, orderOk, warned, issues: r.issues.map((i) => i.code), detectMs: Math.round(ms) });
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95) - 1];
    const summary = {
      kind: 'SYNTHETIC images (generated, not photographed)',
      date: new Date().toISOString(),
      machine: { cpu: os.cpus()[0]?.model, cores: os.cpus().length, node: process.version, platform: process.platform },
      image: '1920×1440 px, cards 90×55 mm with 40 mm QR (ECC M), 9–12 cards per image',
      observations,
      identificationRate: identified / observations,
      misidentifiedCodes: misidentified,
      layouts: layouts.length,
      reconstructionRate: correctOrder / layouts.length,
      incorrectButFlagged: flagged,
      silentIncorrect: silentWrong,
      detectLatencyMs: { median: Math.round(latencies[latencies.length >> 1]), p95: Math.round(p95), max: Math.round(latencies[latencies.length - 1]) },
      byCondition: conditions.map((c) => {
        const ls = layouts.filter((l) => l.condition === c);
        return { condition: c, layouts: ls.length, cards: ls.reduce((s, l) => s + l.cards, 0), found: ls.reduce((s, l) => s + l.found, 0), orderOk: ls.filter((l) => l.orderOk).length };
      }),
      layoutsDetail: layouts,
    };
    mkdirSync('docs/benchmarks', { recursive: true });
    writeFileSync('docs/benchmarks/optical-synthetic.json', JSON.stringify(summary, null, 2));
    console.log(JSON.stringify({ ...summary, layoutsDetail: undefined }, null, 2));
    expect(silentWrong).toBe(0);
  }, 900_000);
});
