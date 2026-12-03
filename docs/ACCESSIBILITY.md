# Accessibility

Target: WCAG 2.2 AA. What is implemented and what has not been verified.

## Implemented
- **Keyboard**: every drag interaction has a keyboard path (list editor ↑/↓, Alt+↑/↓,
  Delete, Ctrl+D; palette items are buttons; scan review reorders with buttons). Command
  palette (Ctrl+K). Skip-to-content link. Dialogs use native `<dialog>` with focus trapping
  and Escape. On screens below 768 px the sidebar becomes a top bar with a navigation
  drawer (Escape closes it).
- **Focus**: visible 2 px focus ring token (`--focus`) in both themes.
- **Names and roles**: icon-only buttons go through `IconButton` (required label); tabs use
  `role=tab`/`aria-selected` with arrow-key switching; the card list is an ordered list of
  toggle buttons (`aria-pressed`; `aria-current` marks the running card);
  tables have captions and header scopes.
- **Status**: save state, validation badge, run phase and live-scan stability are in
  `aria-live` regions; errors use `role=alert`.
- **Not colour alone**: categories have glyphs (■ ▼ ◆ ◇ ▤ ➜ ▲ ▣) and names; statuses use
  ✓ ✕ ⚠ text; ambiguous overlays are dashed.
- **Charts** have text summaries (`role=img` + label listing points).
- **Images** have alt text; enforced by `scripts/check-design.ts` (Design Consistency hook).
- **Motion**: ≤ 200 ms, disabled by `prefers-reduced-motion` and by Settings → Reduce motion.
- **Non-camera alternatives**: photo upload, sample images, manual form entry.

## Colour contrast (WCAG relative-luminance formula, computed with a script)
Dark theme on `--surface` #18212b: text 13.81 · muted 6.91 · faint 5.54 (4.78 on
`--surface-2`) · accent 6.71 · exec 6.36 · error 6.00 · warn 7.53. Light theme on #ffffff:
text 16.44 · muted 6.24 · faint 5.53 (4.81 on `--bg`) · accent 5.22 · exec 5.72 · error
6.40 · warn 5.75. Button ink: accent-ink on accent 7.56; white on exec (light) 5.72.

The first computation found the original `--faint` token failing AA (4.38 dark, 4.32 light,
3.76 on the light background); both were darkened/lightened to the values above.

## Not verified
- No screen-reader session (NVDA/JAWS/VoiceOver) was performed.
- Automated axe-core checks (Playwright, WCAG 2.0–2.2 A/AA rules) run on landing, overview,
  scan, debugger, forms and studio in both themes: 0 serious/critical violations as of
  2026-12-03. The first run found `nested-interactive` (buttons inside `role=option` card
  rows) and then `label-content-name-mismatch`; the card list was restructured so each row
  is one button whose accessible name contains its visible text. Moderate/minor findings
  were not reviewed.
- The flow canvas (React Flow) is mouse-oriented; the list view is the accessible editor.
- On phones the inspector is hidden; programs can be inspected and run, not fully edited.
