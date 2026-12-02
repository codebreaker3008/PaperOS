# Runtime and debugger — Tasks

- [x] 1. Step-machine `Machine` with scopes, loops, module frames (`runtime/machine.ts`) — Req 1.1–1.2
- [x] 2. Table operations (`runtime/tableops.ts`), CSV export with formula-injection guard — Req 1.3
- [x] 3. Limits and structured errors — Req 2.1, 3.1–3.2
  - Verified: `tests/unit/runtime.test.ts` (15), `tests/unit/dataops.test.ts` (8), P5.
  - Defect found by dataops test: SORT desc placed empty cells first.
- [x] 4. Worker execution with cancel/timeout (`lib/workers.ts`, `workers/runtime.worker.ts`) — Req 2.2
- [x] 5. Debugger UI with physical source overlay, breakpoints, stepping, trace — Req 4.1–4.3
  - Verified: e2e "physical debugging" journey.
  - Defect found by e2e: an expression-bodied effect blanked the page after stepping.
- [x] 6. Mechanical fixes (`compiler/fixes.ts`) — Req 4.4
- [x] 7. Run history with trace replay (no re-execution) — Req 4.5
