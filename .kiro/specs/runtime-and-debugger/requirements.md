# Runtime, safety and source-mapped debugger — Requirements

## Requirement 1 — Deterministic execution
1. THE runtime SHALL execute compiled bytecode with a step machine; given the same program,
   inputs, datasets, store and `now`, outputs SHALL be identical.
2. Lifecycle: ready → running → paused → completed | failed | cancelled. Waiting for input
   happens before the run (inputs are top-level and collected by the host).
3. Side effects (NOTIFY, SAVE, EXPORT, DOWNLOAD) SHALL go through the host: SAVE writes are
   applied only after a completed run; files are offered for download, never auto-downloaded.

## Requirement 2 — Limits
1. THE SYSTEM SHALL stop with `STEP_LIMIT`, `LOOP_LIMIT`, `CALL_DEPTH`, `LIMIT_LIST`,
   `LIMIT_TEXT`, `LIMIT_OUTPUTS` or `LIMIT_FILE` instead of hanging.
2. Normal runs SHALL execute in a Web Worker that can be terminated (cancel, 60 s timeout).

## Requirement 3 — Errors
1. Every runtime error SHALL include code, plain message naming the card, optional hint,
   instruction id and index.
2. Division by zero, missing columns, type mismatches and invalid inputs SHALL be structured.

## Requirement 4 — Debugger
1. Breakpoints, step, step over (module calls), continue, pause, stop, restart.
2. Variables with scope, module call stack, loop iteration display, execution trace with
   variable changes and branch decisions.
3. WHEN a program was compiled from a photo THE debugger SHALL outline the card with a
   compile or runtime error on the photo, the card list and the flow.
4. WHEN a diagnostic has a mechanical fix (e.g. a near-miss variable name) THE debugger SHALL
   offer it; applying it revalidates immediately.
5. Run history SHALL offer trace replay that never re-executes or repeats side effects.
