/**
 * SYNTHETIC image generator for optical tests. Renders cards / sheets / forms from the same
 * geometry constants used for printing, then applies a camera homography, lighting gradient,
 * shadows, occlusion, blur and noise. These are generated images, not photographs.
 */
import { qrMatrix, type QRMatrix } from '../../src/core/print/qr';
import { applyH, invertH, solveHomography, type Mat3 } from '../../src/core/optical/homography';
import type { ImageLike } from '../../src/core/optical/decode';

export type Affine = { a: number; b: number; c: number; d: number; e: number; f: number }; // x' = a x + b y + c ; y' = d x + e y + f

export function place(x: number, y: number, deg: number): Affine {
  const t = (deg * Math.PI) / 180;
  return { a: Math.cos(t), b: -Math.sin(t), c: x, d: Math.sin(t), e: Math.cos(t), f: y };
}
function inv(A: Affine): Affine {
  const det = A.a * A.e - A.b * A.d;
  return { a: A.e / det, b: -A.b / det, c: (A.b * A.f - A.e * A.c) / det, d: -A.d / det, e: A.a / det, f: (A.d * A.c - A.a * A.f) / det };
}
function ap(A: Affine, x: number, y: number) {
  return { x: A.a * x + A.b * y + A.c, y: A.d * x + A.e * y + A.f };
}

type Element =
  | { kind: 'rect'; T: Affine; w: number; h: number; gray: number }
  | { kind: 'circle'; T: Affine; r: number; gray: number; ring?: number }
  | { kind: 'qr'; T: Affine; size: number; m: QRMatrix };

export class Scene {
  elements: Array<Element & { Ti: Affine; box: [number, number, number, number] }> = [];
  constructor(public width: number, public height: number, public background = 120) {}

  private push(e: Element, w: number, h: number) {
    const corners = [ap(e.T, 0, 0), ap(e.T, w, 0), ap(e.T, w, h), ap(e.T, 0, h)];
    const box: [number, number, number, number] = [Math.min(...corners.map((c) => c.x)), Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.x)), Math.max(...corners.map((c) => c.y))];
    this.elements.push({ ...e, Ti: inv(e.T), box });
  }
  rect(T: Affine, w: number, h: number, gray: number) {
    this.push({ kind: 'rect', T, w, h, gray }, w, h);
  }
  /** Filled (or ring-only) circle centred at (cx, cy) in scene mm. */
  circle(cx: number, cy: number, r: number, gray: number, ring?: number) {
    this.push({ kind: 'circle', T: place(cx - r, cy - r, 0), r, gray, ring }, 2 * r, 2 * r);
  }
  /** QR square of `size` mm including a 2-module quiet zone, like the printed codes. */
  qr(T: Affine, size: number, text: string, ecc: 'L' | 'M' = 'M') {
    this.push({ kind: 'qr', T, size, m: qrMatrix(text, ecc) }, size, size);
  }
  /** Card exactly as printed: parchment body with the QR at the printed offset. */
  card(x: number, y: number, deg: number, text: string, cardGeom = { w: 90, h: 55, qx: 4, qy: 8, qs: 40 }) {
    const T = place(x, y, deg);
    this.rect(T, cardGeom.w, cardGeom.h, 236);
    const t = (deg * Math.PI) / 180;
    const qT: Affine = { ...T, c: x + Math.cos(t) * cardGeom.qx - Math.sin(t) * cardGeom.qy, f: y + Math.sin(t) * cardGeom.qx + Math.cos(t) * cardGeom.qy };
    this.qr(qT, cardGeom.qs, text);
  }

  sample(x: number, y: number): number {
    for (let k = this.elements.length - 1; k >= 0; k--) {
      const e = this.elements[k];
      if (x < e.box[0] || x > e.box[2] || y < e.box[1] || y > e.box[3]) continue;
      const l = ap(e.Ti, x, y);
      if (e.kind === 'rect') {
        if (l.x >= 0 && l.y >= 0 && l.x < e.w && l.y < e.h) return e.gray;
      } else if (e.kind === 'circle') {
        const d = Math.hypot(l.x - e.r, l.y - e.r);
        if (d <= e.r) return e.ring !== undefined && d < e.r - e.ring ? 255 : e.gray;
      } else {
        if (l.x >= 0 && l.y >= 0 && l.x < e.size && l.y < e.size) {
          const n = e.m.size + 4;
          const mx = Math.floor((l.x / e.size) * n) - 2;
          const my = Math.floor((l.y / e.size) * n) - 2;
          return mx >= 0 && my >= 0 && mx < e.m.size && my < e.m.size && e.m.get(mx, my) ? 20 : 250;
        }
      }
    }
    return this.background;
  }
}

