import type { ScanCard, SourceMapEntry } from '@/core/optical/reconstruct';
import type { Quad } from '@/core/optical/layout';

export type OverlayTone = 'ok' | 'warn' | 'error' | 'muted' | 'focus';
const STROKE: Record<OverlayTone, string> = { ok: 'var(--exec)', warn: 'var(--warn)', error: 'var(--error)', muted: 'var(--faint)', focus: 'var(--accent)' };

export interface OverlayItem {
  key: string;
  quad: Quad;
  tone: OverlayTone;
  label?: string;
  sub?: string;
}

const pts = (q: Quad) => [q.topLeft, q.topRight, q.bottomRight, q.bottomLeft].map((p) => `${p.x},${p.y}`).join(' ');

/** SVG overlay in image pixel coordinates; scales with the image via viewBox. */
export function Overlay({ width, height, items, onPick, selected }: { width: number; height: number; items: OverlayItem[]; onPick?: (key: string) => void; selected?: string }) {
  const s = Math.max(width, height) / 900;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      {items.map((it) => {
        const q = it.quad;
        const focus = it.key === selected;
        return (
          <g key={it.key} className={onPick ? 'pointer-events-auto cursor-pointer' : ''} onClick={() => onPick?.(it.key)}>
            <polygon points={pts(q)} fill={focus ? 'color-mix(in srgb, var(--accent) 22%, transparent)' : 'color-mix(in srgb, ' + STROKE[it.tone] + ' 12%, transparent)'} stroke={focus ? STROKE.focus : STROKE[it.tone]} strokeWidth={(focus ? 4 : 2.5) * s} strokeDasharray={it.tone === 'warn' ? `${8 * s} ${5 * s}` : undefined} />
            {it.label && (
              <g transform={`translate(${q.topLeft.x} ${q.topLeft.y - 6 * s})`}>
                <rect x={0} y={-22 * s} width={(it.label.length * 9.4 + 12) * s} height={24 * s} rx={4 * s} fill={focus ? STROKE.focus : STROKE[it.tone]} />
                <text x={6 * s} y={-5 * s} fontSize={16 * s} fontFamily="IBM Plex Mono, monospace" fontWeight={600} fill="var(--bg)">
                  {it.label}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function cardTone(c: ScanCard): OverlayTone {
  if (c.status === 'invalid' || c.status === 'duplicate') return 'error';
  if (c.status === 'ignored' || c.status === 'foreign') return 'muted';
  if (c.flags.length) return 'warn';
  return 'ok';
}

export function itemsFromCards(cards: ScanCard[], imageIndex = 0): OverlayItem[] {
  return cards
    .filter((c) => c.detection.imageIndex === imageIndex)
    .map((c) => ({
      key: c.key,
      quad: c.detection.quad,
      tone: cardTone(c),
      label: c.payload ? `${c.order !== undefined ? c.order + 1 + ' ' : ''}${c.payload.instruction.op}` : c.status === 'foreign' ? 'not PaperOS' : '✕ unreadable',
    }));
}

export function itemsFromSourceMap(map: Record<string, SourceMapEntry>, labels: Record<string, { label: string; tone: OverlayTone }>, imageIndex = 0): OverlayItem[] {
  return Object.entries(map)
    .filter(([, e]) => e.imageIndex === imageIndex)
    .map(([id, e]) => ({ key: id, quad: e.quad, tone: labels[id]?.tone ?? 'ok', label: labels[id]?.label }));
}
