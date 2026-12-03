# Testing and benchmarks

All numbers below were produced by commands in this repository on the development machine
(Windows 11, Intel Core i7-1165G7, Node 22.17, Chromium from Playwright 1.65). Nothing here
is estimated. **Optical numbers come from synthetic images**, not from photographs of
printed paper; see the last section for what still needs a human.

## Commands (PowerShell or any shell)

| Purpose | Command |
|---|---|
| Install | `npm install --legacy-peer-deps` |
| Type check | `npm run typecheck` |
| Lint | `npm run lint` |
| Unit + integration + property + optical | `npm test` |
| Instruction consistency | `npm run check:registry` |
| Design consistency | `npm run hook:design` |
| Synthetic optical benchmark (≈30–45 s) | `npm run bench:optical` |
| Production build | `npm run build` |
| End-to-end (builds must exist) | `npx playwright install chromium` then `npm run test:e2e` |
| Accessibility (axe) + layout + Source click | `npx playwright test tests/e2e/quality.spec.ts` |
| Everything except e2e | `npm run verify` |

## Suites

| Suite | Files | What it proves |
|---|---|---|
| Unit | `tests/unit/*` | Expression grammar and safety (prototype access, unknown functions, positions, nesting limit); compiler structure/scope/type/argument rules; runtime control flow, modules, limits (steps, loops, recursion), cancellation, breakpoints, storage, CSV injection guard; data instructions; structural edits. |
| Integration | `tests/integration/templates.test.ts` | Every template compiles; Expense, Quote, Data cleaner, Inventory and Survey results equal an independent JavaScript calculation over the same sample data. |
| Property (fast-check) | `tests/property/roundtrip.test.ts` | P1 normalization idempotent (300 runs) · P2 source text round-trip (300) · P3 card payload round-trip (400) · P3b any single-character corruption rejected (400) · P4 compiler never throws (400) · P5 runs end completed/failed with a mapped error (300) · P6 packages round-trip, tampering rejected · P7/P8 diff invariants · arithmetic matches JS · parser only throws positioned errors (1000). |
| Optical (synthetic) | `tests/optical/gate.test.ts`, `failure-modes.test.ts`, `forms.test.ts` | Photo → program → run; ambiguous rows flagged; duplicate ids blocked then resolved; tampered payload rejected; upside-down card flagged; hidden card triggers the missing-card warning; empty photo; 2-page package reconstructed with checksum; missing page; OMR survey read and fed to the program; double/partial marks flagged; unknown form read from its embedded schema; missing corner rejected. |
| E2E (Playwright, production build, 1366×768) | `tests/e2e/journeys.spec.ts` | 11 journeys listed below. Also run against the dev server (React StrictMode) with no page errors. |

Latest results (2026-12-03, after the pre-submission fixes):
`npm run verify` → **exit 0 on Windows** (registry 52/52, tsc clean, eslint clean,
87 vitest tests passed, 1 benchmark skipped by default, build OK, 112 precache entries).
`npm run typecheck` → 0 · `npm run lint` → 0 · `npm run hook:design` → 0 ·
`npm run bench:optical` → 0 · `npx playwright test` → **exit 0: 18 passed, 2 skipped** (the
on-demand screenshot capture, and the mobile-drawer test at tablet width, where there is no
drawer) · `npm audit --omit=dev` → 0 vulnerabilities.

E2E quality checks (`tests/e2e/quality.spec.ts`, production build):
- Source view: types PaperCode, clicks **Apply changes** with a real pointer click
  (Playwright fails if any element intercepts it), checks the result, then checks that
  Ctrl+Enter applies without opening the Run dialog.
- At 390×844 and 820×1180: `scrollWidth ≤ innerWidth` and no button/link/heading past the
  right edge on `/`, `#/app`, programs, scan, studio, forms, runs, library; the Overview
  heading sits below the mobile header (or beside the sidebar); scan sample list and review
  panel do not overlap; the mobile drawer opens, navigates and closes.
- axe-core (`@axe-core/playwright`, WCAG 2.0/2.1/2.2 A+AA tags) on landing, overview, scan,
  debugger, forms and studio in **both themes**: 0 serious or critical violations. (The React
  Flow minimap is excluded.) Moderate and minor findings were not reviewed.

E2E journeys: landing live demo output · template run recorded in history · scan sample →
save → studio → run · physical debugging with suggested fix and stepping · digital edit →
print cards and package · program sheet checksum verified · rescanned rearranged deck →
compare (2 moved, 1 changed) → update → history · PaperApp quote (10 h rush + support =
1168.20) · PaperForms sample read + verify + save · Data Lab GROUP_BY on real data ·
persistence across reload.

