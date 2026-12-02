# Runtime and security model

## Threat model
Scanned cards, imported `.paperos` files, backups, CSV/JSON files and form photos are
untrusted. PaperOS must never execute code from them, leak data, or hang.

## Controls
| Risk | Control | Where |
|---|---|---|
| Code execution from programs | No `eval`/`new Function`; constrained expression grammar; only whitelisted pure functions; ESLint `no-eval`, `no-implied-eval`, `no-new-func` | `core/language/expr.ts`, `functions.ts`, `eslint.config.js` |
| Prototype pollution | `__proto__`, `constructor`, `prototype` rejected in parser, at runtime member access, in imported JSON and in card payload keys | `expr.ts`, `values.ts`, `payload.ts` |
| Unbounded execution | Step budget 2 M, 100 k loop iterations, call depth 16, list 200 k, text 200 k chars, 300 outputs, 5 MB files; worker termination on cancel and after 60 s | `runtime/types.ts`, `machine.ts`, `lib/workers.ts` |
| Malformed or hostile files | Size limits (packages 2 MB, datasets 10 MB / 100 k rows, images 25 MB, backups 60 MB); zod schemas; instruction hash check; unknown settings rejected | `serialization/package.ts`, `data/datasets.ts`, `db/repo.ts` |
| Damaged cards | CRC-32 + registry validation; invalid cards reported with location, never dropped silently | `optical/payload.ts`, `reconstruct.ts` |
| Spreadsheet formula injection in exports | Cells starting with `= + - @` (non-numeric) are prefixed with `'` | `runtime/tableops.ts` |
| Unsafe file names | Path characters stripped, extension enforced | `machine.ts safeFilename` |
| HTML injection | React rendering only; SVGs shown via `<img src=data:>`; XML-escaped text in SVG; no `innerHTML` with program data | `components/program.tsx`, `print/*` |
| Side effects | NOTIFY in-app only; SAVE writes to a per-program local store after a completed run; EXPORT/DOWNLOAD only offer files — the user clicks to download. Trace replay never re-executes. | `features/run/runService.ts` |
| Network | No requests to third parties; CSP in production (`connect-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `object-src 'none'`); WASM, fonts and samples served from our origin | `vite.config.ts` |
| Auto-execution | Scans never run automatically; runs need an explicit click | `features/scanner/Scan.tsx` |
| Privacy | Everything stays in IndexedDB; no analytics/telemetry; storage deletion controls | `features/settings/Settings.tsx` |

## What the checksums do not do
CRC-32 and SHA-256 detect accidental damage and accidental mixing of versions. Someone can
craft a valid card or package deliberately. PaperOS limits what any program can do instead
of trusting its origin.

## Dependency review
Runtime dependencies: react, react-dom, react-router-dom, zustand, dexie, dexie-react-hooks,
@xyflow/react, recharts, react-is, papaparse, qrcode, zxing-wasm, lucide-react, zod,
@fontsource/* (OFL). `npm audit` reports moderate advisories in `glob`/`minimatch` pulled in by
`workbox-build` (build-time only, via vite-plugin-pwa); they do not ship to the browser.
