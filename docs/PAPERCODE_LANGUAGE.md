# The PaperCode language

PaperCode is a small, typed, structured language. A program is an ordered list of
instructions; each instruction is one printed card. The full instruction list with every
setting is in [INSTRUCTION_REFERENCE.md](INSTRUCTION_REFERENCE.md) (generated).

## Program shape
```
@pz01 START
@pz02 INPUT name=people type=number label="How many people?" default="6"
@pz03 PARAMETER name=slicesEach value="3"
@pz04 CALCULATE into=pizzas expr="ceil(people * slicesEach / 8)"
@pz05 IF condition="pizzas > 4"
@pz06   DISPLAY value="concat(\"Order \", pizzas, \" large pizzas\")" label="Big party"
@pz07 ELSE
@pz08   DISPLAY value="concat(\"Order \", pizzas, \" pizzas\")" label="Small group"
@pz09 END_IF
@pz10 END
```
This is the source view of the starter deck. `@id` is the card's identity; indentation is
cosmetic.

## Rules the compiler enforces
- One START first, one END last. Nothing after END.
- Blocks: `IF … [ELSE …] END_IF`, `REPEAT … END_REPEAT`, `FOR_EACH … END_FOR_EACH`,
  `MODULE … END_MODULE`. Closers must match the innermost open block; one ELSE per IF.
- Modules are top level, not nested, unique by name; `CALL name=` must name one. Modules see
  global variables (all top-level declarations) and have their own local scope.
- Inputs (INPUT, NUMBER_INPUT, TEXT_INPUT, SELECT, CHECKBOX), dataset reads, FORM and BUTTON
  are top level; FORM/BUTTON at most once.
- Every variable must be defined before use. Variables first created inside a block are local
  to it; loop counters and items are block-local. Suggestions come from edit distance.
- Static types where known: IF needs true/false, data operations need tables or lists,
  DECLARE value must match its declared type, SET keeps the type.
- Setting values are validated by kind (name, expression, enum, number, column list …) and
  length limits that keep cards scannable.

## Types
`number`, `text`, `true/false`, `list`, `record`, `table` (list of records), `empty`.

## Expressions
See the Docs screen → Expressions. Summary: literals, `+ - * / %`, comparisons,
`and or not`, `row.field` / `row["Field name"]`, lists, records, whitelisted functions
(`round`, `ceil`, `len`, `upper`, `contains`, `coalesce`, `if`, `today`, `daysBetween` …).
No other code can run.

## Execution model
The compiler emits bytecode (`exec`, `if`, `else`, `endif`, `repeat`, `endrepeat`,
`foreach`, `endforeach`, `call`, `ret`, `halt`) where each op points to its card. The
`Machine` executes one op per step, which gives breakpoints, stepping and a trace for free.
`today()` uses the run's recorded `now`, so runs are reproducible.
