import { CATEGORIES, getSpec } from '../language/registry';
import type { Instruction } from '../language/types';
import { normalizeInstruction } from '../serialization/canonical';
import { encodeCard, payloadBytes, MAX_PAYLOAD_BYTES } from '../optical/payload';
import { CARD, PAPER, DECK, deckRows, deckSlot, type PaperSize } from './geometry';
import { qrMatrix, qrPath, MIN_MODULE_MM } from './qr';

export function xmlEscape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export interface CardRender {
  svg: string;
  payload: string;
  bytes: number;
  moduleMM: number;
  qrVersion: number;
  ok: boolean;
  problem?: string;
}

export interface CardOptions {
  programId?: string;
  /** Total cards printed for this program; lets the scanner warn about missing cards. */
  deckSize?: number;
  monochrome?: boolean;
  /** Position label printed on the card, e.g. "3". Purely human-readable. */
  position?: number;
}

/** Human-readable parameter lines in registry order. */
export function paramLines(ins: Instruction): Array<{ label: string; value: string }> {
  const spec = getSpec(ins.op);
  const n = normalizeInstruction(ins);
  if (!spec) return Object.entries(n.args).map(([k, v]) => ({ label: k, value: String(v) }));
  return spec.params.filter((p) => n.args[p.name] !== undefined).map((p) => ({ label: p.label, value: String(n.args[p.name]) }));
}

/** Inner SVG markup of a card at origin (0,0) in millimetres. */
export function cardMarkup(ins: Instruction, opts: CardOptions = {}): CardRender {
  const spec = getSpec(ins.op);
  const payload = encodeCard({ instruction: ins, programId: opts.programId, deckSize: opts.deckSize });
  const bytes = payloadBytes(payload);
  const m = qrMatrix(payload);
  const total = m.size + 4; // 2-module quiet zone each side
  const moduleMM = CARD.qr.size / total;
  let problem: string | undefined;
  if (bytes > MAX_PAYLOAD_BYTES) problem = `Card data is ${bytes} bytes; the limit is ${MAX_PAYLOAD_BYTES}. Shorten the settings.`;
  else if (moduleMM < MIN_MODULE_MM) problem = `QR modules would be ${moduleMM.toFixed(2)} mm, below the ${MIN_MODULE_MM} mm minimum for reliable scanning.`;

  const cat = spec ? CATEGORIES[spec.category] : CATEGORIES.structure;
  const accent = opts.monochrome ? '#222' : cat.printColor;
  const W = CARD.width;
  const H = CARD.height;
  const c = CARD.cornerCut;
  const lines = paramLines(ins);
  const blockNote = spec?.block?.role === 'open' ? `Opens a block · close with ${spec.op === 'IF' ? 'END_IF' : 'END_' + spec.op}` : spec?.block?.role === 'close' ? 'Closes the open block' : spec?.block?.role === 'middle' ? 'Switches to the false branch' : '';
  const tx = CARD.textX;
  // Text column is 38 mm wide; 2.4 mm mono ≈ 1.45 mm per char → 26 chars per line.
  const PER_LINE = 26;
  const MAX_LINES = blockNote ? 6 : 7;
  const rows: Array<{ label?: string; text: string }> = [];
  for (const l of lines) {
    const label = clip(l.label, 14);
    const first = PER_LINE - label.length - 2;
    const v = l.value.replace(/\s+/g, ' ');
    rows.push({ label, text: v.slice(0, first) });
    let rest = v.slice(first);
    let extra = 0;
    while (rest && extra < 1) {
      rows.push({ text: rest.slice(0, PER_LINE - 2) });
      rest = rest.slice(PER_LINE - 2);
      extra++;
    }
    if (rest) rows[rows.length - 1].text = rows[rows.length - 1].text.slice(0, -1) + '…';
  }
  if (rows.length > MAX_LINES) {
    rows.length = MAX_LINES;
    rows[MAX_LINES - 1] = { text: '… full settings are in the code' };
  }
  let y = 18.6;
  const paramSvg = rows
    .map((r) => {
      const out = `<text x="${tx}" y="${y}" font-family="IBM Plex Mono, Consolas, monospace" font-size="2.4" fill="#3a3a3a">${r.label ? `<tspan font-weight="600">${xmlEscape(r.label)}:</tspan> ` : '  '}${xmlEscape(r.text)}</text>`;
      y += 3.6;
      return out;
    })
    .join('');
  // Decorative punch row (NOT machine-read): derived from the op name so each op looks distinct.
  let holes = '';
  for (let k = 0; k < 18; k++) {
    const code = (spec?.op ?? ins.op).charCodeAt(k % (spec?.op ?? ins.op).length) + k * 7;
    if (code % 3 === 0) continue;
    holes += `<rect x="${tx + k * 2.1}" y="${H - 7.4}" width="1" height="2.2" rx="0.4" fill="#e4d9c0"/>`;
  }
  const svg =
    `<path d="M${c} 0H${W - 2}a2 2 0 0 1 2 2V${H - 2}a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V${c}Z" fill="#F6EFDF" stroke="#CBBE9F" stroke-width="0.3"/>` +
    `<rect x="${tx}" y="3.6" width="${W - tx - 4}" height="5.2" rx="0.8" fill="${accent}"/>` +
    `<text x="${tx + 1.6}" y="7.3" font-family="Inter, Arial, sans-serif" font-size="2.6" font-weight="700" fill="#fff" letter-spacing="0.25">${xmlEscape(cat.glyph + ' ' + cat.label.toUpperCase())}</text>` +
    `<text x="${W - 5.5}" y="7.3" text-anchor="end" font-family="IBM Plex Mono, monospace" font-size="2.3" fill="#fff">${opts.position !== undefined ? '#' + opts.position : ''}</text>` +
    `<text x="${tx}" y="14.6" font-family="Space Grotesk, Arial, sans-serif" font-size="4.6" font-weight="700" fill="#1b1f24">${xmlEscape(clip(ins.op, 15))}</text>` +
    paramSvg +
    (blockNote ? `<text x="${tx}" y="${Math.min(y + 0.2, H - 9.2)}" font-family="Inter, Arial, sans-serif" font-size="2.2" font-style="italic" fill="${accent}">${xmlEscape(blockNote)}</text>` : '') +
    holes +
    `<text x="${tx}" y="${H - 2.4}" font-family="IBM Plex Mono, monospace" font-size="2.1" fill="#6b6455">PaperOS · PO${1} · id ${xmlEscape(ins.id)} · ${payload.slice(-8)}</text>` +
    `<rect x="${CARD.qr.x}" y="${CARD.qr.y}" width="${CARD.qr.size}" height="${CARD.qr.size}" fill="#FFFFFF"/>` +
    `<path transform="translate(${CARD.qr.x + 2 * moduleMM} ${CARD.qr.y + 2 * moduleMM}) scale(${moduleMM})" d="${qrPath(m)}" fill="#000"/>` +
    `<rect x="${CARD.qr.x}" y="${CARD.qr.y + CARD.qr.size + 1.2}" width="${CARD.qr.size}" height="1.2" fill="${accent}"/>`;
  return { svg, payload, bytes, moduleMM, qrVersion: m.version, ok: !problem, problem };
}

