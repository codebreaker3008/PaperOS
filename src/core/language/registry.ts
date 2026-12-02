import type { ArgValue, StaticType } from './types';

/**
 * Single source of truth for every PaperCode instruction.
 * Compiler, runtime, card renderer, palette, source printer and docs all read from here.
 */

export type Category = 'structure' | 'input' | 'variables' | 'logic' | 'data' | 'action' | 'output' | 'app';

export interface CategoryInfo {
  id: Category;
  label: string;
  /** Short printable glyph shown on cards and nodes next to the color. */
  glyph: string;
  /** CSS variable name holding the category color. */
  colorVar: string;
  /** Hex used for printed cards (print must not depend on theme). */
  printColor: string;
  description: string;
}

export const CATEGORIES: Record<Category, CategoryInfo> = {
  structure: { id: 'structure', label: 'Structure', glyph: '■', colorVar: '--cat-structure', printColor: '#5B6470', description: 'Program boundaries and reusable modules.' },
  input: { id: 'input', label: 'Input', glyph: '▼', colorVar: '--cat-input', printColor: '#3E7FB8', description: 'Bring values and datasets into the program.' },
  variables: { id: 'variables', label: 'Variables', glyph: '◆', colorVar: '--cat-variables', printColor: '#7A5BA6', description: 'Declare and update named values.' },
  logic: { id: 'logic', label: 'Logic', glyph: '◇', colorVar: '--cat-logic', printColor: '#B07A1E', description: 'Branches and loops. Blocks open and close with matching cards.' },
  data: { id: 'data', label: 'Data', glyph: '▤', colorVar: '--cat-data', printColor: '#2F7D62', description: 'Filter, sort, group, aggregate and clean tables.' },
  action: { id: 'action', label: 'Action', glyph: '➜', colorVar: '--cat-action', printColor: '#A2513F', description: 'Notifications, local storage and file exports.' },
  output: { id: 'output', label: 'Output', glyph: '▲', colorVar: '--cat-output', printColor: '#8C6B2E', description: 'Show values, tables, charts and reports.' },
  app: { id: 'app', label: 'App', glyph: '▣', colorVar: '--cat-app', printColor: '#3B6E8F', description: 'Build an interactive app: inputs, a button and downloads.' },
};

export type ParamKind =
  | 'ident' // a new or existing variable name
  | 'var' // reference to an existing variable
  | 'expr' // expression
  | 'rowexpr' // expression evaluated per row, `row` bound
  | 'template' // text with {expression} placeholders
  | 'text'
  | 'number'
  | 'int'
  | 'bool'
  | 'enum'
  | 'column'
  | 'columns'; // comma separated column names

export interface ParamSpec {
  name: string;
  kind: ParamKind;
  label: string;
  required: boolean;
  default?: ArgValue;
  options?: string[];
  maxLength?: number;
  description: string;
  placeholder?: string;
}

export type BlockRole = 'open' | 'middle' | 'close';

export interface InstructionSpec {
  op: string;
  name: string;
  category: Category;
  summary: string;
  params: ParamSpec[];
  block?: { role: BlockRole; family: 'IF' | 'REPEAT' | 'FOR_EACH' | 'MODULE' };
  /** Param that names the variable this instruction declares/assigns. */
  declares?: { param: string; type: StaticType | { fromParam: string } };
  /** Must appear at top level (not inside any block). */
  topLevelOnly?: boolean;
  /** At most one per program. */
  unique?: boolean;
  /** Value comes from the user before the run starts. */
  isInput?: boolean;
  sideEffect?: 'notify' | 'storage' | 'export';
  /** One-line PaperCode source example. */
  example: string;
}

const p = (
  name: string,
  kind: ParamKind,
  label: string,
  description: string,
  extra: Partial<ParamSpec> = {},
): ParamSpec => ({ name, kind, label, description, required: true, ...extra });
const opt = (name: string, kind: ParamKind, label: string, description: string, extra: Partial<ParamSpec> = {}): ParamSpec =>
  p(name, kind, label, description, { required: false, ...extra });

