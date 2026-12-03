# Kiro development log

This log records what actually happened while building PaperOS with Kiro (Kiro CLI agent,
spec + steering + hooks). Entries are written during development, not reconstructed.
It does not include invented conversations or results.

## Session 1 — 2026-12-02

### Setup and rule verification
- Workspace inspected: git repo with one commit (`README.md`), clean working tree, remote
  `origin` → `github.com/codebreaker3008/PaperOS`. Nothing needed clearing.
- Devpost pages (`kiroween.devpost.com/*`) returned HTTP 403 to the agent's fetch tool.
  Rules were gathered from search-result excerpts of the official pages plus a third-party
  summary; see `docs/HACKATHON_COMPLIANCE.md` for what is verified and what the user must
  confirm on the live rules page.
- Found the official submission window: 2026-10-30 09:00 PT → 2026-12-04 14:00 PT.

### Toolchain decisions
- `npm install` of several dev dependencies at once failed with npm's
  `Cannot read properties of null (reading 'edgesOut')`. Installing in smaller groups with
  `--legacy-peer-deps` worked.
- `vite-node` pulled in Vite 8 next to Vite 7; replaced with `tsx` to keep one Vite.
- Probe: confirmed `zxing-wasm/reader` decodes **three QR codes from one raw RGBA buffer in
  Node** with per-code corner positions. This made headless optical tests possible, so the
  multi-card detector is the same library in tests and in the browser.

### Steering created before code
`.kiro/steering/`: `product.md` (no fake functionality, one canonical program),
`architecture.md` (layering, registry as single source of truth),
`language-and-safety.md` (fileMatch `src/core/**`), `optical-conventions.md`
(fileMatch `src/core/optical/**`), `frontend-design.md`, `testing-and-docs.md`.
The fileMatch steering was injected automatically when the agent edited matching files.

### Spec: PaperCode language
`.kiro/specs/papercode-language/{requirements,design,tasks}.md` written before the compiler.
Key design decision recorded there: flat instruction list with explicit block delimiters
rather than a free-form graph, so every digital program is printable.

### First test run of the core — real failures and fixes
First `npx vitest --run`: 40 passed, 7 failed. Causes found and fixed:
1. **Quote template card too long.** Compiler rejected a 200-character CALCULATE with
   `ARG_TOO_LONG` (limit 120, chosen to keep QR payloads small). Shortened the expression;
   the limit stays.
2. **`coalesce(x, "")` returned `null`.** Spec said "first non-empty"; with every argument
   empty it returned null, which then crashed `trim()`. Changed to return the last argument.
3. **FILTER on a plain list failed.** The runtime insisted on record rows. FILTER/COUNT now
   bind `row` to any item; column operations still require records.
4. **Unknown card settings were silently dropped.** Normalization removed unknown args
   before validation, so `UNKNOWN_ARG` never fired. The compiler now checks raw input first.
   This matters for scanned cards from incompatible versions.
5. **`from` type check never ran.** A `continue` for unparsed params skipped variable
   references. Reordered the checks.
6. **Survey test was wrong, not the program.** Variables declared inside an ELSE block are
   block-local by design; the test now checks outputs instead.
Result after fixes: 47/47 passing.

### Optical gates on synthetic images
- Wrote a synthetic camera (`tests/optical/synth.ts`): renders cards from the print
  geometry, then applies a homography (rotation, perspective), lighting gradient, shadows,
  noise and blur. These are generated images; the docs label them that way.
- Gate 1–3 test passed first time: 10-card deck → zxing → reading order → compile → run.
- **Ambiguous-row test failed**: a card lifted half a row became its own "row", so no
  ambiguity was reported. Added a minimum row pitch rule (1.2 × code size; real rows can't
  be closer because cards are taller than their codes). Test then passed.
- **Benchmark v1** (476 observations): 98.7% identified, but **5 layouts silently lost a
  card** — the program compiled with a card missing and nothing warned. Fix: printed cards
  now carry the deck size (`n`), and the scanner warns `CARDS_MISSING_FROM_DECK`.
  After the fix: 0 silent errors, all 4 remaining misses flagged.
- **Benchmark v2** (512 observations, new random layouts): identification fell to 96.3%;
  every miss was in the noise+blur condition. Experiment on the worst image: raw 10/12,
  contrast-normalized 5/12 (normalization amplified noise), 3×3 blur 10/12, **2× bilinear
  upscale 12/12**. Replaced a tiled pass with an upscale pass.
- **Benchmark v3**: 512/512 identified, 50/50 layouts reconstructed, 0 silent errors,
  detection p95 1275 ms (Node 22, i7-1165G7). Raw JSON: `docs/benchmarks/optical-synthetic.json`.
  Real camera/paper results are still pending a human capture session.

