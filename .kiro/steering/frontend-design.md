---
inclusion: fileMatch
fileMatchPattern: "src/{features,components,design-system,app}/**"
---
# Frontend design system

Identity: archival punched cards + precise modern workspace. Restraint over decoration.

- Tokens live in `src/design-system/tokens.css` as CSS variables, exposed to Tailwind via
  `@theme`. Use tokens (`bg-surface`, `text-muted`, `border-line`, `text-accent`), never raw
  hex in components.
- Fonts: Space Grotesk (headings), Inter (UI), IBM Plex Mono (ids, code, runtime data),
  with system fallbacks. Fonts are not loaded from a CDN.
- Category colors come from the registry category table and always pair with a text label
  or glyph. Color is never the only signal.
- Cards render parchment in both themes (printability).
- Compact toolbars (h-10/h-11), 8px spacing grid, thin borders, small radii (4–8px).
- No glassmorphism, neon, decorative 3D, oversized stat tiles or marketing copy inside the
  workspace. Motion ≤ 200ms, purposeful, disabled under `prefers-reduced-motion`.
- Targets: usable at 1366×768. Secondary panels collapse.
- Accessibility: WCAG 2.2 AA contrast, visible focus rings, labelled controls, `aria-live`
  for run/compile status, keyboard alternatives to every drag interaction.
