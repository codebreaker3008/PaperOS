# Optical compiler — Tasks

- [x] 1. Payload encode/decode with CRC-32 (`optical/payload.ts`) — Req 1.1–1.4
  - Verified: P3 round-trip (400 runs), P3b corruption rejected (400 runs).
- [x] 2. Decoder wrapper with multi-pass strategy (`optical/decode.ts`) — Req 2.1–2.3
  - Verified: probe showed zxing-wasm decodes 3 codes from one buffer in Node.
  - Benchmark v2 found noise+blur misses; experiment chose 2× upscale over contrast
    normalization; v3 512/512.
- [x] 3. Reading order + ambiguity flags (`optical/layout.ts`) — Req 3.1–3.3
  - Defect found: half-row offset formed its own row; added min row pitch.
- [x] 4. Reconstruction: duplicates, deck size, sheets, manifest hash (`reconstruct.ts`) — Req 3.4–4.3
  - Defect found: missing cards were silent (5 layouts); added deck size + warning.
- [x] 5. Synthetic camera for tests (`tests/optical/synth.ts`)
- [x] 6. Failure-mode tests (`tests/optical/failure-modes.test.ts`, 10 tests)
- [x] 7. Benchmark corpus (`npm run bench:optical`, 50 layouts / 512 observations)
- [x] 8. Scan & Compile UI: photo, live camera with stability check, overlay, review, manual
      order, duplicate resolution, compare-and-update — Req 3.6, 5.1
  - Verified: e2e journeys "scan a sample photo", "rearranged deck", "program sheet".
- [ ] 9. Real camera + printed paper measurements — needs a human capture session
      (`docs/PHYSICAL_TEST_GUIDE.md`).
