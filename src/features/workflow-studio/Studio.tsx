import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Undo2, Redo2, Play, Bug, Printer, Download, Bookmark, Command as CmdIcon, PanelLeft, PanelRight, PanelBottom, Workflow, List, Code2, CircleCheck, CircleX, Loader2, Copy, Trash2, ArrowUp, ArrowDown, Upload, AppWindow, GitCompare, CreditCard, Maximize,
} from 'lucide-react';
import { compile } from '@/core/compiler/compile';
import { opsByCategory } from '@/core/language/registry';
import { createPackage, serializePackage } from '@/core/serialization/package';
import type { RunResult } from '@/core/runtime/types';
import { db } from '@/db/db';
import { createRevision, duplicateProgram, latestRevision, saveProgram } from '@/db/repo';
import { useEditor } from '@/stores/editor';
import { toast } from '@/stores/ui';
import { downloadText } from '@/lib/files';
import { Badge, Button, Dialog, Field, IconButton, Input, Tabs, cx } from '@/components/ui';
import { DiagnosticsList, OutputsView } from '@/components/program';
import { semanticHash } from '@/core/serialization/canonical';
import { FlowCanvas } from './FlowCanvas';
import { Palette } from './Palette';
import { Inspector } from './Inspector';
import { ListEditor } from './ListEditor';
import { SourceEditor } from './SourceEditor';
import { CommandPalette, type Command } from './CommandPalette';
import { RunDialog } from '@/features/run/RunDialog';

type View = 'flow' | 'list' | 'source';
type ConsoleTab = 'problems' | 'output';

