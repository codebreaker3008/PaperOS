import { useId } from 'react';
import { Wand2 } from 'lucide-react';
import type { ArgValue, Diagnostic, Instruction } from '@/core/language/types';
import { CATEGORIES, getSpec, type ParamSpec } from '@/core/language/registry';
import { suggestFix } from '@/core/compiler/fixes';
import { Button, CategoryTag, Field, Input, Select, TextArea, cx } from '@/components/ui';
import { CardImage, DiagnosticsList } from '@/components/program';

function ParamInput({ p, value, onChange, invalid, id }: { p: ParamSpec; value: ArgValue | undefined; onChange: (v: ArgValue | undefined) => void; invalid: boolean; id: string }) {
  const cls = cx(invalid && 'border-error');
  switch (p.kind) {
    case 'enum':
      return (
        <Select id={id} value={String(value ?? p.default ?? '')} onChange={(e) => onChange(e.target.value)} className={cls} aria-invalid={invalid}>
          {!p.required && <option value="">(default)</option>}
          {p.options!.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      );
    case 'bool':
      return (
        <label className="flex h-8 items-center gap-2 text-[13px]">
          <input id={id} type="checkbox" className="size-4 accent-[var(--accent)]" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {p.label}
        </label>
      );
    case 'number':
    case 'int':
      return <Input id={id} type="number" step={p.kind === 'int' ? 1 : 'any'} value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} className={cls} aria-invalid={invalid} />;
    case 'template':
      return <TextArea id={id} rows={3} value={String(value ?? '')} maxLength={p.maxLength} onChange={(e) => onChange(e.target.value)} className={cx('font-mono text-[12px]', cls)} aria-invalid={invalid} placeholder={p.placeholder} />;
    default: {
      const mono = ['expr', 'rowexpr', 'ident', 'var', 'column', 'columns'].includes(p.kind);
      return <Input id={id} value={String(value ?? '')} maxLength={p.maxLength} onChange={(e) => onChange(e.target.value)} className={cx(mono && 'font-mono text-[12px]', cls)} aria-invalid={invalid} spellCheck={!mono} autoComplete="off" />;
    }
  }
}

export function Inspector({ ins, index, diagnostics, onArg, programId }: { ins?: Instruction; index: number; diagnostics: Diagnostic[]; onArg: (id: string, name: string, v: ArgValue | undefined) => void; programId: string }) {
  const uid = useId();
  if (!ins)
    return (
      <div className="p-4 text-[13px] text-muted">
        <p className="font-medium text-text">No card selected</p>
        <p className="mt-1">Select a card on the canvas to edit its settings, or add one from the palette. Keyboard: <span className="font-mono">↑ ↓</span> in the list view, <span className="font-mono">Alt+↑/↓</span> to move.</p>
      </div>
    );
  const spec = getSpec(ins.op);
  const mine = diagnostics.filter((d) => d.instructionId === ins.id);
  return (
    <div className="space-y-4 p-3">
      <div>
        {spec && <CategoryTag category={spec.category} />}
        <h2 className="mt-0.5 flex items-baseline gap-2 font-mono text-[15px] font-semibold">
          {ins.op} <span className="font-sans text-[12px] font-normal text-faint">card {index + 1}</span>
        </h2>
        <p className="text-[12.5px] text-muted">{spec?.summary ?? 'Unknown instruction'}</p>
      </div>
      {spec && spec.params.length > 0 && (
        <div className="space-y-3">
          {spec.params.map((p) => {
            const d = mine.find((x) => x.param === p.name && x.severity === 'error');
            const id = `${uid}-${p.name}`;
            return (
              <Field key={p.name} htmlFor={id} label={<>{p.label}{p.required ? <span className="text-error"> *</span> : null} <span className="font-mono text-[10.5px] text-faint">{p.name}</span></>} hint={p.description} error={d?.message.replace(/^Card \d+ \([^)]*\)[:]?\s*/, '')}>
                <ParamInput id={id} p={p} value={ins.args[p.name]} onChange={(v) => onArg(ins.id, p.name, v)} invalid={!!d} />
              </Field>
            );
          })}
        </div>
      )}
      {mine.length > 0 && (
        <div className="rounded-md border border-line bg-bg/40 p-2">
          <DiagnosticsList diagnostics={mine} />
          {mine.map((d, k) => {
            const fix = suggestFix(d, ins);
            return fix ? (
              <Button key={k} size="sm" variant="primary" className="mt-1" icon={<Wand2 className="size-3.5" />} onClick={() => onArg(ins.id, fix.param, fix.value)}>
                {fix.label}
              </Button>
            ) : null;
          })}
        </div>
      )}
      <div>
        <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-faint uppercase">Printed card</p>
        <CardImage ins={ins} programId={programId} />
        <p className="mt-1 font-mono text-[10.5px] text-faint">
          id {ins.id} · {spec ? CATEGORIES[spec.category].label : ''}
        </p>
      </div>
    </div>
  );
}
