import { memo, useMemo, useState } from 'react';
import { AlertTriangle, CircleX, Download, Info, Bell } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import type { Diagnostic, Instruction } from '@/core/language/types';
import type { Output } from '@/core/runtime/types';
import { getSpec } from '@/core/language/registry';
import { cardMarkup } from '@/core/print/cards';
import { CARD } from '@/core/print/geometry';
import { paramLines } from '@/core/print/cards';
import { preview, toText } from '@/core/language/values';
import { downloadText, svgDataUrl } from '@/lib/files';
import { Badge, Button, CategoryTag, cx } from './ui';

export function instructionSummary(ins: Instruction): string {
  return paramLines(ins)
    .map((l) => l.value)
    .join(' · ');
}

/** Printed card rendered as an image (SVG data URL; no HTML injection). */
export const CardImage = memo(function CardImage({ ins, programId, className, deckSize }: { ins: Instruction; programId?: string; className?: string; deckSize?: number }) {
  const r = useMemo(() => cardMarkup(ins, { programId, deckSize }), [ins, programId, deckSize]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width * 4}" height="${CARD.height * 4}" viewBox="0 0 ${CARD.width} ${CARD.height}">${r.svg}</svg>`;
  return (
    <figure className={cx('space-y-1', className)}>
      <img src={svgDataUrl(svg)} alt={`Printed card: ${ins.op} ${instructionSummary(ins)}`} className="w-full rounded-[3px] shadow-[0_1px_0_rgb(0_0_0/0.25),0_6px_16px_rgb(0_0_0/0.22)]" draggable={false} />
      <figcaption className="flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
        <span>
          {r.bytes} bytes · QR v{r.qrVersion} · {r.moduleMM.toFixed(2)} mm modules
        </span>
        {!r.ok && <span className="text-warn">⚠ {r.problem}</span>}
      </figcaption>
    </figure>
  );
});

