---
inclusion: fileMatch
fileMatchPattern: "src/core/**"
---
# PaperCode language, compiler and runtime safety

- Programs are a flat, ordered instruction list with explicit block delimiters
  (IF/ELSE/END_IF, REPEAT/END_REPEAT, FOR_EACH/END_FOR_EACH, MODULE/END_MODULE). Order is
  semantic; node positions are presentation metadata and never affect execution.
- Instruction `id` is the occurrence identity. It must be unique per program and survive
  print → scan → edit cycles.
- Expressions use the constrained grammar in `src/core/language/expr.ts`. Never use
  `eval`, `new Function`, dynamic `import()` of user data, or `innerHTML` with program data.
- Only whitelisted functions may be called. Member access on `__proto__`, `constructor`
  and `prototype` is rejected.
- Runtime limits (`DEFAULT_LIMITS`): step budget, loop iteration cap, list/text size,
  call depth. Exceeding a limit is a structured `RuntimeError`, never a hang.
- Non-determinism is injected: `now` is a run option and is recorded with the run.
- Side effects (SAVE, EXPORT, DOWNLOAD, NOTIFY) go through host adapters. Trace replay
  never re-performs side effects.
- Every diagnostic and runtime error carries `instructionId` so it maps back to the card.
