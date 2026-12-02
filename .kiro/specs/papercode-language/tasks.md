# PaperCode language — Tasks

- [x] 1. Canonical types (`src/core/language/types.ts`) — Req 1.1, 1.4
- [x] 2. Instruction registry with 52 instructions (`registry.ts`) — Req 2.1, 2.3
- [x] 3. Constrained expression parser/evaluator, whitelisted functions — Req 3.1–3.4
  - Verified: `tests/unit/expr.test.ts` (prototype access rejected at parse and run time,
    unknown functions rejected, positions reported, nesting limit).
- [x] 4. Normalization, stable stringify, SHA-256, semantic hash — Req 1.2, 1.3
  - Verified: property P1 (idempotent normalization, 300 runs).
- [x] 5. Compiler passes: args, structure, scope/types, manifest, bytecode — Req 4.1–4.8
  - Verified: `tests/unit/compiler.test.ts` (12 tests); P4 never throws (400 runs).
  - Defect found and fixed: unknown args were dropped by normalization before validation.
- [x] 6. PaperCode source printer/parser — Req 5.1
  - Verified: property P2 (300 runs).
- [x] 7. Registry consistency check (`scripts/check-registry.ts`) — Req 2.2
  - Verified: run passes for all 52 instructions; initially caught 5 untested instructions.
- [x] 8. Generated reference `docs/INSTRUCTION_REFERENCE.md` — Req 2.2
