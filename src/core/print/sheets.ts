import { getSpec, CATEGORIES } from '../language/registry';
import { makeId, type Program } from '../language/types';
import { instructionsHash, normalizeProgram } from '../serialization/canonical';
import { encodeCard, encodeManifest } from '../optical/payload';
import { PAPER, SHEET, sheetCell, sheetPerPage, type PaperSize } from './geometry';
import { qrMatrix, qrPath, MIN_MODULE_MM } from './qr';
import { paramLines, xmlEscape } from './cards';

export interface SheetPage {
  svg: string;
  page: number;
  pages: number;
  manifest: string;
  /** Codes on this page whose modules would be smaller than the printable minimum. */
  problems: string[];
}

export interface PackagePrint {
  packageId: string;
  hash: string;
  pages: SheetPage[];
}

function qrAt(text: string, x: number, y: number, size: number): { svg: string; moduleMM: number } {
  const m = qrMatrix(text);
  const mm = size / (m.size + 4);
  return { svg: `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#fff"/><path transform="translate(${x + 2 * mm} ${y + 2 * mm}) scale(${mm})" d="${qrPath(m)}" fill="#000"/>`, moduleMM: mm };
}

/**
 * A printed program package: every page carries a manifest code (package id, page n of m,
 * instruction count, instruction hash) and one sequenced code per instruction.
 * Another person can rebuild the exact program from these pages alone.
 */
export function programSheets(p: Program, opts: { paper?: PaperSize; packageId?: string } = {}): PackagePrint {
  const program = normalizeProgram(p);
  const paper = opts.paper ?? 'A4';
  const P = PAPER[paper];
  const per = sheetPerPage(paper);
  const ins = program.instructions;
  const pagesCount = Math.max(1, Math.ceil(ins.length / per));
  const packageId = opts.packageId ?? makeId('k');
  const hash = instructionsHash(ins).slice(0, 16);
  const pages: SheetPage[] = [];
  for (let pg = 0; pg < pagesCount; pg++) {
    const manifest = encodeManifest({ packageId, page: pg + 1, pages: pagesCount, count: ins.length, hash, programId: program.id, name: program.name });
    const problems: string[] = [];
    const mq = qrAt(manifest, P.width - SHEET.margin - SHEET.manifestQR, SHEET.margin, SHEET.manifestQR);
    let body =
      `<text x="${SHEET.margin}" y="${SHEET.margin + 7}" font-family="Space Grotesk, Arial, sans-serif" font-size="7" font-weight="700" fill="#111">${xmlEscape(program.name.slice(0, 48))}</text>` +
      `<text x="${SHEET.margin}" y="${SHEET.margin + 14}" font-family="Inter, Arial, sans-serif" font-size="3.4" fill="#444">PaperOS program package · page ${pg + 1} of ${pagesCount} · ${ins.length} instructions</text>` +
      `<text x="${SHEET.margin}" y="${SHEET.margin + 20}" font-family="IBM Plex Mono, monospace" font-size="2.8" fill="#666">package ${packageId} · program ${xmlEscape(program.id)} · checksum ${hash}</text>` +
      `<text x="${SHEET.margin}" y="${SHEET.margin + 26}" font-family="Inter, Arial, sans-serif" font-size="2.8" fill="#666">Scan every page with PaperOS → Scan &amp; Compile → Program sheet. Order comes from the numbers, not the position.</text>` +
      mq.svg +
      `<line x1="${SHEET.margin}" x2="${P.width - SHEET.margin}" y1="${SHEET.margin + SHEET.header - 3}" y2="${SHEET.margin + SHEET.header - 3}" stroke="#bbb" stroke-width="0.3"/>`;
    const chunk = ins.slice(pg * per, pg * per + per);
    chunk.forEach((i, k) => {
      const seq = pg * per + k;
      const cell = sheetCell(paper, k);
      const payload = encodeCard({ instruction: i, seq, packageId });
      const q = qrAt(payload, cell.x + 1, cell.y + 1.5, SHEET.qr);
      if (q.moduleMM < MIN_MODULE_MM) problems.push(`Instruction ${seq + 1} (${i.op}) has a dense code (${q.moduleMM.toFixed(2)} mm modules); shorten its settings or print loose cards.`);
      const spec = getSpec(i.op);
      const color = spec ? CATEGORIES[spec.category].printColor : '#555';
      const tx = cell.x + SHEET.qr + 3.5;
      const lines = paramLines(i).slice(0, 4);
      body += q.svg;
      body += `<rect x="${tx}" y="${cell.y + 2}" width="1.2" height="${SHEET.qr - 1}" fill="${color}"/>`;
      body += `<text x="${tx + 2.8}" y="${cell.y + 6}" font-family="IBM Plex Mono, monospace" font-size="3.2" font-weight="700" fill="#111">${seq + 1}. ${xmlEscape(i.op.slice(0, 14))}</text>`;
      lines.forEach((l, li) => {
        body += `<text x="${tx + 2.8}" y="${cell.y + 11 + li * 4}" font-family="IBM Plex Mono, monospace" font-size="2.3" fill="#444">${xmlEscape((l.label + ': ' + l.value).slice(0, 26))}</text>`;
      });
      body += `<text x="${tx + 2.8}" y="${cell.y + SHEET.qr}" font-family="IBM Plex Mono, monospace" font-size="2" fill="#888">${xmlEscape(i.id)}</text>`;
    });
    body += `<text x="${SHEET.margin}" y="${P.height - 5}" font-family="Inter, Arial, sans-serif" font-size="2.6" fill="#777">Codes are checked with CRC-32 and a package checksum to catch damage or missing pages. They do not prove who created the program.</text>`;
    pages.push({ svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${P.width}mm" height="${P.height}mm" viewBox="0 0 ${P.width} ${P.height}"><rect width="100%" height="100%" fill="#fff"/>${body}</svg>`, page: pg + 1, pages: pagesCount, manifest, problems });
  }
  return { packageId, hash, pages };
}
