import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Play, StepForward, Redo, Pause, Square, RotateCcw, Bug, Camera, Workflow, List, CircleX, Image as ImageIcon } from 'lucide-react';
import { compile } from '@/core/compiler/compile';
import { Machine } from '@/core/runtime/machine';
import type { Program, Value } from '@/core/language/types';
import type { TraceEvent } from '@/core/runtime/types';
import { setArg } from '@/core/editing/edits';
import { preview, typeName } from '@/core/language/values';
import { makeId } from '@/core/language/types';
import { semanticHash } from '@/core/serialization/canonical';
import { db, type ScanRow, type SourceMapRow } from '@/db/db';
import { saveProgram, saveRun, loadStore, formRows, createRevision } from '@/db/repo';
import { gatherRequirements } from '@/features/run/runService';
import { InputControl } from '@/features/run/RunDialog';
import { toast } from '@/stores/ui';
import { Badge, Button, IconButton, RunStatusBadge, Tabs, cx } from '@/components/ui';
import { DiagnosticsList, OutputsView } from '@/components/program';
import { Inspector } from '@/features/workflow-studio/Inspector';
import { ListEditor } from '@/features/workflow-studio/ListEditor';
import { FlowCanvas } from '@/features/workflow-studio/FlowCanvas';
import { Overlay, type OverlayItem } from '@/features/scanner/Overlay';
import type { InputField } from '@/core/compiler/compile';

type CenterView = 'list' | 'flow';
type BottomTab = 'trace' | 'output' | 'problems';

