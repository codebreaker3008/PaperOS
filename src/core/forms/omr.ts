import type { ImageLike } from '../optical/decode';
import type { Detection } from '../optical/reconstruct';
import { quadCenter, type Quad } from '../optical/layout';
import { applyH, solveHomography, type Mat3 } from '../optical/homography';
import type { Value, ValueRecord } from '../language/types';
import { BUBBLE_R, decodeFormCode, layoutForm, markerCenter, type Corner, type FormField, type FormSchema } from './forms';

/** Optical mark recognition for PaperForms. */

export const OMR = {
  /** Fill ratio at or above which a bubble counts as marked. */
  marked: 0.38,
  /** Fill ratio at or below which a bubble counts as empty. */
  empty: 0.16,
};

export type FieldStatus = 'ok' | 'uncertain' | 'empty' | 'multiple' | 'manual';

export interface FieldReading {
  fieldId: string;
  label: string;
  kind: FormField['kind'];
  status: FieldStatus;
  value: Value;
  /** 0..1, lowest margin between a decision and its threshold. */
  confidence: number;
  message?: string;
  /** Image region of the field, for review crops. */
  region?: Quad;
  fills?: Array<{ group: string; value: string; fill: number }>;
}

export interface FormReading {
  ok: boolean;
  formId?: string;
  version?: number;
  schema?: FormSchema;
  fields: FieldReading[];
  values: ValueRecord;
  issues: string[];
  markersFound: Corner[];
  /** Homography form-mm → image px (for overlays). */
  H?: Mat3;
}

function lum(img: ImageLike, x: number, y: number): number {
  const xi = Math.max(0, Math.min(img.width - 2, Math.floor(x)));
  const yi = Math.max(0, Math.min(img.height - 2, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - xi)), fy = Math.min(1, Math.max(0, y - yi));
  const g = (xx: number, yy: number) => {
    const i = (yy * img.width + xx) * 4;
    return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
  };
  return (g(xi, yi) * (1 - fx) + g(xi + 1, yi) * fx) * (1 - fy) + (g(xi, yi + 1) * (1 - fx) + g(xi + 1, yi + 1) * fx) * fy;
}

/** Mean luminance of form-space disc / annulus sampled through H. */
function sampleRing(img: ImageLike, H: Mat3, cx: number, cy: number, r0: number, r1: number): number {
  let sum = 0, n = 0;
  for (let a = 0; a < 24; a++) {
    const t = (a / 24) * Math.PI * 2;
    for (const rr of r0 === 0 ? [r1 * 0.2, r1 * 0.45, r1 * 0.7, r1] : [r0, (r0 + r1) / 2, r1]) {
      const p = applyH(H, { x: cx + Math.cos(t) * rr, y: cy + Math.sin(t) * rr });
      sum += lum(img, p.x, p.y);
      n++;
    }
  }
  const c = applyH(H, { x: cx, y: cy });
  if (r0 === 0) {
    sum += lum(img, c.x, c.y) * 4;
    n += 4;
  }
  return sum / n;
}

export function bubbleFill(img: ImageLike, H: Mat3, cx: number, cy: number): number {
  const inner = sampleRing(img, H, cx, cy, 0, BUBBLE_R * 0.58);
  const paper = sampleRing(img, H, cx, cy, BUBBLE_R * 1.45, BUBBLE_R * 1.75);
  if (paper < 30) return 0;
  return Math.max(0, Math.min(1, (paper - inner) / paper));
}

