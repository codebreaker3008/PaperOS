import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download, FileImage, Printer, Package, Ruler, CreditCard, TriangleAlert } from 'lucide-react';
import { db } from '@/db/db';
import { deckPages, cardMarkup } from '@/core/print/cards';
import { programSheets } from '@/core/print/sheets';
import { calibrationPage } from '@/core/print/calibration';
import { PAPER, type PaperSize } from '@/core/print/geometry';
import { compile } from '@/core/compiler/compile';
import { createPackage, serializePackage } from '@/core/serialization/package';
import { downloadBlob, downloadText, printPages, svgDataUrl, svgToPng } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, PageHeader, Select, Tabs, cx } from '@/components/ui';

type Mode = 'deck' | 'sheet' | 'calibration';

export default function Print() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const programs = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().toArray(), []);
  const deckId = sp.get('deck');
  const deck = useLiveQuery(() => (deckId ? db.decks.get(deckId) : undefined), [deckId]);
  const row = programs?.find((p) => p.id === id);
  const [mode, setMode] = useState<Mode>((sp.get('mode') as Mode) || (deckId ? 'deck' : 'deck'));
  const [paper, setPaper] = useState<PaperSize>('A4');
  const [mono, setMono] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const m = sp.get('mode') as Mode | null;
    if (m && m !== mode) setMode(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);

  const source = useMemo(() => (deck ? { name: deck.name, id: deck.id, instructions: deck.cards } : row ? { name: row.name, id: row.program.id, instructions: row.program.instructions } : null), [deck, row]);
  const compiled = useMemo(() => (row ? compile(row.program) : null), [row]);

  const pages = useMemo(() => {
    if (mode === 'calibration') return [{ svg: calibrationPage(paper), label: 'Calibration page' }];
    if (!source) return [];
    if (mode === 'deck') return deckPages(source.instructions, { paper, monochrome: mono, programId: deck ? undefined : source.id, deckSize: deck ? undefined : source.instructions.length, title: source.name }).map((p, k) => ({ svg: p.svg, label: `Card page ${k + 1} · ${p.cards} cards` }));
    if (!row) return [];
    return programSheets(row.program, { paper }).pages.map((p) => ({ svg: p.svg, label: `Sheet ${p.page} of ${p.pages}`, problems: p.problems }));
  }, [mode, source, paper, mono, row, deck]);

  const problems = useMemo(() => {
    if (!source || mode === 'calibration') return [] as string[];
    if (mode === 'deck') return source.instructions.map((i, k) => ({ k, r: cardMarkup(i, { programId: source.id, deckSize: source.instructions.length }) })).filter((x) => !x.r.ok).map((x) => `Card ${x.k + 1} (${source.instructions[x.k].op}): ${x.r.problem}`);
    return pages.flatMap((p) => ('problems' in p ? (p.problems as string[]) : []));
  }, [source, mode, pages]);

  const P = PAPER[paper];
  const doPrint = () => printPages(pages.map((p) => ({ svg: p.svg, widthMM: P.width, heightMM: P.height })));
  const pngAll = async () => {
    setBusy(true);
    try {
      for (let k = 0; k < pages.length; k++) downloadBlob(`${(source?.name ?? 'paperos').replace(/[^\w-]+/g, '_')}-${mode}-${k + 1}.png`, await svgToPng(pages[k].svg, P.width, P.height, 300));
    } catch (e) {
      toast('error', 'PNG export failed', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Print Studio"
        description="Turn a program into paper: a deck of cards you can rearrange, or a sealed program package that someone else can scan to get the exact program back."
        actions={
          <>
            <Button icon={<FileImage className="size-3.5" />} onClick={pngAll} busy={busy} disabled={!pages.length}>
              PNG (300 dpi)
            </Button>
            <Button icon={<Download className="size-3.5" />} disabled={!pages.length} onClick={() => pages.forEach((p, k) => downloadText(`${(source?.name ?? 'paperos').replace(/[^\w-]+/g, '_')}-${mode}-${k + 1}.svg`, p.svg, 'image/svg+xml'))}>
              SVG
            </Button>
            <Button variant="primary" icon={<Printer className="size-3.5" />} disabled={!pages.length} onClick={doPrint}>
              Print / Save as PDF
            </Button>
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="space-y-4 rounded-lg border border-line bg-surface p-3">
          <label className="block text-[12px] font-medium text-muted">
            Program
            <Select value={deck ? '' : id ?? ''} onChange={(e) => nav(`/app/print/${e.target.value}?mode=${mode === 'calibration' ? 'deck' : mode}`)}>
              <option value="" disabled>
                {deck ? `Deck: ${deck.name}` : 'Choose a program…'}
              </option>
              {programs?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </label>
          <div>
            <p className="mb-1 text-[12px] font-medium text-muted">Output</p>
            <Tabs<Mode>
              label="Print format"
              value={mode}
              onChange={(m) => (setMode(m), setSp((s) => (s.set('mode', m), s)))}
              items={[
                { id: 'deck', label: 'Cards', icon: <CreditCard className="size-3.5" /> },
                { id: 'sheet', label: 'Package', icon: <Package className="size-3.5" /> },
                { id: 'calibration', label: 'Calibrate', icon: <Ruler className="size-3.5" /> },
              ]}
            />
            <p className="mt-2 text-[12px] text-muted">
              {mode === 'deck' && 'One card per instruction, 90 × 55 mm, with cut marks. Rearrange them on a table and scan to change the program.'}
              {mode === 'sheet' && 'Sealed pages with a header code (package id, page n of m, checksum) and numbered instruction codes. Order comes from the numbers, so the program is reproduced exactly.'}
              {mode === 'calibration' && 'Codes in five sizes and a 100 mm ruler. Check your printer scale and which sizes your camera reads.'}
            </p>
          </div>
          <label className="block text-[12px] font-medium text-muted">
            Paper
            <Select value={paper} onChange={(e) => setPaper(e.target.value as PaperSize)}>
              {(Object.keys(PAPER) as PaperSize[]).map((k) => (
                <option key={k} value={k}>
                  {PAPER[k].label}
                </option>
              ))}
            </Select>
          </label>
          {mode === 'deck' && (
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={mono} onChange={(e) => setMono(e.target.checked)} /> Monochrome (black ink only)
            </label>
          )}
          {row && (
            <div className="space-y-2 border-t border-line pt-3 text-[12.5px]">
              <p className="flex items-center gap-2">
                {compiled?.ok ? <Badge tone="exec">✓ Valid program</Badge> : <Badge tone="warn">⚠ Has errors — still printable</Badge>}
              </p>
              <Button size="sm" icon={<Package className="size-3.5" />} onClick={() => downloadText(`${row.name.replace(/[^\w-]+/g, '_')}.paperos`, serializePackage(createPackage(row.program)), 'application/json')}>
                Download digital package (.paperos)
              </Button>
              {compiled && compiled.manifest.datasets.length > 0 && (
                <p className="text-muted">
                  Data is not printed. The package lists what it needs: {compiled.manifest.datasets.map((d) => <span key={d.source} className="font-mono">{d.source} </span>)}
                </p>
              )}
            </div>
          )}
          <p className="border-t border-line pt-3 text-[11.5px] text-faint">Print at 100% scale. Codes keep a white quiet zone; decorative punch marks on cards are not read by the scanner.</p>
        </aside>
        <section aria-label="Print preview" className="min-w-0">
          {problems.length > 0 && (
            <ul role="alert" className="mb-3 space-y-1 rounded-md border border-warn/40 bg-warn-bg p-2 text-[12.5px] text-warn">
              {problems.map((p, k) => (
                <li key={k} className="flex gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {p}
                </li>
              ))}
            </ul>
          )}
          {!source && mode !== 'calibration' ? (
            <div className="rounded-lg border border-dashed border-line bg-surface p-8 text-center text-[13px] text-muted">
              Choose a program to preview its printout, or <Link className="text-accent underline" to="/app/library">open a template</Link>.
            </div>
          ) : mode === 'sheet' && !row ? (
            <p className="text-[13px] text-muted">Program packages are made from saved programs. Add this deck to a program in Card Studio first.</p>
          ) : (
            <div className="flex flex-wrap gap-4">
              {pages.map((p, k) => (
                <figure key={k} className="w-[min(420px,100%)]">
                  <img src={svgDataUrl(p.svg)} alt={`${p.label} preview`} className={cx('w-full rounded-sm border border-line bg-white shadow-[var(--shadow)]')} style={{ aspectRatio: `${P.width} / ${P.height}` }} />
                  <figcaption className="mt-1 text-[12px] text-muted">{p.label}</figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
