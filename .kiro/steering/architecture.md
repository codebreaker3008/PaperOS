---
inclusion: always
---
# Architecture steering

Local-first browser app: React 19 + TypeScript + Vite 7, Tailwind CSS 4, Zustand, Dexie
(IndexedDB), @xyflow/react, Recharts, Papa Parse, qrcode (encode), zxing-wasm (decode).
No backend. No server database. No auth.

## Layering (imports flow downward only)
1. `src/core/**` — pure TypeScript, no React, no DOM except `optical/decode.ts` and
   `print/*` raster helpers. Must run under Node for tests.
   - `language/` registry, types, expression parser/evaluator
   - `compiler/` structural + scope + type validation, bytecode, manifest
   - `runtime/` step-machine interpreter, limits, events
   - `serialization/` canonical form, hashing, `.paperos` files, PaperCode source text
   - `optical/` card payloads, detection wrapper, layout reading order, reconstruction
   - `print/` card SVG, program sheets, package pages
   - `versioning/` diffs
   - `forms/` form schema, form sheet layout, optical mark recognition
2. `src/stores/`, `src/db/` — state and persistence; may import core.
3. `src/features/**`, `src/components/**` — UI; never re-implement core logic.

## Single source of truth
`src/core/language/registry.ts` defines every instruction (params, block role, category,
card glyph). Compiler, runtime handler map, card renderer, palette and docs read from it.
`npm run check:registry` enforces runtime/doc coverage.