export function readForm(img: ImageLike, detections: Detection[], knownForms: FormSchema[]): FormReading {
  const reading: FormReading = { ok: false, fields: [], values: {}, issues: [], markersFound: [] };
  const markers = new Map<Corner, { center: { x: number; y: number }; formId: string; version: number }>();
  let embedded: FormSchema | undefined;
  for (const d of detections) {
    const code = decodeFormCode(d.text);
    if (!code) continue;
    if (code.kind === 'schema') embedded = code.schema;
    else markers.set(code.corner, { center: quadCenter(d.quad), formId: code.formId, version: code.version });
  }
  reading.markersFound = [...markers.keys()];
  if (!markers.size) {
    reading.issues.push('No PaperForms corner codes were found. Capture the whole page with all four corners visible.');
    return reading;
  }
  const first = [...markers.values()][0];
  if ([...markers.values()].some((m) => m.formId !== first.formId || m.version !== first.version)) {
    reading.issues.push('Corner codes from different forms were found in one image. Capture one form at a time.');
    return reading;
  }
  reading.formId = first.formId;
  reading.version = first.version;
  const schema = knownForms.find((f) => f.id === first.formId && f.version === first.version) ?? (embedded && embedded.id === first.formId && embedded.version === first.version ? embedded : undefined);
  if (!schema) {
    reading.issues.push(`Form “${first.formId}” v${first.version} is not known on this device and its schema code was not readable.`);
    return reading;
  }
  reading.schema = schema;
  if (markers.size < 4) {
    const missing = (['tl', 'tr', 'bl', 'br'] as Corner[]).filter((c) => !markers.has(c));
    reading.issues.push(`Only ${markers.size} of 4 corner codes were found (missing: ${missing.join(', ')}). All four are needed to align the page.`);
    return reading;
  }
  const corners: Corner[] = ['tl', 'tr', 'br', 'bl'];
  const H = solveHomography(corners.map((c) => markerCenter(c)), corners.map((c) => markers.get(c)!.center));
  reading.H = H;
  const layout = layoutForm(schema);

  for (const fb of layout.fields) {
    const f = fb.field;
    const fills = fb.bubbles.map((b) => ({ group: b.group, value: b.value, fill: bubbleFill(img, H, b.cx, b.cy) }));
    const rq = (x0: number, y0: number, x1: number, y1: number): Quad => ({ topLeft: applyH(H, { x: x0, y: y0 }), topRight: applyH(H, { x: x1, y: y0 }), bottomRight: applyH(H, { x: x1, y: y1 }), bottomLeft: applyH(H, { x: x0, y: y1 }) });
    const region = rq(14, fb.y - 1, 196, fb.y + fb.height);
    const r: FieldReading = { fieldId: f.id, label: f.label, kind: f.kind, status: 'ok', value: null, confidence: 1, region, fills };
    const decideGroup = (group: string): { value: string | null; status: FieldStatus; conf: number } => {
      const g = fills.filter((x) => x.group === group);
      const marked = g.filter((x) => x.fill >= OMR.marked);
      const unsure = g.filter((x) => x.fill > OMR.empty && x.fill < OMR.marked);
      const conf = Math.min(1, ...g.map((x) => (x.fill >= OMR.marked ? (x.fill - OMR.marked) / (1 - OMR.marked) : x.fill <= OMR.empty ? (OMR.empty - x.fill) / OMR.empty : 0)));
      if (marked.length > 1) return { value: null, status: 'multiple', conf };
      if (unsure.length) return { value: marked[0]?.value ?? null, status: 'uncertain', conf };
      if (!marked.length) return { value: null, status: 'empty', conf };
      return { value: marked[0].value, status: 'ok', conf };
    };
    switch (f.kind) {
      case 'checkbox': {
        const d = decideGroup('yes');
        r.status = d.status === 'empty' ? 'ok' : d.status;
        r.value = d.status === 'ok' ? true : d.status === 'empty' ? false : null;
        r.confidence = d.conf;
        break;
      }
      case 'choice': {
        const d = decideGroup('choice');
        r.status = d.status;
        r.confidence = d.conf;
        r.value = d.value;
        break;
      }
      case 'number': {
        let s = '';
        let status: FieldStatus = 'ok';
        let conf = 1;
        let any = false;
        for (let k = 0; k < (f.digits ?? 2); k++) {
          const d = decideGroup(`d${k}`);
          conf = Math.min(conf, d.conf);
          if (d.status === 'multiple' || d.status === 'uncertain') status = d.status;
          if (d.value !== null) any = true;
          s += d.value ?? '0';
        }
        r.status = any ? status : status === 'ok' ? 'empty' : status;
        r.value = any && status === 'ok' ? Number(s) : null;
        r.confidence = conf;
        break;
      }
      case 'date': {
        const m = decideGroup('month'), d0 = decideGroup('day0'), d1 = decideGroup('day1');
        const all = [m, d0, d1];
        r.confidence = Math.min(...all.map((x) => x.conf));
        const bad = all.find((x) => x.status === 'multiple' || x.status === 'uncertain');
        if (bad) r.status = bad.status;
        else if (all.every((x) => x.status === 'empty')) r.status = 'empty';
        else if (m.value && d1.value !== null) {
          const day = Number((d0.value ?? '0') + d1.value);
          const month = Number(m.value);
          const year = f.year ?? 2026;
          const dt = new Date(Date.UTC(year, month - 1, day));
          if (day < 1 || dt.getUTCMonth() !== month - 1) {
            r.status = 'uncertain';
            r.message = `${year}-${month}-${day} is not a valid date.`;
          } else r.value = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        } else {
          r.status = 'uncertain';
          r.message = 'The date is incomplete.';
        }
        break;
      }
      case 'text':
        r.status = 'manual';
        r.value = null;
        r.confidence = 0;
        r.message = 'Handwriting is not read automatically. Type what is written.';
        r.region = fb.box ? rq(fb.box.x, fb.box.y, fb.box.x + fb.box.w, fb.box.y + fb.box.h) : region;
        break;
    }
    if (r.status === 'multiple') r.message = 'More than one bubble is filled.';
    if (r.status === 'uncertain' && !r.message) r.message = 'A bubble is partly filled; please confirm.';
    if (r.status === 'empty' && f.required) r.message = 'Required field is empty.';
    reading.fields.push(r);
    reading.values[f.id] = r.value;
  }
  reading.ok = true;
  return reading;
}

/** True when every field is decided and required fields are present. */
export function readingComplete(fields: FieldReading[], schema: FormSchema): boolean {
  return fields.every((r) => {
    const f = schema.fields.find((x) => x.id === r.fieldId);
    if (r.status === 'multiple' || r.status === 'uncertain') return false;
    if (f?.required && (r.value === null || r.value === '')) return false;
    return true;
  });
}
