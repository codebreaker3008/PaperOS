import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { AppWindow, Printer, Workflow, Loader2 } from 'lucide-react';
import { db } from '@/db/db';
import { compile } from '@/core/compiler/compile';
import type { Value } from '@/core/language/types';
import type { RunResult } from '@/core/runtime/types';
import { execute } from '@/features/run/runService';
import { InputControl } from '@/features/run/RunDialog';
import { Button, Field } from '@/components/ui';
import { OutputsView } from '@/components/program';

/** Renders a constrained app UI from the program's manifest. No HTML/JS is generated from program data. */
export default function AppRunner() {
  const { id } = useParams();
  const row = useLiveQuery(() => db.programs.get(id!), [id]);
  const compiled = useMemo(() => (row ? compile(row.program) : null), [row]);
  const [values, setValues] = useState<Record<string, Value>>({});
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (compiled) setValues((v) => Object.fromEntries(compiled.manifest.inputs.map((f) => [f.name, f.name in v ? v[f.name] : f.default])));
  }, [compiled]);

  if (row === undefined) return <p className="text-muted">Loading…</p>;
  if (!row || !compiled) return <p>App not found.</p>;
  const app = compiled.manifest.app;
  const fieldError = result?.error?.code === 'INVALID_INPUT' ? result.error : undefined;

  const run = async () => {
    setBusy(true);
    try {
      const ex = await execute({ program: row.program, inputs: values, mode: 'app', persisted: true });
      const out = await ex.done;
      if ('result' in out) setResult(out.result);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex items-center justify-between gap-2 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <AppWindow className="size-4" aria-hidden /> PaperApp generated from “{row.name}” · {row.program.instructions.length} cards
        </span>
        <span className="flex gap-1.5">
          <Link to={`/app/studio/${row.id}`}>
            <Button size="sm" icon={<Workflow className="size-3.5" />}>
              Edit cards
            </Button>
          </Link>
          <Link to={`/app/print/${row.id}`}>
            <Button size="sm" icon={<Printer className="size-3.5" />}>
              Print app
            </Button>
          </Link>
        </span>
      </div>
      {!app ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-[13px]">This program has no FORM card, so it is not an app. Add a FORM card in the Studio.</p>
      ) : !compiled.ok ? (
        <p className="rounded-lg border border-error/40 bg-error-bg p-4 text-[13px] text-error">The app’s program has errors. Open it in the Studio to fix them.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-[var(--shadow)]">
          <header className="border-b border-line bg-surface-2 px-5 py-4">
            <h1 className="text-[20px] font-semibold">{app.title}</h1>
            {app.description && <p className="text-[13px] text-muted">{app.description}</p>}
          </header>
          <form
            className="grid gap-4 px-5 py-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run();
            }}
          >
            {compiled.manifest.inputs.map((f) => (
              <Field key={f.name} htmlFor={`app-${f.name}`} label={f.type === 'bool' ? ' ' : f.label} error={fieldError?.instructionId === f.instructionId ? fieldError.message.replace(/^Card \d+ \([^)]*\):\s*/, '') : undefined} hint={f.type === 'number' && (f.min !== undefined || f.max !== undefined) ? `${f.min ?? '−∞'} – ${f.max ?? '∞'}` : undefined}>
                <InputControl id={`app-${f.name}`} f={f} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />
              </Field>
            ))}
            {compiled.manifest.datasets.length > 0 && <p className="text-[12px] text-muted sm:col-span-2">This app also reads {compiled.manifest.datasets.map((d) => d.source).join(', ')} — attach it in the Data Lab first.</p>}
            <div className="sm:col-span-2">
              <Button type="submit" variant="exec" disabled={busy} icon={busy ? <Loader2 className="size-3.5 animate-spin" /> : undefined}>
                {app.button}
              </Button>
            </div>
          </form>
          <section aria-live="polite" aria-label="Results" className="border-t border-line px-5 py-4">
            {result ? (
              <>
                {result.error && result.error.code !== 'INVALID_INPUT' && (
                  <p role="alert" className="mb-3 rounded border border-error/40 bg-error-bg p-2 text-[13px] text-error">
                    {result.error.message}
                  </p>
                )}
                <OutputsView outputs={result.outputs} instructions={row.program.instructions} />
              </>
            ) : (
              <p className="text-[13px] text-muted">Fill in the fields and press “{app.button}”. The program runs locally in a background worker.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
