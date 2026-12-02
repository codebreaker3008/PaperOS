import type { Instruction } from '../language/types';
import { makeId } from '../language/types';
import { instructionsHash } from '../serialization/canonical';
import { classifyPayload, decodeCard, decodeManifest, type CardPayload, type ManifestPayload } from './payload';
import { quadCenter, quadSize, readingOrder, type LayoutFlag, type Quad } from './layout';

/** One decoded symbol as reported by the barcode detector. */
export interface Detection {
  text: string;
  quad: Quad;
  /** Which photo/page the detection came from (sheet import can use several). */
  imageIndex: number;
}

export type CardStatus = 'ok' | 'invalid' | 'duplicate' | 'ignored' | 'foreign';

export interface ScanCard {
  key: string;
  detection: Detection;
  status: CardStatus;
  payload?: CardPayload;
  error?: { code: string; message: string };
  order?: number;
  row?: number;
  col?: number;
  flags: LayoutFlag[];
  /** For duplicates: key of the first card with the same id. */
  duplicateOf?: string;
}

export type ScanIssueCode =
  | 'NO_CODES'
  | 'INVALID_CARD'
  | 'FOREIGN_CODE'
  | 'DUPLICATE_CARD'
  | 'AMBIGUOUS_LAYOUT'
  | 'ROTATED_CARD'
  | 'CARDS_MISSING_FROM_DECK'
  | 'MIXED_MODES'
  | 'MIXED_PROGRAMS'
  | 'MIXED_PACKAGES'
  | 'NO_MANIFEST'
  | 'MISSING_PAGES'
  | 'MISSING_INSTRUCTIONS'
  | 'CONFLICTING_SEQUENCE'
  | 'HASH_MISMATCH'
  | 'HASH_VERIFIED'
  | 'DUPLICATE_PAGE';

export interface ScanIssue {
  code: ScanIssueCode;
  severity: 'error' | 'warning' | 'info';
  message: string;
  hint?: string;
  cardKeys?: string[];
}

export interface SourceMapEntry {
  imageIndex: number;
  quad: Quad;
  order: number;
  row?: number;
  col?: number;
}

export interface ScanReport {
  mode: 'cards' | 'sheet' | 'empty';
  cards: ScanCard[];
  manifests: Array<{ manifest: ManifestPayload; detection: Detection }>;
  issues: ScanIssue[];
  instructions: Instruction[];
  sourceMap: Record<string, SourceMapEntry>;
  programId?: string;
  programName?: string;
  /** Errors that must be fixed before the program can be accepted. */
  blocking: boolean;
  /** Warnings the user must review (ambiguous order, renumbered duplicates). */
  needsReview: boolean;
  package?: { packageId: string; pages: number; pagesFound: number[]; count: number; verified: boolean };
}

export interface ScanOptions {
  /** Per duplicate card key: renumber it as a separate instruction, or ignore it. */
  duplicates?: Record<string, 'renumber' | 'ignore'>;
  /** Manual order override from the review screen: card keys in program order. */
  manualOrder?: string[];
}

/** Merge identical codes reported twice at (almost) the same place. */
function dedupeDetections(dets: Detection[]): Detection[] {
  const out: Detection[] = [];
  for (const d of dets) {
    const c = quadCenter(d.quad);
    const s = quadSize(d.quad);
    if (out.some((o) => o.text === d.text && o.imageIndex === d.imageIndex && Math.hypot(quadCenter(o.quad).x - c.x, quadCenter(o.quad).y - c.y) < s * 0.3)) continue;
    out.push(d);
  }
  return out;
}

