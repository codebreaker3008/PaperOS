import { useNavigate, Link } from 'react-router-dom';
import { Printer, ScanLine, Play, Bug, Workflow, Camera } from 'lucide-react';
import { getTemplate, instantiateTemplate } from '@/core/library/templates';
import { createProgram } from '@/db/repo';
import { Button, PageHeader } from '@/components/ui';
import { CardImage } from '@/components/program';

export default function GettingStarted() {
  const nav = useNavigate();
  const starter = getTemplate('pizza-planner')!;
  const openStarter = async (to: 'studio' | 'print') => {
    const p = await createProgram(instantiateTemplate(starter), 'created', 'Starter deck');
    nav(to === 'studio' ? `/app/studio/${p.id}` : `/app/print/${p.id}?mode=deck`);
  };
  const steps = [
    { icon: ScanLine, title: 'Compile a photo of cards', body: 'Open Scan & Compile and pick the “Starter deck” sample image (a synthetic render of printed cards). PaperOS reads every code, orders the cards and checks the program.', action: <Button size="sm" variant="primary" onClick={() => nav('/app/scan')}>Open Scan &amp; Compile</Button> },
    { icon: Play, title: 'Save and run it', body: 'Press “Save & edit”, then Run. Enter how many people are coming; the IF card chooses which DISPLAY card runs.', action: null },
    { icon: Bug, title: 'Debug a physical mistake', body: 'Back in Scan & Compile, choose “Deck with a mistake”. The compiler finds the card that uses an undefined name, outlines it on the photo, and offers the fix.', action: null },
    { icon: Workflow, title: 'Edit on screen, print to paper', body: 'Change a card in Workflow Studio, then Print Studio produces updated cards — or a sealed program package another person can scan.', action: <Button size="sm" onClick={() => openStarter('studio')}>Open the starter program</Button> },
    { icon: Camera, title: 'Use real paper', body: 'Print the starter deck, cut along the marks, lay the cards in rows and scan them with your webcam or a phone photo.', action: <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => openStarter('print')}>Print the starter deck</Button> },
  ];
  return (
    <>
      <PageHeader title="Getting started" description="Five steps, about three minutes. No account, no printer and no camera needed for the first four." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <ol className="space-y-3">
          {steps.map((s, k) => (
            <li key={k} className="flex gap-3 rounded-lg border border-line bg-surface p-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[13px] font-semibold">{k + 1}</span>
              <div>
                <p className="flex items-center gap-2 font-medium">
                  <s.icon className="size-4 text-accent" aria-hidden /> {s.title}
                </p>
                <p className="mt-0.5 text-[13px] text-muted">{s.body}</p>
                {s.action && <div className="mt-2">{s.action}</div>}
              </div>
            </li>
          ))}
        </ol>
        <aside className="space-y-3">
          <p className="text-[12px] font-semibold tracking-wider text-faint uppercase">How cards are read</p>
          <div className="rounded-lg border border-line bg-bg p-3">
            <div className="grid grid-cols-3 gap-2">
              {starter.instructions.slice(0, 6).map((i, k) => (
                <div key={i.id} className="relative">
                  <CardImage ins={i} />
                  <span className="absolute top-1 left-1 rounded bg-accent px-1 font-mono text-[10px] font-bold text-accent-ink">{k + 1}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-muted">Rows top to bottom, left to right. Block cards (IF … END_IF) define structure; spacing and indentation don’t.</p>
          </div>
          <p className="text-[12.5px] text-muted">
            Camera tips: even light, no glare, all codes in frame. More in the <Link to="/app/docs" className="text-accent underline">documentation</Link>.
          </p>
        </aside>
      </div>
    </>
  );
}
