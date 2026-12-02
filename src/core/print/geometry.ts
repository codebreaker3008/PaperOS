/** Physical dimensions in millimetres, shared by print output and synthetic optical tests. */

export const CARD = {
  width: 90,
  height: 55,
  /** QR square including its 2-module quiet zone. */
  qr: { x: 4, y: 8, size: 40 },
  textX: 48,
  cornerCut: 7,
};

export const PAPER = {
  A4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  Letter: { width: 215.9, height: 279.4, label: 'US Letter (8.5 × 11 in)' },
} as const;
export type PaperSize = keyof typeof PAPER;

export const DECK = {
  margin: 12,
  gapX: 6,
  gapY: 6,
  cols: 2,
};

export function deckRows(paper: PaperSize): number {
  const p = PAPER[paper];
  return Math.floor((p.height - 2 * DECK.margin + DECK.gapY) / (CARD.height + DECK.gapY));
}

/** Top-left of card slot `k` on a deck page. */
export function deckSlot(paper: PaperSize, k: number): { x: number; y: number } {
  const p = PAPER[paper];
  const usedW = DECK.cols * CARD.width + (DECK.cols - 1) * DECK.gapX;
  const x0 = (p.width - usedW) / 2;
  const col = k % DECK.cols;
  const row = Math.floor(k / DECK.cols);
  return { x: x0 + col * (CARD.width + DECK.gapX), y: DECK.margin + row * (CARD.height + DECK.gapY) };
}

export const SHEET = {
  margin: 10,
  header: 34,
  manifestQR: 28,
  cols: 3,
  cellH: 33,
  qr: 29,
};

export function sheetRows(paper: PaperSize): number {
  const p = PAPER[paper];
  return Math.floor((p.height - 2 * SHEET.margin - SHEET.header - 8) / SHEET.cellH);
}

export function sheetPerPage(paper: PaperSize): number {
  return SHEET.cols * sheetRows(paper);
}

export function sheetCell(paper: PaperSize, k: number): { x: number; y: number; w: number; h: number } {
  const p = PAPER[paper];
  const w = (p.width - 2 * SHEET.margin) / SHEET.cols;
  const col = k % SHEET.cols;
  const row = Math.floor(k / SHEET.cols);
  return { x: SHEET.margin + col * w, y: SHEET.margin + SHEET.header + row * SHEET.cellH, w, h: SHEET.cellH };
}
