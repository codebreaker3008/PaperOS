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
