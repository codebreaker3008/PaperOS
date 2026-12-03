import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ScanLine, Play, Printer, Bug, GitCompare, ClipboardList, AppWindow, Table2, Package, Code2 } from 'lucide-react';
import { getTemplate, TEMPLATES } from '@/core/library/templates';
import { compile } from '@/core/compiler/compile';
import { runProgram } from '@/core/runtime/machine';
import { newProgram } from '@/core/language/types';
import { OPCODES } from '@/core/language/registry';
import { toText } from '@/core/language/values';
import { CardImage, instructionSummary } from '@/components/program';
import { Button } from '@/components/ui';
import { Logo, ThemeToggle } from '@/app/Shell';
import { CATEGORIES, getSpec } from '@/core/language/registry';

const FEATURES = [
  { icon: ScanLine, title: 'Optical compiler', body: 'Photograph a table of cards. Every code is decoded and checked, the cards are ordered row by row, and the program is compiled — with any doubt shown to you, never guessed.', shot: 'screenshots/scan.png' },
  { icon: Bug, title: 'Physical debugging', body: 'A compiler or runtime error is outlined on the original photo, on the card list and in the flow, with the fix suggested in plain language.', shot: 'screenshots/debugger.png' },
  { icon: Play, title: 'Deterministic runtime', body: 'A typed interpreter with safe expressions, bounded loops, breakpoints and step-by-step tracing. No eval, no network, nothing runs automatically.', shot: 'screenshots/studio.png' },
  { icon: Table2, title: 'Real data', body: 'Filter, group, validate, deduplicate and chart your own CSV or JSON. Every step is a printable card.', shot: 'screenshots/datalab.png' },
  { icon: ClipboardList, title: 'PaperForms', body: 'Print a form, fill the bubbles by hand, scan it. Answers are aligned, read and verified, then fed to your program.', shot: 'screenshots/forms.png' },
  { icon: AppWindow, title: 'PaperApps', body: 'Add a FORM card and the program becomes an app: input cards turn into fields, a BUTTON runs it, DOWNLOAD offers files.', shot: 'screenshots/app.png' },
  { icon: GitCompare, title: 'Version history', body: 'Scan an old printout and see exactly which cards moved, changed or disappeared before you accept it.', shot: 'screenshots/history.png' },
  { icon: Package, title: 'Portable packages', body: 'Print a sealed program package. Someone else can scan the pages — in any order — and get the identical program back, checksum verified.', shot: 'screenshots/print.png' },
];

