# Physical test guide

The automated optical tests use **synthetic** renders. This guide is for the measurements
only a person can make: real paper, a real printer, a real camera. Record results in the
table at the end and copy them into `docs/TESTING_AND_BENCHMARKS.md`.

## What to print (Print Studio, 100% scale, A4 or Letter)

1. **Calibration page** — Print Studio → Calibrate. Measure the 100 mm ruler; it must read
   100 mm ± 1 mm. If not, turn off "fit to page" in the print dialog.
2. **Starter deck** — Getting started → "Print the starter deck" (10 cards, 2 pages). Cut
   along the marks.
3. **Expense processor package** — Template library → Expense processor → Print →
   Package (1 page).
4. **Visitor survey form** — PaperForms → Forms → Visitor survey → Print form. Fill
   2–3 copies with a dark pen (one with a deliberate double mark).

## Tests

| # | Test | Steps | Expected |
|---|---|---|---|
| 1 | Calibration | Scan & Compile → photo of the calibration page | Report lists which of 16/20/25/30/40 mm codes were read |
| 2 | Starter deck, webcam | Lay 10 cards in 3–4 rows, Live camera, wait for "Stable", Capture | 10 cards, "✓ Ready", program valid |
| 3 | Starter deck, phone | Phone photo from ~40 cm, upload | Same as 2 |
| 4 | Rearrange | Swap the two DISPLAY cards, change nothing else, rescan | "Compare & update" shows 2 moved |
| 5 | Missing card | Remove one card | Warning "9 of the 10 cards printed … were recognized" |
| 6 | Between rows | Slide one card halfway between two rows | "order of N cards is uncertain" |
| 7 | Upside down | Turn one card 180° | "turned differently" warning |
| 8 | Duplicate | Print card 6 twice and include both | Duplicate error with "Use as separate card" |
| 9 | Package | Photograph the expense sheet | "checksum verified", 17 instructions |
| 10 | Package, different device | Scan the sheet with PaperOS in another browser/profile | Same program, same results with sample data |
| 11 | Form | PaperForms → Scan filled form → photo | Answers read; the double mark is "multiple" |
| 12 | Lighting | Repeat 2 under a desk lamp from one side | Note any unread cards |
| 13 | Physical debugging | In Card Studio make a DISPLAY card with value `concat("Order ", pizza)` (misspelled), print it, swap it for card 8, scan | That card is outlined red on the photo; the debugger offers “Replace pizza with pizzas” |

## Results template

| Date | Device / camera | Light | Test | Cards placed | Cards read | Order correct | Warnings shown | Notes |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Do not report a result you did not observe. Note failures — they are more useful than
successes.
