import { describe, expect, it } from 'vitest';
import { detectCodes } from '../../src/core/optical/decode';
import { reconstruct } from '../../src/core/optical/reconstruct';
import { encodeCard } from '../../src/core/optical/payload';
import { getTemplate, instantiateTemplate } from '../../src/core/library/templates';
import { semanticHash } from '../../src/core/serialization/canonical';
import { compile } from '../../src/core/compiler/compile';
import { runProgram } from '../../src/core/runtime/machine';
import { Scene, photograph } from './synth';

// SYNTHETIC: generated images, not photographs of printed paper.
describe('gate 1–3: synthetic photo → program → execution', () => {
  it('reads a 10-card starter deck from one simulated 1920×1440 photo', async () => {
    const program = instantiateTemplate(getTemplate('pizza-planner')!);
    const ins = program.instructions;
    const cols = 3, gap = 14;
    const rows = Math.ceil(ins.length / cols);
    const scene = new Scene(cols * 90 + (cols + 1) * gap, rows * 55 + (rows + 1) * gap);
    ins.forEach((i, k) => scene.card(gap + (k % cols) * (90 + gap), gap + Math.floor(k / cols) * (55 + gap), 0, encodeCard({ instruction: i, programId: program.id, deckSize: ins.length })));
    const { image } = photograph(scene, { px: [1920, 1440], perspective: 0.05, rotate: 6, light: [0.85, 1.05], noise: 10, seed: 3 });
    const { detections } = await detectCodes(image);
    const report = reconstruct(detections);
    expect(report.blocking).toBe(false);
    expect(report.instructions.map((i) => i.id)).toEqual(ins.map((i) => i.id));
    expect(semanticHash(report.instructions)).toBe(semanticHash(ins));
    const c = compile({ ...program, instructions: report.instructions });
    expect(c.ok).toBe(true);
    expect(runProgram(c, { inputs: { people: 20 } }).outputs[0]).toMatchObject({ label: 'Big party' });
  });
});
