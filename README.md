# PaperOS — Write on paper. Run in software.

PaperOS revives punched-card programming. Arrange printed cards on a table, photograph them,
and PaperOS compiles them into a typed program you can run, debug against the photo, edit on
screen, version, and print back to paper — as a deck you can rearrange or a sealed package
someone else can scan to get the identical program.

*Kiroween 2026 · Resurrection category · MIT licensed · built with Kiro*

**Try it live:** https://paperos-six.vercel.app/ — no account, no install. Start with
**Getting started**, or follow the paper loop in the sidebar: Print → Scan → Debug → Run.

![Scan & Compile: a photo of ten printed cards with each card numbered in reading order and the reconstructed program on the right](docs/screenshots/scan-1366-dark.png)

PaperOS is a physical-digital programming environment that runs in the browser. It is not
an operating system.

## Why "Resurrection"
From Hollerith's 1890 census tabulators to the 80-column cards of 1928 onward, programs and
data were stacks of paper you could hold, reorder and hand over. PaperOS brings that back
and adds what cards never had: compilation from a photo, errors that point at the card,
version history, a modern runtime and printing back to paper.

## What you can do
| Module | What it does |
|---|---|
| **PaperCode** | 52 typed instructions: data (filter, sort, group, aggregate, validate, deduplicate, transform), logic (IF/ELSE, REPEAT, FOR_EACH), modules (MODULE/CALL), inputs, outputs (table, chart, report), actions (notify, save/load, export), app cards. |
| **Optical compiler** | Webcam or photo → codes checked → row reading order → program. Flags ambiguous order, duplicates, rotated cards, missing deck cards, damaged codes. Never runs automatically. |
| **Workflow Studio** | Flow, list and source views of one program; palette, inspector with printed-card preview, undo/redo, command palette, autosave, save points. |
| **PaperRuntime** | Step-machine interpreter in a Web Worker with step, loop, recursion and size limits; structured errors mapped to cards. |
| **PaperDebugger** | Errors outlined on the original photo; breakpoints, step, step over, variables, loops, call stack, trace. Suggested fixes. |
| **Card Studio / Print Studio** | Design cards and decks; print cards (cut marks), sealed program packages, calibration pages; SVG, PNG (300 dpi), PDF via print. |
| **PaperData (Data Lab)** | CSV/JSON import, type inference with overrides, pipeline builder where every step is a card. |
| **PaperForms** | Printable bubble forms; optical mark recognition aligned by corner codes; human verification; submissions feed `READ_FORM`. |
| **PaperApps** | Programs with a FORM card render as apps with fields, a run button and downloads. |
| **PaperSync / PaperHistory** | Rescan a deck and compare by stable card id (added, removed, moved, changed); versions, restore with save points. |
| **Portable packages** | `.paperos` files and printed packages with manifests and checksums. |
| **PaperLibrary** | Six runnable templates: Pizza planner (starter deck), Expense processor, Survey processor, Quote generator, Data cleaner, Inventory reorder. |
| **PaperMonitor (Run history)** | Recorded runs with inputs, outputs, timings, exact version used and a replayable trace. |
| **Paper Assistant** | Not built — see Known limitations. |

## Quick start (Windows PowerShell; same on macOS/Linux)
```powershell
git clone https://github.com/codebreaker3008/PaperOS.git
cd PaperOS
npm install --legacy-peer-deps
npm run build
npx vite preview --port 4173
```
Open http://localhost:4173 → **Getting started**. For development: `npm run dev`.

No printer or camera? The Scan page includes generated sample images (labelled
*synthetic*): a starter deck, the same deck rearranged, a deck with a mistake, a program
sheet, and a filled form.

With a printer: Print Studio → **Calibrate** (check 100 mm), then print the starter deck,
cut, lay the cards in rows and scan. See [docs/PHYSICAL_TEST_GUIDE.md](docs/PHYSICAL_TEST_GUIDE.md).

**Browsers:** current Chrome, Edge, Firefox; Safari/Chrome on phones for photo upload. Live
camera needs https or localhost.

