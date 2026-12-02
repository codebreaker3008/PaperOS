import { describe, expect, it } from 'vitest';
import { detectCodes } from '../../src/core/optical/decode';
import { BUBBLE_R, MARKER, SURVEY_FORM, EXPENSE_FORM, encodeMarker, encodeSchemaCode, layoutForm, markerOrigin, schemaCodePlacement, validateFormSchema, type Corner, type FormSchema } from '../../src/core/forms/forms';
import { readForm, readingComplete } from '../../src/core/forms/omr';
import { compile } from '../../src/core/compiler/compile';
import { runProgram } from '../../src/core/runtime/machine';
import { getTemplate, instantiateTemplate } from '../../src/core/library/templates';
import { Scene, photograph } from './synth';

// SYNTHETIC filled forms: generated images, not scanned paper.

function formScene(s: FormSchema, marks: Record<string, string[]>, opts: { partial?: string[]; embedSchema?: boolean } = {}) {
  const scene = new Scene(210, 297, 250);
  scene.rect({ a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 }, 210, 297, 252);
  for (const c of ['tl', 'tr', 'bl', 'br'] as Corner[]) {
    const o = markerOrigin(c);
    scene.qr({ a: 1, b: 0, c: o.x, d: 0, e: 1, f: o.y }, MARKER, encodeMarker(s.id, s.version, c));
  }
  if (opts.embedSchema) {
    const pl = schemaCodePlacement(s)!;
    scene.qr({ a: 1, b: 0, c: pl.x, d: 0, e: 1, f: pl.y }, pl.size, encodeSchemaCode(s), 'L');
  }
  for (const fb of layoutForm(s).fields)
    for (const b of fb.bubbles) {
      const key = `${b.group}:${b.value}`;
      if (marks[fb.field.id]?.includes(key)) scene.circle(b.cx, b.cy, BUBBLE_R * 0.95, 35);
      else if (opts.partial?.includes(`${fb.field.id}/${key}`)) scene.circle(b.cx, b.cy, BUBBLE_R * 0.55, 150);
      else scene.circle(b.cx, b.cy, BUBBLE_R, 60, 0.35);
    }
  return scene;
}

async function scan(scene: Scene, rotate = 4, perspective = 0.04) {
  const { image } = photograph(scene, { px: [1500, 2100], rotate, perspective, light: [0.82, 1.02], noise: 8, supersample: 1, seed: 9 });
  const { detections } = await detectCodes(image);
  return { image, detections };
}

describe('PaperForms optical mark recognition (synthetic)', () => {
  it('validates schemas', () => {
    expect(validateFormSchema(SURVEY_FORM).ok).toBe(true);
    expect(validateFormSchema({ ...SURVEY_FORM, fields: [...SURVEY_FORM.fields, SURVEY_FORM.fields[0]] }).ok).toBe(false);
  });

  it('reads a filled survey and feeds the result into the survey program', async () => {
    const marks = { satisfaction: ['choice:Good'], rating: ['choice:4'], recommend: ['yes:yes'], visits: ['d0:1', 'd1:2'], visited: ['month:11', 'day0:2', 'day1:7'] };
    const { image, detections } = await scan(formScene(SURVEY_FORM, marks));
    const r = readForm(image, detections, [SURVEY_FORM]);
    expect(r.issues).toEqual([]);
    expect(r.values).toEqual({ satisfaction: 'Good', rating: '4', recommend: true, visits: 12, visited: '2026-11-27', comment: null });
    expect(r.fields.find((f) => f.fieldId === 'comment')?.status).toBe('manual');
    expect(readingComplete(r.fields, SURVEY_FORM)).toBe(true);
    // rating is text from a choice field; the survey program averages numbers, so normalize.
    const row = { ...r.values, rating: Number(r.values.rating) };
    const out = runProgram(compile(instantiateTemplate(getTemplate('survey-processor')!)), { forms: { 'survey-v1': [row] } });
    expect(out.status).toBe('completed');
    expect(out.outputs.find((o) => o.kind === 'report')).toMatchObject({ body: expect.stringContaining('Average rating 4') });
  });

  it('flags double marks and partial marks for review instead of guessing', async () => {
    const marks = { satisfaction: ['choice:Good', 'choice:Fair'], rating: ['choice:5'] };
    const { image, detections } = await scan(formScene(SURVEY_FORM, marks, { partial: ['recommend/yes:yes'] }), -5);
    const r = readForm(image, detections, [SURVEY_FORM]);
    expect(r.fields.find((f) => f.fieldId === 'satisfaction')?.status).toBe('multiple');
    expect(r.fields.find((f) => f.fieldId === 'recommend')?.status).toBe('uncertain');
    expect(readingComplete(r.fields, SURVEY_FORM)).toBe(false);
  });

  it('reads an unknown form from its embedded schema code', async () => {
    const marks = { category: ['choice:Dining'], amount: ['d0:0', 'd1:0', 'd2:4', 'd3:2'], date: ['month:3', 'day0:0', 'day1:9'] };
    const { image, detections } = await scan(formScene(EXPENSE_FORM, marks, { embedSchema: true }), 2, 0.02);
    const r = readForm(image, detections, []);
    expect(r.schema?.id).toBe('expense-v1');
    expect(r.values).toMatchObject({ category: 'Dining', amount: 42, date: '2026-03-09', reimbursable: false });
  });

  it('requires all four corner codes', async () => {
    const scene = formScene(SURVEY_FORM, {});
    scene.rect({ a: 1, b: 0, c: 180, d: 0, e: 1, f: 265 }, 30, 32, 252); // cover bottom-right marker
    const { image, detections } = await scan(scene);
    const r = readForm(image, detections, [SURVEY_FORM]);
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatch(/3 of 4 corner codes/);
  });
});
