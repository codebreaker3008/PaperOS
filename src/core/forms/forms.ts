import { z } from 'zod';
import { stableStringify } from '../serialization/canonical';
import { crc32Hex } from '../serialization/sha256';
import { qrMatrix, qrPath } from '../print/qr';
import { xmlEscape } from '../print/cards';
import type { Point } from '../optical/layout';

/** PaperForms: printable forms whose filled bubbles become PaperCode input rows. */

export type FieldKind = 'checkbox' | 'choice' | 'number' | 'date' | 'text';

export interface FormField {
  id: string;
  label: string;
  kind: FieldKind;
  /** choice: options (2–6). */
  options?: string[];
  /** number: digits (1–4). */
  digits?: number;
  /** date: printed year. */
  year?: number;
  required?: boolean;
}

export interface FormSchema {
  id: string;
  version: number;
  title: string;
  description?: string;
  fields: FormField[];
}

export const fieldSchema = z.object({
  id: z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/),
  label: z.string().min(1).max(60),
  kind: z.enum(['checkbox', 'choice', 'number', 'date', 'text']),
  options: z.array(z.string().min(1).max(18)).min(2).max(6).optional(),
  digits: z.number().int().min(1).max(4).optional(),
  year: z.number().int().min(1900).max(2200).optional(),
  required: z.boolean().optional(),
});
export const formSchemaZ = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  version: z.number().int().min(1).max(999),
  title: z.string().min(1).max(60),
  description: z.string().max(140).optional(),
  fields: z.array(fieldSchema).min(1).max(14),
});

export function validateFormSchema(s: unknown): { ok: true; schema: FormSchema } | { ok: false; error: string } {
  const r = formSchemaZ.safeParse(s);
  if (!r.success) return { ok: false, error: `${r.error.issues[0]?.path.join('.')}: ${r.error.issues[0]?.message}` };
  const ids = new Set<string>();
  for (const f of r.data.fields) {
    if (ids.has(f.id)) return { ok: false, error: `Field id “${f.id}” is used twice.` };
    ids.add(f.id);
    if (f.kind === 'choice' && !f.options) return { ok: false, error: `Field “${f.label}” needs options.` };
  }
  const h = layoutForm(r.data as FormSchema).height;
  if (h > PAGE.h - PAGE.margin - MARKER - 4) return { ok: false, error: 'The fields do not fit on one A4 page; remove some fields or options.' };
  return { ok: true, schema: r.data as FormSchema };
}

// ── Layout (mm on A4) ─────────────────────────────────────────

export const PAGE = { w: 210, h: 297, margin: 10 };
export const MARKER = 16;
export const BUBBLE_R = 2.6;
const ROW = 8;

export type Corner = 'tl' | 'tr' | 'bl' | 'br';
export function markerOrigin(c: Corner): Point {
  const x = c === 'tl' || c === 'bl' ? PAGE.margin : PAGE.w - PAGE.margin - MARKER;
  const y = c === 'tl' || c === 'tr' ? PAGE.margin : PAGE.h - PAGE.margin - MARKER;
  return { x, y };
}
export function markerCenter(c: Corner): Point {
  const o = markerOrigin(c);
  return { x: o.x + MARKER / 2, y: o.y + MARKER / 2 };
}

export interface Bubble {
  fieldId: string;
  /** Value this bubble contributes (option text, digit, month number, "yes"). */
  value: string;
  /** For number/date fields: which row (digit position) it belongs to. */
  group: string;
  cx: number;
  cy: number;
  label: string;
}

export interface FieldBox {
  field: FormField;
  y: number;
  height: number;
  bubbles: Bubble[];
  /** For text fields: writing area. */
  box?: { x: number; y: number; w: number; h: number };
}

export interface FormLayout {
  fields: FieldBox[];
  height: number;
}

const X_LABEL = 16;
const X_BUBBLES = 78;
const X_END = 194;