## Synthetic optical benchmark

`npm run bench:optical` renders 50 table layouts from the six templates (9–12 cards each,
1920×1440 px, 90×55 mm cards with 40 mm ECC-M codes), five conditions × 10 layouts: clean,
strong perspective (8–14%), a hard shadow over ~45% of the scene, dim/uneven light
(45–80%), and heavy noise + 3×3 blur. Every layout also has ±15° scene rotation, ±5° card
rotation and ±4 mm placement jitter. Raw output: `docs/benchmarks/optical-synthetic.json`.

| Decoder version | Card observations | Identified | Layouts in exact order | Wrong but flagged | **Silent wrong** | Detection median / p95 |
|---|---|---|---|---|---|---|
| v1 (raw + normalized) | 476 | 98.7% | 45/50 | 0 | **5** | 206 / 289 ms |
| v1 + tiled pass + deck-size warning | 476 | 98.9% | 46/50 | 4 | 0 | 372 / 512 ms |
| v2 (same decoder, ≥500 observations) | 512 | 96.3% | 41/50 | 9 | 0 | 385 / 538 ms |
| v3 (tiles replaced by 2× upscale pass) | 512 | 100% | 50/50 | 0 | 0 | 941 / 1275 ms |
| v4 (skip passes when complete), run A | 512 | 99.8% | 49/50 | 1 | 0 | 150 / 3359 ms |
| v4, run B | 512 | 100% | 50/50 | 0 | 0 | 176 / 3729 ms |
| v4, later run (found uncommitted in the working copy; not run by the agent) | 512 | 100% | 50/50 | 0 | 0 | 55 / 955 ms, max 7900 ms |
| **v5** (fast grey 2× upscale, `tryRotate` off, enlargement capped at 3840 px), run 1 | 512 | 99.8% | 49/50 | 1 | 0 | 46 / 648 ms, max 773 ms |
| v5, run 2 | 512 | 100% | 50/50 | 0 | 0 | 37 / 426 ms, max 573 ms |
| v5, run 3 | 512 | 100% | 50/50 | 0 | 0 | 40 / 484 ms, max 665 ms |
| v5, run 4 (current `docs/benchmarks/optical-synthetic.json`) | 512 | 99.8% | 49/50 | 1 | 0 | 31 / 474 ms, max 700 ms |

Reading the table honestly:
- The target "zero silent incorrect compilations" holds from the deck-size change onward:
  every missed card produced `CARDS_MISSING_FROM_DECK`, including the single misses in v5
  runs 1 and 4.
- **Where the tail latency came from (v5 investigation, 2026-12-03):** timing each stage on
  the 20 noise+blur and shadow layouts showed each zxing call is fast (≈ 50 ms raw, ≈ 160 ms
  on the 2× image), but the JavaScript `upscale2` took **526 ms per image** (per-channel
  floating-point bilinear on 3840×2880 RGBA), and `tryRotate` (only useful for 1-D barcodes)
  raised the raw pass from 55 to 86 ms per image. v5 computes the 2× image from a grey plane with integer averages
  (134 ms) and turns `tryRotate` off (codes found on the probe set: 191 → 191 raw, 210 → 210
  with upscale). Enlargement is now capped at a 3840 px long edge, so large phone photos also
  get the retry instead of skipping it.
- Result: **p95 426–648 ms and max 573–773 ms across four v5 runs** (v4: p95 955–3729 ms,
  max 4086–7900 ms). The 2 s p95 target is met on this corpus and machine.
- Why accuracy varies slightly between runs of identical code: the templates are
  instantiated with fresh random card ids each run, so every QR pattern is different even
  though the scene layout, lighting and noise are seeded. Across the four v5 runs, 2,045 of
  2,048 card observations were identified (99.85%); every miss was in the noise+blur
  condition and was flagged.
- In the browser, the sample deck photo (1800×1350) decoded in 4.2 s before v4 (three
  passes on a busy laptop); after v4 a complete deck needs one pass.

## Not yet measured by the agent (needs a person with paper and a camera)

The pre-submission audit reports that real desk-card photos scanned correctly. Those photos
and counts were not shared with the agent, so no real-paper numbers are recorded here yet.
Add them using the template in `docs/PHYSICAL_TEST_GUIDE.md`.

- Recognition of **printed** cards photographed by a **real** webcam and phone (counts).
- OMR on real filled forms (pen pressure, paper texture).
- Offline behaviour after installing the PWA in a real browser.
- Screen-reader walkthrough (axe checks are automated rules, not a substitute).
- Trials with people other than the developer.

Steps and a results template: `docs/PHYSICAL_TEST_GUIDE.md`.
