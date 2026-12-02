---
inclusion: always
---
# PaperOS product steering

PaperOS revives punched-card computing: printed cards and software are interchangeable
representations of one executable program. Tagline: "Write on paper. Run in software."

## Non-negotiables
- Every authoring path (cards, Workflow Studio, list editor, source text, packages, templates)
  produces the same canonical `Program` (see `src/core/language/types.ts`). Never add a
  feature that keeps its own private program model.
- No fake functionality. No hardcoded recognition results, outputs, statistics, run history,
  progress bars or AI responses. Sample data and synthetic images must be labelled as such.
- A visible control must work. If a capability is unavailable, show an explicit unavailable
  state or omit the control.
- Never auto-execute a scanned program. Scans go through review, then an explicit Run.
- PaperOS is a physical-digital programming environment, not a literal operating system.
  Do not describe it as one.
- The core app must work offline, without accounts, API keys or paid services.

## Language for users
Plain language first, technical detail second. Diagnostics say what is wrong, where (card
number + instruction), and how to fix it.