const INTO = p('into', 'ident', 'Store result in', 'Variable that receives the result.', { maxLength: 32 });
const FROM = p('from', 'var', 'From table', 'Variable holding the table or list to read.', { maxLength: 32 });
const AGG_FIELD = opt('field', 'column', 'Field', 'Column to aggregate. Leave empty when the list holds plain numbers.', { maxLength: 40 });

const specs: InstructionSpec[] = [
  // ── Structure ──────────────────────────────────────────────
  { op: 'START', name: 'Start', category: 'structure', summary: 'First card of every program.', params: [], topLevelOnly: true, unique: true, example: 'START' },
  { op: 'END', name: 'End', category: 'structure', summary: 'Last card of every program. Execution stops here.', params: [], topLevelOnly: true, unique: true, example: 'END' },
  {
    op: 'MODULE', name: 'Module', category: 'structure', summary: 'Defines a reusable block of cards that runs only when called.',
    params: [p('name', 'ident', 'Module name', 'Name used by CALL.', { maxLength: 32 })],
    block: { role: 'open', family: 'MODULE' }, topLevelOnly: true, example: 'MODULE name=summarize',
  },
  { op: 'END_MODULE', name: 'End module', category: 'structure', summary: 'Closes a MODULE block.', params: [], block: { role: 'close', family: 'MODULE' }, example: 'END_MODULE' },
  {
    op: 'CALL', name: 'Call module', category: 'structure', summary: 'Runs a MODULE, then continues with the next card.',
    params: [p('name', 'ident', 'Module name', 'Module to run.', { maxLength: 32 })], example: 'CALL name=summarize',
  },

  // ── Input ──────────────────────────────────────────────────
  {
    op: 'INPUT', name: 'Input', category: 'input', summary: 'Asks the user for a value before the program runs.',
    params: [
      p('name', 'ident', 'Variable', 'Variable that receives the value.', { maxLength: 32 }),
      p('type', 'enum', 'Type', 'Kind of value to ask for.', { options: ['number', 'text', 'bool'], default: 'number' }),
      opt('label', 'text', 'Prompt', 'Question shown to the user.', { maxLength: 60 }),
      opt('default', 'text', 'Default', 'Value used when the user accepts the default.', { maxLength: 40 }),
    ],
    declares: { param: 'name', type: { fromParam: 'type' } }, topLevelOnly: true, isInput: true,
    example: 'INPUT name=budget type=number label="Monthly budget" default="1200"',
  },
  {
    op: 'PARAMETER', name: 'Parameter', category: 'input', summary: 'A named constant you can change on the card.',
    params: [p('name', 'ident', 'Name', 'Constant name.', { maxLength: 32 }), p('value', 'expr', 'Value', 'Constant value or expression.', { maxLength: 80 })],
    declares: { param: 'name', type: 'any' }, example: 'PARAMETER name=taxRate value="0.18"',
  },
  {
    op: 'READ_CSV', name: 'Read CSV', category: 'input', summary: 'Loads a CSV dataset attached at run time into a table.',
    params: [INTO, p('source', 'text', 'Dataset name', 'Name of the dataset slot. You attach a file with this name when running.', { maxLength: 40 })],
    declares: { param: 'into', type: 'table' }, topLevelOnly: true, isInput: true, example: 'READ_CSV into=expenses source="expenses.csv"',
  },
  {
    op: 'READ_JSON', name: 'Read JSON', category: 'input', summary: 'Loads a JSON dataset attached at run time.',
    params: [INTO, p('source', 'text', 'Dataset name', 'Name of the dataset slot.', { maxLength: 40 })],
    declares: { param: 'into', type: 'any' }, topLevelOnly: true, isInput: true, example: 'READ_JSON into=orders source="orders.json"',
  },
  {
    op: 'READ_FORM', name: 'Read form', category: 'input', summary: 'Loads verified PaperForms submissions as a table.',
    params: [INTO, p('form', 'text', 'Form id', 'Id of the PaperForm whose verified submissions to read.', { maxLength: 40 })],
    declares: { param: 'into', type: 'table' }, topLevelOnly: true, isInput: true, example: 'READ_FORM into=responses form="survey-01"',
  },

  // ── Variables ──────────────────────────────────────────────
  {
    op: 'DECLARE', name: 'Declare', category: 'variables', summary: 'Creates a new variable with a type and starting value.',
    params: [
      p('name', 'ident', 'Name', 'New variable name.', { maxLength: 32 }),
      p('type', 'enum', 'Type', 'Value type.', { options: ['number', 'text', 'bool', 'list', 'record', 'any'], default: 'number' }),
      opt('value', 'expr', 'Initial value', 'Starting value. Defaults to 0, "", false, [] or {}.', { maxLength: 80 }),
    ],
    declares: { param: 'name', type: { fromParam: 'type' } }, example: 'DECLARE name=total type=number value="0"',
  },
  {
    op: 'SET', name: 'Set', category: 'variables', summary: 'Changes the value of an existing variable.',
    params: [p('name', 'var', 'Variable', 'Existing variable to update.', { maxLength: 32 }), p('value', 'expr', 'New value', 'Expression for the new value.', { maxLength: 120 })],
    example: 'SET name=total value="total + row.amount"',
  },
  {
    op: 'CALCULATE', name: 'Calculate', category: 'variables', summary: 'Evaluates an expression and stores the result.',
    params: [INTO, p('expr', 'expr', 'Expression', 'Arithmetic, text or logic expression.', { maxLength: 120 })],
    declares: { param: 'into', type: 'any' }, example: 'CALCULATE into=net expr="gross * (1 - taxRate)"',
  },
  {
    op: 'ARRAY', name: 'List', category: 'variables', summary: 'Creates a list from comma-separated values.',
    params: [p('name', 'ident', 'Name', 'List variable name.', { maxLength: 32 }), p('items', 'expr', 'Items', 'Comma-separated expressions, e.g. 10, 20, 30.', { maxLength: 120 })],
    declares: { param: 'name', type: 'list' }, example: 'ARRAY name=scores items="72, 88, 95"',
  },
  {
    op: 'OBJECT', name: 'Record', category: 'variables', summary: 'Creates a record from key: value pairs.',
    params: [p('name', 'ident', 'Name', 'Record variable name.', { maxLength: 32 }), p('fields', 'expr', 'Fields', 'Pairs like name: "Ada", age: 36.', { maxLength: 120 })],
    declares: { param: 'name', type: 'record' }, example: 'OBJECT name=client fields="name: \\"Ada\\", tier: 2"',
  },
  {
    op: 'GET_FIELD', name: 'Get field', category: 'variables', summary: 'Reads a field from a record or an item from a list.',
    params: [INTO, p('from', 'expr', 'From', 'Record or list expression.', { maxLength: 60 }), p('field', 'text', 'Field or index', 'Field name, or 0-based index for lists.', { maxLength: 40 })],
    declares: { param: 'into', type: 'any' }, example: 'GET_FIELD into=top from=ranked field="0"',
  },

  // ── Logic ──────────────────────────────────────────────────
  {
    op: 'IF', name: 'If', category: 'logic', summary: 'Runs the following cards only when the condition is true.',
    params: [p('condition', 'expr', 'Condition', 'Expression that is true or false.', { maxLength: 120 })],
    block: { role: 'open', family: 'IF' }, example: 'IF condition="total > budget"',
  },
  { op: 'ELSE', name: 'Else', category: 'logic', summary: 'Starts the cards that run when the IF condition is false.', params: [], block: { role: 'middle', family: 'IF' }, example: 'ELSE' },
  { op: 'END_IF', name: 'End if', category: 'logic', summary: 'Closes an IF block.', params: [], block: { role: 'close', family: 'IF' }, example: 'END_IF' },
  {
    op: 'REPEAT', name: 'Repeat', category: 'logic', summary: 'Runs the enclosed cards a fixed number of times.',
    params: [p('times', 'expr', 'Times', 'Number of repetitions (whole number).', { maxLength: 60 }), opt('counter', 'ident', 'Counter', 'Loop counter variable, starting at 1.', { default: 'i', maxLength: 32 })],
    block: { role: 'open', family: 'REPEAT' }, example: 'REPEAT times="3" counter=i',
  },
  { op: 'END_REPEAT', name: 'End repeat', category: 'logic', summary: 'Closes a REPEAT block.', params: [], block: { role: 'close', family: 'REPEAT' }, example: 'END_REPEAT' },
  {
    op: 'FOR_EACH', name: 'For each', category: 'logic', summary: 'Runs the enclosed cards once for every item of a list or table.',
    params: [p('item', 'ident', 'Item name', 'Variable holding the current item.', { maxLength: 32 }), p('in', 'expr', 'In', 'List or table to iterate.', { maxLength: 60 })],
    block: { role: 'open', family: 'FOR_EACH' }, example: 'FOR_EACH item=row in=expenses',
  },
  { op: 'END_FOR_EACH', name: 'End for each', category: 'logic', summary: 'Closes a FOR_EACH block.', params: [], block: { role: 'close', family: 'FOR_EACH' }, example: 'END_FOR_EACH' },

  // ── Data ───────────────────────────────────────────────────
  {
    op: 'FILTER', name: 'Filter', category: 'data', summary: 'Keeps the rows where the condition is true.',
    params: [INTO, FROM, p('where', 'rowexpr', 'Where', 'Condition per row. Use row.field.', { maxLength: 120 })],
    declares: { param: 'into', type: 'table' }, example: 'FILTER into=large from=expenses where="row.amount > 100"',
  },
  {
    op: 'SORT', name: 'Sort', category: 'data', summary: 'Orders rows by a column.',
    params: [INTO, FROM, p('by', 'column', 'By column', 'Column to sort by.', { maxLength: 40 }), opt('order', 'enum', 'Order', 'Ascending or descending.', { options: ['asc', 'desc'], default: 'asc' })],
    declares: { param: 'into', type: 'table' }, example: 'SORT into=ranked from=totals by=value order=desc',
  },
  {
    op: 'GROUP_BY', name: 'Group by', category: 'data', summary: 'Groups rows by a column and aggregates each group.',
    params: [
      INTO, FROM, p('by', 'column', 'Group column', 'Column whose values form the groups.', { maxLength: 40 }),
      p('measure', 'enum', 'Measure', 'Aggregate per group.', { options: ['count', 'sum', 'average', 'min', 'max'], default: 'sum' }),
      opt('field', 'column', 'Field', 'Column to aggregate (not needed for count).', { maxLength: 40 }),
      opt('as', 'column', 'Result column', 'Name of the aggregated column.', { default: 'value', maxLength: 40 }),
    ],
    declares: { param: 'into', type: 'table' }, example: 'GROUP_BY into=byCategory from=expenses by=category measure=sum field=amount',
  },
  { op: 'SUM', name: 'Sum', category: 'data', summary: 'Adds up a numeric column or list.', params: [INTO, FROM, AGG_FIELD], declares: { param: 'into', type: 'number' }, example: 'SUM into=total from=expenses field=amount' },
  {
    op: 'COUNT', name: 'Count', category: 'data', summary: 'Counts rows, optionally only those matching a condition.',
    params: [INTO, FROM, opt('where', 'rowexpr', 'Where', 'Optional condition per row.', { maxLength: 120 })],
    declares: { param: 'into', type: 'number' }, example: 'COUNT into=n from=expenses',
  },
  { op: 'AVERAGE', name: 'Average', category: 'data', summary: 'Mean of a numeric column or list.', params: [INTO, FROM, AGG_FIELD], declares: { param: 'into', type: 'number' }, example: 'AVERAGE into=mean from=expenses field=amount' },
  { op: 'MIN', name: 'Minimum', category: 'data', summary: 'Smallest value of a numeric column or list.', params: [INTO, FROM, AGG_FIELD], declares: { param: 'into', type: 'number' }, example: 'MIN into=lowest from=expenses field=amount' },
  { op: 'MAX', name: 'Maximum', category: 'data', summary: 'Largest value of a numeric column or list.', params: [INTO, FROM, AGG_FIELD], declares: { param: 'into', type: 'number' }, example: 'MAX into=highest from=expenses field=amount' },
  {
    op: 'DEDUPLICATE', name: 'Deduplicate', category: 'data', summary: 'Removes repeated rows, keeping the first.',
    params: [INTO, FROM, opt('by', 'columns', 'Key columns', 'Comma-separated columns that identify a duplicate. Empty = whole row.', { maxLength: 80 })],
    declares: { param: 'into', type: 'table' }, example: 'DEDUPLICATE into=unique from=contacts by="email"',
  },
  {
    op: 'TRANSFORM', name: 'Transform', category: 'data', summary: 'Sets a column on every row from an expression.',
    params: [INTO, FROM, p('column', 'column', 'Column', 'Column to create or replace.', { maxLength: 40 }), p('value', 'rowexpr', 'Value', 'Expression per row. Use row.field.', { maxLength: 120 })],
    declares: { param: 'into', type: 'table' }, example: 'TRANSFORM into=withTax from=items column=gross value="row.price * 1.18"',
  },
  {
    op: 'VALIDATE', name: 'Validate', category: 'data', summary: 'Checks a rule on every row; drops failing rows or stops the program.',
    params: [
      INTO, FROM, p('rule', 'rowexpr', 'Rule', 'Condition every valid row satisfies.', { maxLength: 120 }),
      p('action', 'enum', 'On failure', 'Drop invalid rows or stop with an error.', { options: ['drop', 'stop'], default: 'drop' }),
      opt('rejected', 'ident', 'Rejected rows', 'Optional variable receiving the rows that failed.', { maxLength: 32 }),
      opt('message', 'text', 'Message', 'Explanation used when the program stops.', { maxLength: 80 }),
    ],
    declares: { param: 'into', type: 'table' }, example: 'VALIDATE into=clean from=raw rule="row.amount >= 0" action=drop rejected=bad',
  },
  {
    op: 'FILL_MISSING', name: 'Fill missing', category: 'data', summary: 'Replaces empty values in a column.',
    params: [INTO, FROM, p('column', 'column', 'Column', 'Column to fill.', { maxLength: 40 }), p('value', 'rowexpr', 'Fill value', 'Value or per-row expression.', { maxLength: 80 })],
    declares: { param: 'into', type: 'table' }, example: 'FILL_MISSING into=filled from=raw column=region value="\\"Unknown\\""',
  },
  {
    op: 'SELECT_COLUMNS', name: 'Select columns', category: 'data', summary: 'Keeps only the listed columns, in that order.',
    params: [INTO, FROM, p('columns', 'columns', 'Columns', 'Comma-separated column names.', { maxLength: 120 })],
    declares: { param: 'into', type: 'table' }, example: 'SELECT_COLUMNS into=slim from=raw columns="name, email"',
  },
  {
    op: 'LIMIT', name: 'Limit', category: 'data', summary: 'Keeps the first N rows.',
    params: [INTO, FROM, p('count', 'expr', 'Count', 'Number of rows to keep.', { maxLength: 40 })],
    declares: { param: 'into', type: 'table' }, example: 'LIMIT into=top3 from=ranked count="3"',
  },

  // ── Actions ────────────────────────────────────────────────
  {
    op: 'NOTIFY', name: 'Notify', category: 'action', summary: 'Shows an in-app notification. Nothing leaves your device.',
    params: [p('message', 'template', 'Message', 'Text; put expressions in {braces}.', { maxLength: 120 }), opt('level', 'enum', 'Level', 'Notification style.', { options: ['info', 'success', 'warning'], default: 'info' })],
    sideEffect: 'notify', example: 'NOTIFY message="Over budget by {total - budget}" level=warning',
  },
  {
    op: 'SAVE', name: 'Save', category: 'action', summary: 'Stores a value in this program’s local storage on this device.',
    params: [p('key', 'text', 'Key', 'Storage key.', { maxLength: 40 }), p('value', 'expr', 'Value', 'Value to store.', { maxLength: 80 })],
    sideEffect: 'storage', example: 'SAVE key="lastTotal" value="total"',
  },
  {
    op: 'LOAD', name: 'Load', category: 'action', summary: 'Reads a value saved earlier by this program.',
    params: [INTO, p('key', 'text', 'Key', 'Storage key.', { maxLength: 40 }), opt('default', 'expr', 'Default', 'Value when nothing is stored.', { maxLength: 60 })],
    declares: { param: 'into', type: 'any' }, sideEffect: 'storage', example: 'LOAD into=previous key="lastTotal" default="0"',
  },
  {
    op: 'EXPORT', name: 'Export', category: 'action', summary: 'Produces a CSV or JSON file you can download after the run.',
    params: [p('from', 'var', 'Variable', 'Value or table to export.', { maxLength: 32 }), p('format', 'enum', 'Format', 'File format.', { options: ['csv', 'json'], default: 'csv' }), p('filename', 'text', 'File name', 'Name of the file.', { maxLength: 60 })],
    sideEffect: 'export', example: 'EXPORT from=clean format=csv filename="clean.csv"',
  },

  // ── Output ─────────────────────────────────────────────────
  {
    op: 'DISPLAY', name: 'Display', category: 'output', summary: 'Shows a value in the output panel.',
    params: [p('value', 'expr', 'Value', 'Expression to show.', { maxLength: 120 }), opt('label', 'text', 'Label', 'Caption.', { maxLength: 60 })],
    example: 'DISPLAY value="total" label="Total spent"',
  },
  {
    op: 'TABLE', name: 'Table', category: 'output', summary: 'Shows a table.',
    params: [p('from', 'var', 'Table', 'Table variable.', { maxLength: 32 }), opt('title', 'text', 'Title', 'Table heading.', { maxLength: 60 })],
    example: 'TABLE from=byCategory title="Spending by category"',
  },
  {
    op: 'CHART', name: 'Chart', category: 'output', summary: 'Draws a bar, line or pie chart from a table.',
    params: [
      p('from', 'var', 'Table', 'Table variable.', { maxLength: 32 }),
      p('kind', 'enum', 'Chart type', 'Chart style.', { options: ['bar', 'line', 'pie'], default: 'bar' }),
      p('x', 'column', 'Label column', 'Column for labels / x-axis.', { maxLength: 40 }),
      p('y', 'column', 'Value column', 'Numeric column for values.', { maxLength: 40 }),
      opt('title', 'text', 'Title', 'Chart heading.', { maxLength: 60 }),
    ],
    example: 'CHART from=byCategory kind=bar x=category y=value title="By category"',
  },
  {
    op: 'REPORT', name: 'Report', category: 'output', summary: 'Writes a text report; put expressions in {braces}.',
    params: [p('title', 'text', 'Title', 'Report heading.', { maxLength: 60 }), p('body', 'template', 'Body', 'Report text with {expressions}.', { maxLength: 240 })],
    example: 'REPORT title="Summary" body="Spent {total} of {budget}."',
  },

  // ── App ────────────────────────────────────────────────────
  {
    op: 'FORM', name: 'App form', category: 'app', summary: 'Turns the program into an interactive PaperApp with this title.',
    params: [p('title', 'text', 'App title', 'Title shown above the inputs.', { maxLength: 60 }), opt('description', 'text', 'Description', 'One-line explanation.', { maxLength: 120 })],
    topLevelOnly: true, unique: true, example: 'FORM title="Quote generator"',
  },
  {
    op: 'NUMBER_INPUT', name: 'Number field', category: 'app', summary: 'A number field in the app (or a prompt when run directly).',
    params: [
      p('name', 'ident', 'Variable', 'Variable that receives the number.', { maxLength: 32 }),
      p('label', 'text', 'Label', 'Field label.', { maxLength: 60 }),
      opt('default', 'number', 'Default', 'Initial value.', { default: 0 }),
      opt('min', 'number', 'Minimum', 'Smallest allowed value.'),
      opt('max', 'number', 'Maximum', 'Largest allowed value.'),
    ],
    declares: { param: 'name', type: 'number' }, topLevelOnly: true, isInput: true, example: 'NUMBER_INPUT name=hours label="Hours" default=10 min=0',
  },
  {
    op: 'TEXT_INPUT', name: 'Text field', category: 'app', summary: 'A text field in the app.',
    params: [p('name', 'ident', 'Variable', 'Variable that receives the text.', { maxLength: 32 }), p('label', 'text', 'Label', 'Field label.', { maxLength: 60 }), opt('default', 'text', 'Default', 'Initial text.', { maxLength: 60 })],
    declares: { param: 'name', type: 'text' }, topLevelOnly: true, isInput: true, example: 'TEXT_INPUT name=client label="Client name"',
  },
  {
    op: 'SELECT', name: 'Choice field', category: 'app', summary: 'A drop-down choice in the app.',
    params: [
      p('name', 'ident', 'Variable', 'Variable that receives the chosen option.', { maxLength: 32 }),
      p('label', 'text', 'Label', 'Field label.', { maxLength: 60 }),
      p('options', 'columns', 'Options', 'Comma-separated options.', { maxLength: 120 }),
      opt('default', 'text', 'Default', 'Initially selected option.', { maxLength: 40 }),
    ],
    declares: { param: 'name', type: 'text' }, topLevelOnly: true, isInput: true, example: 'SELECT name=tier label="Service tier" options="basic, pro, rush"',
  },
  {
    op: 'CHECKBOX', name: 'Checkbox', category: 'app', summary: 'A yes/no checkbox in the app.',
    params: [p('name', 'ident', 'Variable', 'Variable that receives true or false.', { maxLength: 32 }), p('label', 'text', 'Label', 'Checkbox label.', { maxLength: 60 }), opt('default', 'bool', 'Checked', 'Initially checked.', { default: false })],
    declares: { param: 'name', type: 'bool' }, topLevelOnly: true, isInput: true, example: 'CHECKBOX name=rush label="Rush delivery"',
  },
  {
    op: 'BUTTON', name: 'Run button', category: 'app', summary: 'The button that runs the app. Its label is shown in the app.',
    params: [p('label', 'text', 'Label', 'Button text.', { maxLength: 40 })], topLevelOnly: true, unique: true, example: 'BUTTON label="Calculate quote"',
  },
  {
    op: 'DOWNLOAD', name: 'Download', category: 'app', summary: 'Offers a file download in the app results.',
    params: [
      p('from', 'var', 'Variable', 'Value or table to download.', { maxLength: 32 }),
      p('format', 'enum', 'Format', 'File format.', { options: ['csv', 'json', 'txt'], default: 'txt' }),
      p('filename', 'text', 'File name', 'Name of the file.', { maxLength: 60 }),
      opt('label', 'text', 'Label', 'Download button label.', { maxLength: 40 }),
    ],
    sideEffect: 'export', example: 'DOWNLOAD from=quoteText format=txt filename="quote.txt" label="Download quote"',
  },
];