export function reconstruct(rawDetections: Detection[], opts: ScanOptions = {}): ScanReport {
  const detections = dedupeDetections(rawDetections);
  const report: ScanReport = { mode: 'empty', cards: [], manifests: [], issues: [], instructions: [], sourceMap: {}, blocking: false, needsReview: false };
  const issue = (i: ScanIssue) => report.issues.push(i);

  detections.forEach((d, k) => {
    const kind = classifyPayload(d.text);
    if (kind === 'manifest') {
      const m = decodeManifest(d.text);
      if (m.ok) report.manifests.push({ manifest: m.value, detection: d });
      else report.cards.push({ key: `c${k}`, detection: d, status: 'invalid', error: m, flags: [] });
      return;
    }
    if (kind === 'form') return; // PaperForms markers are handled by the form reader.
    if (kind === 'foreign') {
      report.cards.push({ key: `c${k}`, detection: d, status: 'foreign', error: { code: 'NOT_PAPEROS', message: 'Not a PaperOS code' }, flags: [] });
      return;
    }
    const r = decodeCard(d.text);
    report.cards.push(r.ok ? { key: `c${k}`, detection: d, status: 'ok', payload: r.value, flags: [] } : { key: `c${k}`, detection: d, status: 'invalid', error: { code: r.code, message: r.message }, flags: [] });
  });

  const valid = report.cards.filter((c) => c.status === 'ok');
  if (report.cards.length === 0 && report.manifests.length === 0) {
    issue({ code: 'NO_CODES', severity: 'error', message: 'No PaperOS codes were found in the image.', hint: 'Make sure every card’s code is fully visible, in focus and evenly lit. Move closer if the codes look small.' });
    report.blocking = true;
    return report;
  }
  for (const c of report.cards.filter((c) => c.status === 'invalid'))
    issue({ code: 'INVALID_CARD', severity: 'error', message: `A code could not be accepted: ${c.error?.message}`, hint: 'Reprint this card or replace it, then capture again.', cardKeys: [c.key] });
  const foreign = report.cards.filter((c) => c.status === 'foreign');
  if (foreign.length) issue({ code: 'FOREIGN_CODE', severity: 'warning', message: `${foreign.length} code${foreign.length === 1 ? ' is' : 's are'} not PaperOS cards and will be ignored.`, cardKeys: foreign.map((c) => c.key) });

  const sheetCards = valid.filter((c) => c.payload!.seq !== undefined && c.payload!.packageId);
  const isSheet = report.manifests.length > 0 || sheetCards.length > 0;
  if (isSheet && sheetCards.length !== valid.length)
    issue({ code: 'MIXED_MODES', severity: 'error', message: 'Loose cards and program-sheet codes are mixed in one capture.', hint: 'Scan program sheets and loose cards separately.' });

  if (isSheet) reconstructSheet(report, sheetCards, opts);
  else reconstructCards(report, valid, opts);

  report.blocking = report.issues.some((i) => i.severity === 'error');
  return report;
}

