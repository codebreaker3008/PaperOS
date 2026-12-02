import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Copy, Download, FileImage, FilePlus2, Plus, Printer, Trash2, Layers, ArrowRightToLine } from 'lucide-react';
import { CATEGORIES, REGISTRY, getSpec, defaultArgs, type Category } from '@/core/language/registry';
import { makeId, newProgram, type ArgValue, type Instruction } from '@/core/language/types';
import { cardSVG } from '@/core/print/cards';
import { CARD } from '@/core/print/geometry';
import { compile } from '@/core/compiler/compile';
import { insertionIndex } from '@/core/editing/edits';
import { db, type DeckRow } from '@/db/db';
import { createProgram, saveProgram } from '@/db/repo';
import { downloadBlob, downloadText, svgToPng } from '@/lib/files';
import { toast } from '@/stores/ui';
import { Badge, Button, IconButton, Input, PageHeader, Select, cx } from '@/components/ui';
import { CardImage, DiagnosticsList, instructionSummary } from '@/components/program';
import { Palette } from '@/features/workflow-studio/Palette';
import { Inspector } from '@/features/workflow-studio/Inspector';

export default function CardStudio() {
  const nav = useNavigate();
  const decks = useLiveQuery(() => db.decks.orderBy('updatedAt').reverse().toArray(), []);
  const programs = useLiveQuery(() => db.programs.orderBy('updatedAt').reverse().toArray(), []);
  const [deckId, setDeckId] = useState<string>('');
  const [draft, setDraft] = useState<Instruction>(() => ({ id: makeId(), op: 'DISPLAY', args: defaultArgs('DISPLAY') }));
  const [selected, setSelected] = useState<string | null>(null);
  const [target, setTarget] = useState('');
  const [cat, setCat] = useState<Category | 'all'>('all');

  const deck = decks?.find((d) => d.id === deckId);
  useEffect(() => {
    if (!deckId && decks?.length) setDeckId(decks[0].id);
  }, [decks, deckId]);

  const editing = selected && deck ? deck.cards.find((c) => c.id === selected) : draft;
  const validation = useMemo(() => {
    if (!editing) return [];
    // Validate the card's settings in isolation (structure rules need a whole program).
    const c = compile(newProgram('card', [{ id: 'cs0', op: 'START', args: {} }, editing, { id: 'cs9', op: 'END', args: {} }]));
    return c.diagnostics.filter((d) => d.instructionId === editing.id && d.code !== 'UNDEFINED_VARIABLE' && d.code !== 'UNCLOSED_BLOCK' && d.code !== 'UNMATCHED_CLOSE' && d.code !== 'ELSE_WITHOUT_IF' && d.code !== 'UNKNOWN_MODULE' && d.code !== 'NOT_TOP_LEVEL');
  }, [editing]);

  const saveDeck = async (d: DeckRow) => db.decks.put({ ...d, updatedAt: new Date().toISOString() });
  const newDeck = async () => {
    const d: DeckRow = { id: makeId('k'), name: `Deck ${(decks?.length ?? 0) + 1}`, cards: [], updatedAt: new Date().toISOString() };
    await saveDeck(d);
    setDeckId(d.id);
    return d;
  };
  const addToDeck = async () => {
    const d = deck ?? (await newDeck());
    await saveDeck({ ...d, cards: [...d.cards, { ...draft, id: makeId() }] });
    toast('success', `Added ${draft.op} to “${d.name}”`);
  };
  const updateCard = (insId: string, name: string, v: ArgValue | undefined) => {
    const apply = (i: Instruction): Instruction => {
      const args = { ...i.args };
      if (v === undefined || v === '') delete args[name];
      else args[name] = v;
      return { ...i, args };
    };
    if (selected && deck) saveDeck({ ...deck, cards: deck.cards.map((c) => (c.id === insId ? apply(c) : c)) });
    else setDraft((d) => apply(d));
  };
  const exportCard = async (ins: Instruction, kind: 'svg' | 'png') => {
    const svg = cardSVG(ins);
    if (kind === 'svg') downloadText(`${ins.op}-${ins.id}.svg`, svg, 'image/svg+xml');
    else downloadBlob(`${ins.op}-${ins.id}.png`, await svgToPng(svg, CARD.width, CARD.height, 300));
  };
  const toProgram = async () => {
    if (!deck?.cards.length) return;
    const body = deck.cards.filter((c) => c.op !== 'START' && c.op !== 'END');
    const p = newProgram(deck.name, [{ id: makeId(), op: 'START', args: {} }, ...body.map((c) => ({ ...c, id: makeId() })), { id: makeId(), op: 'END', args: {} }]);
    await createProgram(p, 'created', `Created from deck “${deck.name}”`);
    nav(`/app/studio/${p.id}`);
  };
  const addToProgram = async () => {
    const row = programs?.find((p) => p.id === target);
    if (!row || !editing) return;
    const ins = [...row.program.instructions];
    ins.splice(insertionIndex(ins), 0, { ...editing, id: makeId(), args: { ...editing.args } });
    await saveProgram({ ...row.program, instructions: ins });
    toast('success', `Added ${editing.op} to “${row.name}”`, 'It was placed before the END card.');
  };

  return (
    <>
      <PageHeader title="Card Studio" description="Design individual instruction cards, collect them into decks, and print or add them to programs. Each card carries its full instruction, so it works without this device." />
      <div className="grid gap-3 lg:grid-cols-[230px_1fr_300px]">
        <section aria-label="Instruction types" className="flex max-h-[calc(100vh-150px)] flex-col overflow-hidden rounded-lg border border-line bg-surface">
          <div className="border-b border-line p-2">
            <Select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as Category | 'all')}>
              <option value="all">All categories</option>
              {(Object.keys(CATEGORIES) as Category[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORIES[c].glyph} {CATEGORIES[c].label}
                </option>
              ))}
            </Select>
          </div>
          <CategoryFilteredPalette cat={cat} onPick={(op) => (setSelected(null), setDraft({ id: makeId(), op, args: defaultArgs(op) }))} />
        </section>

        <section aria-label="Card editor" className="min-w-0 space-y-3">
          <div className="rounded-lg border border-line bg-surface">
            <div className="flex h-10 items-center justify-between border-b border-line px-3">
              <p className="text-[13px] font-semibold">{selected ? `Editing card in “${deck?.name}”` : 'New card'}</p>
              <div className="flex gap-1">
                {editing && (
                  <>
                    <IconButton label="Download card as SVG" onClick={() => exportCard(editing, 'svg')}>
                      <Download className="size-4" />
                    </IconButton>
                    <IconButton label="Download card as PNG (300 dpi)" onClick={() => exportCard(editing, 'png')}>
                      <FileImage className="size-4" />
                    </IconButton>
                  </>
                )}
              </div>
            </div>
            <div className="grid gap-4 p-3 md:grid-cols-[1fr_260px]">
              <div className="flex items-start justify-center rounded-md bg-bg p-4">{editing && <CardImage ins={editing} className="w-full max-w-[480px]" />}</div>
              <div className="-m-3 md:border-l md:border-line">
                <Inspector ins={editing ?? undefined} index={0} diagnostics={[]} onArg={updateCard} programId="" />
              </div>
            </div>
            {validation.length > 0 && (
              <div className="border-t border-line p-3">
                <DiagnosticsList diagnostics={validation} />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
              {!selected && (
                <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={addToDeck}>
                  Add to deck
                </Button>
              )}
              {selected && (
                <Button onClick={() => setSelected(null)} icon={<FilePlus2 className="size-3.5" />}>
                  New card
                </Button>
              )}
              <span className="mx-1 h-5 w-px bg-line" />
              <Select aria-label="Program to add the card to" value={target} onChange={(e) => setTarget(e.target.value)} className="w-56">
                <option value="">Add to a program…</option>
                {programs?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Button icon={<ArrowRightToLine className="size-3.5" />} disabled={!target} onClick={addToProgram}>
                Add
              </Button>
            </div>
          </div>
        </section>

        <section aria-label="Deck" className="flex max-h-[calc(100vh-150px)] flex-col rounded-lg border border-line bg-surface">
          <div className="space-y-2 border-b border-line p-2">
            <div className="flex gap-1.5">
              <Select aria-label="Deck" value={deckId} onChange={(e) => (setDeckId(e.target.value), setSelected(null))}>
                {!decks?.length && <option value="">No decks yet</option>}
                {decks?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.cards.length})
                  </option>
                ))}
              </Select>
              <IconButton label="New deck" onClick={newDeck}>
                <Layers className="size-4" />
              </IconButton>
            </div>
            {deck && <Input aria-label="Deck name" value={deck.name} onChange={(e) => saveDeck({ ...deck, name: e.target.value.slice(0, 60) })} />}
          </div>
          <ol className="min-h-0 flex-1 overflow-y-auto p-1">
            {deck?.cards.map((c, k) => {
              const spec = getSpec(c.op);
              return (
                <li key={c.id} className={cx('group flex items-center gap-2 rounded px-2 py-1.5', selected === c.id ? 'bg-surface-3' : 'hover:bg-surface-2')}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setSelected(c.id)}>
                    <span className="w-4 font-mono text-[10.5px] text-faint">{k + 1}</span>
                    <span className="w-1 self-stretch rounded" style={{ background: `var(${CATEGORIES[spec?.category ?? 'structure'].colorVar})` }} aria-hidden />
                    <span className="min-w-0">
                      <span className="block font-mono text-[12px] font-semibold">{c.op}</span>
                      <span className="block truncate text-[11px] text-muted">{instructionSummary(c)}</span>
                    </span>
                  </button>
                  <IconButton label={`Duplicate ${c.op}`} className="size-6 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => deck && saveDeck({ ...deck, cards: [...deck.cards.slice(0, k + 1), { ...c, id: makeId(), args: { ...c.args } }, ...deck.cards.slice(k + 1)] })}>
                    <Copy className="size-3.5" />
                  </IconButton>
                  <IconButton label={`Remove ${c.op}`} className="size-6 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => (deck && saveDeck({ ...deck, cards: deck.cards.filter((x) => x.id !== c.id) }), selected === c.id && setSelected(null))}>
                    <Trash2 className="size-3.5" />
                  </IconButton>
                </li>
              );
            })}
            {deck && !deck.cards.length && <p className="p-3 text-[12.5px] text-muted">Empty deck. Design a card and press “Add to deck”.</p>}
            {!deck && <p className="p-3 text-[12.5px] text-muted">Decks are collections of cards — for example spare IF and DISPLAY cards to rearrange a printed program.</p>}
          </ol>
          {deck && deck.cards.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 border-t border-line p-2">
              <Button size="sm" icon={<Printer className="size-3.5" />} onClick={() => nav(`/app/print?deck=${deck.id}&mode=deck`)}>
                Print deck
              </Button>
              <Button size="sm" icon={<FilePlus2 className="size-3.5" />} onClick={toProgram}>
                Make program
              </Button>
              <p className="col-span-2 text-[11px] text-faint">
                <Badge>{deck.cards.length} cards</Badge> Each copy gets its own id, so repeated instructions stay distinct.
              </p>
              <Button size="sm" variant="ghost" className="col-span-2" icon={<Trash2 className="size-3.5" />} onClick={async () => (await db.decks.delete(deck.id), setDeckId(''), setSelected(null))}>
                Delete deck
              </Button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function CategoryFilteredPalette({ cat, onPick }: { cat: Category | 'all'; onPick: (op: string) => void }) {
  if (cat === 'all') return <Palette onInsert={onPick} className="min-h-0 flex-1" />;
  const ops = Object.values(CATEGORIES).find((c) => c.id === cat)!;
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto p-1">
      {Object.values(REGISTRY).filter((s) => s.category === cat).map((s) => (
        <li key={s.op}>
          <button type="button" onClick={() => onPick(s.op)} className="w-full rounded px-2 py-1 text-left hover:bg-surface-2">
            <span className="block font-mono text-[12px] font-medium" style={{ color: `var(${ops.colorVar})` }}>
              {s.op}
            </span>
            <span className="block truncate text-[11px] text-faint">{s.summary}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