export const REGISTRY: Readonly<Record<string, InstructionSpec>> = Object.freeze(
  Object.fromEntries(specs.map((s) => [s.op, s])),
);

export const OPCODES: readonly string[] = specs.map((s) => s.op);

export function getSpec(op: string): InstructionSpec | undefined {
  return Object.prototype.hasOwnProperty.call(REGISTRY, op) ? REGISTRY[op] : undefined;
}

export function opsByCategory(): Array<{ category: CategoryInfo; ops: InstructionSpec[] }> {
  return (Object.keys(CATEGORIES) as Category[]).map((c) => ({ category: CATEGORIES[c], ops: specs.filter((s) => s.category === c) }));
}

/** Closing op for a block-opening op, e.g. IF → END_IF. */
export const BLOCK_CLOSERS: Record<string, string> = { IF: 'END_IF', REPEAT: 'END_REPEAT', FOR_EACH: 'END_FOR_EACH', MODULE: 'END_MODULE' };

export const RESERVED_WORDS = new Set(['true', 'false', 'null', 'and', 'or', 'not']);
export const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;

/** Default args for a fresh instruction of this op (used by palette and card studio). */
export function defaultArgs(op: string): Record<string, ArgValue> {
  const spec = getSpec(op);
  const args: Record<string, ArgValue> = {};
  if (!spec) return args;
  for (const prm of spec.params) {
    if (prm.default !== undefined) args[prm.name] = prm.default;
    else if (prm.required) {
      switch (prm.kind) {
        case 'number':
        case 'int':
          args[prm.name] = 0;
          break;
        case 'bool':
          args[prm.name] = false;
          break;
        case 'enum':
          args[prm.name] = prm.options?.[0] ?? '';
          break;
        default:
          args[prm.name] = '';
      }
    }
  }
  return args;
}