export function cardSVG(ins: Instruction, opts: CardOptions = {}): string {
  const r = cardMarkup(ins, opts);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width}mm" height="${CARD.height}mm" viewBox="0 0 ${CARD.width} ${CARD.height}">${r.svg}</svg>`;
}

export interface DeckPage {
  svg: string;
  cards: number;
}

/** Print-ready deck pages with cut guides. */
export function deckPages(instructions: Instruction[], opts: CardOptions & { paper?: PaperSize; title?: string } = {}): DeckPage[] {
  const paper = opts.paper ?? 'A4';
  const P = PAPER[paper];
  const per = DECK.cols * deckRows(paper);
  const pages: DeckPage[] = [];
  for (let start = 0; start < instructions.length; start += per) {
    const chunk = instructions.slice(start, start + per);
    let body = '';
    chunk.forEach((ins, k) => {
      const { x, y } = deckSlot(paper, k);
      const r = cardMarkup(ins, { ...opts, position: start + k + 1 });
      body += `<g transform="translate(${x} ${y})">${r.svg}</g>`;
      // crop marks
      const mk = (cx: number, cy: number, dx: number, dy: number) => `<path d="M${cx + dx * 1} ${cy}h${dx * 3}M${cx} ${cy + dy * 1}v${dy * 3}" stroke="#999" stroke-width="0.2"/>`;
      body += mk(x, y, -1, -1) + mk(x + 90, y, 1, -1) + mk(x, y + 55, -1, 1) + mk(x + 90, y + 55, 1, 1);
    });
    const pageNo = pages.length + 1;
    const total = Math.ceil(instructions.length / per);
    body += `<text x="${DECK.margin}" y="${P.height - 5}" font-family="Inter, Arial, sans-serif" font-size="2.6" fill="#666">${xmlEscape(opts.title ?? 'PaperOS deck')} — cards ${start + 1}–${start + chunk.length} of ${instructions.length} — page ${pageNo}/${total}. Cut along the marks. Lay cards in rows: left to right, top to bottom.</text>`;
    pages.push({ svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${P.width}mm" height="${P.height}mm" viewBox="0 0 ${P.width} ${P.height}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`, cards: chunk.length });
  }
  return pages;
}
