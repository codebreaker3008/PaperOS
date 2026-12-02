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
| Synthetic optical benchmark (≈3 min) | `npm run bench:optical` |
| Production build | `npm run build` |
| End-to-end (builds must exist) | `npx playwright install chromium` then `npm run test:e2e` |
| Everything except e2e | `npm run verify` |

## Suites

| Suite | Files | What it proves |
|---|---|---|
| Unit | `tests/unit/*` | Expression grammar and safety (prototype access, unknown functions, positions, nesting limit); compiler structure/scope/type/argument rules; runtime control flow, modules, limits (steps, loops, recursion), cancellation, breakpoints, storage, CSV injection guard; data instructions; structural edits. |
| Integration | `tests/integration/templates.test.ts` | Every template compiles; Expense, Quote, Data cleaner, Inventory and Survey results equal an independent JavaScript calculation over the same sample data. |
| Property (fast-check) | `tests/property/roundtrip.test.ts` | P1 normalization idempotent (300 runs) · P2 source text round-trip (300) · P3 card payload round-trip (400) · P3b any single-character corruption rejected (400) · P4 compiler never throws (400) · P5 runs end completed/failed with a mapped error (300) · P6 packages round-trip, tampering rejected · P7/P8 diff invariants · arithmetic matches JS · parser only throws positioned errors (1000). |
| Optical (synthetic) | `tests/optical/gate.test.ts`, `failure-modes.test.ts`, `forms.test.ts` | Photo → program → run; ambiguous rows flagged; duplicate ids blocked then resolved; tampered payload rejected; upside-down card flagged; hidden card triggers the missing-card warning; empty photo; 2-page package reconstructed with checksum; missing page; OMR survey read and fed to the program; double/partial marks flagged; unknown form read from its embedded schema; missing corner rejected. |
| E2E (Playwright, production build, 1366×768) | `tests/e2e/journeys.spec.ts` | 11 journeys listed below. Also run against the dev server (React StrictMode) with no page errors. |

Latest results: `npm test` → **87 passed, 1 skipped** (the skipped one is the benchmark,
which only runs via `npm run bench:optical`). `npm run test:e2e` → **11 passed**.
`npm run check:registry` → passes for 52 instructions. `tsc -b` and `eslint .` → clean.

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
| v4, run B (current JSON) | 512 | 100% | 50/50 | 0 | 0 | 176 / 3729 ms |

Reading the table honestly:
- The target "zero silent incorrect compilations" holds from the deck-size change onward:
  every missed card produced `CARDS_MISSING_FROM_DECK`.
- v4 made typical images ~5× faster (median 941 → ~170 ms) because a complete deck skips
  the extra passes. Its p95 is worse than v3's: the noise+blur images still need the upscale
  pass, and those runs measured 2.7–3.6 s each versus ~1.2 s in the v3 run on the same code
  path, which points to machine load during the v4 runs. **The 2 s p95 target is not met
  for heavily blurred images** in the latest measurements.
- Run A missed one card (flagged) that run B found. The images are deterministic, so this
  variance is unexplained; it is reported rather than averaged away.
- In the browser, the sample deck photo (1800×1350) decoded in 4.2 s before v4 (three
  passes on a busy laptop); after v4 it needs one pass.

## Not yet measured (needs a person with paper and a camera)

- Recognition of **printed** cards photographed by a **real** webcam and phone.
- OMR on real filled forms (pen pressure, paper texture).
- Offline behaviour after installing the PWA in a real browser.
- Screen-reader walkthrough.

Steps and a results template: `docs/PHYSICAL_TEST_GUIDE.md`.