export interface CameraOptions {
  /** Output size in pixels. */
  px: [number, number];
  /** Perspective strength 0..0.25: how much the far edge shrinks. */
  perspective?: number;
  /** Whole-image rotation in degrees. */
  rotate?: number;
  /** Lighting: multiplier at left edge → right edge. */
  light?: [number, number];
  /** Shadow polygons in scene mm, darkening factor. */
  shadows?: Array<{ x: number; y: number; w: number; h: number; factor: number }>;
  noise?: number;
  blur?: boolean;
  seed?: number;
  supersample?: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** Photographs the scene: maps scene mm → image px through a homography. */
export function photograph(scene: Scene, cam: CameraOptions): { image: ImageLike; H: Mat3 } {
  const [W, Hh] = cam.px;
  const p = cam.perspective ?? 0;
  const margin = 0.04;
  const rot = ((cam.rotate ?? 0) * Math.PI) / 180;
  const cx = W / 2, cy = Hh / 2;
  const r = (x: number, y: number) => ({ x: cx + (x - cx) * Math.cos(rot) - (y - cy) * Math.sin(rot), y: cy + (x - cx) * Math.sin(rot) + (y - cy) * Math.cos(rot) });
  // Fit the scene into the frame keeping aspect ratio.
  const s = Math.min((W * (1 - 2 * margin)) / scene.width, (Hh * (1 - 2 * margin)) / scene.height);
  const w = scene.width * s, h = scene.height * s;
  const x0 = (W - w) / 2, y0 = (Hh - h) / 2;
  const dst = [r(x0 + w * p, y0), r(x0 + w * (1 - p), y0), r(x0 + w, y0 + h), r(x0, y0 + h)];
  const src = [{ x: 0, y: 0 }, { x: scene.width, y: 0 }, { x: scene.width, y: scene.height }, { x: 0, y: scene.height }];
  const H = solveHomography(src, dst);
  const Hi = invertH(H);
  const ss = cam.supersample ?? 2;
  const rand = rng(cam.seed ?? 7);
  let gray = new Float32Array(W * Hh);
  for (let y = 0; y < Hh; y++)
    for (let x = 0; x < W; x++) {
      let acc = 0;
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const q = applyH(Hi, { x: x + (sx + 0.5) / ss, y: y + (sy + 0.5) / ss });
          let v = q.x < 0 || q.y < 0 || q.x > scene.width || q.y > scene.height ? 90 : scene.sample(q.x, q.y);
          for (const sh of cam.shadows ?? []) if (q.x >= sh.x && q.x <= sh.x + sh.w && q.y >= sh.y && q.y <= sh.y + sh.h) v *= sh.factor;
          acc += v;
        }
      let v = acc / (ss * ss);
      if (cam.light) v *= cam.light[0] + (cam.light[1] - cam.light[0]) * (x / W);
      gray[y * W + x] = v;
    }
  if (cam.blur) {
    const out = new Float32Array(W * Hh);
    for (let y = 1; y < Hh - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        let a = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) a += gray[(y + dy) * W + x + dx];
        out[y * W + x] = a / 9;
      }
    gray = out;
  }
  const data = new Uint8ClampedArray(W * Hh * 4);
  for (let k = 0; k < W * Hh; k++) {
    const n = cam.noise ? (rand() - 0.5) * 2 * cam.noise : 0;
    const v = Math.max(0, Math.min(255, gray[k] + n));
    data[k * 4] = v;
    data[k * 4 + 1] = v * 0.98;
    data[k * 4 + 2] = v * 0.93;
    data[k * 4 + 3] = 255;
  }
  return { image: { data, width: W, height: Hh }, H };
}

export { rng };