## How it works
```
cards ──photo──▶ zxing-wasm (worker) ──▶ CRC + registry check ──▶ reading order
   ▲                                                            │
   │ print (cards / package)                                    ▼
Workflow Studio ◀── one canonical Program { instructions[] } ◀── compiler (types, scopes)
                                    │
                                    ▼
                          PaperRuntime (worker) ──▶ outputs, trace, run history
```
Details: [ARCHITECTURE](docs/ARCHITECTURE.md) · [Language](docs/PAPERCODE_LANGUAGE.md) ·
[Instruction reference](docs/INSTRUCTION_REFERENCE.md) · [Card/sheet formats, layout,
optical compiler, source maps](docs/PHYSICAL_FORMAT_AND_LAYOUT.md) ·
[Runtime & security](docs/RUNTIME_AND_SECURITY.md) · [Packages](docs/PORTABLE_PACKAGES.md) ·
[User guide](docs/USER_GUIDE.md) · [Accessibility](docs/ACCESSIBILITY.md) ·
[Deployment](docs/DEPLOYMENT.md) · [Prior art](docs/PRIOR_ART_AND_DIFFERENTIATION.md)

## Testing
```powershell
npm run verify          # registry check, tsc, eslint, all vitest suites, build
npm run test:e2e        # Playwright journeys (after build; first: npx playwright install chromium)
npm run bench:optical   # synthetic optical benchmark (~3 min)
```
Latest: `npm run verify` exits 0 (also on Windows), 87 vitest tests passing (1 benchmark
skipped by default), 18 Playwright checks passing (11 journeys plus Source-editor clicking,
390 px / 820 px no-overflow and axe-core accessibility), 52/52 instructions pass the
consistency check. Synthetic optical benchmark, four latest runs: 2,045/2,048 card
observations identified, every miss flagged (0 silent errors), detection p95 426–648 ms.
**These optical numbers are from generated images; real-camera counts are not recorded in
this repository yet.** Full details: [docs/TESTING_AND_BENCHMARKS.md](docs/TESTING_AND_BENCHMARKS.md).

## Security and privacy
Programs are data, never code: a constrained expression grammar, whitelisted functions,
execution limits, a worker you can cancel, schema-validated imports, CRC-checked cards and
checksum-verified packages, CSV formula-injection protection, and a strict production CSP.
Everything stays in your browser (IndexedDB). No analytics, no network calls to third
parties. Checksums detect damage; they do not prove who made a card.

## Offline
After the first visit the service worker serves the app, the WebAssembly decoder, fonts and
templates offline. Sample photos are cached the first time they are opened.

## Kiro usage
- `.kiro/specs/` — six specs with requirements, design and tasks (with verification status).
- `.kiro/steering/` — product, architecture, language safety, optical conventions, design
  system, testing/docs rules (some auto-included by file pattern).
- `.kiro/hooks/` — Instruction Consistency, Instruction Change Review (agent), Round-Trip
  Integrity, Runtime Safety, Design Consistency, Quality Gate (Stop).
- [docs/KIRO_DEVELOPMENT_LOG.md](docs/KIRO_DEVELOPMENT_LOG.md) — what happened, including the
  failures the checks caught.

## Known limitations
- Optical accuracy is measured on synthetic images only so far.
- About 9–12 cards per 1080p capture; use program sheets for longer programs.
- Loose cards follow a row convention; there is no free 2-D layout.
- Forms: checkboxes, choices, numbers and dates are read optically; text is typed by a person.
- Paper Assistant (AI) is not included: it would need a server to keep an API key private,
  and every feature works without it.
- On phones, programs can be scanned, inspected and run; full editing needs a larger screen.
- No screen-reader walkthrough has been done yet.

## License
MIT — see [LICENSE](LICENSE). Fonts: Inter, Space Grotesk, IBM Plex Mono (SIL OFL) via
@fontsource. Sample data and images are generated by this repository and are fictional.
