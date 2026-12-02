/**
 * Generates SYNTHETIC sample assets for judges without a printer/camera:
 *   public/samples/*.png  — rendered "photos" of printed cards, a program sheet and a filled form
 *   public/samples/*.csv  — fictional sample datasets
 *   public/samples/packages/*.paperos — template packages
 * Every image is decoded again here with the production decoder to verify it.
 * Run: npx tsx scripts/generate-samples.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { Scene, photograph } from '../tests/optical/synth';
import { encodeCard } from '../src/core/optical/payload';
import { detectCodes, type ImageLike } from '../src/core/optical/decode';
import { reconstruct } from '../src/core/optical/reconstruct';
import { compile } from '../src/core/compiler/compile';
import { getTemplate, TEMPLATES, instantiateTemplate } from '../src/core/library/templates';
import { SAMPLE_DATASETS } from '../src/core/library/samples';
import { programSheets } from '../src/core/print/sheets';
import { SHEET, sheetCell } from '../src/core/print/geometry';
import { BUBBLE_R, MARKER, SURVEY_FORM, encodeMarker, encodeSchemaCode, layoutForm, markerOrigin, schemaCodePlacement, type Corner } from '../src/core/forms/forms';
import { readForm } from '../src/core/forms/omr';
import { newProgram, type Instruction } from '../src/core/language/types';
import { createPackage, serializePackage } from '../src/core/serialization/package';

const OUT = 'public/samples';
mkdirSync(`${OUT}/packages`, { recursive: true });

function png(img: ImageLike): Buffer {
  const { width: w, height: h, data } = img;
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w + 1)] = 0;
    for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = data[(y * w + x) * 4];
  }
  const chunk = (type: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, 'ascii'), body]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(tb) >>> 0);
    return Buffer.concat([len, tb, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function gray(img: ImageLike): ImageLike {
  // PNG is written as grayscale; make the RGBA buffer consistent with what will be decoded.
  const d = new Uint8ClampedArray(img.data);
  for (let k = 0; k < d.length; k += 4) d[k + 1] = d[k + 2] = d[k];
  return { ...img, data: d };
}

function deckScene(ins: Instruction[], programId: string, cols = 4) {
  const gap = 14;
  const rows = Math.ceil(ins.length / cols);
  const scene = new Scene(cols * 90 + (cols + 1) * gap, rows * 55 + (rows + 1) * gap, 128);
  const jitter = [0.8, -1.2, 1.5, -0.6, 1.1, -1.6, 0.4, 1.3, -0.9, 0.7, -1.1, 0.5];
  ins.forEach((i, k) => scene.card(gap + (k % cols) * (90 + gap) + jitter[k % 12] * 1.5, gap + Math.floor(k / cols) * (55 + gap) + jitter[(k + 3) % 12], jitter[k % 12] * 1.6, encodeCard({ instruction: i, programId, deckSize: ins.length })));
  return scene;
}

async function writeDeck(name: string, ins: Instruction[], programId: string, rotate: number) {
  const { image } = photograph(deckScene(ins, programId), { px: [1800, 1350], rotate, perspective: 0.035, light: [0.86, 1.04], noise: 3, supersample: 2, seed: 4 });
  const g = gray(image);
  writeFileSync(`${OUT}/${name}.png`, png(g));
  const r = reconstruct((await detectCodes(g)).detections);
  const c = compile(newProgram('x', r.instructions));
  console.log(`${name}.png: ${r.instructions.length}/${ins.length} cards, blocking=${r.blocking}, compile ok=${c.ok}${c.ok ? '' : ' → ' + c.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code).join(',')}`);
}

const pizza = getTemplate('pizza-planner')!.instructions;
await writeDeck('starter-deck', pizza, 'psample-pizza', 5);
// Rearranged: swap the two DISPLAY cards and change slicesEach 3 → 4.
const re = pizza.map((i) => (i.id === 'pz03' ? { ...i, args: { ...i.args, value: '4' } } : i));
const a = re.findIndex((i) => i.id === 'pz06');
const b = re.findIndex((i) => i.id === 'pz08');
[re[a], re[b]] = [re[b], re[a]];
await writeDeck('starter-deck-rearranged', re, 'psample-pizza', -4);
// Bug: DISPLAY refers to "pizza" instead of "pizzas".
const bug = pizza.map((i) => (i.id === 'pz08' ? { ...i, args: { ...i.args, value: 'concat("Order ", pizza, " pizzas")' } } : i));
await writeDeck('starter-deck-bug', bug, 'psample-pizza-bug', 3);

// Program sheet: Expense processor, one page.
{
  const p = { ...newProgram('Expense processor', getTemplate('expense-processor')!.instructions), id: 'psample-expense' };
  const sheets = programSheets(p, { packageId: 'ksample01' });
  const scene = new Scene(210, 297, 240);
  scene.rect({ a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }, 210, 297, 250);
  scene.qr({ a: 1, b: 0, c: 210 - SHEET.margin - SHEET.manifestQR, d: 0, e: 1, f: SHEET.margin }, SHEET.manifestQR, sheets.pages[0].manifest);
  p.instructions.forEach((ins, k) => {
    const cell = sheetCell('A4', k);
    scene.qr({ a: 1, b: 0, c: cell.x + 1, d: 0, e: 1, f: cell.y + 1.5 }, SHEET.qr, encodeCard({ instruction: ins, seq: k, packageId: 'ksample01' }));
  });
  const { image } = photograph(scene, { px: [1500, 2000], rotate: 2.5, perspective: 0.03, light: [0.9, 1.02], noise: 3, supersample: 2, seed: 8 });
  const g = gray(image);
  writeFileSync(`${OUT}/expense-sheet.png`, png(g));
  const r = reconstruct((await detectCodes(g)).detections);
  console.log(`expense-sheet.png: mode=${r.mode}, ${r.instructions.length}/${p.instructions.length}, verified=${r.package?.verified}, blocking=${r.blocking}`);
}

// Filled survey form.
{
  const marks: Record<string, string[]> = { satisfaction: ['choice:Excellent'], rating: ['choice:5'], recommend: ['yes:yes'], visits: ['d0:0', 'd1:4'], visited: ['month:11', 'day0:1', 'day1:4'] };
  const schemaPlace = schemaCodePlacement(SURVEY_FORM)!;
  const scene = new Scene(210, 297, 250);
  scene.rect({ a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }, 210, 297, 252);
  for (const c of ['tl', 'tr', 'bl', 'br'] as Corner[]) {
    const o = markerOrigin(c);
    scene.qr({ a: 1, b: 0, c: o.x, d: 0, e: 1, f: o.y }, MARKER, encodeMarker(SURVEY_FORM.id, SURVEY_FORM.version, c));
  }
  scene.qr({ a: 1, b: 0, c: schemaPlace.x, d: 0, e: 1, f: schemaPlace.y }, schemaPlace.size, encodeSchemaCode(SURVEY_FORM), 'L');
  for (const fb of layoutForm(SURVEY_FORM).fields)
    for (const bb of fb.bubbles) {
      if (marks[fb.field.id]?.includes(`${bb.group}:${bb.value}`)) scene.circle(bb.cx, bb.cy, BUBBLE_R * 0.92, 40);
      else scene.circle(bb.cx, bb.cy, BUBBLE_R, 70, 0.35);
    }
  const { image } = photograph(scene, { px: [1500, 2100], rotate: -3, perspective: 0.03, light: [0.85, 1.02], noise: 3, supersample: 2, seed: 2 });
  const g = gray(image);
  writeFileSync(`${OUT}/survey-filled.png`, png(g));
  const r = readForm(g, (await detectCodes(g)).detections, []);
  console.log(`survey-filled.png: ok=${r.ok}`, JSON.stringify(r.values), r.issues);
}

for (const d of SAMPLE_DATASETS) writeFileSync(`${OUT}/${d.source}`, d.csv);
for (const t of TEMPLATES) writeFileSync(`${OUT}/packages/${t.id}.paperos`, serializePackage(createPackage(instantiateTemplate(t))));
console.log('Wrote CSVs and', TEMPLATES.length, 'packages.');
