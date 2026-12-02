import { makeId, newProgram, type ArgValue, type Instruction, type Program } from '../language/types';

export interface Template {
  id: string;
  title: string;
  category: 'Starter' | 'Data' | 'Forms' | 'Apps' | 'Exchange';
  summary: string;
  demonstrates: string[];
  /** Sample dataset sources this template expects (see library/samples.ts). */
  sampleData: string[];
  /** PaperForms template id when the program reads a form. */
  formId?: string;
  instructions: Instruction[];
}

function build(prefix: string, rows: Array<[string, Record<string, ArgValue>?]>): Instruction[] {
  return rows.map(([op, args], k) => ({ id: `${prefix}${String(k + 1).padStart(2, '0')}`, op, args: args ?? {} }));
}

export const TEMPLATES: Template[] = [
  {
    id: 'pizza-planner',
    title: 'Pizza planner (starter deck)',
    category: 'Starter',
    summary: 'Nine cards. Asks how many people are coming and decides how many pizzas to order.',
    demonstrates: ['Input', 'Calculation', 'IF / ELSE', 'Display'],
    sampleData: [],
    instructions: build('pz', [
      ['START'],
      ['INPUT', { name: 'people', type: 'number', label: 'How many people?', default: '6' }],
      ['PARAMETER', { name: 'slicesEach', value: '3' }],
      ['CALCULATE', { into: 'pizzas', expr: 'ceil(people * slicesEach / 8)' }],
      ['IF', { condition: 'pizzas > 4' }],
      ['DISPLAY', { value: 'concat("Order ", pizzas, " large pizzas and ask for a discount")', label: 'Big party' }],
      ['ELSE'],
      ['DISPLAY', { value: 'concat("Order ", pizzas, " pizzas")', label: 'Small group' }],
      ['END_IF'],
      ['END'],
    ]),
  },
  {
    id: 'expense-processor',
    title: 'Expense processor',
    category: 'Data',
    summary: 'Reads a CSV of expenses, drops invalid rows, totals spending by category, compares it to a budget and exports the summary.',
    demonstrates: ['READ_CSV', 'VALIDATE', 'GROUP_BY', 'SORT', 'CHART', 'IF / ELSE', 'REPORT', 'EXPORT'],
    sampleData: ['expenses.csv'],
    instructions: build('ex', [
      ['START'],
      ['READ_CSV', { into: 'expenses', source: 'expenses.csv' }],
      ['INPUT', { name: 'budget', type: 'number', label: 'Monthly budget', default: '1500' }],
      ['VALIDATE', { into: 'valid', from: 'expenses', rule: 'row.amount != null and row.amount >= 0', action: 'drop', rejected: 'rejected' }],
      ['SUM', { into: 'total', from: 'valid', field: 'amount' }],
      ['GROUP_BY', { into: 'byCategory', from: 'valid', by: 'category', measure: 'sum', field: 'amount', as: 'spent' }],
      ['SORT', { into: 'ranked', from: 'byCategory', by: 'spent', order: 'desc' }],
      ['CHART', { from: 'ranked', kind: 'bar', x: 'category', y: 'spent', title: 'Spending by category' }],
      ['TABLE', { from: 'ranked', title: 'Category totals' }],
      ['IF', { condition: 'total > budget' }],
      ['NOTIFY', { message: 'Over budget by {round(total - budget, 2)}', level: 'warning' }],
      ['REPORT', { title: 'Budget status', body: 'Spent {round(total, 2)} against a budget of {budget}: over by {round(total - budget, 2)}. {len(rejected)} rows were rejected.' }],
      ['ELSE'],
      ['REPORT', { title: 'Budget status', body: 'Spent {round(total, 2)} of {budget}; {round(budget - total, 2)} remaining. {len(rejected)} rows were rejected.' }],
      ['END_IF'],
      ['EXPORT', { from: 'ranked', format: 'csv', filename: 'category-totals.csv' }],
      ['END'],
    ]),
  },
  {
    id: 'survey-processor',
    title: 'Survey processor',
    category: 'Forms',
    summary: 'Reads verified paper survey forms, counts answers, averages the rating and charts satisfaction.',
    demonstrates: ['READ_FORM', 'Optical mark recognition', 'GROUP_BY count', 'AVERAGE', 'COUNT where', 'CHART pie'],
    sampleData: [],
    formId: 'survey-v1',
    instructions: build('sv', [
      ['START'],
      ['READ_FORM', { into: 'responses', form: 'survey-v1' }],
      ['COUNT', { into: 'total', from: 'responses' }],
      ['IF', { condition: 'total == 0' }],
      ['REPORT', { title: 'No responses yet', body: 'Scan and verify filled survey forms first.' }],
      ['ELSE'],
      ['GROUP_BY', { into: 'bySatisfaction', from: 'responses', by: 'satisfaction', measure: 'count', as: 'responses' }],
      ['CHART', { from: 'bySatisfaction', kind: 'pie', x: 'satisfaction', y: 'responses', title: 'Satisfaction' }],
      ['AVERAGE', { into: 'avgRating', from: 'responses', field: 'rating' }],
      ['COUNT', { into: 'promoters', from: 'responses', where: 'row.recommend == true' }],
      ['REPORT', { title: 'Survey summary', body: '{total} responses. Average rating {round(avgRating, 1)} / 5. {promoters} would recommend us ({round(promoters / total * 100)}%).' }],
      ['TABLE', { from: 'responses', title: 'Verified responses' }],
      ['END_IF'],
      ['END'],
    ]),
  },
  {
    id: 'quote-generator',
    title: 'Quote generator (PaperApp)',
    category: 'Apps',
    summary: 'An interactive app: enter client, hours and tier; it calculates a quote with tax and offers a download.',
    demonstrates: ['FORM', 'TEXT_INPUT', 'NUMBER_INPUT', 'SELECT', 'CHECKBOX', 'BUTTON', 'Conditional pricing', 'DOWNLOAD'],
    sampleData: [],
    instructions: build('qg', [
      ['START'],
      ['FORM', { title: 'Quote generator', description: 'Estimate a project price in seconds.' }],
      ['TEXT_INPUT', { name: 'client', label: 'Client name', default: 'Acme Ltd' }],
      ['NUMBER_INPUT', { name: 'hours', label: 'Estimated hours', default: 12, min: 1, max: 2000 }],
      ['SELECT', { name: 'tier', label: 'Service tier', options: 'standard, priority, rush', default: 'standard' }],
      ['CHECKBOX', { name: 'support', label: 'Include 30-day support (+10%)', default: false }],
      ['BUTTON', { label: 'Calculate quote' }],
      ['PARAMETER', { name: 'rate', value: '60' }],
      ['CALCULATE', { into: 'multiplier', expr: 'if(tier == "rush", 1.5, if(tier == "priority", 1.25, 1))' }],
      ['CALCULATE', { into: 'base', expr: 'round(hours * rate * multiplier, 2)' }],
      ['DECLARE', { name: 'supportFee', type: 'number', value: '0' }],
      ['IF', { condition: 'support' }],
      ['SET', { name: 'supportFee', value: 'round(base * 0.1, 2)' }],
      ['END_IF'],
      ['CALCULATE', { into: 'tax', expr: 'round((base + supportFee) * 0.18, 2)' }],
      ['CALCULATE', { into: 'total', expr: 'round(base + supportFee + tax, 2)' }],
      ['DISPLAY', { value: 'fixed(total, 2)', label: 'Total including 18% tax' }],
      ['REPORT', { title: 'Quote', body: 'Client {client}: {hours} h × {rate}/h × {multiplier} ({tier}) = {fixed(base, 2)}. Support: {fixed(supportFee, 2)}. Tax: {fixed(tax, 2)}. Total: {fixed(total, 2)}.' }],
      ['CALCULATE', { into: 'quoteText', expr: 'concat("Quote for ", client, ": ", hours, " h, ", tier, ", total ", fixed(total, 2))' }],
      ['DOWNLOAD', { from: 'quoteText', format: 'txt', filename: 'quote.txt', label: 'Download quote' }],
      ['END'],
    ]),
  },
  {
    id: 'data-cleaner',
    title: 'Data cleaner',
    category: 'Data',
    summary: 'Normalizes emails, drops invalid addresses, removes duplicates, fills missing regions and exports a clean CSV.',
    demonstrates: ['TRANSFORM', 'VALIDATE', 'DEDUPLICATE', 'FILL_MISSING', 'SELECT_COLUMNS', 'EXPORT CSV'],
    sampleData: ['contacts.csv'],
    instructions: build('dc', [
      ['START'],
      ['READ_CSV', { into: 'raw', source: 'contacts.csv' }],
      ['COUNT', { into: 'before', from: 'raw' }],
      ['TRANSFORM', { into: 'normalized', from: 'raw', column: 'email', value: 'lower(trim(coalesce(row.email, "")))' }],
      ['VALIDATE', { into: 'withEmail', from: 'normalized', rule: 'contains(row.email, "@") and contains(row.email, ".")', action: 'drop', rejected: 'noEmail' }],
      ['DEDUPLICATE', { into: 'unique', from: 'withEmail', by: 'email' }],
      ['FILL_MISSING', { into: 'filled', from: 'unique', column: 'region', value: '"Unknown"' }],
      ['FILL_MISSING', { into: 'filled', from: 'filled', column: 'spend', value: '0' }],
      ['SELECT_COLUMNS', { into: 'clean', from: 'filled', columns: 'name, email, region, spend' }],
      ['COUNT', { into: 'after', from: 'clean' }],
      ['REPORT', { title: 'Cleaning summary', body: '{before} rows in, {after} clean rows out. {len(noEmail)} rows had no valid email; {before - len(noEmail) - after} duplicates were removed.' }],
      ['TABLE', { from: 'clean', title: 'Clean contacts' }],
      ['EXPORT', { from: 'clean', format: 'csv', filename: 'contacts-clean.csv' }],
      ['END'],
    ]),
  },
  {
    id: 'reorder-exchange',
    title: 'Inventory reorder (program exchange)',
    category: 'Exchange',
    summary: 'A program meant to be printed, shared and rearranged: a reusable module plans reorders; a loop flags large orders.',
    demonstrates: ['MODULE / CALL', 'FOR_EACH', 'Nested IF', 'Printed package', 'Version comparison'],
    sampleData: ['inventory.csv'],
    instructions: build('rx', [
      ['START'],
      ['READ_CSV', { into: 'stock', source: 'inventory.csv' }],
      ['PARAMETER', { name: 'coverWeeks', value: '2' }],
      ['DECLARE', { name: 'orders', type: 'list' }],
      ['MODULE', { name: 'planOrders' }],
      ['FILTER', { into: 'orders', from: 'stock', where: 'row.onHand <= row.reorderLevel' }],
      ['TRANSFORM', { into: 'orders', from: 'orders', column: 'orderQty', value: 'row.reorderLevel * coverWeeks - row.onHand' }],
      ['TRANSFORM', { into: 'orders', from: 'orders', column: 'cost', value: 'round(row.orderQty * row.unitCost, 2)' }],
      ['END_MODULE'],
      ['CALL', { name: 'planOrders' }],
      ['SUM', { into: 'orderCost', from: 'orders', field: 'cost' }],
      ['FOR_EACH', { item: 'line', in: 'orders' }],
      ['IF', { condition: 'line.orderQty > 50' }],
      ['NOTIFY', { message: 'Large order: {line.orderQty} × {line.item}', level: 'warning' }],
      ['END_IF'],
      ['END_FOR_EACH'],
      ['TABLE', { from: 'orders', title: 'Reorder list' }],
      ['CHART', { from: 'orders', kind: 'bar', x: 'item', y: 'cost', title: 'Order cost by item' }],
      ['DISPLAY', { value: 'round(orderCost, 2)', label: 'Total reorder cost' }],
      ['EXPORT', { from: 'orders', format: 'csv', filename: 'reorder.csv' }],
      ['END'],
    ]),
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/** Creates an independent program from a template with fresh instruction ids. */
export function instantiateTemplate(t: Template, name?: string): Program {
  const p = newProgram(name ?? t.title, t.instructions.map((i) => ({ id: makeId(), op: i.op, args: { ...i.args } })));
  p.description = t.summary;
  return p;
}
