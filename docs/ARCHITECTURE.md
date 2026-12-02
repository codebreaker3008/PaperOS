# Architecture

PaperOS is a static, local-first web app. There is no server, account or database server.

```
┌────────────────────────── Browser ───────────────────────────┐
│ UI (React 19, Tailwind 4, React Router hash routes)          │
│  Studio · Scan · Debugger · Card Studio · Print · Data Lab    │
│  PaperForms · PaperApps · History · Runs · Library · Docs     │
│        │ zustand (editor/undo, settings, toasts)              │
│        ▼                                                      │
│ src/core  (pure TypeScript, also runs in Node for tests)      │
│  language/  registry · types · expr (parser/evaluator)        │
│  compiler/  compile (args → structure → scopes/types →        │
│             manifest → bytecode) · fixes                      │
│  runtime/   Machine (step VM) · tableops · limits             │
│  serialization/ canonical · sha256/crc32 · source · package   │
│  optical/   payload · decode (zxing-wasm) · layout ·          │
│             reconstruct · homography                          │
│  print/     cards · sheets · calibration · geometry · qr      │
│  forms/     schema/layout/SVG · OMR                           │
│  versioning/ diff        editing/ structural edits            │
│  data/      CSV/JSON import, type inference                   │
│  library/   templates · sample data (fictional)               │
│        │                                                      │
│ Workers: runtime.worker (runs programs, cancel = terminate)   │
│          vision.worker  (QR detection, WASM from own origin)  │
│ IndexedDB (Dexie): programs · revisions · runs · datasets ·   │
│   forms · submissions · kv · scans · sourcemaps · decks       │
│ Service worker (vite-plugin-pwa): offline app shell           │
└──────────────────────────────────────────────────────────────┘
```

## The canonical program
`Program { format, schemaVersion, id, name, description, instructions[], createdAt, updatedAt }`
with `Instruction { id, op, args }`. Every authoring path produces exactly this:

| Path | Code |
|---|---|
| Printed cards → photo | `optical/reconstruct.ts` → `Instruction[]` |
| Program sheets | same, ordered by sequence number, hash-verified |
| Flow canvas / list editor | `core/editing/edits.ts` operations on `Instruction[]` |
| Source text | `serialization/source.ts` |
| `.paperos` | `serialization/package.ts` |
| Templates, Data Lab, Card Studio | build `Instruction[]` directly |

Node positions in the flow view are computed from the list (`depths()`), never stored.

## Key decisions
| Decision | Alternatives | Why |
|---|---|---|
| Flat list + block delimiter cards | Free-form node graph | Every program must print as a card sequence; graphs allow unprintable programs. |
| Self-contained QR payloads (~100–200 B) | Card id → remote lookup; custom punch encoding | Works on any device offline; zxing decodes many per frame with corners; custom encoding lacks capacity. |
| Custom interpreter (step VM) | JS codegen / eval | Safety, deterministic stepping, breakpoints, limits, instruction-mapped errors. |
| Row reading order + explicit ambiguity flags | Nearest-neighbour chaining | Predictable for people; uncertainty is surfaced, never guessed. |
| CRC-32 per card, SHA-256 per package | Signatures | Detects damage; we do not claim authenticity. |
| No backend, AI omitted | Hosted AI assistant | No keys in the bundle, no accounts, offline; AI not needed for the core. |
| Hash router | History API | Direct links and refresh work on any static host. |

## Data flow of a run
1. `compile(program)` → diagnostics, manifest, bytecode.
2. Host gathers inputs (dialog/app fields), datasets (Data Lab slot = `source`), form
   submissions, program KV store.
3. `runInWorker` → `runProgram` → `RunResult` (outputs, trace ≤ 4000 events, error, store writes).
4. Host saves a `RunRow`, ensures a revision exists for the exact version, applies SAVE writes
   (completed runs only), shows notifications as toasts, offers files for download.
