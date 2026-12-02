# Workspace frontend, accessibility and persistence — Requirements

## Workflow Studio
1. Flow, List and Source views SHALL edit the same canonical program.
2. The flow canvas renders the instruction list as a structured flowchart (sequence edges,
   IF false edges, loop back edges, module call edges); dragging reorders the list. It SHALL
   NOT allow free-form edges that cannot be printed.
3. Inserting a block opener inserts its closer; deleting any delimiter unwraps the block.
4. Undo/redo (200 steps), multi-select, duplicate, delete, context menu, command palette
   (Ctrl+K), keyboard shortcuts, autosave (600 ms debounce), save points, import/export.
5. Every visible control SHALL work; unavailable features are omitted or explained.

## Accessibility (WCAG 2.2 AA target)
1. Keyboard alternatives for every drag (list editor Alt+↑/↓, palette click/Enter).
2. Visible focus, labelled controls, `aria-live` for save/run/compile status, alt text, chart
   text summaries, non-colour status signals (✓ ✕ ⚠ glyphs, category glyphs).
3. Reduced motion respected from the OS and from Settings.

## Persistence
1. IndexedDB (Dexie): programs, revisions, runs, datasets, forms, submissions, kv, scans,
   source maps, decks. Backup/restore (validated), storage estimate, delete controls.
2. Offline: the app shell, WASM decoder, fonts and templates are precached by the service
   worker; sample photos are cached on first use.
