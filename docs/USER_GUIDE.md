# User guide

## First five minutes (no printer needed)
1. **Getting started** (sidebar → Help & resources) walks through the steps below. The top
   sidebar group, **Paper loop**, lists the main path in order: Print → Scan → Debug → Studio.
2. **Scan & Compile → sample "Starter deck"**. The overlay numbers each card in reading
   order; the right panel shows the reconstructed program and the compiler check.
3. **Save & edit** opens it in Workflow Studio. Press **Run**, enter a number of people.
4. **Scan the "Deck with a mistake" sample → Debug errors.** The wrong card is outlined on
   the photo; press the suggested fix; step through with **Step**.
5. **Print** (toolbar printer icon) → cards or a sealed package → Print / Save as PDF.

## Workflow Studio
- **Flow** view: cards run top to bottom; dashed edges show the false branch of IF, loop
  repeats and module calls. Drag a card to reorder (an IF moves with its block). Drag from
  the palette onto the canvas, or click a palette item to insert after the selection.
- **List** view: keyboard-first editing — ↑/↓ select, Alt+↑/↓ move, Delete remove,
  Ctrl+D duplicate.
- **Source** view: edit PaperCode text, then Apply (Ctrl+Enter).
- **Inspector**: settings of the selected card, problems with suggested fixes, and the
  printed card preview with its code size.
- Shortcuts: Ctrl+K command palette · Ctrl+Enter run · Ctrl+S save point · Ctrl+Z/Y undo/redo.
- Inserting IF/REPEAT/FOR_EACH/MODULE also inserts its closing card. Deleting any block card
  removes the block's delimiters and keeps the cards inside.
- Autosave happens as you type. Save points, scans, runs and imports create versions.

## Scan & Compile
Photo upload works everywhere; live camera needs https or localhost. In live mode the
preview updates continuously; press **Capture for review**. Review shows issues
(unreadable, duplicate, ambiguous order, rotated card, missing cards) and lets you reorder
cards with arrows. If the cards came from a program on this device you can **Compare &
update** it.

## Data Lab
Import CSV/JSON (or a fictional sample). Check column types (change them if inference is
wrong), then add steps; each step is a card and its result appears live. Open the pipeline in
the Studio or print it.

## PaperForms
Use the built-in survey or expense slip, or design a form. Print, fill with a dark pen,
photograph, verify uncertain answers, save. Programs read submissions with
`READ_FORM form="<id>"`.

## PaperApps
Add FORM, input cards and BUTTON to any program, or start from the Quote generator. The app
screen runs the program and shows results and download buttons.

## History, runs, settings
- **Version history**: compare any two versions; restore makes a save point first.
- **Run history**: status, timings, inputs, outputs and a trace you can scrub through.
- **Settings**: theme, reduced motion, backup/restore, delete data.
