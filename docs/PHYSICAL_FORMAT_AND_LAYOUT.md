# Physical formats, layout guide, optical compiler and source mapping

## Instruction card (90 × 55 mm)
```
┌────────────────────────────────────────┐   corner cut = orientation cue
│ ██████████   ▼ INPUT              #2   │   category band: glyph + label + position
│ ██ QR  ██    INPUT                     │   operation name
│ ██ 40mm██    Variable: people          │   settings (wrapped, ≤ 2 lines each)
│ ██████████   Type: number              │
│ ▬▬▬▬▬▬▬▬▬▬   ▯▯ ▯▯▯ ▯ (decorative)      │   punch marks are NOT read
│              PaperOS · PO1 · id pz02 · 8d4658e0
└────────────────────────────────────────┘
```
QR payload (ECC M, 2-module quiet zone, ≥ 0.5 mm modules enforced by Print Studio):
```
PO1:{"a":{"label":"How many people?","name":"people","type":"number"},"g":"p…","i":"pz02","n":10,"o":"INPUT"}#8d4658e0
```
- `o` op, `i` instruction id, `a` normalized settings, `g` program id, `n` deck size,
  `s`/`p` sequence and package id (sheets only); `#` + CRC-32 of everything before it.
- The CRC detects misreads and edits. It is not a signature.
- No credentials, datasets or URLs are encoded; settings are limited to the registry.

## Program sheet / package page (A4 or Letter)
Header: program name, page n of m, package id, checksum, and a manifest code
`PM1:{"c":17,"h":"<16 hex>","id":"p…","n":1,"nm":"Expense processor","of":1,"p":"k…"}#crc`.
Grid of 3 × 7 numbered instruction codes (29 mm). Order comes from the numbers.

## PaperForms page
Four 16 mm corner codes (`PF1:{"c":"tl","f":"survey-v1","v":1}#crc`), bubbles in rows, and,
when it fits, a 40 mm compact schema code at the bottom so any PaperOS can read the form.

## How to lay out cards
1. Rows, top to bottom; within a row, left to right.
2. All cards the same way up; the photo may be tilted (scene rotation is compensated).
3. Small gaps between cards and rows. Rows must not overlap (cards are 55 mm tall, codes
   40 mm; rows closer than 1.2 × code size are flagged).
4. Block structure comes from block cards, not from indentation or position.
5. About 9–12 cards per 1080p frame; photograph bigger programs as sheets.

## Optical compiler pipeline
1. Image → ImageData (≤ 2600 px), stored downscaled for the debugger.
2. Vision worker: zxing-wasm `readBarcodes` (QR, up to 255 symbols, tryHarder/rotate/
   downscale). Pass 2 lighting-normalized; pass 3 2× upscale — both skipped when the codes
   show nothing is missing.
3. Classify: card · manifest · form marker · foreign. Decode + CRC + registry validation.
4. Cards mode: reading order (see above) with flags; duplicates; deck-size check.
   Sheet mode: package grouping, pages, sequence gaps/conflicts, hash verification.
5. Compile; show issues and diagnostics; the user saves, compares, debugs or runs.

## Source mapping
`sourceMap[instructionId] = { imageIndex, quad (4 image corners), order, row, col }` is saved
with the scan. Because every diagnostic and runtime error carries `instructionId`, the
debugger can outline the exact physical card, select it in the card list and flow, and show
its row and position on the table. Editing a program after scanning keeps the map for cards
whose ids still exist; new cards simply have no physical location.
