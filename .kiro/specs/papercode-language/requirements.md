# PaperCode language, instruction registry and compiler — Requirements

## Introduction
PaperCode is the typed, structured language shared by physical cards, the visual editor, the
source editor and packages. One registry defines every instruction. One compiler validates
every program regardless of how it was authored.

## Requirement 1 — Canonical program
**User story:** As a user, I want cards, the visual editor and source text to describe the
same program, so that I can move between paper and screen without losing meaning.

1. THE SYSTEM SHALL represent every program as `Program { format, schemaVersion, id, name,
   description, instructions[], createdAt, updatedAt }` where `instructions` is an ordered
   list of `{ id, op, args }`.
2. WHEN a program is normalized THE SYSTEM SHALL coerce every argument to its registry kind,
   drop unknown arguments and sort keys, so that equal programs serialize byte-identically.
3. THE SYSTEM SHALL compute a semantic hash that ignores instruction ids, names, descriptions
   and timestamps, and a full hash that includes ids.
4. Presentation data (node positions, panel state) SHALL NOT be part of `Program`.

## Requirement 2 — Instruction registry
1. THE SYSTEM SHALL define each instruction once with: op id, name, category, summary,
   parameter specs (kind, required, default, options, max length), block role, declared
   output type, placement rules and an example.
2. WHEN the registry contains an op without a runtime handler or documentation entry THE
   consistency check (`npm run check:registry`) SHALL fail.
3. THE SYSTEM SHALL ship at least 40 instructions across structure, input, variables, logic,
   data operations, actions, output and app categories.

## Requirement 3 — Expressions
1. THE SYSTEM SHALL parse expressions with a constrained grammar: literals, variables,
   member/index access, list/record literals, arithmetic, comparison, boolean operators and
   calls to whitelisted functions only.
2. IF an expression references `__proto__`, `constructor` or `prototype`, or calls a
   non-whitelisted name, THEN THE SYSTEM SHALL reject it at compile time.
3. THE SYSTEM SHALL NOT use `eval`, `new Function` or any host-language code execution.
4. WHEN a parse error occurs THE SYSTEM SHALL report the character position and a plain
   language message.

## Requirement 4 — Compiler validation
1. THE SYSTEM SHALL require exactly one START as the first instruction and one END as the
   last.
2. WHEN block delimiters are unbalanced, mismatched or misplaced (e.g. ELSE outside IF, two
   ELSE in one IF) THE SYSTEM SHALL report an error on the offending instruction and name the
   expected delimiter.
3. WHEN an expression references an undeclared variable THE SYSTEM SHALL report
   `UNDEFINED_VARIABLE` on that instruction with the closest declared name as a suggestion.
4. WHEN two instructions share an id THE SYSTEM SHALL report `DUPLICATE_ID`.
5. Inputs, FORM and BUTTON SHALL be top-level only; MODULE SHALL NOT nest.
6. WHEN CALL names an unknown module THE SYSTEM SHALL report `UNKNOWN_MODULE`.
7. THE compiler SHALL output a manifest of required inputs, datasets, forms and side-effect
   capabilities, and an app descriptor when FORM is present.
8. Every diagnostic SHALL carry `instructionId`, `code`, `message` and, where possible, `hint`.

## Requirement 5 — Source text form
1. THE SYSTEM SHALL print any valid program as PaperCode source text and parse it back to an
   identical canonical program (ids preserved through `@id` prefixes).

## Correctness properties
- P1 normalize(normalize(p)) == normalize(p).
- P2 parseSource(printSource(p)) == normalize(p) for generated programs.
- P3 decodeCard(encodeCard(i)) == normalize(i) for every registry op.
- P4 The compiler never throws; malformed input yields diagnostics.