export function DiagnosticsList({ diagnostics, onSelect, instructions, empty }: { diagnostics: Diagnostic[]; onSelect?: (id: string) => void; instructions?: Instruction[]; empty?: string }) {
  if (!diagnostics.length) return <p className="px-1 py-2 text-[13px] text-exec">✓ {empty ?? 'No problems found.'}</p>;
  return (
    <ul className="divide-y divide-line" aria-label="Problems">
      {diagnostics.map((d, k) => {
        const ins = instructions?.find((i) => i.id === d.instructionId);
        return (
          <li key={k}>
            <button type="button" disabled={!onSelect || !d.instructionId} onClick={() => d.instructionId && onSelect?.(d.instructionId)} className="flex w-full items-start gap-2 px-1 py-1.5 text-left hover:bg-surface-2 disabled:hover:bg-transparent">
              {d.severity === 'error' ? <CircleX className="mt-0.5 size-4 shrink-0 text-error" aria-label="Error" /> : d.severity === 'warning' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-label="Warning" /> : <Info className="mt-0.5 size-4 shrink-0 text-info" aria-label="Info" />}
              <span className="min-w-0">
                <span className="block text-[13px]">{d.message}</span>
                {d.hint && <span className="block text-[12px] text-muted">{d.hint}</span>}
                <span className="block font-mono text-[10.5px] text-faint">
                  {d.code}
                  {ins ? ` · ${ins.op} · ${ins.id}` : ''}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const CHART_COLORS = ['var(--cat-data)', 'var(--cat-input)', 'var(--cat-logic)', 'var(--cat-variables)', 'var(--cat-action)', 'var(--cat-app)', 'var(--cat-output)', 'var(--cat-structure)'];

function ChartView({ o }: { o: Extract<Output, { kind: 'chart' }> }) {
  const data = o.data.map((d) => ({ label: d.label, value: d.value }));
  return (
    <div>
      <div className="h-56 w-full" role="img" aria-label={`${o.chart} chart${o.title ? ` “${o.title}”` : ''}: ${data.slice(0, 12).map((d) => `${d.label} ${d.value}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          {o.chart === 'pie' ? (
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="label" outerRadius={80} stroke="var(--surface)" isAnimationActive={false}>
                {data.map((_, k) => (
                  <Cell key={k} fill={CHART_COLORS[k % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--line)', fontSize: 12 }} />
            </PieChart>
          ) : o.chart === 'line' ? (
            <LineChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} width={48} />
              <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--line)', fontSize: 12 }} />
              <Line dataKey="value" stroke="var(--cat-data)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          ) : (
            <BarChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: 'var(--muted)', fontSize: 11 }} interval={0} angle={data.length > 6 ? -25 : 0} textAnchor={data.length > 6 ? 'end' : 'middle'} height={data.length > 6 ? 48 : 24} />
              <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} width={48} />
              <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--line)', fontSize: 12 }} />
              <Bar dataKey="value" fill="var(--cat-data)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <p className="text-[11px] text-faint">
        {o.y} by {o.x} · {data.length} point{data.length === 1 ? '' : 's'}
      </p>
    </div>
  );
}

export function TableView({ columns, rows, totalRows, caption, pageSize = 50 }: { columns: string[]; rows: Array<Record<string, unknown>>; totalRows?: number; caption?: string; pageSize?: number }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const view = rows.slice(page * pageSize, page * pageSize + pageSize);
  return (
    <div>
      <div className="max-h-80 overflow-auto rounded border border-line">
        <table className="w-full border-collapse text-[12.5px]">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sticky top-0 bg-surface-2">
            <tr>
              {columns.map((c) => (
                <th key={c} scope="col" className="border-b border-line px-2 py-1.5 text-left font-semibold whitespace-nowrap text-muted">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r, k) => (
              <tr key={k} className="odd:bg-bg/40">
                {columns.map((c) => {
                  const v = r[c] as never;
                  return (
                    <td key={c} className={cx('border-b border-line/60 px-2 py-1 whitespace-nowrap', typeof v === 'number' && 'text-right font-mono', (v === null || v === '') && 'text-faint italic')}>
                      {v === null || v === undefined || v === '' ? 'empty' : typeof v === 'object' ? preview(v, 40) : toText(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11.5px] text-faint">
        <span>
          {rows.length.toLocaleString()} row{rows.length === 1 ? '' : 's'}
          {totalRows !== undefined && totalRows > rows.length ? ` shown of ${totalRows.toLocaleString()}` : ''}
        </span>
        {pages > 1 && (
          <span className="flex items-center gap-1">
            <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            {page + 1} / {pages}
            <Button size="sm" variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}

export function OutputsView({ outputs, onSelect, instructions }: { outputs: Output[]; onSelect?: (id: string) => void; instructions?: Instruction[] }) {
  if (!outputs.length) return <p className="px-1 py-2 text-[13px] text-muted">The program produced no output. Add DISPLAY, TABLE, CHART or REPORT cards to see results.</p>;
  const source = (id: string) => {
    const k = instructions?.findIndex((i) => i.id === id) ?? -1;
    const ins = k >= 0 ? instructions![k] : undefined;
    return ins ? (
      <button type="button" onClick={() => onSelect?.(id)} className="font-mono text-[10.5px] text-faint hover:text-accent" title="Show the card that produced this">
        card {k + 1} · {ins.op}
      </button>
    ) : null;
  };
  return (
    <div className="space-y-3">
      {outputs.map((o, k) => (
        <div key={k} className="po-fade-in rounded-md border border-line bg-bg/40 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CategoryTag category={getSpec(instructions?.find((i) => i.id === o.instructionId)?.op ?? 'DISPLAY')?.category ?? 'output'} compact />
              <span className="text-[13px] font-semibold">
                {o.kind === 'display' ? o.label || 'Value' : o.kind === 'table' ? o.title : o.kind === 'chart' ? o.title || 'Chart' : o.kind === 'report' ? o.title : o.kind === 'notify' ? 'Notification' : o.filename}
              </span>
            </span>
            {source(o.instructionId)}
          </div>
          {o.kind === 'display' && <p className="font-mono text-[18px] break-words whitespace-pre-wrap">{typeof o.value === 'object' && o.value !== null ? JSON.stringify(o.value, null, 2) : toText(o.value) || '(empty)'}</p>}
          {o.kind === 'table' && <TableView columns={o.columns} rows={o.rows} totalRows={o.totalRows} caption={o.title} />}
          {o.kind === 'chart' && <ChartView o={o} />}
          {o.kind === 'report' && <p className="text-[13.5px] whitespace-pre-wrap">{o.body}</p>}
          {o.kind === 'notify' && (
            <p className="flex items-center gap-2 text-[13px]">
              <Bell className={cx('size-4', o.level === 'warning' ? 'text-warn' : o.level === 'success' ? 'text-exec' : 'text-info')} aria-hidden />
              <Badge tone={o.level === 'warning' ? 'warn' : o.level === 'success' ? 'exec' : 'info'}>{o.level}</Badge>
              {o.message}
            </p>
          )}
          {o.kind === 'file' && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] text-muted">
                {o.mime} · {o.content.length.toLocaleString()} characters · created by {o.source}
              </span>
              <Button size="sm" icon={<Download className="size-3.5" />} onClick={() => downloadText(o.filename, o.content, o.mime)} disabled={!o.content}>
                {o.content ? o.label : 'Not stored (too large)'}
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
