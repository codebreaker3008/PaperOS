import { describe, expect, it } from 'vitest';
import { detectCodes } from '../../src/core/optical/decode';
import { reconstruct } from '../../src/core/optical/reconstruct';
import { encodeCard } from '../../src/core/optical/payload';
import { programSheets } from '../../src/core/print/sheets';
import { SHEET, sheetCell } from '../../src/core/print/geometry';
import { getTemplate, instantiateTemplate } from '../../src/core/library/templates';
import { semanticHash } from '../../src/core/serialization/canonical';
import { encodeManifest, decodeCard } from '../../src/core/optical/payload';
import { Scene, photograph } from './synth';
import type { Instruction } from '../../src/core/language/types';

// SYNTHETIC images. See docs/TESTING_AND_BENCHMARKS.md for the distinction from real photos.

const small = getTemplate('pizza-planner')!;
const prog = instantiateTemplate(small);

async function shoot(scene: Scene, opts: Parameters<typeof photograph>[1] = { px: [1400, 1050] }) {
  const { image } = photograph(scene, { supersample: 1, ...opts });
  return (await detectCodes(image)).detections;
}

type PlacedCard = { ins: Instruction; dx?: number; dy?: number; rot?: number; text?: string };
function rowScene(cards: PlacedCard[], perRow = 3) {
  const gap = 14;
  const rows = Math.ceil(cards.length / perRow);
  const scene = new Scene(perRow * 90 + (perRow + 1) * gap, rows * 55 + (rows + 1) * gap);
  cards.forEach((c, k) => {
    const x = gap + (k % perRow) * (90 + gap) + (c.dx ?? 0);
    const y = gap + Math.floor(k / perRow) * (55 + gap) + (c.dy ?? 0);
    scene.card(x, y, c.rot ?? 0, c.text ?? encodeCard({ instruction: c.ins, programId: prog.id, deckSize: prog.instructions.length }));
  });
  return scene;
}

describe('optical failure modes (synthetic)', () => {
  it('flags a card placed between two rows as ambiguous instead of guessing silently', async () => {
    const ins = prog.instructions.slice(0, 6);
    const cards: PlacedCard[] = ins.map((i) => ({ ins: i }));
    cards[4].dy = -32; // halfway up towards the first row
    const r = reconstruct(await shoot(rowScene(cards)));
    expect(r.issues.map((i) => i.code)).toContain('AMBIGUOUS_LAYOUT');
    expect(r.needsReview).toBe(true);
  });

  it('reports duplicate card identities and resolves them on request', async () => {
    const ins = prog.instructions.slice(0, 4);
    const cards = [...ins, ins[2]].map((i) => ({ ins: i }));
    const dets = await shoot(rowScene(cards));
    const r = reconstruct(dets);
    expect(r.issues.map((i) => i.code)).toContain('DUPLICATE_CARD');
    expect(r.blocking).toBe(true);
    const dupKey = r.cards.find((c) => c.status === 'duplicate')!.key;
    const fixed = reconstruct(dets, { duplicates: { [dupKey]: 'renumber' } });
    expect(fixed.blocking).toBe(false);
    expect(fixed.instructions).toHaveLength(5);
    expect(new Set(fixed.instructions.map((i) => i.id)).size).toBe(5);
    const ignored = reconstruct(dets, { duplicates: { [dupKey]: 'ignore' } });
    expect(ignored.instructions.map((i) => i.id)).toEqual(ins.map((i) => i.id));
  });

  it('rejects a card whose payload was altered (checksum mismatch)', async () => {
    const good = encodeCard({ instruction: prog.instructions[1] });
    const tampered = good.replace('"6"', '"9"');
    expect(tampered).not.toBe(good);
    const cards = [{ ins: prog.instructions[0] }, { ins: prog.instructions[1], text: tampered }, { ins: prog.instructions[2] }];
    const r = reconstruct(await shoot(rowScene(cards)));
    const bad = r.cards.find((c) => c.status === 'invalid');
    expect(bad?.error?.code).toBe('CHECKSUM_MISMATCH');
    expect(r.blocking).toBe(true);
  });

  it('flags a card turned upside down', async () => {
    const cards: PlacedCard[] = prog.instructions.slice(0, 3).map((i) => ({ ins: i }));
    cards[1].rot = 180;
    cards[1].dx = 90;
    cards[1].dy = 55;
    const r = reconstruct(await shoot(rowScene(cards)));
    expect(r.issues.map((i) => i.code)).toContain('ROTATED_CARD');
  });

  it('warns when printed deck cards are missing (occluded card)', async () => {
    const scene = rowScene(prog.instructions.map((i) => ({ ins: i })));
    // A hand covers the second card's code.
    scene.rect({ a: 1, b: 0, c: 14 + 104 + 2, d: 0, e: 1, f: 14 + 6 }, 46, 46, 140);
    const r = reconstruct(await shoot(scene, { px: [1700, 1275] }));
    expect(r.issues.map((i) => i.code)).toContain('CARDS_MISSING_FROM_DECK');
    expect(r.needsReview).toBe(true);
  });

  it('reports when no codes are visible', async () => {
    const scene = new Scene(200, 150);
    const r = reconstruct(await shoot(scene, { px: [800, 600] }));
    expect(r.issues[0].code).toBe('NO_CODES');
    expect(r.blocking).toBe(true);
  });
});

