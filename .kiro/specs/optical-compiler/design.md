# Optical compiler — Design

Pipeline: image → `imageDataFromBlob` (≤ 2600 px) → vision worker → `detectCodes`
(passes: raw → lighting-normalized → 2× upscale, early exit via `detectionsComplete`) →
`reconstruct` (classify, decode + CRC, mode: cards | sheet) → `readingOrder` or sequence
order → issues → `compile` → review UI → explicit save/run.

## Why QR codes
Tested first; zxing-wasm decodes many codes per frame with corner positions, in Node too, so
the same decoder runs in tests and in the browser. A custom punched-hole encoding was
considered (P3) but not built: capacity at card size would be far below the ~150-byte
payloads needed for self-contained instructions, and it would need its own detector.

## Reading order
`layout.ts` computes a circular-mean orientation of all codes, rotates centres into that
frame, clusters rows with a break at 0.75 × code size, and flags:
- offset from row centre > 0.42 × size,
- row pitch < 1.2 × size (cards are 55 mm tall vs 40 mm codes, so real rows cannot be closer),
- horizontal gap < 0.6 × size (overlap),
- orientation deviation > 35°.

## Source maps
`ScanReport.sourceMap[instructionId] = { imageIndex, quad, order, row, col }`, stored with the
downscaled photo (`scans`, `sourcemaps` tables). The debugger overlays compiler and runtime
errors on that photo by instruction id.

## Tested limits (synthetic)
See `docs/TESTING_AND_BENCHMARKS.md`. Recommended: ≤ 12 cards per 1920×1440 capture;
larger programs as sheets.
