import { useMemo, useState } from 'react';
import { opsByCategory } from '@/core/language/registry';
import { FUNCTIONS } from '@/core/language/functions';
import { DEFAULT_LIMITS } from '@/core/runtime/types';
import { Input, PageHeader, Tabs, CategoryTag } from '@/components/ui';

type Section = 'reference' | 'expressions' | 'layout' | 'troubleshooting' | 'about';

export default function Docs() {
  const [s, setS] = useState<Section>('reference');
  const [q, setQ] = useState('');
  const groups = useMemo(() => opsByCategory().map((g) => ({ ...g, ops: g.ops.filter((o) => !q || `${o.op} ${o.name} ${o.summary}`.toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.ops.length), [q]);
  return (
    <>
      <PageHeader
        title="Documentation"
        description="Generated from the same instruction registry the compiler and runtime use, so it cannot drift from the implementation."
        actions={
          <Tabs<Section>
            label="Documentation section"
            value={s}
            onChange={setS}
            items={[
              { id: 'reference', label: 'Instructions' },
              { id: 'expressions', label: 'Expressions' },
              { id: 'layout', label: 'Card layout' },
              { id: 'troubleshooting', label: 'Troubleshooting' },
              { id: 'about', label: 'Browsers & privacy' },
            ]}
          />
        }
      />
      {s === 'reference' && (
        <div className="space-y-5">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search instructions" aria-label="Search instructions" className="max-w-xs" />
          {groups.map((g) => (
            <section key={g.category.id}>
              <h2 className="mb-1 flex items-center gap-2 text-[15px] font-semibold">
                <CategoryTag category={g.category.id} /> <span className="text-[12.5px] font-normal text-muted">{g.category.description}</span>
              </h2>
              <div className="overflow-hidden rounded-lg border border-line bg-surface">
                {g.ops.map((o) => (
                  <details key={o.op} className="border-b border-line/60 last:border-0">
                    <summary className="flex cursor-pointer items-baseline gap-3 px-3 py-2 hover:bg-surface-2">
                      <span className="w-36 shrink-0 font-mono text-[13px] font-semibold">{o.op}</span>
                      <span className="text-[13px] text-muted">{o.summary}</span>
                    </summary>
                    <div className="space-y-2 px-3 pt-1 pb-3 text-[12.5px]">
                      {o.params.length ? (
                        <table className="w-full">
                          <thead className="text-left text-muted">
                            <tr>
                              <th className="py-1 font-medium">Setting</th>
                              <th className="py-1 font-medium">Kind</th>
                              <th className="py-1 font-medium">Required</th>
                              <th className="py-1 font-medium">Description</th>
                            </tr>
                          </thead>
                          <tbody>
                            {o.params.map((p) => (
                              <tr key={p.name} className="border-t border-line/60">
                                <td className="py-1 font-mono">{p.name}</td>
                                <td className="py-1">{p.kind}{p.options ? `: ${p.options.join(' | ')}` : ''}</td>
                                <td className="py-1">{p.required ? 'yes' : `no${p.default !== undefined ? ` (default ${String(p.default)})` : ''}`}</td>
                                <td className="py-1 text-muted">{p.description}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="text-muted">No settings.</p>
                      )}
                      <p className="text-muted">
                        {o.block && `Block card (${o.block.role} of ${o.block.family}). `}
                        {o.topLevelOnly && 'Top level only. '}
                        {o.unique && 'At most one per program. '}
                        {o.sideEffect && `Side effect: ${o.sideEffect} (handled by PaperOS, never automatic outside the device). `}
                        {o.declares && `Creates/updates the variable named by “${o.declares.param}”.`}
                      </p>
                      <pre className="overflow-x-auto rounded bg-bg p-2 font-mono text-[12px]">{o.example}</pre>
                    </div>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {s === 'expressions' && (
        <div className="prose-sm max-w-3xl space-y-3 text-[13px]">
          <p>Expressions appear in settings such as conditions and values. They are parsed by a small, safe grammar — no JavaScript is ever executed.</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">
            <li>Numbers, text in quotes, <code className="font-mono">true</code>, <code className="font-mono">false</code>, <code className="font-mono">null</code>.</li>
            <li>Arithmetic <code className="font-mono">+ - * / %</code>; <code className="font-mono">+</code> joins text.</li>
            <li>Comparisons <code className="font-mono">== != &lt; &lt;= &gt; &gt;=</code>; logic <code className="font-mono">and or not</code> (short-circuit).</li>
            <li>Fields: <code className="font-mono">row.amount</code>, <code className="font-mono">row["Unit Price"]</code>, list items <code className="font-mono">xs[0]</code>.</li>
            <li>Lists <code className="font-mono">[1, 2]</code> and records <code className="font-mono">{'{ name: "Ada" }'}</code>.</li>
            <li>In table operations, <code className="font-mono">row</code> is the current row. Column names are always read through <code className="font-mono">row</code>, so misspelled variables are caught before running.</li>
            <li>Text templates (NOTIFY, REPORT) put expressions in braces: <code className="font-mono">Total {'{round(total, 2)}'}</code>; use <code className="font-mono">{'{{'}</code> for a literal brace.</li>
          </ul>
          <h2 className="pt-2 text-[15px] font-semibold">Functions</h2>
          <ul className="grid gap-1 font-mono text-[12px] sm:grid-cols-2">
            {Object.entries(FUNCTIONS).map(([k, f]) => (
              <li key={k} className="rounded bg-surface px-2 py-1">
                {f.doc}
              </li>
            ))}
          </ul>
          <h2 className="pt-2 text-[15px] font-semibold">Execution limits</h2>
          <p className="text-muted">
            Every run is bounded: {DEFAULT_LIMITS.maxSteps.toLocaleString()} evaluation steps, {DEFAULT_LIMITS.maxLoopIterations.toLocaleString()} iterations per loop, {DEFAULT_LIMITS.maxListSize.toLocaleString()} items per list, module calls nested at most {DEFAULT_LIMITS.maxCallDepth} deep, {DEFAULT_LIMITS.maxOutputs} outputs. Exceeding a limit stops the program with an explanation, never a frozen page.
          </p>
        </div>
      )}
      {s === 'layout' && (
        <div className="max-w-3xl space-y-3 text-[13px]">
          <h2 className="text-[15px] font-semibold">Reading order for loose cards</h2>
          <ol className="list-decimal space-y-1 pl-5 text-muted">
            <li>Lay cards in rows. PaperOS reads rows top to bottom, and cards left to right within a row.</li>
            <li>Keep every card the same way up. The photo can be tilted; PaperOS straightens the whole scene first.</li>
            <li>Leave a small gap between rows and between cards. A card halfway between rows, or overlapping another, is flagged and you confirm its position.</li>
            <li>Indentation does not matter: blocks are defined by their cards — IF … ELSE … END_IF, REPEAT … END_REPEAT, FOR_EACH … END_FOR_EACH, MODULE … END_MODULE.</li>
            <li>Every program starts with START and ends with END.</li>
          </ol>
          <h2 className="pt-2 text-[15px] font-semibold">Program sheets (packages)</h2>
          <p className="text-muted">Each page has a header code (package id, page number, total pages, instruction count, checksum). Instruction codes are numbered, so order comes from the numbers — photograph the pages in any order. Missing pages, unreadable codes and mixed packages are reported by number.</p>
          <h2 className="pt-2 text-[15px] font-semibold">What a card code contains</h2>
          <p className="text-muted">
            <code className="font-mono">PO1:</code> + the instruction (operation, id, settings, optional program id and deck size) + a CRC-32 checksum. The card carries the whole instruction, so it works without the original device. The checksum detects damaged or hand-edited codes; it does not prove who printed the card. The punch-hole pattern on the card is decorative.
          </p>
        </div>
      )}
      {s === 'troubleshooting' && (
        <dl className="max-w-3xl space-y-3 text-[13px]">
          {[
            ['“No PaperOS codes were found”', 'Move closer so each code is at least about 120 pixels wide, avoid glare, and keep the whole code inside the frame.'],
            ['A card is missing from the scan', 'Cards printed from a program know the deck size and PaperOS warns when fewer are read. Check the overlay: unread cards have no outline. Recapture with better light.'],
            ['“Checksum does not match”', 'The code is damaged, smudged or was edited. Reprint the card from Card Studio.'],
            ['“Same id as card …”', 'You printed a card twice. Choose “Use as separate card” to give the copy a new id, or remove it.'],
            ['Order is uncertain', 'Straighten the rows or confirm the order with the arrows in the review list.'],
            ['Camera does not start', 'Camera access needs https:// or localhost, and browser permission. Uploading a phone photo works everywhere.'],
            ['Printed codes are not read', 'Print at 100% scale. Use the calibration page in Print Studio to check which sizes your camera reads.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-lg border border-line bg-surface p-3">
              <dt className="font-medium">{t}</dt>
              <dd className="text-muted">{d}</dd>
            </div>
          ))}
        </dl>
      )}
      {s === 'about' && (
        <div className="max-w-3xl space-y-2 text-[13px] text-muted">
          <p>Supported: current Chrome, Edge and Firefox on desktop; Chrome and Safari on mobile for photo upload. Live camera needs a secure context (https or localhost).</p>
          <p>Privacy: programs, photos, datasets and runs are stored only in this browser (IndexedDB). Codes are decoded locally with a WebAssembly reader bundled with the app. PaperOS sends nothing to any server and has no analytics.</p>
          <p>Paper Assistant (natural-language program generation) is not enabled in this build: doing it safely would require a server to hold an API key, and the core product does not depend on it.</p>
        </div>
      )}
    </>
  );
}