export default function Landing() {
  const t = getTemplate('pizza-planner')!;
  const demo = useMemo(() => {
    const c = compile(newProgram('demo', t.instructions));
    const r = runProgram(c, { inputs: { people: 6 } });
    const out = r.outputs[0];
    return { out: out && out.kind === 'display' ? toText(out.value) : '', steps: r.instructionsExecuted };
  }, [t]);

  return (
    <div className="min-h-full bg-bg">
      <header className="mx-auto flex h-14 max-w-[1180px] items-center justify-between px-5">
        <Logo />
        <nav aria-label="Site" className="flex items-center gap-1 text-[13px]">
          <a href="#how" className="rounded px-2 py-1 text-muted hover:text-text max-sm:hidden">How it works</a>
          <a href="#features" className="rounded px-2 py-1 text-muted hover:text-text max-sm:hidden">Features</a>
          <Link to="/app/docs" className="rounded px-2 py-1 text-muted hover:text-text max-sm:hidden">Docs</Link>
          <ThemeToggle />
          <Link to="/app">
            <Button size="sm" variant="primary">Open PaperOS</Button>
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] items-center gap-10 px-5 pt-10 pb-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <p className="mb-3 font-mono text-[12px] tracking-wider text-accent uppercase">Punched cards, resurrected</p>
            <h1 className="text-[clamp(32px,4.6vw,52px)] leading-[1.05] font-bold">Software doesn’t have to live on a screen.</h1>
            <p className="mt-4 max-w-xl text-[16px] text-muted">Create, compile and run real programs using ordinary paper. Arrange printed cards, photograph them, and PaperOS turns them into software you can run, debug, edit — and print back to paper.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link to="/app/start">
                <Button variant="primary" className="h-10 px-4 text-[14px]" icon={<Play className="size-4" />}>
                  Try the interactive demo
                </Button>
              </Link>
              <Link to="/app">
                <Button className="h-10 px-4 text-[14px]">
                  Open the workspace <ArrowRight className="size-4" />
                </Button>
              </Link>
            </div>
            <p className="mt-4 text-[12.5px] text-faint">Free, open source, runs entirely in your browser. No account, no API key, works offline. No printer needed to try it.</p>
          </div>
          <div className="relative min-w-0" aria-label="Four printed cards become a running program">
            <div className="grid grid-cols-2 gap-3">
              {t.instructions.slice(1, 5).map((i, k) => (
                <div key={i.id} className="po-fade-in" style={{ animationDelay: `${k * 70}ms`, transform: `rotate(${[-2.2, 1.4, 1.8, -1.2][k]}deg)` }}>
                  <CardImage ins={i} className="[&_figcaption]:hidden" />
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-lg border border-line bg-surface p-3 shadow-[var(--shadow)]">
              <p className="mb-2 flex items-center justify-between text-[11.5px] text-faint">
                <span className="font-mono">compiled → {t.instructions.length} instructions</span>
                <span className="text-exec">✓ valid</span>
              </p>
              <ol className="space-y-1 font-mono text-[12px]">
                {t.instructions.slice(1, 5).map((i, k) => (
                  <li key={i.id} className="flex gap-2">
                    <span className="w-4 text-faint">{k + 2}</span>
                    <span className="w-1 rounded" style={{ background: `var(${CATEGORIES[getSpec(i.op)!.category].colorVar})` }} aria-hidden />
                    <span className="font-semibold">{i.op}</span>
                    <span className="truncate text-muted">{instructionSummary(i)}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 border-t border-line pt-2 text-[13px]">
                <span className="font-mono text-[11px] text-faint">output · people = 6 · </span>
                <span className="font-mono font-semibold text-exec">{demo.out}</span>
              </p>
              <p className="text-[11px] text-faint">Computed just now in your browser by PaperRuntime ({demo.steps} instructions executed).</p>
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-[1180px] gap-6 px-5 py-12 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Printer, t: '1 · Print', b: 'Print cards (or a form). Each card is one instruction — operation, settings and a stable id in a checked code. The whole program, no server.' },
              { icon: ScanLine, t: '2 · Scan the desk', b: 'Lay the cards in rows and photograph them. PaperOS reads every code, orders the cards and compiles a typed program.' },
              { icon: Bug, t: '3 · Debug the red card', b: 'A mistake is outlined in red on your photo with a plain-language fix. Nothing runs until you press Run.' },
              { icon: Play, t: '4 · Swap, rescan, run', b: 'Replace the card, rescan, see exactly what changed — then run it, edit on screen and print it back.' },
            ].map((s) => (
              <div key={s.t}>
                <s.icon className="mb-2 size-5 text-accent" aria-hidden />
                <h2 className="text-[16px] font-semibold">{s.t}</h2>
                <p className="mt-1 text-[13.5px] text-muted">{s.b}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-5 py-12">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div>
              <h2 className="text-[22px] font-semibold">A resurrection, not a replica</h2>
              <p className="mt-2 text-[14px] text-muted">From Hollerith’s tabulating machines for the 1890 US census to the 80-column cards that carried programs for decades, punched cards made computation physical: you could hold a program, reorder it, hand it to someone. Screens made that disappear.</p>
              <p className="mt-2 text-[14px] text-muted">PaperOS brings back the tangible part — cards you can shuffle and share — and adds what punched cards never had: instant compilation from a photo, error messages that point at the card, version history and a modern runtime.</p>
            </div>
            <ul className="grid gap-2 text-[13px] sm:grid-cols-2">
              {[
                ['Offline workflows', 'Process expenses or inventory on a laptop with no connection.'],
                ['Teaching computation', 'Programs you can hold make sequence and branching visible.'],
                ['Physical forms', 'Paper surveys and slips become structured data, verified by a person.'],
                ['Sharing by paper', 'Mail or hand over a printed package; it rebuilds the exact program.'],
              ].map(([a, b]) => (
                <li key={a} className="rounded-lg border border-line bg-surface p-3">
                  <p className="font-medium">{a}</p>
                  <p className="text-muted">{b}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-[1180px] px-5 pb-14">
          <h2 className="mb-4 text-[22px] font-semibold">One program, many representations</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <li key={f.title} className="overflow-hidden rounded-lg border border-line bg-surface">
                <img src={f.shot} alt="" loading="lazy" className="aspect-[16/10] w-full border-b border-line bg-surface-2 object-cover object-top" onError={(e) => (e.currentTarget.style.display = 'none')} />
                <div className="p-3">
                  <p className="flex items-center gap-2 font-medium">
                    <f.icon className="size-4 text-accent" aria-hidden /> {f.title}
                  </p>
                  <p className="mt-1 text-[12.5px] text-muted">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[13px] text-muted">
            {OPCODES.length} instructions · {TEMPLATES.length} runnable templates · one canonical program model shared by cards, flow editor, list editor, source text and packages.
          </p>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12.5px] text-faint">
          <span>PaperOS — Write on paper. Run in software. Built with Kiro for Kiroween 2026 (Resurrection). MIT licensed.</span>
          <span className="flex items-center gap-3">
            <Link to="/app/docs" className="hover:text-text">Documentation</Link>
            <a href="https://github.com/codebreaker3008/PaperOS" className="inline-flex items-center gap-1 hover:text-text" rel="noopener noreferrer">
              <Code2 className="size-3.5" aria-hidden /> Source
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