export function layoutForm(s: FormSchema): FormLayout {
  let y = 52;
  const fields: FieldBox[] = [];
  for (const f of s.fields) {
    const start = y;
    const bubbles: Bubble[] = [];
    let box: FieldBox['box'];
    const row = (group: string, values: Array<{ v: string; label: string }>, yy: number) => {
      const step = Math.min(11.5, (X_END - X_BUBBLES) / values.length);
      values.forEach((val, k) => bubbles.push({ fieldId: f.id, value: val.v, group, cx: X_BUBBLES + k * step + BUBBLE_R, cy: yy, label: val.label }));
    };
    switch (f.kind) {
      case 'checkbox':
        row('yes', [{ v: 'yes', label: 'Yes' }], y + 4);
        y += ROW + 2;
        break;
      case 'choice': {
        const opts = f.options ?? [];
        const step = (X_END - X_BUBBLES) / opts.length;
        opts.forEach((o, k) => bubbles.push({ fieldId: f.id, value: o, group: 'choice', cx: X_BUBBLES + k * step + BUBBLE_R, cy: y + 4, label: o }));
        y += ROW + 4;
        break;
      }
      case 'number': {
        const digits = f.digits ?? 2;
        for (let d = 0; d < digits; d++) row(`d${d}`, Array.from({ length: 10 }, (_, k) => ({ v: String(k), label: String(k) })), y + 4 + d * ROW);
        y += digits * ROW + 4;
        break;
      }
      case 'date':
        row('month', Array.from({ length: 12 }, (_, k) => ({ v: String(k + 1), label: String(k + 1) })), y + 4);
        row('day0', ['0', '1', '2', '3'].map((v) => ({ v, label: v })), y + 4 + ROW);
        row('day1', Array.from({ length: 10 }, (_, k) => ({ v: String(k), label: String(k) })), y + 4 + 2 * ROW);
        y += 3 * ROW + 4;
        break;
      case 'text':
        box = { x: X_BUBBLES, y: y, w: X_END - X_BUBBLES, h: 11 };
        y += 15;
        break;
    }
    fields.push({ field: f, y: start, height: y - start, bubbles, box });
    y += 2;
  }
  return { fields, height: y };
}

// ── Codes on the form ─────────────────────────────────────────

export const FORM_PREFIX = 'PF1:';

export function encodeMarker(formId: string, version: number, corner: Corner): string {
  const t = FORM_PREFIX + stableStringify({ f: formId, v: version, c: corner });
  return t + '#' + crc32Hex(t);
}

export function encodeSchemaCode(s: FormSchema): string {
  const t = FORM_PREFIX + stableStringify({ schema: s });
  return t + '#' + crc32Hex(t);
}

export type FormCode = { kind: 'marker'; formId: string; version: number; corner: Corner } | { kind: 'schema'; schema: FormSchema };

export function decodeFormCode(raw: string): FormCode | null {
  if (!raw.startsWith(FORM_PREFIX)) return null;
  const i = raw.lastIndexOf('#');
  if (i < 0) return null;
  const t = raw.slice(0, i);
  if (crc32Hex(t) !== raw.slice(i + 1)) return null;
  try {
    const o = JSON.parse(t.slice(FORM_PREFIX.length));
    if (o && typeof o.f === 'string' && typeof o.v === 'number' && ['tl', 'tr', 'bl', 'br'].includes(o.c)) return { kind: 'marker', formId: o.f, version: o.v, corner: o.c };
    if (o && o.schema) {
      const v = validateFormSchema(o.schema);
      if (v.ok) return { kind: 'schema', schema: v.schema };
    }
  } catch {
    return null;
  }
  return null;
}

// ── SVG ────────────────────────────────────────────────────────

function qrSvg(text: string, x: number, y: number, size: number): string {
  const m = qrMatrix(text);
  const mm = size / (m.size + 4);
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#fff"/><path transform="translate(${x + 2 * mm} ${y + 2 * mm}) scale(${mm})" d="${qrPath(m)}" fill="#000"/>`;
}