### Forms, samples and the frontend
- PaperForms OMR tests (synthetic) passed first run, including double-mark and
  partial-mark detection.
- **Sample generation found a real defect**: the embedded form-schema QR (22 mm, 590-byte
  JSON, 93×93 modules) did not decode. Switched to a compact array encoding with ECC L and a
  40 mm code at the bottom of the page, emitted only when modules are ≥ 0.5 mm.
- Every sample image is re-decoded by `scripts/generate-samples.ts` with the production
  decoder: deck 10/10 valid, rearranged 10/10, bug deck 10/10 with the expected
  `UNDEFINED_VARIABLE`, expense sheet 17/17 checksum verified, survey form read.
- Property tests appeared to hang: the cause was `fc.stringMatching` generators being slow
  (12 s for 400 single instructions), not the code under test. Replaced with constant pools;
  the suite runs in ~1.2 s.
- Build failed: `react-is` (a recharts peer) was not installed because of
  `--legacy-peer-deps`. Installed explicitly.
- E2E (Playwright, production build, 1366×768): first run 6/11. Real app bugs found:
  1. **Debugger crashed to a blank page after stepping.** `useEffect(() => el?.scrollIntoView())`
     returned a value React treated as a cleanup. Fixed the three expression-bodied effects and
     added a route-level error boundary so one failing screen can no longer blank the app.
  2. The first "Step" only created the machine without executing anything; it now executes
     the first instruction. Rapid double-clicks could create two machines; guarded.
  Test-only fixes: ambiguous text selectors, and the swap test expected "1 moved" while the
  LCS diff correctly reports 2 moves for a swap.
  Final: 11/11 passing on the production build and on the dev server (StrictMode).
- React Flow warned that hiding its attribution is for Pro subscribers; attribution restored.

### Visual review (Playwright screenshots, 1366×768 / 1440 / 1920 / tablet / mobile, both themes)
Issues found by looking at rendered screens, then fixed:
- Card parameter text ran past the card edge (`ceil(people * slic…` clipped). Card text now
  wraps within the 38 mm column, at most 2 lines per setting, with an explicit "full settings
  are in the code" marker when truncated.
- Decorative punch outlines looked like "0 00 0000" text; now subtle filled marks.
- The toolbar "✓ Valid" badge wrapped onto two lines → badges are `whitespace-nowrap`.
- `w-40` on selects lost to the base `w-full` (Tailwind class-order conflict) → width-aware
  Input/Select/TextArea.
- Version history defaulted to comparing a revision identical to the current version →
  now defaults to the newest revision that differs.
- Light-theme logo lost its punch holes (used `--bg`) → uses the parchment ink token.
- All scans were named "Scanned program" → named after the photo.
- Photo decoding took ~4 s in the browser. Codes now tell the decoder when nothing is
  missing (deck size on cards, count on single-page package manifests); extra passes are
  skipped then. Synthetic benchmark median detection: ~180 ms (was ~940 ms). p95 stays
  ~3.4–3.7 s, dominated by noise+blur images that need the 2× upscale pass.
- Agent mistake: a PowerShell `Get-Content | Set-Content` edit re-encoded two test files and
  corrupted UTF-8 punctuation. Detected by grep, reversed byte-exactly with a one-off
  CP-1252→UTF-8 script, and the edit redone with the editor tool.

### Kiro hooks and consistency tooling
- Wrote `scripts/check-registry.ts`. **First run failed for 5 instructions** (READ_JSON,
  GET_FIELD, MIN, MAX, LIMIT): no test referenced them. Added `tests/unit/dataops.test.ts`.
- That new test **found a runtime bug**: SORT desc put empty cells first (the comparator
  negated the "empties last" rule). Fixed so empties are last in both orders.
- Created hooks with Kiro's hook tool (`.kiro/hooks/*.json`): Instruction Consistency,
  Instruction Change Review (agent prompt), Round-Trip Integrity, Runtime Safety, Design
  Consistency, Quality Gate (Stop).
- The generated hook commands used `&&`, which Windows PowerShell 5.1 does not support.
  Moved them behind npm scripts / a Node wrapper (`scripts/quality-gate.mjs`).
- Verified the quality gate by adding a deliberate type error: it exited 1 with the TS2322
  message. (A first attempt wrongly "passed" because the probe file creation, the gate and
  the deletion were issued in parallel; repeated sequentially.)
- Hooks created in this session become active at the next Kiro session start, so their
  automatic firing has not been observed yet; each hook command was run manually above.

