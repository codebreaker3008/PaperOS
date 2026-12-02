/**
 * Physical reading convention for loose cards:
 *   rows top-to-bottom, cards left-to-right within a row,
 * measured after rotating the whole scene by the dominant card orientation, so a tilted
 * photo still reads correctly. Cards that cannot be placed with confidence are flagged.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Quad {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface Placed {
  key: string;
  center: Point;
  /** Center in the de-rotated frame. */
  aligned: Point;
  angle: number;
  size: number;
  row: number;
  col: number;
  order: number;
  flags: LayoutFlag[];
}

export type LayoutFlag = 'ROW_AMBIGUOUS' | 'OVERLAP' | 'ROTATED';

export interface LayoutResult {
  placed: Placed[];
  rows: number;
  dominantAngle: number;
  moduleSize: number;
  ambiguous: boolean;
}

export const LAYOUT = {
  /** New row when vertical distance from the current row exceeds this × code size. */
  rowBreak: 0.75,
  /** Card offset from its row's center beyond this × size is ambiguous. */
  ambiguousOffset: 0.42,
  /** Rows whose centres are closer than this × size cannot both be real rows of cards. */
  minRowPitch: 1.2,
  /** Cards closer than this × size horizontally in one row overlap. */
  overlap: 0.6,
  /** Cards rotated more than this from the scene are flagged. */
  rotatedDeg: 35,
};

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function quadCenter(q: Quad): Point {
  return { x: (q.topLeft.x + q.topRight.x + q.bottomRight.x + q.bottomLeft.x) / 4, y: (q.topLeft.y + q.topRight.y + q.bottomRight.y + q.bottomLeft.y) / 4 };
}

export function quadAngle(q: Quad): number {
  return Math.atan2(q.topRight.y - q.topLeft.y, q.topRight.x - q.topLeft.x);
}

export function quadSize(q: Quad): number {
  return (dist(q.topLeft, q.topRight) + dist(q.topRight, q.bottomRight) + dist(q.bottomRight, q.bottomLeft) + dist(q.bottomLeft, q.topLeft)) / 4;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function readingOrder(items: Array<{ key: string; quad: Quad }>): LayoutResult {
  if (items.length === 0) return { placed: [], rows: 0, dominantAngle: 0, moduleSize: 0, ambiguous: false };
  const base = items.map((it) => ({ key: it.key, center: quadCenter(it.quad), angle: quadAngle(it.quad), size: quadSize(it.quad) }));
  // Circular mean of orientations.
  const sx = base.reduce((s, b) => s + Math.cos(b.angle), 0);
  const sy = base.reduce((s, b) => s + Math.sin(b.angle), 0);
  const dominant = Math.atan2(sy, sx);
  const size = median(base.map((b) => b.size)) || 1;
  const cos = Math.cos(-dominant);
  const sin = Math.sin(-dominant);
  const placed: Placed[] = base.map((b) => ({
    ...b,
    aligned: { x: b.center.x * cos - b.center.y * sin, y: b.center.x * sin + b.center.y * cos },
    row: 0,
    col: 0,
    order: 0,
    flags: Math.abs(angleDiff(b.angle, dominant)) > (LAYOUT.rotatedDeg * Math.PI) / 180 ? ['ROTATED'] : [],
  }));

  const byY = [...placed].sort((a, b) => a.aligned.y - b.aligned.y);
  const rows: Placed[][] = [];
  for (const p of byY) {
    const cur = rows[rows.length - 1];
    if (!cur) {
      rows.push([p]);
      continue;
    }
    const meanY = cur.reduce((s, q) => s + q.aligned.y, 0) / cur.length;
    if (p.aligned.y - meanY > LAYOUT.rowBreak * size) rows.push([p]);
    else cur.push(p);
  }
  let ambiguous = false;
  let order = 0;
  // Physical cards are taller than their code (card 55 mm vs code 40 mm), so two genuine rows
  // can never be closer than ~1.37 × code size. Closer rows mean a card sits between rows.
  const rowMeans = rows.map((row) => row.reduce((s, q) => s + q.aligned.y, 0) / row.length);
  for (let r = 1; r < rows.length; r++) {
    if (rowMeans[r] - rowMeans[r - 1] < LAYOUT.minRowPitch * size) {
      for (const p of [...rows[r - 1], ...rows[r]]) if (!p.flags.includes('ROW_AMBIGUOUS')) p.flags.push('ROW_AMBIGUOUS');
      ambiguous = true;
    }
  }
  rows.forEach((row, r) => {
    const meanY = rowMeans[r];
    row.sort((a, b) => a.aligned.x - b.aligned.x);
    row.forEach((p, c) => {
      p.row = r;
      p.col = c;
      p.order = order++;
      if (row.length > 1 && Math.abs(p.aligned.y - meanY) > LAYOUT.ambiguousOffset * size) {
        p.flags.push('ROW_AMBIGUOUS');
        ambiguous = true;
      }
      if (c > 0 && p.aligned.x - row[c - 1].aligned.x < LAYOUT.overlap * size) {
        p.flags.push('OVERLAP');
        if (!row[c - 1].flags.includes('OVERLAP')) row[c - 1].flags.push('OVERLAP');
        ambiguous = true;
      }
    });
  });
  return { placed: placed.sort((a, b) => a.order - b.order), rows: rows.length, dominantAngle: dominant, moduleSize: size, ambiguous };
}