function reconstructCards(report: ScanReport, valid: ScanCard[], opts: ScanOptions) {
  report.mode = 'cards';
  const layout = readingOrder(valid.map((c) => ({ key: c.key, quad: c.detection.quad })));
  const byKey = new Map(valid.map((c) => [c.key, c]));
  for (const p of layout.placed) {
    const c = byKey.get(p.key)!;
    c.order = p.order;
    c.row = p.row;
    c.col = p.col;
    c.flags = p.flags;
  }
  let ordered = [...valid].sort((a, b) => a.order! - b.order!);
  if (opts.manualOrder) {
    const pos = new Map(opts.manualOrder.map((k, i) => [k, i]));
    ordered = [...ordered].sort((a, b) => (pos.get(a.key) ?? 1e9) - (pos.get(b.key) ?? 1e9));
    ordered.forEach((c, i) => (c.order = i));
  }
  const amb = ordered.filter((c) => c.flags.includes('ROW_AMBIGUOUS') || c.flags.includes('OVERLAP'));
  if (amb.length && !opts.manualOrder)
    issue(report, { code: 'AMBIGUOUS_LAYOUT', severity: 'warning', message: `The order of ${amb.length} card${amb.length === 1 ? '' : 's'} is uncertain (cards between rows or overlapping).`, hint: 'Straighten the rows and leave a gap between cards, or confirm the order in the review list.', cardKeys: amb.map((c) => c.key) });
  const rotated = ordered.filter((c) => c.flags.includes('ROTATED'));
  if (rotated.length) issue(report, { code: 'ROTATED_CARD', severity: 'warning', message: `${rotated.length} card${rotated.length === 1 ? ' is' : 's are'} turned differently from the others.`, hint: 'Turn every card the same way up.', cardKeys: rotated.map((c) => c.key) });

  const programs = new Map<string, number>();
  for (const c of ordered) if (c.payload!.programId) programs.set(c.payload!.programId, (programs.get(c.payload!.programId) ?? 0) + 1);
  if (programs.size > 1) issue(report, { code: 'MIXED_PROGRAMS', severity: 'info', message: `Cards come from ${programs.size} different printed programs. They will be combined into one program.` });
  report.programId = [...programs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  // Printed decks record their size; fewer cards than printed means some may be unreadable.
  if (report.programId) {
    const fromProgram = ordered.filter((c) => c.payload!.programId === report.programId);
    const deckSize = fromProgram.find((c) => c.payload!.deckSize)?.payload!.deckSize;
    const uniqueIds = new Set(fromProgram.map((c) => c.payload!.instruction.id)).size;
    if (deckSize && uniqueIds < deckSize)
      issue(report, {
        code: 'CARDS_MISSING_FROM_DECK', severity: 'warning',
        message: `${uniqueIds} of the ${deckSize} cards printed for this program were recognized.`,
        hint: 'If you removed cards on purpose, continue. Otherwise a card may be hidden, out of frame or unreadable — check the overlay and capture again.',
      });
  }

  const firstById = new Map<string, ScanCard>();
  for (const c of ordered) {
    const id = c.payload!.instruction.id;
    const first = firstById.get(id);
    if (!first) {
      firstById.set(id, c);
      continue;
    }
    c.duplicateOf = first.key;
    const choice = opts.duplicates?.[c.key];
    if (choice === 'ignore') c.status = 'ignored';
    else if (choice === 'renumber') {
      c.payload = { ...c.payload!, instruction: { ...c.payload!.instruction, id: makeId() } };
    } else {
      c.status = 'duplicate';
      issue(report, {
        code: 'DUPLICATE_CARD', severity: 'error',
        message: `Card ${c.order! + 1} has the same id (${id}) as card ${first.order! + 1}.`,
        hint: 'If you printed the same card twice on purpose, choose “Use as separate card”. Otherwise remove the copy.',
        cardKeys: [first.key, c.key],
      });
    }
  }
  if (Object.values(opts.duplicates ?? {}).includes('renumber')) report.needsReview = true;
  for (const c of ordered) {
    if (c.status !== 'ok') continue;
    const ins = c.payload!.instruction;
    report.instructions.push(ins);
    report.sourceMap[ins.id] = { imageIndex: c.detection.imageIndex, quad: c.detection.quad, order: report.instructions.length - 1, row: c.row, col: c.col };
  }
  report.needsReview = report.needsReview || report.issues.some((i) => i.severity === 'warning');
}

function issue(report: ScanReport, i: ScanIssue) {
  report.issues.push(i);
}

function reconstructSheet(report: ScanReport, cards: ScanCard[], _opts: ScanOptions) {
  report.mode = 'sheet';
  const pkgCounts = new Map<string, number>();
  for (const c of cards) pkgCounts.set(c.payload!.packageId!, (pkgCounts.get(c.payload!.packageId!) ?? 0) + 1);
  for (const m of report.manifests) pkgCounts.set(m.manifest.packageId, (pkgCounts.get(m.manifest.packageId) ?? 0) + 1);
  const pkg = [...pkgCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!pkg) return;
  if (pkgCounts.size > 1) {
    const others = cards.filter((c) => c.payload!.packageId !== pkg);
    others.forEach((c) => (c.status = 'ignored'));
    issue(report, { code: 'MIXED_PACKAGES', severity: 'error', message: `Pages from ${pkgCounts.size} different program packages were captured together.`, hint: 'Scan the pages of one package at a time.', cardKeys: others.map((c) => c.key) });
  }
  const manifests = report.manifests.filter((m) => m.manifest.packageId === pkg);
  const own = cards.filter((c) => c.payload!.packageId === pkg);
  const head = manifests[0]?.manifest;
  if (!head) {
    issue(report, { code: 'NO_MANIFEST', severity: 'warning', message: 'No page header code was found, so completeness and integrity cannot be verified.', hint: 'Include the header code at the top of each page.' });
  } else {
    const pagesFound = [...new Set(manifests.map((m) => m.manifest.page))].sort((a, b) => a - b);
    const pageCount = new Map<number, number>();
    manifests.forEach((m) => pageCount.set(m.manifest.page, (pageCount.get(m.manifest.page) ?? 0) + 1));
    const dupPages = [...pageCount.entries()].filter(([, n]) => n > 1).map(([p]) => p);
    if (dupPages.length) issue(report, { code: 'DUPLICATE_PAGE', severity: 'info', message: `Page ${dupPages.join(', ')} was captured more than once; duplicates were merged.` });
    const missingPages: number[] = [];
    for (let pg = 1; pg <= head.pages; pg++) if (!pagesFound.includes(pg)) missingPages.push(pg);
    if (missingPages.length) issue(report, { code: 'MISSING_PAGES', severity: 'error', message: `Page${missingPages.length > 1 ? 's' : ''} ${missingPages.join(', ')} of ${head.pages} ${missingPages.length > 1 ? 'are' : 'is'} missing.`, hint: 'Add photos of the missing pages.' });
    report.package = { packageId: pkg, pages: head.pages, pagesFound, count: head.count, verified: false };
    report.programId = head.programId;
    report.programName = head.name;
  }
  const bySeq = new Map<number, ScanCard>();
  for (const c of own.sort((a, b) => a.payload!.seq! - b.payload!.seq!)) {
    const prev = bySeq.get(c.payload!.seq!);
    if (!prev) {
      bySeq.set(c.payload!.seq!, c);
      continue;
    }
    if (prev.detection.text === c.detection.text) c.status = 'ignored';
    else {
      c.status = 'duplicate';
      issue(report, { code: 'CONFLICTING_SEQUENCE', severity: 'error', message: `Two different instructions claim position ${c.payload!.seq! + 1}.`, hint: 'Pages from two printings of the program were mixed.', cardKeys: [prev.key, c.key] });
    }
  }
  const count = head?.count ?? (bySeq.size ? Math.max(...bySeq.keys()) + 1 : 0);
  const missing: number[] = [];
  for (let s = 0; s < count; s++) if (!bySeq.has(s)) missing.push(s + 1);
  if (missing.length)
    issue(report, { code: 'MISSING_INSTRUCTIONS', severity: 'error', message: `${missing.length} instruction${missing.length === 1 ? ' is' : 's are'} unreadable or missing (position${missing.length === 1 ? '' : 's'} ${summarize(missing)}).`, hint: 'Recapture the page with better focus and lighting; missing positions are shown on the printed sheet next to each code.' });
  const seqs = [...bySeq.keys()].sort((a, b) => a - b);
  seqs.forEach((s, k) => {
    const c = bySeq.get(s)!;
    c.order = k;
    const ins = c.payload!.instruction;
    report.instructions.push(ins);
    report.sourceMap[ins.id] = { imageIndex: c.detection.imageIndex, quad: c.detection.quad, order: k };
  });
  if (head && !missing.length && !report.issues.some((i) => i.code === 'CONFLICTING_SEQUENCE')) {
    if (instructionsHash(report.instructions).slice(0, 16) === head.hash) {
      report.package!.verified = true;
      issue(report, { code: 'HASH_VERIFIED', severity: 'info', message: `All ${count} instructions match the package checksum.` });
    } else issue(report, { code: 'HASH_MISMATCH', severity: 'error', message: 'The reconstructed instructions do not match the package checksum.', hint: 'A page may come from a different version of the program.' });
  }
}

function summarize(xs: number[]): string {
  return xs.length > 8 ? xs.slice(0, 8).join(', ') + ', …' : xs.join(', ');
}
