import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { X, Loader2 } from 'lucide-react';
import { CATEGORIES, type Category } from '@/core/language/registry';

export function cx(...xs: Array<string | false | null | undefined>): string {
  return xs.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'exec';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:brightness-110 border border-transparent font-semibold',
  exec: 'bg-exec text-exec-ink hover:brightness-110 border border-transparent font-semibold',
  secondary: 'bg-surface-2 text-text border border-line hover:bg-surface-3 hover:border-line-strong',
  ghost: 'text-text hover:bg-surface-2 border border-transparent',
  danger: 'bg-error-bg text-error border border-error/40 hover:border-error',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode; busy?: boolean }>(
  ({ variant = 'secondary', size = 'md', icon, busy, className, children, disabled, ...rest }, ref) => (
    <button
      ref={ref}
      type="button"
      disabled={disabled || busy}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
        size === 'sm' ? 'h-7 px-2 text-[12.5px]' : 'h-8 px-3 text-[13px]',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }>(({ label, active, className, children, ...rest }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active}
    className={cx('inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40', active && 'bg-surface-2 text-text', className)}
    {...rest}
  >
    {children}
  </button>
));
IconButton.displayName = 'IconButton';

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'exec' | 'info' | 'warn' | 'error' | 'accent'; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'bg-surface-2 text-muted border-line',
    exec: 'bg-exec-bg text-exec border-exec/30',
    info: 'bg-info-bg text-info border-info/30',
    warn: 'bg-warn-bg text-warn border-warn/30',
    error: 'bg-error-bg text-error border-error/30',
    accent: 'bg-surface-2 text-accent border-accent/30',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded border px-1.5 py-px text-[11.5px] font-medium leading-4 whitespace-nowrap', tones[tone], className)}>{children}</span>;
}

export function CategoryTag({ category, compact }: { category: Category; compact?: boolean }) {
  const c = CATEGORIES[category];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide" style={{ color: `var(${c.colorVar})` }}>
      <span aria-hidden>{c.glyph}</span>
      {!compact && c.label}
    </span>
  );
}

export function Panel({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx('min-w-0 rounded-lg border border-line bg-surface', className)}>
      {(title || actions) && (
        <header className="flex h-10 items-center justify-between gap-2 border-b border-line px-3">
          <h2 className="truncate text-[13px] font-semibold">{title}</h2>
          <div className="flex items-center gap-1">{actions}</div>
        </header>
      )}
      <div className={cx('p-3', bodyClass)}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-faint">{icon}</div>}
      <p className="font-display text-[15px] font-semibold">{title}</p>
      {children && <div className="max-w-md text-[13px] text-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-4">
      <div className="min-w-0">
        <h1 className="text-[20px] font-semibold">{title}</h1>
        {description && <p className="mt-0.5 max-w-3xl text-[13px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const inputBase = 'rounded-md border border-line bg-bg px-2 text-[13px] text-text placeholder:text-faint focus:border-accent focus:outline-none disabled:opacity-60';
/** Full width unless the caller sets an explicit width (avoids conflicting Tailwind width classes). */
const widthOf = (className?: string) => (className && /(^|\s)(max-)?w-/.test(className) ? '' : 'w-full');

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...rest }, ref) => <input ref={ref} className={cx(inputBase, widthOf(className), 'h-8', className)} {...rest} />);
Input.displayName = 'Input';

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...rest }, ref) => <textarea ref={ref} className={cx(inputBase, widthOf(className), 'py-1.5', className)} {...rest} />);
TextArea.displayName = 'TextArea';

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(inputBase, widthOf(className), 'h-8 pr-6', className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-[12px] font-medium text-muted">
        {label}
      </label>
      {children}
      {error ? <p className="text-[12px] text-error">{error}</p> : hint ? <p className="text-[11.5px] text-faint">{hint}</p> : null}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label, className }: { value: T; onChange: (v: T) => void; items: Array<{ id: T; label: ReactNode; icon?: ReactNode }>; label: string; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex rounded-md border border-line bg-bg p-0.5', className)}>
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          onKeyDown={(e) => {
            const k = items.findIndex((x) => x.id === value);
            if (e.key === 'ArrowRight') onChange(items[(k + 1) % items.length].id);
            if (e.key === 'ArrowLeft') onChange(items[(k - 1 + items.length) % items.length].id);
          }}
          className={cx('inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-[12.5px] font-medium', value === it.id ? 'bg-surface-3 text-text' : 'text-muted hover:text-text')}
        >
          {it.icon}
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className={cx('m-auto max-h-[90vh] rounded-lg border border-line bg-surface p-0 text-text shadow-[var(--shadow)] backdrop:bg-black/50', wide ? 'w-[min(920px,94vw)]' : 'w-[min(520px,94vw)]')}
    >
      {open && (
        <div className="flex max-h-[90vh] flex-col">
          <header className="flex h-11 items-center justify-between border-b border-line px-4">
            <h2 id={id} className="text-[14px] font-semibold">
              {title}
            </h2>
            <IconButton label="Close" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
          {footer && <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1 font-mono text-[10.5px] text-muted">{children}</kbd>;
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('font-mono text-[12px]', className)}>{children}</span>;
}

export function StatusDot({ status }: { status: string }) {
  const tone: Record<string, string> = { completed: 'bg-exec', failed: 'bg-error', cancelled: 'bg-warn', running: 'bg-info', paused: 'bg-warn' };
  return <span aria-hidden className={cx('inline-block size-2 rounded-full', tone[status] ?? 'bg-faint')} />;
}

export function RunStatusBadge({ status }: { status: string }) {
  const map: Record<string, { tone: 'exec' | 'error' | 'warn' | 'info' | 'neutral'; label: string }> = {
    completed: { tone: 'exec', label: '✓ Completed' },
    failed: { tone: 'error', label: '✕ Failed' },
    cancelled: { tone: 'warn', label: '■ Cancelled' },
    running: { tone: 'info', label: '▶ Running' },
    paused: { tone: 'warn', label: '❚❚ Paused' },
    ready: { tone: 'neutral', label: 'Ready' },
  };
  const m = map[status] ?? { tone: 'neutral' as const, label: status };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