export function formSVG(s: FormSchema, opts: { filled?: Record<string, string[]> } = {}): string {
  const L = layoutForm(s);
  let b = `<rect width="210" height="297" fill="#fff"/>`;
  for (const c of ['tl', 'tr', 'bl', 'br'] as Corner[]) {
    const o = markerOrigin(c);
    b += qrSvg(encodeMarker(s.id, s.version, c), o.x, o.y, MARKER);
  }
  const schemaCode = encodeSchemaCode(s);
  const embed = schemaCode.length <= 900;
  if (embed) b += qrSvg(schemaCode, 150, 28, 22);
  b += `<text x="${X_LABEL + 14}" y="20" font-family="Space Grotesk, Arial, sans-serif" font-size="7" font-weight="700" fill="#111">${xmlEscape(s.title)}</text>`;
  if (s.description) b += `<text x="${X_LABEL + 14}" y="27" font-family="Inter, Arial, sans-serif" font-size="3.4" fill="#444">${xmlEscape(s.description)}</text>`;
  b += `<text x="${X_LABEL}" y="36" font-family="Inter, Arial, sans-serif" font-size="3" fill="#333">Fill each bubble completely with a dark pen. Do not mark the corner codes.</text>`;
  b += `<text x="${X_LABEL}" y="41" font-family="IBM Plex Mono, monospace" font-size="2.6" fill="#777">PaperForms · ${xmlEscape(s.id)} v${s.version}${embed ? ' · schema code included' : ''}</text>`;
  for (const fb of L.fields) {
    const f = fb.field;
    b += `<line x1="${X_LABEL}" x2="${X_END}" y1="${fb.y - 1}" y2="${fb.y - 1}" stroke="#e2e2e2" stroke-width="0.25"/>`;
    b += `<text x="${X_LABEL}" y="${fb.y + 5}" font-family="Inter, Arial, sans-serif" font-size="3.6" font-weight="600" fill="#111">${xmlEscape(f.label)}${f.required ? ' *' : ''}</text>`;
    const hint = f.kind === 'number' ? `one bubble per row · ${f.digits ?? 2} digit${(f.digits ?? 2) > 1 ? 's' : ''}` : f.kind === 'date' ? `month / day · year ${f.year ?? ''}` : f.kind === 'text' ? 'write clearly; verified by hand' : f.kind === 'choice' ? 'choose one' : '';
    if (hint) b += `<text x="${X_LABEL}" y="${fb.y + 9.5}" font-family="Inter, Arial, sans-serif" font-size="2.6" fill="#777">${xmlEscape(hint)}</text>`;
    const groupLabels: Record<string, string> = { month: 'month', day0: 'day ×10', day1: 'day', d0: '', d1: '', d2: '', d3: '' };
    const seenGroup = new Set<string>();
    for (const bb of fb.bubbles) {
      const filled = opts.filled?.[f.id]?.includes(`${bb.group}:${bb.value}`);
      b += `<circle cx="${bb.cx}" cy="${bb.cy}" r="${BUBBLE_R}" fill="${filled ? '#111' : 'none'}" stroke="#333" stroke-width="0.3"/>`;
      if (f.kind === 'choice' || f.kind === 'checkbox') b += `<text x="${bb.cx + BUBBLE_R + 1.4}" y="${bb.cy + 1.2}" font-family="Inter, Arial, sans-serif" font-size="3" fill="#222">${xmlEscape(bb.label)}</text>`;
      else b += `<text x="${bb.cx}" y="${bb.cy + 1}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="2.3" fill="#999">${xmlEscape(bb.label)}</text>`;
      if (!seenGroup.has(bb.group) && groupLabels[bb.group]) {
        seenGroup.add(bb.group);
        b += `<text x="${X_BUBBLES - 3}" y="${bb.cy + 1}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="2.4" fill="#777">${groupLabels[bb.group]}</text>`;
      }
    }
    if (fb.box) b += `<rect x="${fb.box.x}" y="${fb.box.y}" width="${fb.box.w}" height="${fb.box.h}" fill="none" stroke="#888" stroke-width="0.3" rx="1"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">${b}</svg>`;
}

/** Built-in form used by the Survey processor template. */
export const SURVEY_FORM: FormSchema = {
  id: 'survey-v1',
  version: 1,
  title: 'Visitor survey',
  description: 'Sample PaperForms survey — used by the Survey processor template.',
  fields: [
    { id: 'satisfaction', label: 'Overall satisfaction', kind: 'choice', options: ['Poor', 'Fair', 'Good', 'Excellent'], required: true },
    { id: 'rating', label: 'Rate us 1–5', kind: 'choice', options: ['1', '2', '3', '4', '5'], required: true },
    { id: 'recommend', label: 'Would you recommend us?', kind: 'checkbox' },
    { id: 'visits', label: 'Visits this year', kind: 'number', digits: 2 },
    { id: 'visited', label: 'Date of visit', kind: 'date', year: 2026 },
    { id: 'comment', label: 'Comment (optional)', kind: 'text' },
  ],
};

export const EXPENSE_FORM: FormSchema = {
  id: 'expense-v1',
  version: 1,
  title: 'Expense slip',
  description: 'Sample PaperForms expense slip.',
  fields: [
    { id: 'category', label: 'Category', kind: 'choice', options: ['Groceries', 'Transport', 'Dining', 'Utilities', 'Other'], required: true },
    { id: 'amount', label: 'Amount (whole units)', kind: 'number', digits: 4, required: true },
    { id: 'date', label: 'Date', kind: 'date', year: 2026 },
    { id: 'reimbursable', label: 'Reimbursable', kind: 'checkbox' },
    { id: 'description', label: 'Description', kind: 'text' },
  ],
};

export const BUILTIN_FORMS: FormSchema[] = [SURVEY_FORM, EXPENSE_FORM];
