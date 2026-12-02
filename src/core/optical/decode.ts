import { readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import type { Detection } from './reconstruct';
import { decodeCard, decodeManifest, MANIFEST_PREFIX } from './payload';

export interface ImageLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const OPTIONS: ReaderOptions = {
  formats: ['QRCode'],
  maxNumberOfSymbols: 255,
  tryHarder: true,
  tryRotate: true,
  tryInvert: false,
  tryDownscale: true,
  textMode: 'Plain',
};

/** Box-downscale an RGBA image by an integer factor. */
export function downscale(img: ImageLike, factor: number): ImageLike {
  const w = Math.floor(img.width / factor);
  const h = Math.floor(img.height / factor);
  const out = new Uint8ClampedArray(w * h * 4);
  const n = factor * factor;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < factor; dy++)
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * img.width + (x * factor + dx)) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
        }
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = 255;
    }
  return { data: out, width: w, height: h };
}

/** 2× bilinear upscale. */
export function upscale2(img: ImageLike): ImageLike {
  const w = img.width * 2, h = img.height * 2;
  const src = img.data;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.height - 1.001, y / 2);
    const y0 = Math.floor(sy), fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.width - 1.001, x / 2);
      const x0 = Math.floor(sx), fx = sx - x0;
      const i00 = (y0 * img.width + x0) * 4, i10 = i00 + 4, i01 = i00 + img.width * 4, i11 = i01 + 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * True when the decoded codes show that nothing is missing: all cards of a printed deck
 * (cards carry the deck size), or every instruction of a single-page program package.
 */
export function detectionsComplete(dets: Detection[]): boolean {
  const ids = new Map<string, Set<string>>();
  let deck = 0;
  const seqs = new Set<number>();
  let total = -1;
  let pages = 0;
  for (const d of dets) {
    if (d.text.startsWith(MANIFEST_PREFIX)) {
      const m = decodeManifest(d.text);
      if (m.ok) {
        total = m.value.count;
        pages = m.value.pages;
      }
      continue;
    }
    const c = decodeCard(d.text);
    if (!c.ok) continue;
    if (c.value.seq !== undefined) seqs.add(c.value.seq);
    else if (c.value.programId && c.value.deckSize) {
      deck = Math.max(deck, c.value.deckSize);
      if (!ids.has(c.value.programId)) ids.set(c.value.programId, new Set());
      ids.get(c.value.programId)!.add(c.value.instruction.id);
    }
  }
  if (total >= 0) return pages === 1 && seqs.size === total;
  if (deck > 0) return [...ids.values()].some((s) => s.size >= deck);
  return false;
}

/** Local-contrast normalization: helps with uneven light and shadows. */
export function normalizeLighting(img: ImageLike, radius = 24): ImageLike {
  const { width: w, height: h, data } = img;
  const gray = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) gray[k] = 0.299 * data[k * 4] + 0.587 * data[k * 4 + 1] + 0.114 * data[k * 4 + 2];
  // Integral image for fast local mean / max-ish background estimate.
  const integ = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
      const sum = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = Math.max(0, Math.min(255, 128 + (gray[y * w + x] - mean) * 2.2));
      const o = (y * w + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = v;
      out[o + 3] = 255;
    }
  return { data: out, width: w, height: h };
}

/**
 * Detects every QR code in an image. Runs a second pass on a lighting-normalized copy and
 * merges results, which recovers codes in shadows. Positions are in original pixels.
 */
export async function detectCodes(img: ImageLike, imageIndex = 0, opts: { extraPasses?: boolean; isComplete?: (d: Detection[]) => boolean } = {}): Promise<{ detections: Detection[]; passes: number; ms: number }> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const results: Detection[] = [];
  const add = (rs: Awaited<ReturnType<typeof readBarcodes>>, scale: number) => {
    for (const r of rs) {
      if (!r.isValid || !r.text) continue;
      const p = r.position;
      const q = {
        topLeft: { x: p.topLeft.x * scale, y: p.topLeft.y * scale },
        topRight: { x: p.topRight.x * scale, y: p.topRight.y * scale },
        bottomRight: { x: p.bottomRight.x * scale, y: p.bottomRight.y * scale },
        bottomLeft: { x: p.bottomLeft.x * scale, y: p.bottomLeft.y * scale },
      };
      const cx = (q.topLeft.x + q.bottomRight.x) / 2;
      const cy = (q.topLeft.y + q.bottomRight.y) / 2;
      const dup = results.some((d) => d.text === r.text && Math.hypot((d.quad.topLeft.x + d.quad.bottomRight.x) / 2 - cx, (d.quad.topLeft.y + d.quad.bottomRight.y) / 2 - cy) < 20 * scale);
      if (!dup) results.push({ text: r.text, quad: q, imageIndex });
    }
  };
  let passes = 1;
  add(await readBarcodes({ data: img.data, width: img.width, height: img.height, colorSpace: 'srgb' } as ImageData, OPTIONS), 1);
  if (opts.extraPasses !== false && !(opts.isComplete ?? detectionsComplete)(results)) {
    // Pass 2: lighting-normalized copy — recovers codes in shadows and uneven light.
    const factor = Math.max(1, Math.round(Math.max(img.width, img.height) / 1800));
    const base = factor > 1 ? downscale(img, factor) : img;
    const norm = normalizeLighting(base, Math.max(12, Math.round(Math.max(base.width, base.height) / 60)));
    add(await readBarcodes({ data: norm.data, width: norm.width, height: norm.height, colorSpace: 'srgb' } as ImageData, OPTIONS), factor);
    passes++;
    // Pass 3: 2× bilinear upscale — recovers small, blurred or noisy codes (measured on the
    // synthetic noise+blur corpus, see docs/TESTING_AND_BENCHMARKS.md). Skipped when the codes
    // themselves prove nothing is missing (e.g. every card of a printed deck was found).
    const complete = (opts.isComplete ?? detectionsComplete)(results);
    if (!complete && Math.max(img.width, img.height) <= 2600) {
      const up = upscale2(img);
      add(await readBarcodes({ data: up.data, width: up.width, height: up.height, colorSpace: 'srgb' } as ImageData, OPTIONS), 0.5);
      passes++;
    }
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { detections: results, passes, ms: t1 - t0 };
}
