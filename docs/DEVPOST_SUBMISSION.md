# Devpost submission draft

**Project name:** PaperOS
**Category:** Resurrection
**Tagline / elevator pitch:** Write on paper. Run in software. PaperOS brings back
punched-card programming: arrange printed cards, photograph them, and get a typed program you
can run, debug against the photo, edit, version and print back to paper.

**Links:** Repository: `https://github.com/codebreaker3008/PaperOS` (make public) · Live app:
https://paperos-six.vercel.app/ (redeploy the latest commit before submitting) · Video: `<add after uploading>`

## Inspiration
Punched cards made programs physical: you could reorder them, hand them over, file them.
Screens made that disappear. We wanted the tangible part back — without the card punch, the
mainframe, or losing anything modern tools give us.

## What it does
- **Optical compiler:** a webcam or phone photo of a table of cards becomes a program.
  Codes are checked (CRC-32), ordered row by row, and every uncertainty — a card between
  rows, a duplicate, a card turned the wrong way, a card missing from a printed deck — is
  shown instead of guessed. Nothing runs until you press Run.
- **PaperCode:** 52 instructions (data, logic, loops, modules, forms, apps), typed
  compilation with plain-language errors and suggested fixes.
- **Physical debugging:** errors are outlined on the original photo; breakpoints, stepping,
  variables, loop and call-stack views, and a recorded trace.
- **Real data:** CSV/JSON import, grouping, validation, deduplication, charts, exports.
- **Paper ↔ software:** edit as a flow, a list or source text; print cards or a sealed
  multi-page package; rescanning shows exactly which cards moved or changed.
- **PaperForms** (bubble forms read optically, verified by a person) and **PaperApps**
  (a program with a FORM card becomes an app).
- Local-first: no account, no server, no API key; works offline after the first visit.

## How we built it
React 19 + TypeScript + Vite, Tailwind, Zustand, Dexie (IndexedDB), React Flow, Recharts,
zxing-wasm (QR detection in a Web Worker), qrcode, Papa Parse, zod. The compiler and a
step-machine interpreter are written from scratch; programs run in a Web Worker with
step, loop, recursion and size limits. A synthetic camera renders cards from the print
geometry with perspective, shadows, noise and blur, so optical behaviour is tested in CI.

## How we used Kiro
- **Specs** (`.kiro/specs/`): six specs (language/compiler, optical compiler, runtime and
  debugger, sync/history/packages, forms/apps/data, frontend) with EARS-style requirements,
  design decisions and task lists that record what was verified and what was not.
- **Steering** (`.kiro/steering/`): product rules ("no fake functionality", one canonical
  program), architecture layering, language safety rules (auto-included for `src/core/**`),
  optical conventions (auto-included for `src/core/optical/**`), design system, testing.
- **Hooks** (`.kiro/hooks/`): Instruction Consistency (regenerates the reference and checks
  every instruction has a runtime handler, a parsable example, a printable round-tripping
  card and a test), Round-Trip Integrity, Runtime Safety, Design Consistency, an agent
  review prompt for registry changes, and a Stop-time quality gate (tsc + eslint).
- What it caught (from `docs/KIRO_DEVELOPMENT_LOG.md`): five untested instructions, which
  led to a test that exposed a sorting bug; a benchmark where five layouts silently lost a
  card (fixed with deck-size codes, now zero silent errors); an unreadable form-schema code;
  a debugger crash found by end-to-end tests.

## Challenges
- Making "no silent errors" true for optics: a missed card produces a valid but different
  program. Cards now carry the printed deck size, and the scanner warns.
- Blurry, noisy photos: measured that 2× upscaling recovered codes where contrast
  normalization made things worse; then skipped extra passes whenever the codes prove the
  deck is complete. Profiling the slow tail showed the time was in our own JavaScript
  upscaler, not the QR reader; rewriting it brought p95 detection from up to 3.7 s to under
  0.7 s in the synthetic benchmark.
- Keeping a visual editor printable: the canvas renders a structured list instead of a
  free graph.

## Accomplishments
- 2,045 of 2,048 synthetic card observations identified across the four latest benchmark runs
  (each run: 50 layouts, 512 observations), every miss flagged — zero silent errors. Detection
  p95 under 0.7 s. See `docs/TESTING_AND_BENCHMARKS.md`.
- 87 unit/integration/property/optical tests and 18 end-to-end checks passing, including
  axe-core accessibility (0 serious/critical in both themes) and mobile no-overflow at 390 px.

## What we learned
Honest uncertainty is a feature: the review step and the "cards missing" warning matter
more than raw recognition rates.

## What's next
Real-paper measurements across webcams and phones; a punched-hole encoding for small
"constant" cards; signed packages; collaborative decks; optional AI that drafts programs
using the registry as a contract (with a server so keys stay private).

## Built with
typescript, react, vite, tailwindcss, zustand, dexie, indexeddb, react-flow, recharts,
zxing-wasm, webassembly, qrcode, papaparse, zod, web-workers, pwa, vitest, fast-check,
playwright, kiro

## Try it (judges)
Open the live app → **Getting started**. Everything works without a printer or camera:
the Scan page has generated sample images (labelled as synthetic). With a printer, print
the starter deck from Print Studio and scan it with any webcam or phone photo.
