import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { opsByCategory } from '@/core/language/registry';
import { Input, cx } from '@/components/ui';

/** Searchable instruction palette. Drag onto the canvas, or click / press Enter to insert after the selection. */
export function Palette({ onInsert, className }: { onInsert: (op: string) => void; className?: string }) {
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    return opsByCategory()
      .map((g) => ({ ...g, ops: g.ops.filter((o) => o.op !== 'START' && o.op !== 'END' && (!s || o.op.toLowerCase().includes(s) || o.name.toLowerCase().includes(s) || o.summary.toLowerCase().includes(s))) }))
      .filter((g) => g.ops.length);
  }, [q]);
  return (
    <div className={cx('flex min-h-0 flex-col', className)}>
      <div className="relative p-2">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search instructions" aria-label="Search instructions" className="pl-7" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
        {groups.map((g) => (
          <div key={g.category.id} className="mb-2">
            <p className="flex items-center gap-1.5 px-2 py-1 text-[10.5px] font-semibold tracking-wider uppercase" style={{ color: `var(${g.category.colorVar})` }}>
              <span aria-hidden>{g.category.glyph}</span>
              {g.category.label}
            </p>
            <ul>
              {g.ops.map((o) => (
                <li key={o.op}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-paperos-op', o.op);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onInsert(o.op)}
                    title={`${o.summary}\nClick or drag to add.`}
                    className="group flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-surface-2 focus-visible:bg-surface-2"
                  >
                    <span className="w-0.5 self-stretch rounded" style={{ background: `var(${g.category.colorVar})` }} aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-mono text-[12px] font-medium">{o.op}</span>
                      <span className="block truncate text-[11px] text-faint group-hover:text-muted">{o.summary}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!groups.length && <p className="px-3 py-4 text-[12.5px] text-muted">No instruction matches “{q}”.</p>}
      </div>
    </div>
  );
}