### Final checks
- Contrast computed with a WCAG luminance script: the `--faint` token failed AA (4.38 dark,
  4.32 light, 3.76 on the light background). Adjusted to 5.54 / 5.53 (≥ 4.78 on every surface).
- Final screenshot review found the Quote generator's REPORT title showing a literal
  `{client}` (titles are plain text, only bodies are templates). Fixed the template.
- Final commands (all executed): `npm run verify` → registry 52/52, tsc clean, eslint
  clean, 87 vitest tests passed (benchmark skipped by default), build OK.
  `npm run test:e2e` → 11/11. `npm audit --omit=dev` → 0 vulnerabilities.
- Not done in this session: real printed-paper and camera tests, screen-reader pass,
  deployment, video, Devpost submission, pushing to the public repository.

## Session 2 — 2026-12-03: pre-submission fixes from an external audit

Starting point: `HEAD 10be45a`. The working copy held an uncommitted benchmark JSON from a
run not made by the agent (median 55 ms, p95 955 ms, max 7900 ms); it was superseded by the
runs below, and its numbers are kept in the benchmark table for completeness.

1. **Source view toolbar overlap and Ctrl+Enter collision.** The floating panel toggles sat
   on top of the Source editor's Apply button. Moved them into the Studio toolbar for every
   view; only "Fit to view" still floats, and only over the flow canvas. Source Ctrl+Enter
   now stops propagation, and the global handler ignores already-handled keys. New e2e test
   clicks Apply with a real pointer and checks Ctrl+Enter opens no dialog.
2. **Mobile shell.** Below 768 px the sidebar is replaced by a top bar plus navigation
   drawer. New e2e checks at 390×844 and 820×1180. They found more than the audit listed:
   - landing hero overflowed to 428 px (grid column sized to content; fixed with
     `minmax(0,1fr)`);
   - My programs overflowed to 401 px, and after that fix the row actions were clipped at
     the right edge, which `scrollWidth` alone did not detect. The test now also fails on any
     button/link/heading past the right edge; actions moved under the title on phones;
   - Scan & Compile and the Debugger stacked panels overlapped on phones (height-constrained
     flex children); the test checks the sample list ends above the review panel.
3. **Navigation.** Sidebar now leads with "Paper loop" (Overview, 1 Print Studio, 2 Scan &
   Compile, 3 Debugger, 4 Workflow Studio, PaperForms); "More tools" and "Help & resources"
   are collapsible (open automatically when they contain the current page). No route
   removed. Overview and the landing page show the same four-step loop.
4. **Windows `npm run verify` failure.** Reproduced by converting
   `docs/INSTRUCTION_REFERENCE.md` to CRLF; the registry check now compares after LF
   normalization, and `.gitattributes` pins LF for text files. `npm run verify` exits 0.
5. **Optical tail latency.** Stage timing showed the zxing calls were fast and the time was
   in our own `upscale2` (526 ms/image). Rewrote it on a grey plane (134 ms), disabled
   `tryRotate` (QR is rotation-invariant; same codes found, raw pass 86 → 55 ms), capped
   enlargement at 3840 px. Four benchmark runs: p95 426–648 ms, max 573–773 ms;
   2,045/2,048 observations identified, every miss flagged. While investigating a one-card
   miss, found that the earlier doc claim "images are deterministic, variance unexplained"
   was wrong: card ids are random per run, so QR patterns differ; corrected in the docs.
6. **Accessibility.** Added `@axe-core/playwright`. First run: `nested-interactive` on the
   debugger card list (buttons inside `role=option`). After restructuring:
   `label-content-name-mismatch` (aria-label differed from visible text). Fixed by using the
   visible text plus screen-reader-only prefixes. Now 0 serious/critical on six screens in both themes.
7. **Deployment.** https://paperos-six.vercel.app/ returns 200 but served the pre-fix bundle.
   Docs point to it and say it must be redeployed. The GitHub workflow is now CI-only (it
   used to deploy to Pages, which would fail on every push when Vercel is the host).
8. Agent tooling note: the image viewer returned cached images for re-captured screenshots
   at the same path, which briefly made new screens look unchanged; fresh file names were
   used for review.

Final commands (all executed on Windows, 2026-12-03): `npm run verify` → 0 (87 passed,
1 skipped, 52/52 registry, build 112 precache entries) · `npm run typecheck` → 0 ·
`npm run lint` → 0 · `npm run bench:optical` → 0 · `npx playwright test` → 0 (18 passed,
2 skipped by design) · `npm audit --omit=dev` → 0 vulnerabilities.
Kiro hooks: their commands were run manually; automatic firing on save inside the Kiro IDE
was not observed by the agent (this session ran in Kiro CLI).
