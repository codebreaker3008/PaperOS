# Prior art and differentiation

PaperOS did not invent physical programming, printable code or camera compilation. This page
lists what exists, what PaperOS adds, and where they overlap. "Verified" means the claim is
supported by the linked source; anything else is marked as an assumption.

## Historical
- **Hollerith tabulator, 1890 US census** — punched cards for data processing; later models
  could add as well as count. Sources: [Columbia University](http://www.columbia.edu/acis/history/census-tabulator.html), [IBM](https://www.ibm.com/history/punched-card-tabulator). Verified.
- **80-column IBM card, 1928** — columns grew from 20 (1890) through 45 to 80 in 1928.
  Source: [Columbia University](https://columbia.edu/cu/computinghistory/keypunch.html). Verified.
- Programmers wrote programs on coding sheets that were then punched onto cards.
  Source: [IPSJ Computer Museum](https://museum.ipsj.or.jp/en/computer/device/paper/words.html). Verified.

## Tangible and paper programming systems

| System | What it does (from source) | Overlap with PaperOS | Differences |
|---|---|---|---|
| **Tern / Quetzal** (Horn & Jacob, Tufts) — [paper](https://www.scispace.com/pdf/tangible-programming-in-the-classroom-with-tern-2h0dh059ma.pdf), [TEI'07](https://www.researchgate.net/publication/221308672_Designing_tangible_programming_languages_for_classroom_use) | Wooden blocks connected into programs with loops, branches and subroutines; no electronics; compiled by a camera scanning station. Uses TopCodes markers ([TopCodes](https://users.eecs.northwestern.edu/~mhorn/topcodes/): 99 unique codes). Verified. | Same core idea: passive physical tokens + camera compilation, offline. | TopCodes identify one of 99 symbols; PaperOS cards carry the whole instruction with settings, so there is no shared symbol table. Tern targets children's robot programs; PaperOS targets data workflows, forms and apps with a typed language. |
| **Google Project Bloks** — [Google Research](https://research.google/blog/project-bloks-making-code-physical-for-kids/) | Open hardware platform (Brain Board, Base Boards, Pucks) for physical coding experiences for children. Verified. | Physical programming. | Bloks uses electronics; PaperOS uses only printed paper and any camera. |
| **FloBlocks** — [Springer, 2025](https://link.springer.com/article/10.1007/s44217-025-01064-7) | "An affordable and extensible tool for tangible block programming in education" (title). Details beyond the title/abstract were not reviewed. Partially verified. | Affordable tangible programming. | Assumption: education focus with block programming; PaperOS adds data processing, debugging on the photo, versions and packages. |
| **Paper cards as command objects** (Tsukuba/Waseda, 2015) — [paper](https://waseda.elsevierpure.com/ja/publications/tangible-programming-environment-using-paper-cards-as-command-obj/) | Printed cards with markers lined up in order and read by a webcam to drive on-screen graphics. Verified. | **Closest overlap**: printed cards, webcam, order = program. | PaperOS adds structured control flow with explicit block cards, typed compilation with errors mapped to the card in the photo, data operations, print-back from the editor, diffing, sealed packages. |
| **Paper Programs** (Jan Paul Posma) — [site](https://paperprograms.org/), inspired by **Dynamicland** | Paper sheets with dot markers identify JavaScript programs; a projector and camera run and project them. Verified. | "Programs on paper" seen by a camera. | The paper identifies code stored on a server; PaperOS cards are self-contained and need no projector. Paper Programs runs arbitrary JavaScript; PaperOS deliberately does not. |
| **Scratch / Blockly** | Screen-based block programming (common knowledge). | Visual programming, structured blocks. | Screen only; no paper representation. |
| **Node-RED** | Flow-based programming in a browser (common knowledge). | Visual data flows. | Free-form graphs that are not printable; server-based. |
| **"Sheets" printable programming language** | Named in the brief. We could not find a source describing it, so no claims are made. | — | Not verified. |

## Previous Kiroween projects
The 2025 project gallery and the specific projects named in the brief (InteractionKit,
UnitSet, Faxi, Impulse Kit, RumorNet, WorldNotes, SpookBnB, Seance, BlueKai) could not be
reviewed: devpost.com returned HTTP 403 to the agent's fetcher and search results did not
describe them. From search results we saw other Resurrection entries reviving teletext and
RSS; none involved paper programs. Nothing from any other project was reused.

## What PaperOS demonstrates that we did not find combined elsewhere
All of these are implemented and tested (see `docs/TESTING_AND_BENCHMARKS.md`):
1. **Self-contained cards** — each code holds the full instruction (op, settings, stable id,
   CRC), so a deck works on any device with no server or symbol table.
2. **Typed compiler with physical diagnostics** — undefined names, type mismatches and block
   errors are outlined on the original photo with a suggested fix.
3. **General data workflows** — CSV/JSON tables, grouping, validation, deduplication,
   charts, exports — not only robot or turtle commands.
4. **Bidirectional editing** — the same program is a flow, a list, source text, cards and
   a package; edits on screen print back to paper.
5. **Version history across paper** — rescanning a rearranged deck shows moved, changed,
   added and removed cards by stable id before you accept it.
6. **Sealed program packages** — numbered pages with manifests and a checksum; another
   person reconstructs the exact program and PaperOS verifies it.
7. **PaperForms and PaperApps** — paper forms feed programs; programs become small apps.

## Known limitations and honest overlap
- QR codes are a mature, general technology; PaperOS's contribution is the program model
  around them, not the encoding. Decorative punch marks are not read.
- Reading order uses a row convention. Free 2-D layouts (wires, nesting by position) are not
  supported — block cards define structure instead.
- About 9–12 cards per 1080p webcam frame read reliably in synthetic tests; larger programs
  should use program sheets. Real-camera numbers are pending.
- No handwriting recognition: text fields on forms are typed in during verification.
- The CRC detects damage, not tampering by a determined person. There is no signing.
