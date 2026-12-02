import { useEffect, useRef } from 'react';
import { ArrowDown, ArrowUp, CircleX, Copy, Trash2, TriangleAlert } from 'lucide-react';
import type { Diagnostic, Instruction } from '@/core/language/types';
import { CATEGORIES, getSpec } from '@/core/language/registry';
import { depths } from '@/core/editing/edits';
import { instructionSummary } from '@/components/program';
import { IconButton, cx } from '@/components/ui';

/**
 * Structured list editor: the keyboard-first, screen-reader-friendly alternative to the canvas.
 * ↑/↓ select · Alt+↑/↓ move · Delete remove · Ctrl+D duplicate.
 */
export function ListEditor({ instructions, diagnostics, selection, activeId, breakpoints, onSelect, onMove, onRemove, onDuplicate, onToggleBreakpoint }: {
  instructions: Instruction[];
  diagnostics: Diagnostic[];
  selection: string[];
  activeId?: string;
  breakpoints?: Set<string>;
  onSelect(ids: string[]): void;
  onMove?(id: string, d: -1 | 1): void;
  onRemove?(id: string): void;
  onDuplicate?(id: string): void;
  onToggleBreakpoint?(id: string): void;
}) {
  const d = depths(instructions);
  const refs = useRef<Record<string, HTMLLIElement | null>>({});
  useEffect(() => {
    const id = activeId ?? selection[0];
    if (id) refs.current[id]?.scrollIntoView({ block: 'nearest' });
  }, [activeId, selection]);

  const onKey = (e: React.KeyboardEvent, i: Instruction, k: number) => {
    if (e.key === 'ArrowDown' && !e.altKey) {
      e.preventDefault();
      const n = instructions[Math.min(instructions.length - 1, k + 1)];
      onSelect([n.id]);
      refs.current[n.id]?.focus();
    } else if (e.key === 'ArrowUp' && !e.altKey) {
      e.preventDefault();
      const n = instructions[Math.max(0, k - 1)];
      onSelect([n.id]);
      refs.current[n.id]?.focus();
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && onMove) {
      e.preventDefault();
      onMove(i.id, e.key === 'ArrowUp' ? -1 : 1);
      setTimeout(() => refs.current[i.id]?.focus(), 0);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && onRemove) {
      e.preventDefault();
      onRemove(i.id);
    } else if (e.key === 'F9' && onToggleBreakpoint) {
      e.preventDefault();
      onToggleBreakpoint(i.id);
    }
  };

  return (
    <ol role="listbox" aria-label="Program cards in order" aria-multiselectable className="divide-y divide-line/60">
      {instructions.map((i, k) => {
        const spec = getSpec(i.op);
        const cat = spec ? CATEGORIES[spec.category] : CATEGORIES.structure;
        const errs = diagnostics.filter((x) => x.instructionId === i.id && x.severity === 'error').length;
        const warns = diagnostics.filter((x) => x.instructionId === i.id && x.severity === 'warning').length;
        const selected = selection.includes(i.id);
        const fixed = i.op === 'START' || i.op === 'END';
        return (
          <li
            key={i.id}
            ref={(el) => {
              refs.current[i.id] = el;
            }}
            role="option"
            aria-selected={selected}
            tabIndex={selected || (!selection.length && k === 0) ? 0 : -1}
            onClick={(e) => onSelect(e.shiftKey ? [...new Set([...selection, i.id])] : [i.id])}
            onKeyDown={(e) => onKey(e, i, k)}
            className={cx('group flex h-10 cursor-default items-center gap-2 pr-2 outline-none focus-visible:bg-surface-2', selected ? 'bg-surface-3' : 'hover:bg-surface-2', activeId === i.id && 'bg-exec-bg')}
          >
            {onToggleBreakpoint ? (
              <button type="button" aria-label={breakpoints?.has(i.id) ? `Remove breakpoint on card ${k + 1}` : `Add breakpoint on card ${k + 1}`} onClick={(e) => (e.stopPropagation(), onToggleBreakpoint(i.id))} className="flex w-6 justify-center" tabIndex={-1}>
                <span className={cx('size-2.5 rounded-full', breakpoints?.has(i.id) ? 'bg-error' : 'bg-transparent group-hover:bg-line-strong')} />
              </button>
            ) : (
              <span className="w-2" />
            )}
            <span className="w-7 text-right font-mono text-[11px] text-faint">{k + 1}</span>
            <span style={{ paddingLeft: d[k] * 18 }} className="flex min-w-0 flex-1 items-center gap-2">
              <span className="w-1 self-stretch rounded" style={{ background: `var(${cat.colorVar})` }} aria-hidden />
              <span aria-hidden className="text-[11px]" style={{ color: `var(${cat.colorVar})` }}>
                {cat.glyph}
              </span>
              <span className="font-mono text-[12.5px] font-semibold">{i.op}</span>
              <span className="truncate text-[12px] text-muted">{instructionSummary(i)}</span>
            </span>
            {errs > 0 && <CircleX className="size-3.5 text-error" aria-label={`${errs} errors`} />}
            {!errs && warns > 0 && <TriangleAlert className="size-3.5 text-warn" aria-label={`${warns} warnings`} />}
            {!fixed && onMove && (
              <span className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                <IconButton label={`Move card ${k + 1} up`} onClick={(e) => (e.stopPropagation(), onMove(i.id, -1))} tabIndex={-1}>
                  <ArrowUp className="size-3.5" />
                </IconButton>
                <IconButton label={`Move card ${k + 1} down`} onClick={(e) => (e.stopPropagation(), onMove(i.id, 1))} tabIndex={-1}>
                  <ArrowDown className="size-3.5" />
                </IconButton>
                {onDuplicate && (
                  <IconButton label={`Duplicate card ${k + 1}`} onClick={(e) => (e.stopPropagation(), onDuplicate(i.id))} tabIndex={-1}>
                    <Copy className="size-3.5" />
                  </IconButton>
                )}
                {onRemove && (
                  <IconButton label={`Delete card ${k + 1}`} onClick={(e) => (e.stopPropagation(), onRemove(i.id))} tabIndex={-1}>
                    <Trash2 className="size-3.5" />
                  </IconButton>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