export default function Debugger() {
  const { id } = useParams();
  const [program, setProgram] = useState<Program | null>(null);
  const [scan, setScan] = useState<{ row: ScanRow; map: SourceMapRow; url: string } | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [breakpoints, setBreakpoints] = useState<Set<string>>(new Set());
  const [center, setCenter] = useState<CenterView>('list');
  const [bottom, setBottom] = useState<BottomTab>('trace');
  const [inputs, setInputs] = useState<Record<string, Value>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const machineRef = useRef<Machine | null>(null);
  const [tick, setTick] = useState(0);
  const pauseRef = useRef(false);
  const startingRef = useRef(false);
  const startedAt = useRef('');
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let url = '';
    db.programs.get(id!).then(async (r) => {
      if (!r) return;
      setProgram(r.program);
      const map = await db.sourcemaps.get(r.id);
      const row = map ? await db.scans.get(map.scanId) : undefined;
      if (map && row) {
        url = URL.createObjectURL(row.image);
        setScan({ row, map, url });
      }
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  const compiled = useMemo(() => (program ? compile(program) : null), [program]);
  useEffect(() => {
    if (!compiled) return;
    setInputs((prev) => Object.fromEntries(compiled.manifest.inputs.map((f) => [f.name, f.name in prev ? prev[f.name] : f.default])));
  }, [compiled]);

  const m = machineRef.current;
  void tick;
  const activeId = m && !m.done ? m.currentInstruction?.id : undefined;
  const errorId = m?.error?.instructionId;
  const selectedId = selection[0] ?? activeId ?? errorId;
  const selected = program?.instructions.find((i) => i.id === selectedId);

  const edit = (insId: string, name: string, v: string | number | boolean | undefined) => {
    if (!program) return;
    const next = { ...program, instructions: setArg(program.instructions, insId, name, v) };
    setProgram(next);
    machineRef.current = null;
    setTick((t) => t + 1);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveProgram(next).catch(() => toast('error', 'Could not save the fix')), 400);
  };

  const finish = useCallback(async (mm: Machine) => {
    if (!program || !mm.done) return;
    const r = mm.result();
    try {
      const rev = await createRevision(program, 'run', 'Version used by a debug session');
      await saveRun({
        id: makeId('x'), programId: program.id, programName: program.name, revisionId: rev.id, semanticHash: semanticHash(program), startedAt: startedAt.current, durationMs: Date.now() - Date.parse(startedAt.current), status: r.status, steps: r.steps, instructionsExecuted: r.instructionsExecuted, outputs: r.outputs, trace: r.trace, traceTruncated: r.traceTruncated, error: r.error, inputs, datasets: [], now: r.now, mode: 'debug',
      });
    } catch {
      /* non-fatal */
    }
  }, [program, inputs]);

  const start = async (mode: 'run' | 'step') => {
    if (!program || !compiled?.ok || startingRef.current) return;
    startingRef.current = true;
    try {
      await startInner(mode);
    } finally {
      startingRef.current = false;
    }
  };
  const startInner = async (mode: 'run' | 'step') => {
    if (!program || !compiled?.ok) return;
    const req = await gatherRequirements(program);
    const miss = [...req.compiled.manifest.datasets.filter((d) => !req.datasets[d.source]).map((d) => `dataset “${d.source}”`), ...req.compiled.manifest.forms.filter((f) => !req.forms[f.formId]).map((f) => `submissions for form “${f.formId}”`)];
    setMissing(miss);
    if (miss.length) return;
    const datasets: Record<string, Value> = {};
    for (const d of req.compiled.manifest.datasets) datasets[d.source] = req.datasets[d.source]!.rows as Value;
    const forms: Record<string, Value> = {};
    for (const f of req.compiled.manifest.forms) forms[f.formId] = await formRows(f.formId);
    const store = await loadStore(program.id);
    startedAt.current = new Date().toISOString();
    const mm = new Machine(req.compiled, { inputs, datasets, forms, store, now: startedAt.current, breakpoints });
    machineRef.current = mm;
    setBottom('trace');
    if (mode === 'run') cont(mm);
    else {
      mm.step();
      setTick((t) => t + 1);
    }
  };

  const cont = (mm = machineRef.current) => {
    if (!mm) return;
    pauseRef.current = false;
    mm.breakpoints.clear();
    breakpoints.forEach((b) => mm.breakpoints.add(b));
    const chunk = () => {
      if (pauseRef.current) {
        if (!mm.done) mm.status = 'paused';
        setTick((t) => t + 1);
        return;
      }
      mm.run(1500);
      setTick((t) => t + 1);
      if (mm.done) finish(mm);
      else if (!mm.hitBreakpoint) {
        mm.status = 'running';
        setTimeout(chunk, 0); // yield to the UI, then keep going
      }
    };
    chunk();
  };

  const step = (over = false) => {
    const mm = machineRef.current;
    if (!mm) return start('step');
    if (over) mm.stepOver();
    else mm.step();
    setTick((t) => t + 1);
    if (mm.done) finish(mm);
  };

  const toggleBp = (bid: string) =>
    setBreakpoints((s) => {
      const n = new Set(s);
      if (n.has(bid)) n.delete(bid);
      else n.add(bid);
      return n;
    });

  if (!program || !compiled) return <div className="p-6 text-muted">Loading…</div>;

  const errors = compiled.diagnostics.filter((d) => d.severity === 'error');
  const overlay: OverlayItem[] = scan
    ? Object.entries(scan.map.map)
        .filter(([, e]) => e.imageIndex === 0)
        .map(([iid, e]) => {
          const k = program.instructions.findIndex((i) => i.id === iid);
          const hasErr = errors.some((d) => d.instructionId === iid) || errorId === iid;
          return { key: iid, quad: e.quad, tone: hasErr ? 'error' : iid === activeId ? 'focus' : k < 0 ? 'muted' : 'ok', label: k >= 0 ? `${k + 1} ${program.instructions[k].op}` : 'removed' };
        })
    : [];
  const vars = m?.variables() ?? [];
  const lastChanges = new Set(m?.trace[m.trace.length - 1]?.changes?.map((c) => c.name) ?? []);
  const status = m ? m.status : 'ready';

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-3">
        <Bug className="size-4 text-accent" aria-hidden />
        <h1 className="truncate font-display text-[15px] font-semibold">Debugger · {program.name}</h1>
        <span aria-live="polite" className="ml-2">
          {errors.length ? <Badge tone="error">✕ {errors.length} compile error{errors.length > 1 ? 's' : ''}</Badge> : <RunStatusBadge status={status} />}
        </span>
        <div className="flex-1" />
        {!errors.length && (
          <>
            <Button size="sm" variant="exec" icon={<Play className="size-3.5" />} onClick={() => (m && !m.done ? cont() : start('run'))} disabled={status === 'running'}>
              {m && !m.done ? 'Continue' : 'Run with breakpoints'}
            </Button>
            <IconButton label="Step (one instruction)" onClick={() => step(false)} disabled={!!m?.done}>
              <StepForward className="size-4" />
            </IconButton>
            <IconButton label="Step over module calls" onClick={() => step(true)} disabled={!!m?.done}>
              <Redo className="size-4" />
            </IconButton>
            <IconButton label="Pause" onClick={() => (pauseRef.current = true)} disabled={status !== 'running'}>
              <Pause className="size-4" />
            </IconButton>
            <IconButton label="Stop" onClick={() => (m?.cancel(), m && finish(m), setTick((t) => t + 1))} disabled={!m || m.done}>
              <Square className="size-4" />
            </IconButton>
            <IconButton label="Restart" onClick={() => ((machineRef.current = null), setTick((t) => t + 1))} disabled={!m}>
              <RotateCcw className="size-4" />
            </IconButton>
          </>
        )}
        <span className="mx-1 h-5 w-px bg-line" />
        <Link to={`/app/studio/${program.id}`}>
          <Button size="sm" icon={<Workflow className="size-3.5" />}>
            Studio
          </Button>
        </Link>
      </div>
      {missing.length > 0 && (
        <p role="alert" className="border-b border-line bg-warn-bg px-3 py-1.5 text-[12.5px] text-warn">
          Attach {missing.join(' and ')} before debugging — open Run from the Studio or use the Data Lab.
        </p>
      )}

      <div className="flex min-h-0 flex-1 max-lg:flex-none max-lg:flex-col">
        {/* Physical source */}
        <section aria-label="Physical source" className="flex w-[34%] min-w-[280px] flex-col border-r border-line bg-bg max-lg:h-64 max-lg:w-full">
          <header className="flex h-9 items-center gap-2 border-b border-line px-3 text-[12px] font-semibold text-muted">
            <Camera className="size-3.5" aria-hidden /> Physical source
            {scan && <span className="font-normal text-faint">· {scan.row.label}{scan.row.sample ? ' (synthetic sample)' : ''}</span>}
          </header>
          {scan ? (
            <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-2">
              <div className="relative inline-block max-w-full">
                <img src={scan.url} alt="Photo the program was compiled from" className="block max-h-[calc(100vh-200px)] max-w-full rounded" />
                <Overlay width={scan.row.width} height={scan.row.height} items={overlay} selected={selectedId} onPick={(k) => setSelection([k])} />
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-[13px] text-muted">
              <ImageIcon className="size-7 text-faint" aria-hidden />
              <p>This program was not compiled from a photo, so there is no physical source to highlight.</p>
              <Link to="/app/scan" className="text-accent underline">
                Scan printed cards
              </Link>
            </div>
          )}
          {selected && (
            <p className="border-t border-line px-3 py-1.5 text-[12px] text-muted">
              Selected: card {program.instructions.indexOf(selected) + 1} · <span className="font-mono">{selected.op}</span> · id {selected.id}
              {scan?.map.map[selected.id] && (
                <>
                  {' '}
                  · row {(scan.map.map[selected.id].row ?? 0) + 1}, position {(scan.map.map[selected.id].col ?? 0) + 1} on the table
                </>
              )}
            </p>
          )}
        </section>

        {/* Program */}
        <section aria-label="Program" className="flex min-w-0 flex-1 flex-col max-lg:min-h-[520px] max-lg:flex-none">
          <div className="flex h-9 items-center justify-between border-b border-line px-2">
            <Tabs<CenterView>
              label="Program view"
              value={center}
              onChange={setCenter}
              items={[
                { id: 'list', label: 'Cards', icon: <List className="size-3.5" /> },
                { id: 'flow', label: 'Flow', icon: <Workflow className="size-3.5" /> },
              ]}
            />
            <span className="text-[11.5px] text-faint">Click the dot (or press F9) to toggle a breakpoint</span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {center === 'list' ? (
              <ListEditor instructions={program.instructions} diagnostics={compiled.diagnostics} selection={selectedId ? [selectedId] : []} activeId={activeId ?? errorId} breakpoints={breakpoints} onSelect={setSelection} onToggleBreakpoint={toggleBp} />
            ) : (
              <FlowCanvas instructions={program.instructions} diagnostics={compiled.diagnostics} selection={selectedId ? [selectedId] : []} activeId={activeId} breakpoints={breakpoints} onSelect={setSelection} readOnly />
            )}
          </div>
          <div className="flex h-[38%] min-h-[170px] flex-col border-t border-line bg-surface">
            <div className="flex h-9 items-center border-b border-line px-2">
              <Tabs<BottomTab>
                label="Debugger output"
                value={bottom}
                onChange={setBottom}
                items={[
                  { id: 'trace', label: `Trace${m ? ` (${m.trace.length}${m.traceTruncated ? '+' : ''})` : ''}` },
                  { id: 'output', label: `Output${m ? ` (${m.outputs.length})` : ''}` },
                  { id: 'problems', label: `Problems (${compiled.diagnostics.length})` },
                ]}
              />
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-2">
              {bottom === 'problems' && <DiagnosticsList diagnostics={compiled.diagnostics} instructions={program.instructions} onSelect={(i) => setSelection([i])} />}
              {bottom === 'output' && (m ? <OutputsView outputs={m.outputs} instructions={program.instructions} onSelect={(i) => setSelection([i])} /> : <p className="text-[13px] text-muted">Start the program to see output.</p>)}
              {bottom === 'trace' && (m ? <TraceList events={m.trace} program={program} onSelect={(i) => setSelection([i])} /> : <p className="text-[13px] text-muted">Each executed card is recorded here with the variables it changed, branch decisions and loop iterations.</p>)}
            </div>
          </div>
        </section>

        {/* State */}
        <aside aria-label="Program state" className="w-[320px] shrink-0 overflow-y-auto border-l border-line bg-surface max-lg:w-full">
          {errors.length > 0 ? (
            <div>
              <div className="border-b border-line p-3">
                <p className="mb-1 text-[13px] font-semibold text-error">The program cannot run yet</p>
                <p className="text-[12.5px] text-muted">The highlighted card{errors.length > 1 ? 's have' : ' has'} a problem. Fix it here — or change the physical card and scan again.</p>
              </div>
              <Inspector ins={selected ?? program.instructions.find((i) => i.id === errors[0].instructionId)} index={program.instructions.findIndex((i) => i.id === (selected?.id ?? errors[0].instructionId))} diagnostics={compiled.diagnostics} onArg={edit} programId={program.id} />
            </div>
          ) : (
            <div className="space-y-4 p-3">
              {m?.error && (
                <div role="alert" className="rounded-md border border-error/40 bg-error-bg p-2 text-[12.5px]">
                  <p className="flex items-center gap-1.5 font-medium text-error">
                    <CircleX className="size-4" aria-hidden /> Runtime error
                  </p>
                  <p className="mt-1">{m.error.message}</p>
                  {m.error.hint && <p className="mt-1 text-muted">{m.error.hint}</p>}
                  <p className="mt-1 font-mono text-[10.5px] text-faint">{m.error.code}</p>
                </div>
              )}
              {!m && compiled.manifest.inputs.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="mb-1 text-[12px] font-semibold text-muted">Inputs for this session</legend>
                  {compiled.manifest.inputs.map((f: InputField) => (
                    <label key={f.name} className="block text-[12px] text-muted">
                      {f.label}
                      <InputControl id={`dbg-${f.name}`} f={f} value={inputs[f.name]} onChange={(v) => setInputs((s) => ({ ...s, [f.name]: v }))} />
                    </label>
                  ))}
                </fieldset>
              )}
              <div>
                <p className="mb-1 text-[12px] font-semibold text-muted">Variables</p>
                {vars.length ? (
                  <table className="w-full text-[12px]">
                    <caption className="sr-only">Variables in scope</caption>
                    <tbody>
                      {vars.map((v) => (
                        <tr key={v.name} className={cx('border-b border-line/60', lastChanges.has(v.name) && 'bg-exec-bg/60')}>
                          <th scope="row" className="py-1 pr-2 text-left font-mono font-semibold">
                            {v.name}
                          </th>
                          <td className="py-1 pr-2 text-faint">{typeName(v.value)}</td>
                          <td className="max-w-[150px] truncate py-1 font-mono" title={preview(v.value, 400)}>
                            {preview(v.value, 40)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-[12.5px] text-faint">{m ? 'No variables yet.' : 'Press Step to start one card at a time.'}</p>
                )}
              </div>
              {m && m.callStack().length > 0 && (
                <div>
                  <p className="mb-1 text-[12px] font-semibold text-muted">Module call stack</p>
                  <ol className="font-mono text-[12px]">
                    {m.callStack().map((c, k) => (
                      <li key={k}>{c.module}</li>
                    ))}
                  </ol>
                </div>
              )}
              {m && m.loopStack().length > 0 && (
                <div>
                  <p className="mb-1 text-[12px] font-semibold text-muted">Loops</p>
                  <ul className="text-[12px]">
                    {m.loopStack().map((l, k) => (
                      <li key={k}>
                        Card {program.instructions.findIndex((i) => i.id === l.instructionId) + 1}: iteration {l.iteration} of {l.total}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {m && (
                <p className="text-[11.5px] text-faint">
                  {m.instructionsExecuted.toLocaleString()} instructions · {m.steps.toLocaleString()} steps of {m.limits.maxSteps.toLocaleString()}
                </p>
              )}
              {selected && !m?.error && (
                <details className="rounded-md border border-line">
                  <summary className="cursor-pointer px-2 py-1.5 text-[12px] font-semibold text-muted">Selected card settings</summary>
                  <Inspector ins={selected} index={program.instructions.indexOf(selected)} diagnostics={compiled.diagnostics} onArg={edit} programId={program.id} />
                </details>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function TraceList({ events, program, onSelect }: { events: TraceEvent[]; program: Program; onSelect: (id: string) => void }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [events.length]);
  const view = events.slice(-400);
  return (
    <ol className="font-mono text-[11.5px]">
      {events.length > view.length && <li className="text-faint">… {events.length - view.length} earlier events</li>}
      {view.map((e) => (
        <li key={e.seq} className={cx('flex gap-2 rounded px-1 py-0.5 hover:bg-surface-2', e.kind === 'error' && 'text-error')}>
          <span className="w-10 shrink-0 text-right text-faint">{e.seq}</span>
          <button type="button" className="w-28 shrink-0 truncate text-left font-semibold hover:text-accent" onClick={() => onSelect(e.instructionId)}>
            {'  '.repeat(e.depth)}
            {e.index + 1} {e.op}
          </button>
          <span className={cx('w-12 shrink-0', e.kind === 'branch' ? 'text-cat-logic' : e.kind === 'loop' ? 'text-cat-logic' : e.kind === 'output' ? 'text-cat-output' : 'text-faint')}>{e.kind}</span>
          <span className="min-w-0 flex-1 truncate text-muted">
            {e.detail}
            {e.changes?.map((c) => ` ${c.name} = ${c.preview}`).join(';')}
          </span>
        </li>
      ))}
      <li ref={end} />
      {program.instructions.length === 0 && null}
    </ol>
  );
}
