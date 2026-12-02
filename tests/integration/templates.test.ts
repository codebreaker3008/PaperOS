import { describe, expect, it } from 'vitest';
import { compile } from '../../src/core/compiler/compile';
import { runProgram } from '../../src/core/runtime/machine';
import { TEMPLATES, getTemplate, instantiateTemplate } from '../../src/core/library/templates';
import { sampleDatasets, sampleTable } from '../helpers';

const NOW = '2026-12-02T00:00:00.000Z';

describe('flagship templates run through the real compiler and runtime', () => {
  it('every template compiles without errors', () => {
    for (const t of TEMPLATES) {
      const c = compile(instantiateTemplate(t));
      expect(c.diagnostics.filter((d) => d.severity === 'error'), t.id).toEqual([]);
    }
  });

  it('expense processor matches an independent calculation', () => {
    const rows = sampleTable('expenses.csv');
    const valid = rows.filter((r) => typeof r.amount === 'number' && r.amount >= 0);
    const total = valid.reduce((s, r) => s + (r.amount as number), 0);
    const byCat = new Map<string, number>();
    for (const r of valid) byCat.set(r.category as string, (byCat.get(r.category as string) ?? 0) + (r.amount as number));

    const res = runProgram(compile(instantiateTemplate(getTemplate('expense-processor')!)), { datasets: sampleDatasets(), inputs: { budget: 1500 }, now: NOW });
    expect(res.status).toBe('completed');
    expect(res.variables.total).toBeCloseTo(total, 6);
    const table = res.outputs.find((o) => o.kind === 'table')!;
    expect(table.kind === 'table' && table.rows.length).toBe(byCat.size);
    if (table.kind === 'table') {
      expect(table.rows[0].category).toBe('Rent');
      for (const r of table.rows) expect(r.spent).toBeCloseTo(byCat.get(r.category as string)!, 6);
    }
    expect((res.variables.rejected as unknown[]).length).toBe(rows.length - valid.length);
    const over = total > 1500;
    expect(res.outputs.some((o) => o.kind === 'notify')).toBe(over);
    expect(res.outputs.some((o) => o.kind === 'file' && o.filename === 'category-totals.csv')).toBe(true);
  });

  it('quote generator prices tiers and support correctly', () => {
    const c = compile(instantiateTemplate(getTemplate('quote-generator')!));
    const r = runProgram(c, { inputs: { client: 'Byte & Co', hours: 10, tier: 'rush', support: true }, now: NOW });
    // base = 10*60*1.5 = 900; support = 90; tax = 990*0.18 = 178.2; total = 1168.2
    expect(r.variables.total).toBe(1168.2);
    expect(r.outputs.find((o) => o.kind === 'file')).toMatchObject({ filename: 'quote.txt' });
    const r2 = runProgram(c, { inputs: { client: 'X', hours: 10, tier: 'standard', support: false }, now: NOW });
    expect(r2.variables.total).toBe(708);
  });

  it('data cleaner removes bad emails and duplicates', () => {
    const r = runProgram(compile(instantiateTemplate(getTemplate('data-cleaner')!)), { datasets: sampleDatasets(), now: NOW });
    expect(r.status).toBe('completed');
    const clean = r.variables.clean as Array<Record<string, unknown>>;
    const emails = clean.map((x) => x.email as string);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e) => e.includes('@') && e.includes('.'))).toBe(true);
    expect(clean.every((x) => x.region !== null && x.region !== '')).toBe(true);
    // Fixture has 16 rows: 2 invalid emails (missing, no dot), 3 duplicates (Ada, Grace, Margaret).
    expect(r.variables.before).toBe(16);
    expect((r.variables.noEmail as unknown[]).length).toBe(2);
    expect(r.variables.after).toBe(11);
  });

  it('inventory reorder uses the module and loop', () => {
    const r = runProgram(compile(instantiateTemplate(getTemplate('reorder-exchange')!)), { datasets: sampleDatasets(), now: NOW });
    expect(r.status).toBe('completed');
    const stock = sampleTable('inventory.csv');
    const low = stock.filter((s) => (s.onHand as number) <= (s.reorderLevel as number));
    expect((r.variables.orders as unknown[]).length).toBe(low.length);
    const cost = low.reduce((sum, s) => sum + Math.round(((s.reorderLevel as number) * 2 - (s.onHand as number)) * (s.unitCost as number) * 100) / 100, 0);
    expect(r.variables.orderCost).toBeCloseTo(cost, 6);
    const large = low.filter((s) => (s.reorderLevel as number) * 2 - (s.onHand as number) > 50).length;
    expect(r.outputs.filter((o) => o.kind === 'notify').length).toBe(large);
  });

  it('survey processor aggregates form submissions', () => {
    const responses = [
      { satisfaction: 'Good', rating: 4, recommend: true, visits: 3 },
      { satisfaction: 'Excellent', rating: 5, recommend: true, visits: 12 },
      { satisfaction: 'Good', rating: 3, recommend: false, visits: 1 },
    ];
    const r = runProgram(compile(instantiateTemplate(getTemplate('survey-processor')!)), { forms: { 'survey-v1': responses }, now: NOW });
    expect(r.status).toBe('completed');
    // avgRating/promoters are declared inside the ELSE block, so they are block-local; check outputs.
    const report = r.outputs.find((o) => o.kind === 'report');
    expect(report && report.kind === 'report' && report.body).toBe('3 responses. Average rating 4 / 5. 2 would recommend us (67%).');
    const chart = r.outputs.find((o) => o.kind === 'chart');
    expect(chart && chart.kind === 'chart' && chart.data).toEqual([{ label: 'Good', value: 2 }, { label: 'Excellent', value: 1 }]);
    const empty = runProgram(compile(instantiateTemplate(getTemplate('survey-processor')!)), { forms: { 'survey-v1': [] }, now: NOW });
    expect(empty.outputs[0]).toMatchObject({ kind: 'report', title: 'No responses yet' });
  });

  it('pizza starter produces a display', () => {
    const r = runProgram(compile(instantiateTemplate(getTemplate('pizza-planner')!)), { inputs: { people: 12 }, now: NOW });
    expect(r.outputs[0]).toMatchObject({ kind: 'display', label: 'Big party' });
  });
});