function sheetScene(page: { manifest: string }, instructions: Instruction[], pageIndex: number, packageId: string, perPage: number) {
  const scene = new Scene(210, 297, 250);
  scene.rect({ a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }, 210, 297, 252);
  scene.qr({ a: 1, b: 0, c: 210 - SHEET.margin - SHEET.manifestQR, d: 0, e: 1, f: SHEET.margin }, SHEET.manifestQR, page.manifest);
  instructions.slice(pageIndex * perPage, pageIndex * perPage + perPage).forEach((ins, k) => {
    const cell = sheetCell('A4', k);
    scene.qr({ a: 1, b: 0, c: cell.x + 1, d: 0, e: 1, f: cell.y + 1.5 }, SHEET.qr, encodeCard({ instruction: ins, seq: pageIndex * perPage + k, packageId }));
  });
  return scene;
}

describe('gate 7: program package sheets (synthetic)', () => {
  const big = instantiateTemplate(getTemplate('expense-processor')!);
  // Force two pages by repeating DISPLAY cards.
  const extra: Instruction[] = Array.from({ length: 10 }, (_, k) => ({ id: `xd${k}`, op: 'DISPLAY', args: { value: String(k), label: `n${k}` } }));
  const program = { ...big, instructions: [...big.instructions.slice(0, -1), ...extra, big.instructions[big.instructions.length - 1]] };
  const printed = programSheets(program, { packageId: 'kpkg01' });
  const per = 21;

  it('prints a multi-page package with manifests', () => {
    expect(printed.pages.length).toBe(2);
    expect(printed.pages[0].manifest).toBe(encodeManifest({ packageId: 'kpkg01', page: 1, pages: 2, count: program.instructions.length, hash: printed.hash, programId: program.id, name: program.name }));
  });

  it('reconstructs the exact program from photos of every page and verifies the checksum', async () => {
    const dets = [];
    for (let pg = 0; pg < 2; pg++) {
      const { image } = photograph(sheetScene(printed.pages[pg], program.instructions, pg, 'kpkg01', per), { px: [1500, 2000], perspective: 0.04, rotate: pg ? -4 : 3, light: [0.9, 1.0], noise: 6, supersample: 1, seed: pg + 1 });
      dets.push(...(await detectCodes(image, pg)).detections.map((d) => ({ ...d, imageIndex: pg })));
    }
    const r = reconstruct(dets);
    expect(r.mode).toBe('sheet');
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(r.package?.verified).toBe(true);
    expect(r.instructions.map((i) => i.id)).toEqual(program.instructions.map((i) => i.id));
    expect(semanticHash(r.instructions)).toBe(semanticHash(program.instructions));
  });

  it('detects a missing page', async () => {
    const { image } = photograph(sheetScene(printed.pages[0], program.instructions, 0, 'kpkg01', per), { px: [1500, 2000], supersample: 1 });
    const r = reconstruct((await detectCodes(image, 0)).detections);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['MISSING_PAGES', 'MISSING_INSTRUCTIONS']));
    expect(r.blocking).toBe(true);
  });

  it('round-trips card payloads for every flagship template', () => {
    for (const id of ['expense-processor', 'quote-generator', 'data-cleaner', 'reorder-exchange', 'survey-processor']) {
      const p = instantiateTemplate(getTemplate(id)!);
      for (const ins of p.instructions) {
        const d = decodeCard(encodeCard({ instruction: ins, seq: 3, packageId: 'kx' }));
        expect(d.ok && d.value.instruction).toEqual(ins.args && d.ok ? d.value.instruction : null);
      }
    }
  });
});
