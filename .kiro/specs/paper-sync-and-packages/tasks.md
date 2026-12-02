# PaperSync and packages — Tasks

- [x] 1. Diff by stable id with LCS move detection (`versioning/diff.ts`) — Req 2.2
  - Verified: P7, P8; e2e rearranged deck shows 2 moved / 1 changed.
- [x] 2. Revisions in IndexedDB with policies (`db/repo.ts`) — Req 2.1
- [x] 3. Version History UI with compare and safe restore — Req 2.3
- [x] 4. Compare & update after scan with pre-update save point — Req 1.3
- [x] 5. `.paperos` create/import with zod validation and hash check — Req 3.1
  - Verified: P6 (all templates round-trip; tampered op rejected).
- [x] 6. Printed program sheets with manifests (`print/sheets.ts`) — Req 3.2
  - Verified: two-page synthetic package reconstructs with verified checksum; missing page
    detected; e2e sample sheet verified in browser.
- [ ] 7. Cross-device test with a real printout scanned on a second machine — needs a human.
