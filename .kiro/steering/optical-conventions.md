---
inclusion: fileMatch
fileMatchPattern: "src/core/optical/**"
---
# Optical recognition conventions

- Card payload: `PO1:` + compact JSON `{o,i,a,g?,s?,p?}` + `#` + CRC-32 (8 hex). CRC detects
  damage only. It is not authenticity, and docs must not claim it is.
- Loose cards are read in rows: top-to-bottom, then left-to-right, after rotating the
  scene by the median QR orientation. A card whose vertical offset falls in the ambiguous
  band between two rows is flagged; the user must confirm order in review.
- Program sheets carry a sequence number per instruction (`s`) and a manifest QR. Sheet
  order comes from `s`, not from position. Missing, duplicate or foreign pages are errors.
- Never drop an undecodable or invalid card silently. Report it with its image location.
- Never auto-run a scan.
- Synthetic test images (`tests/optical`) are labelled synthetic. Real photo results go in
  `docs/TESTING_AND_BENCHMARKS.md` only after a human performed the capture.
