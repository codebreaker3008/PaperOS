# PaperCode language — Design

## Why a flat list with delimiters
Physical cards are read as a sequence. A flat ordered list with explicit block cards
(`IF … ELSE … END_IF`) maps one card to one instruction with no hidden structure. A
free-form node graph would allow programs that cannot be printed, so the Workflow Studio
renders this list as a structured flowchart instead of storing a graph.

## Modules
`src/core/language/types.ts` — `Program`, `Instruction`, `Value`, `Diagnostic`.
`src/core/language/registry.ts` — `REGISTRY: Record<OpCode, InstructionSpec>`, categories.
`src/core/language/expr.ts` — tokenizer, Pratt parser, AST with offsets, free-variable
analysis, static type guess, evaluator with step accounting.
`src/core/language/functions.ts` — whitelisted pure functions (`round`, `upper`, `len`, …).
`src/core/compiler/compile.ts` — passes:
1. argument validation against registry kinds;
2. structure (START/END, block stack, placement rules, duplicate ids);
3. scope and types (scope stack, loop variables, module-local scope, undefined variables
   with Levenshtein suggestions);
4. bytecode emission (`if`, `else`, `endif`, `repeat`, `endrepeat`, `foreach`, `endforeach`,
   `call`, `ret`, `exec`, `halt`), modules appended after main `halt`;
5. manifest extraction.
`src/core/serialization/canonical.ts` — normalization, stable stringify, hashes (SHA-256
implemented in TS so hashing is synchronous in browser, worker and Node).
`src/core/serialization/source.ts` — PaperCode text printer/parser.

## Row context
Data operations evaluate expressions per row with `row` bound to the current record.
Fields are accessed as `row.amount` or `row["Unit Price"]`. Bare field names are not
allowed, which keeps undefined-variable detection exact.

## Scoping
Block bodies get a child scope. Loop counters/items are block-local. Variables first
declared inside a block are block-local; assignments to an outer variable update it.
Modules see globals plus their own local scope, not the caller's locals.
