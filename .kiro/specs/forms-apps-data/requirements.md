# PaperForms, PaperApps and PaperData — Requirements

## PaperForms
1. A form schema has an id, version, title and 1–14 fields (checkbox, choice, number with
   1–4 digit rows, date with month/day rows, text).
2. Printed forms SHALL carry four corner codes (form id, version, corner) and, when it fits
   with modules ≥ 0.5 mm, a compact schema code so another device can read the form.
3. Recognition SHALL align the page with a homography from the four corner codes and measure
   bubble fill relative to the surrounding paper.
4. Fill ≥ 0.38 is marked, ≤ 0.16 empty, between is `uncertain`; two marks in one group is
   `multiple`. Text fields are `manual` (no handwriting recognition is claimed).
5. A submission SHALL be saved only after uncertain fields are confirmed and required fields
   are present; programs read verified submissions with READ_FORM.

## PaperApps
1. A program with a FORM card SHALL render as an app: input cards become fields with their
   constraints, BUTTON runs the program, outputs and DOWNLOAD buttons appear below.
2. The app UI is generated from the manifest; no HTML or script is generated from program data.
3. INVALID_INPUT errors SHALL appear next to the field that caused them.

## PaperData
1. CSV/JSON import up to 10 MB / 100,000 rows, type inference with per-column override,
   missing and invalid counts, warnings for ragged rows and duplicate headers.
2. Every Data Lab transformation SHALL be a PaperCode instruction; the pipeline can open in
   the Studio or print as cards.
3. Sample datasets SHALL be labelled fictional.
