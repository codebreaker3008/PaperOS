import { getSpec } from '../language/registry';
import type { ArgValue, Instruction } from '../language/types';
import { normalizeInstruction, stableStringify } from '../serialization/canonical';
import { crc32Hex } from '../serialization/sha256';

/**
 * Machine-readable payloads printed as QR codes.
 *
 *   Card:     PO1:{"a":{...},"g":"p…","i":"k3f9a2","o":"FILTER","s":3,"p":"pkg"}#1a2b3c4d
 *   Manifest: PM1:{"c":12,"h":"…","id":"p…","n":1,"nm":"Expenses","of":2,"p":"pkg"}#…
 *
 * The CRC-32 detects accidental damage (misreads, edits). It is NOT a signature and does not
 * prove who created a card.
 */

export const CARD_PREFIX = 'PO1:';
export const MANIFEST_PREFIX = 'PM1:';
export const MAX_PAYLOAD_BYTES = 420;
export const ENCODING_VERSION = 1;

export interface CardPayload {
  instruction: Instruction;
  /** Program id the card was printed from (optional). */
  programId?: string;
  /** Sequence number inside a program sheet/package. */
  seq?: number;
  /** Package id for program sheets. */
  packageId?: string;
  /** Number of cards in the deck when it was printed (detects missing cards). */
  deckSize?: number;
}

export interface ManifestPayload {
  packageId: string;
  page: number;
  pages: number;
  count: number;
  /** First 16 hex chars of the program's full hash. */
  hash: string;
  programId: string;
  name: string;
}

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

function seal(prefix: string, body: unknown): string {
  const text = prefix + stableStringify(body);
  return text + '#' + crc32Hex(text);
}

function unseal(raw: string, prefix: string): DecodeResult<Record<string, unknown>> {
  if (typeof raw !== 'string' || !raw.startsWith(prefix)) return { ok: false, code: 'NOT_PAPEROS', message: 'This code is not a PaperOS code.' };
  if (raw.length > 2000) return { ok: false, code: 'PAYLOAD_TOO_LARGE', message: 'The code holds more data than a PaperOS card allows.' };
  const hash = raw.lastIndexOf('#');
  if (hash < 0) return { ok: false, code: 'MISSING_CHECKSUM', message: 'The code has no checksum.' };
  const text = raw.slice(0, hash);
  const crc = raw.slice(hash + 1);
  if (!/^[0-9a-f]{8}$/.test(crc) || crc32Hex(text) !== crc) return { ok: false, code: 'CHECKSUM_MISMATCH', message: 'The checksum does not match; the card may be damaged or edited by hand.' };
  try {
    const obj = JSON.parse(text.slice(prefix.length));
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, code: 'INVALID_PAYLOAD', message: 'The code content is not a PaperOS record.' };
    return { ok: true, value: obj as Record<string, unknown> };
  } catch {
    return { ok: false, code: 'INVALID_PAYLOAD', message: 'The code content could not be read.' };
  }
}

export function encodeCard(p: CardPayload): string {
  const ins = normalizeInstruction(p.instruction);
  const body: Record<string, unknown> = { o: ins.op, i: ins.id, a: ins.args };
  if (p.programId) body.g = p.programId;
  if (p.seq !== undefined) body.s = p.seq;
  if (p.packageId) body.p = p.packageId;
  if (p.deckSize !== undefined) body.n = p.deckSize;
  return seal(CARD_PREFIX, body);
}

export function payloadBytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

export function decodeCard(raw: string): DecodeResult<CardPayload> {
  const r = unseal(raw, CARD_PREFIX);
  if (!r.ok) return r;
  const o = r.value;
  if (typeof o.o !== 'string' || !getSpec(o.o)) return { ok: false, code: 'UNKNOWN_OP', message: `Unknown instruction “${String(o.o)}”. The card may come from a newer PaperOS version.` };
  if (typeof o.i !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(o.i)) return { ok: false, code: 'INVALID_ID', message: 'The card has an invalid instruction id.' };
  const a = o.a ?? {};
  if (!a || typeof a !== 'object' || Array.isArray(a)) return { ok: false, code: 'INVALID_ARGS', message: 'The card settings are malformed.' };
  const args: Record<string, ArgValue> = {};
  for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return { ok: false, code: 'INVALID_ARGS', message: 'The card settings contain a forbidden key.' };
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') return { ok: false, code: 'INVALID_ARGS', message: `Setting “${k}” has an unsupported value.` };
    args[k] = v;
  }
  const out: CardPayload = { instruction: normalizeInstruction({ id: o.i, op: o.o, args }) };
  if (typeof o.g === 'string' && o.g.length <= 24) out.programId = o.g;
  if (o.s !== undefined) {
    if (typeof o.s !== 'number' || !Number.isInteger(o.s) || o.s < 0 || o.s > 5000) return { ok: false, code: 'INVALID_SEQ', message: 'The sheet sequence number is invalid.' };
    out.seq = o.s;
  }
  if (typeof o.p === 'string' && o.p.length <= 24) out.packageId = o.p;
  if (typeof o.n === 'number' && Number.isInteger(o.n) && o.n > 0 && o.n <= 2000) out.deckSize = o.n;
  return { ok: true, value: out };
}

export function encodeManifest(m: ManifestPayload): string {
  return seal(MANIFEST_PREFIX, { p: m.packageId, n: m.page, of: m.pages, c: m.count, h: m.hash, id: m.programId, nm: m.name.slice(0, 60) });
}

export function decodeManifest(raw: string): DecodeResult<ManifestPayload> {
  const r = unseal(raw, MANIFEST_PREFIX);
  if (!r.ok) return r;
  const o = r.value;
  const int = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 5000;
  if (typeof o.p !== 'string' || !int(o.n) || !int(o.of) || !int(o.c) || typeof o.h !== 'string' || typeof o.id !== 'string' || (o.n as number) < 1 || (o.n as number) > (o.of as number))
    return { ok: false, code: 'INVALID_MANIFEST', message: 'The page header code is malformed.' };
  return { ok: true, value: { packageId: o.p, page: o.n as number, pages: o.of as number, count: o.c as number, hash: o.h, programId: o.id, name: typeof o.nm === 'string' ? o.nm : '' } };
}

export function classifyPayload(raw: string): 'card' | 'manifest' | 'form' | 'foreign' {
  if (raw.startsWith(CARD_PREFIX)) return 'card';
  if (raw.startsWith(MANIFEST_PREFIX)) return 'manifest';
  if (raw.startsWith('PF1:')) return 'form';
  return 'foreign';
}
