import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, Input, Kbd, cx } from '@/components/ui';

export interface Command {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  run(): void;
}

export function CommandPalette({ open, onClose, commands }: { open: boolean; onClose: () => void; commands: Command[] }) {
  const [q, setQ] = useState('');
  const [k, setK] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return commands.filter((c) => !s || c.label.toLowerCase().includes(s) || c.group.toLowerCase().includes(s)).slice(0, 60);
  }, [q, commands]);
  useEffect(() => {
    if (open) {
      setQ('');
      setK(0);
      setTimeout(() => input.current?.focus(), 10);
    }
  }, [open]);
  const go = (c?: Command) => {
    if (!c) return;
    onClose();
    setTimeout(c.run, 0);
  };
  return (
    <Dialog open={open} onClose={onClose} title="Command palette">
      <Input
        ref={input}
        value={q}
        onChange={(e) => (setQ(e.target.value), setK(0))}
        placeholder="Type a command or an instruction to insert…"
        aria-label="Search commands"
        aria-controls="cmd-list"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setK((x) => Math.min(list.length - 1, x + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setK((x) => Math.max(0, x - 1));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            go(list[k]);
          }
        }}
      />
      <ul id="cmd-list" role="listbox" aria-label="Commands" className="mt-2 max-h-[50vh] overflow-auto">
        {list.map((c, i) => (
          <li key={c.id} role="option" aria-selected={i === k}>
            <button type="button" onMouseEnter={() => setK(i)} onClick={() => go(c)} className={cx('flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px]', i === k ? 'bg-surface-3' : 'hover:bg-surface-2')}>
              <span>
                <span className="mr-2 text-[11px] text-faint">{c.group}</span>
                {c.label}
              </span>
              {c.shortcut && <Kbd>{c.shortcut}</Kbd>}
            </button>
          </li>
        ))}
        {!list.length && <li className="px-2 py-3 text-[13px] text-muted">No matching command.</li>}
      </ul>
    </Dialog>
  );
}
