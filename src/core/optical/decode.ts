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
  // tryRotate only helps 1-D barcodes; QR detection is rotation-invariant. Measured on 20 hard
  // synthetic images: same codes found, raw pass 86 → 55 ms (docs/TESTING_AND_BENCHMARKS.md).
  tryRotate: false,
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

/**
 * 2× bilinear upscale producing a grey RGBA image (the QR reader works on luminance anyway).
 * At exactly 2×, bilinear sampling reduces to copies and 2-/4-pixel averages, so this runs
 * on a precomputed grey plane with packed 32-bit writes (~5× faster than per-channel floats).
 */
export function upscale2(img: ImageLike): ImageLike {
  const sw = img.width, sh = img.height;
  const w = sw * 2, h = sh * 2;
  const src = img.data;
  const g = new Uint8Array(sw * sh);
  for (let k = 0, i = 0; k < g.length; k++, i += 4) g[k] = (src[i] * 77 + src[i + 1] * 150 + src[i + 2] * 29) >> 8;
  const out = new Uint8ClampedArray(w * h * 4);
  const o32 = new Uint32Array(out.buffer);
  const px = (v: number) => (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
  for (let y = 0; y < h; y++) {
    const y0 = Math.min(sh - 1, y >> 1);
    const y1 = y & 1 && y0 + 1 < sh ? y0 + 1 : y0;
    const r0 = y0 * sw, r1 = y1 * sw;
    let o = y * w;
    for (let x = 0; x < w; x++, o++) {
      const x0 = Math.min(sw - 1, x >> 1);
      const x1 = x & 1 && x0 + 1 < sw ? x0 + 1 : x0;
      o32[o] = px((g[r0 + x0] + g[r0 + x1] + g[r1 + x0] + g[r1 + x1] + 2) >> 2);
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

/** Bilinear grey resample by an arbitrary factor (used when 2× would exceed the size cap). */
export function resampleGray(img: ImageLike, s: number): ImageLike {
  const sw = img.width, sh = img.height;
  const w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
  const src = img.data;
  const g = new Float32Array(sw * sh);
  for (let k = 0, i = 0; k < g.length; k++, i += 4) g[k] = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
  const out = new Uint8ClampedArray(w * h * 4);
  const o32 = new Uint32Array(out.buffer);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(sh - 1.001, (y + 0.5) / s - 0.5);
    const y0 = Math.max(0, Math.floor(sy)), fy = Math.max(0, sy - y0);
    for (let x = 0; x < w; x++) {
      const sx = Math.min(sw - 1.001, (x + 0.5) / s - 0.5);
      const x0 = Math.max(0, Math.floor(sx)), fx = Math.max(0, sx - x0);
      const i = y0 * sw + x0;
      const v = Math.round((g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + sw] * (1 - fx) + g[i + sw + 1] * fx) * fy);
      o32[y * w + x] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
    }
  }
  return { data: out, width: w, height: h };
}

/** Longest edge of the enlarged retry image. Larger costs time without finding more codes. */
export const MAX_RETRY_EDGE = 3840;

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
    // Pass 3: enlarge (2×, capped at MAX_RETRY_EDGE) — recovers small, blurred or noisy codes
    // (measured on the synthetic noise+blur corpus, see docs/TESTING_AND_BENCHMARKS.md). Skipped
    // when the codes themselves prove nothing is missing (e.g. every card of a printed deck).
    const complete = (opts.isComplete ?? detectionsComplete)(results);
    const longest = Math.max(img.width, img.height);
    const s = Math.min(2, MAX_RETRY_EDGE / longest);
    if (!complete && s > 1.2) {
      const up = s === 2 ? upscale2(img) : resampleGray(img, s);
      add(await readBarcodes({ data: up.data, width: up.width, height: up.height, colorSpace: 'srgb' } as ImageData, OPTIONS), img.width / up.width);
      passes++;
    }
  }
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { detections: results, passes, ms: t1 - t0 };
}
