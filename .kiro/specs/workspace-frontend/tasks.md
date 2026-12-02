# Workspace frontend — Tasks

- [x] 1. Design tokens (dark/light), fonts bundled locally, shell with collapsible sidebar
- [x] 2. Structural edit operations (`core/editing/edits.ts`) — Verified: `tests/unit/edits.test.ts`
- [x] 3. Workflow Studio: flow, list, source, palette, inspector, console, command palette
- [x] 4. Screens: Landing, Overview, Programs, Scan, Card Studio, PaperForms, PaperApps, Print,
      Data Lab, Debugger, Run history, Version history, Library, Getting started, Docs, Settings
- [x] 5. E2E journeys (`tests/e2e/journeys.spec.ts`, 11) — passing on production build
- [x] 6. Screenshot review at 1366/1440/1920/tablet/mobile and both themes — issues fixed
      (see dev log)
- [x] 7. Error boundary per route
- [ ] 8. Screen-reader pass with NVDA/VoiceOver — not performed (no assistive tech in the
      agent environment). Automated checks only.
- [ ] 9. Offline verification in a real browser after install — service worker build is
      verified; an airplane-mode test needs a human (instructions in docs/DEPLOYMENT.md).
