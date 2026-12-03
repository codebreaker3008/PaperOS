import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { Instruction } from '@/core/language/types';
import { parseSource, printSource } from '@/core/serialization/source';
import { Button, cx } from '@/components/ui';

/** PaperCode source text view. Edits apply to the same canonical program; ids are kept via @id. */
export function SourceEditor({ instructions, onApply }: { instructions: Instruction[]; onApply: (ins: Instruction[]) => void }) {
  const canonical = useMemo(() => printSource(instructions), [instructions]);
  const [text, setText] = useState(canonical);
  const [errors, setErrors] = useState<Array<{ line: number; message: string }>>([]);
  const dirty = text !== canonical;
  const gutter = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setText(canonical);
    setErrors([]);
  }, [canonical]);
  const lines = text.split('\n').length;
  const apply = () => {
    const r = parseSource(text);
    setErrors(r.errors);
    if (!r.errors.length) onApply(r.instructions);
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 items-center justify-between border-b border-line px-3">
        <p className="text-[12px] text-muted">
          PaperCode source · one card per line · <span className="font-mono">@id</span> keeps card identity
        </p>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} disabled={!dirty} onClick={() => (setText(canonical), setErrors([]))}>
            Revert
          </Button>
          <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} disabled={!dirty} onClick={apply}>
            Apply changes
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 overflow-hidden font-mono text-[12.5px] leading-[20px]">
        <div ref={gutter} aria-hidden className="w-10 shrink-0 overflow-hidden border-r border-line bg-surface-2 py-2 pr-2 text-right text-faint select-none">
          {Array.from({ length: lines }, (_, k) => (
            <div key={k} className={cx(errors.some((e) => e.line === k + 1) && 'text-error')}>
              {k + 1}
            </div>
          ))}
        </div>
        <textarea
          aria-label="PaperCode source"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onScroll={(e) => gutter.current && (gutter.current.scrollTop = e.currentTarget.scrollTop)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              // Apply source edits only; don't let the Studio's global Ctrl+Enter (Run) fire too.
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              apply();
            }
          }}
          className="min-h-0 flex-1 resize-none bg-bg px-3 py-2 whitespace-pre text-text outline-none"
          wrap="off"
        />
      </div>
      {errors.length > 0 && (
        <ul className="max-h-28 overflow-auto border-t border-line bg-error-bg/40 px-3 py-2 text-[12.5px] text-error" role="alert">
          {errors.map((e, k) => (
            <li key={k}>
              Line {e.line}: {e.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