export default function Studio() {
  const { id } = useParams();
  const nav = useNavigate();
  const ed = useEditor();
  const program = ed.program;
  const [missing, setMissing] = useState(false);
  const [view, setView] = useState<View>(() => (window.innerWidth < 900 ? 'list' : 'flow'));
  const [showPalette, setShowPalette] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [showConsole, setShowConsole] = useState(true);
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('problems');
  const [runOpen, setRunOpen] = useState(false);
  const [lastRun, setLastRun] = useState<RunResult | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);
  const [snapLabel, setSnapLabel] = useState('');
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const importRef = useRef<HTMLInputElement>(null);

  // Load
  useEffect(() => {
    let alive = true;
    db.programs.get(id!).then((row) => {
      if (!alive) return;
      if (!row) setMissing(true);
      else {
        ed.load(row.program);
        setFitKey((k) => k + 1);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Autosave (debounced) and an automatic revision when leaving with changes.
  useEffect(() => {
    if (!program || ed.saveState !== 'dirty') return;
    const t = setTimeout(async () => {
      useEditor.getState().setSaveState('saving');
      try {
        await saveProgram(useEditor.getState().program!);
        useEditor.getState().setSaveState('saved');
      } catch {
        useEditor.getState().setSaveState('error');
      }
    }, 600);
    return () => clearTimeout(t);
  }, [ed.version, ed.saveState, program]);
  useEffect(
    () => () => {
      const p = useEditor.getState().program;
      if (!p) return;
      saveProgram(p)
        .then(async () => {
          const last = await latestRevision(p.id);
          if (!last || last.semanticHash !== semanticHash(p)) await createRevision(p, 'auto', 'Edited in Workflow Studio');
        })
        .catch(() => undefined);
      useEditor.getState().close();
    },
    [],
  );

  const compiled = useMemo(() => (program ? compile(program) : null), [program]);
  const diagnostics = useMemo(() => compiled?.diagnostics ?? [], [compiled]);
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length;
  const selected = program?.instructions.find((i) => i.id === ed.selection[ed.selection.length - 1]);
  const selectedIndex = program && selected ? program.instructions.indexOf(selected) : -1;

  const exportPackage = useCallback(() => {
    if (!program) return;
    downloadText(`${program.name.replace(/[^\w-]+/g, '_') || 'program'}.paperos`, serializePackage(createPackage(program)), 'application/json');
    toast('success', 'Package exported', 'Anyone with PaperOS can open this .paperos file.');
  }, [program]);

  const snapshot = async () => {
    if (!program) return;
    await saveProgram(program);
    await createRevision(program, 'snapshot', snapLabel.trim() || 'Save point', true);
    setSnapOpen(false);
    setSnapLabel('');
    toast('success', 'Save point created');
  };

  const commands: Command[] = useMemo(() => {
    if (!program) return [];
    const c: Command[] = [
      { id: 'run', group: 'Program', label: 'Run program', shortcut: 'Ctrl+Enter', run: () => setRunOpen(true) },
      { id: 'debug', group: 'Program', label: 'Open in debugger', run: () => nav(`/app/debug/${program.id}`) },
      { id: 'snap', group: 'Program', label: 'Create save point', shortcut: 'Ctrl+S', run: () => setSnapOpen(true) },
      { id: 'history', group: 'Program', label: 'Version history', run: () => nav(`/app/history/${program.id}`) },
      { id: 'print-cards', group: 'Paper', label: 'Print as card deck', run: () => nav(`/app/print/${program.id}?mode=deck`) },
      { id: 'print-sheet', group: 'Paper', label: 'Print as program package (sheets)', run: () => nav(`/app/print/${program.id}?mode=sheet`) },
      { id: 'export', group: 'Paper', label: 'Export .paperos package', run: exportPackage },
      {
        id: 'template', group: 'Program', label: 'Save a copy as my template',
        run: async () => {
          const copy = await duplicateProgram(program, `${program.name} (template)`);
          await db.programs.update(copy.id, { isTemplate: true });
          toast('success', 'Saved to My templates', 'Find it in the Template library.');
        },
      },
      { id: 'undo', group: 'Edit', label: 'Undo', shortcut: 'Ctrl+Z', run: ed.undo },
      { id: 'redo', group: 'Edit', label: 'Redo', shortcut: 'Ctrl+Y', run: ed.redo },
      { id: 'dup', group: 'Edit', label: 'Duplicate selection', shortcut: 'Ctrl+D', run: () => ed.duplicate() },
      { id: 'del', group: 'Edit', label: 'Delete selection', shortcut: 'Del', run: () => ed.remove() },
      { id: 'v-flow', group: 'View', label: 'Flow view', run: () => setView('flow') },
      { id: 'v-list', group: 'View', label: 'List view', run: () => setView('list') },
      { id: 'v-src', group: 'View', label: 'Source view', run: () => setView('source') },
      { id: 'fit', group: 'View', label: 'Fit program to view', run: () => (setView('flow'), setFitKey((k) => k + 1)) },
      { id: 'p-pal', group: 'View', label: 'Toggle palette', run: () => setShowPalette((v) => !v) },
      { id: 'p-ins', group: 'View', label: 'Toggle inspector', run: () => setShowInspector((v) => !v) },
      { id: 'p-con', group: 'View', label: 'Toggle console', run: () => setShowConsole((v) => !v) },
    ];
    if (compiled?.manifest.app) c.push({ id: 'app', group: 'Program', label: 'Open as PaperApp', run: () => nav(`/app/apps/${program.id}`) });
    for (const g of opsByCategory()) for (const o of g.ops) if (o.op !== 'START' && o.op !== 'END') c.push({ id: `ins-${o.op}`, group: `Insert · ${g.category.label}`, label: `${o.op} — ${o.summary}`, run: () => ed.insert(o.op) });
    return c;
  }, [program, compiled, nav, ed, exportPackage]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // already handled by a focused editor (e.g. Source Ctrl+Enter)
      const t = e.target as HTMLElement;
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const st = useEditor.getState();
      const act = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (mod && key === 'k') return act(() => setCmdOpen(true));
      if (mod && e.key === 'Enter') return act(() => setRunOpen(true));
      if (mod && key === 's') return act(() => setSnapOpen(true));
      if (e.key === 'Escape') return setMenu(null);
      if (typing) return;
      if (mod && key === 'z' && !e.shiftKey) return act(st.undo);
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) return act(st.redo);
      if (mod && key === 'd') return act(() => st.duplicate());
      if (view !== 'flow') return;
      if (e.key === 'Delete' || e.key === 'Backspace') return act(() => st.remove());
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && st.selection.length === 1) return act(() => st.move(st.selection[0], e.key === 'ArrowUp' ? -1 : 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  if (missing)
    return (
      <div className="p-8">
        <p className="font-semibold">This program does not exist on this device.</p>
        <p className="mt-1 text-muted">It may have been deleted, or it lives in another browser.</p>
        <Link to="/app/programs" className="mt-3 inline-block text-accent underline">
          Back to my programs
        </Link>
      </div>
    );
  if (!program || !compiled) return <div className="p-6 text-muted">Loading program…</div>;

  const SaveIcon = ed.saveState === 'saving' ? Loader2 : ed.saveState === 'error' ? CircleX : CircleCheck;
  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2">
        <IconButton label="Back to programs" onClick={() => nav('/app/programs')}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <input aria-label="Program name" value={program.name} onChange={(e) => ed.rename(e.target.value)} className="h-8 w-[clamp(120px,22vw,300px)] rounded-md border border-transparent bg-transparent px-2 font-display text-[14px] font-semibold hover:border-line focus:border-accent focus:outline-none" />
        <span className={cx('hidden items-center gap-1 text-[11.5px] sm:flex', ed.saveState === 'error' ? 'text-error' : 'text-faint')} aria-live="polite">
          <SaveIcon className={cx('size-3.5', ed.saveState === 'saving' && 'animate-spin')} aria-hidden />
          {ed.saveState === 'saved' ? 'Saved' : ed.saveState === 'saving' ? 'Saving…' : ed.saveState === 'dirty' ? 'Unsaved' : 'Save failed'}
        </span>
        <span className="mx-1 h-5 w-px bg-line" />
        <IconButton label="Undo (Ctrl+Z)" onClick={ed.undo} disabled={!ed.past.length}>
          <Undo2 className="size-4" />
        </IconButton>
        <IconButton label="Redo (Ctrl+Y)" onClick={ed.redo} disabled={!ed.future.length}>
          <Redo2 className="size-4" />
        </IconButton>
        <Tabs<View>
          label="Editor view"
          value={view}
          onChange={setView}
          className="ml-1"
          items={[
            { id: 'flow', label: <span className="max-lg:sr-only">Flow</span>, icon: <Workflow className="size-3.5" /> },
            { id: 'list', label: <span className="max-lg:sr-only">List</span>, icon: <List className="size-3.5" /> },
            { id: 'source', label: <span className="max-lg:sr-only">Source</span>, icon: <Code2 className="size-3.5" /> },
          ]}
        />
        <div role="group" aria-label="Panels" className="ml-1 flex items-center max-sm:hidden">
          <IconButton label="Toggle palette" active={showPalette && view !== 'source'} disabled={view === 'source'} onClick={() => setShowPalette((v) => !v)} className="max-md:hidden">
            <PanelLeft className="size-4" />
          </IconButton>
          <IconButton label="Toggle console" active={showConsole} onClick={() => setShowConsole((v) => !v)}>
            <PanelBottom className="size-4" />
          </IconButton>
          <IconButton label="Toggle inspector" active={showInspector} onClick={() => setShowInspector((v) => !v)}>
            <PanelRight className="size-4" />
          </IconButton>
        </div>
        <div className="flex-1" />
        <button type="button" onClick={() => (setShowConsole(true), setConsoleTab('problems'))} className="hidden items-center gap-1.5 rounded px-2 py-1 text-[12px] hover:bg-surface-2 md:flex" aria-live="polite">
          {errors ? <Badge tone="error">✕ {errors} error{errors > 1 ? 's' : ''}</Badge> : <Badge tone="exec">✓ Valid</Badge>}
          {warnings > 0 && <Badge tone="warn">⚠ {warnings}</Badge>}
        </button>
        <IconButton label="Create save point (Ctrl+S)" onClick={() => setSnapOpen(true)}>
          <Bookmark className="size-4" />
        </IconButton>
        <IconButton label="Version history" onClick={() => nav(`/app/history/${program.id}`)}>
          <GitCompare className="size-4" />
        </IconButton>
        <IconButton label="Print cards or sheets" onClick={() => nav(`/app/print/${program.id}`)}>
          <Printer className="size-4" />
        </IconButton>
        <IconButton label="Export .paperos package" onClick={exportPackage}>
          <Download className="size-4" />
        </IconButton>
        <IconButton label="Import into this program (replaces cards)" onClick={() => importRef.current?.click()}>
          <Upload className="size-4" />
        </IconButton>
        <input
          ref={importRef}
          type="file"
          accept=".paperos,.json,application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            const { importPackage } = await import('@/core/serialization/package');
            const r = importPackage(await f.text());
            if (!r.ok) return toast('error', 'Import failed', r.error);
            await createRevision(program, 'snapshot', 'Before import', true);
            ed.replaceAll(r.program.instructions);
            toast('success', `Imported ${r.program.instructions.length} cards`, 'A save point of the previous version was created.');
          }}
        />
        <IconButton label="Command palette (Ctrl+K)" onClick={() => setCmdOpen(true)}>
          <CmdIcon className="size-4" />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-line" />
        {compiled.manifest.app && (
          <Button size="sm" icon={<AppWindow className="size-3.5" />} onClick={() => nav(`/app/apps/${program.id}`)} className="max-xl:hidden">
            App
          </Button>
        )}
        <Button size="sm" icon={<Bug className="size-3.5" />} onClick={() => nav(`/app/debug/${program.id}`)}>
          <span className="max-md:sr-only">Debug</span>
        </Button>
        <Button size="sm" variant="exec" icon={<Play className="size-3.5" />} onClick={() => setRunOpen(true)}>
          Run
        </Button>
      </div>

      {/* Workspace */}
      <div className="flex min-h-0 flex-1">
        {showPalette && view !== 'source' && (
          <aside aria-label="Instruction palette" className="flex w-[232px] shrink-0 flex-col border-r border-line bg-surface max-md:hidden">
            <Palette onInsert={(op) => ed.insert(op)} className="min-h-0 flex-1" />
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1">
            {view === 'flow' && (
              <FlowCanvas
                instructions={program.instructions}
                diagnostics={diagnostics}
                selection={ed.selection}
                onSelect={ed.select}
                onMove={ed.moveTo}
                onDropOp={(op, index) => ed.insert(op, undefined, index)}
                onContextMenu={(nid, x, y) => setMenu({ id: nid, x, y })}
                fitKey={fitKey}
              />
            )}
            {view === 'list' && (
              <div className="h-full overflow-auto">
                <ListEditor instructions={program.instructions} diagnostics={diagnostics} selection={ed.selection} onSelect={ed.select} onMove={ed.move} onRemove={(i) => ed.remove([i])} onDuplicate={(i) => ed.duplicate([i])} />
              </div>
            )}
            {view === 'source' && <SourceEditor instructions={program.instructions} onApply={(ins) => ed.replaceAll(ins)} />}
            {view === 'flow' && (
              <div className="absolute top-2 right-2 rounded-md border border-line bg-surface p-0.5 shadow-sm">
                <IconButton label="Fit program to view" onClick={() => setFitKey((k) => k + 1)}>
                  <Maximize className="size-4" />
                </IconButton>
              </div>
            )}
          </div>
          {showConsole && (
            <section aria-label="Console" className="flex h-[34%] max-h-[340px] min-h-[150px] shrink-0 flex-col border-t border-line bg-surface">
              <div className="flex h-9 items-center justify-between border-b border-line px-2">
                <Tabs<ConsoleTab>
                  label="Console"
                  value={consoleTab}
                  onChange={setConsoleTab}
                  items={[
                    { id: 'problems', label: `Problems${diagnostics.length ? ` (${diagnostics.length})` : ''}` },
                    { id: 'output', label: lastRun ? `Output · ${lastRun.status}` : 'Output' },
                  ]}
                />
                {lastRun && (
                  <span className="text-[11.5px] text-faint">
                    {lastRun.instructionsExecuted.toLocaleString()} instructions · {lastRun.steps.toLocaleString()} steps
                  </span>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2">
                {consoleTab === 'problems' ? (
                  <DiagnosticsList diagnostics={diagnostics} instructions={program.instructions} onSelect={(i) => ed.select([i])} empty="No problems. The program is ready to run and to print." />
                ) : lastRun ? (
                  <div className="space-y-2">
                    {lastRun.error && (
                      <div role="alert" className="rounded-md border border-error/40 bg-error-bg p-2 text-[13px]">
                        <p className="font-medium text-error">{lastRun.error.message}</p>
                        {lastRun.error.hint && <p className="text-muted">{lastRun.error.hint}</p>}
                        {lastRun.error.instructionId && (
                          <div className="mt-1 flex gap-2">
                            <Button size="sm" onClick={() => ed.select([lastRun.error!.instructionId!])}>
                              Show card
                            </Button>
                            <Button size="sm" icon={<Bug className="size-3.5" />} onClick={() => nav(`/app/debug/${program.id}`)}>
                              Debug
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                    <OutputsView outputs={lastRun.outputs} instructions={program.instructions} onSelect={(i) => ed.select([i])} />
                  </div>
                ) : (
                  <p className="p-1 text-[13px] text-muted">
                    Run the program to see its output here. <Button size="sm" variant="exec" icon={<Play className="size-3.5" />} onClick={() => setRunOpen(true)}>Run</Button>
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
        {showInspector && (
          <aside aria-label="Inspector" className="w-[300px] shrink-0 overflow-y-auto border-l border-line bg-surface max-lg:w-[260px] max-sm:hidden">
            <Inspector ins={selected} index={selectedIndex} diagnostics={diagnostics} onArg={ed.setArg} programId={program.id} />
          </aside>
        )}
      </div>

      {menu && (
        <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} onContextMenu={(e) => (e.preventDefault(), setMenu(null))}>
          <div role="menu" aria-label="Card actions" className="absolute w-52 rounded-md border border-line bg-surface-2 p-1 shadow-[var(--shadow)]" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 220) }} onClick={(e) => e.stopPropagation()}>
            {[
              { label: 'Duplicate', icon: Copy, run: () => ed.duplicate() },
              { label: 'Move up', icon: ArrowUp, run: () => ed.move(menu.id, -1) },
              { label: 'Move down', icon: ArrowDown, run: () => ed.move(menu.id, 1) },
              { label: 'Show printed card', icon: CreditCard, run: () => (setShowInspector(true), ed.select([menu.id])) },
              { label: 'Delete', icon: Trash2, run: () => ed.remove() },
            ].map((m) => (
              <button
                key={m.label}
                role="menuitem"
                type="button"
                autoFocus={m.label === 'Duplicate'}
                onClick={() => (m.run(), setMenu(null))}
                className={cx('flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] hover:bg-surface-3', m.label === 'Delete' && 'text-error')}
              >
                <m.icon className="size-3.5" aria-hidden /> {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} commands={commands} />
      <RunDialog
        program={program}
        open={runOpen}
        persisted
        onClose={() => setRunOpen(false)}
        onResult={(r) => {
          setLastRun(r);
          setShowConsole(true);
          setConsoleTab('output');
          if (r.error?.instructionId) ed.select([r.error.instructionId]);
        }}
      />
      <Dialog
        open={snapOpen}
        onClose={() => setSnapOpen(false)}
        title="Create a save point"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSnapOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={snapshot}>
              Save point
            </Button>
          </>
        }
      >
        <Field label="Name" htmlFor="snap-name" hint="Named save points appear in version history and can be restored or compared.">
          <Input id="snap-name" autoFocus value={snapLabel} maxLength={80} onChange={(e) => setSnapLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && snapshot()} placeholder="e.g. Before printing" />
        </Field>
      </Dialog>
    </div>
  );
}
