# Demo video script and storyboard (target 2:45, limit < 3:00)

Every shot shows implemented behaviour. Use real printed cards for shots 2–4 if you can; if
not, use the sample images and say they are generated samples.

| # | Time | Shot | On screen | Voice-over |
|---|---|---|---|---|
| 1 | 0:00–0:12 | Close-up: an old punched card photo (public-domain) next to a printed PaperOS deck | Landing hero | "In 1890, a census was computed with punched cards. Programs used to be things you could hold. What if they could be again?" |
| 2 | 0:12–0:35 | Hands lay 10 printed starter cards in rows; laptop webcam in Scan & Compile live view | Overlay numbers each card, "Stable" | "Each card is one instruction. PaperOS reads the whole table, orders the cards row by row, and checks the program." |
| 3 | 0:35–0:50 | Capture → review → Save & edit → Run, type 20 | Flow view, output "Order 8 large pizzas" | "It's now a real program — a typed compiler and a deterministic runtime, running locally." |
| 4 | 0:50–1:15 | Swap in a misprinted DISPLAY card (or the "Deck with a mistake" sample) → Debug errors | Red outline on the photo, "Did you mean pizzas?", apply fix, Step | "Mistakes point to the physical card. Fix it here or on paper, then step through it." |
| 5 | 1:15–1:35 | Rearrange two cards, rescan → Compare & update | Diff: 2 moved, 1 changed → Version history | "Rescan an edited deck and PaperOS shows exactly what changed before you accept it." |
| 6 | 1:35–1:55 | Expense processor template, sample CSV, run → chart, report, export; then Print → Package | Chart + package page preview | "It processes real data — and prints back to paper as a sealed package anyone can scan to get the identical program." |
| 7 | 1:55–2:10 | Scan the printed package page | "Checksum verified · 17 instructions" | "Page numbers and a checksum mean nothing is lost in transit." |
| 8 | 2:10–2:25 | Quick cuts: PaperForms survey read & verified; Quote generator PaperApp | Bubbles read; app computes 1168.20 | "Paper forms become program input. Programs become apps." |
| 9 | 2:25–2:40 | Kiro: `.kiro/specs`, steering, hooks; terminal `npm test` and e2e passing | Files + green test output | "Built with Kiro specs, steering and hooks: consistency checks, round-trip tests and a quality gate that caught real bugs." |
| 10 | 2:40–2:45 | Printed deck on the table, logo | — | "PaperOS. Write on paper. Run in software." |

## Shot list / preparation
- Print: starter deck (cut), expense package page, one filled survey form, one misprinted
  DISPLAY card (Card Studio → value `concat("Order ", pizza)`).
- Clear site data first (Settings → Delete all data) so history starts empty.
- Record at 1920×1080, browser zoom 100%, dark theme.
- Keep claims to what the screen shows. Don't call synthetic samples photographs.
- Do not upload or publish without the owner's decision.
