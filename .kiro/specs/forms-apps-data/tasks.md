# Forms, apps, data — Tasks

- [x] 1. Form schema, layout, SVG, corner and schema codes (`forms/forms.ts`)
  - Defect found by sample generation: 22 mm JSON schema code undecodable; replaced with
    compact array encoding, ECC L, 40 mm, density check.
- [x] 2. OMR with homography alignment (`forms/omr.ts`)
  - Verified: `tests/optical/forms.test.ts` (5, synthetic): full survey read, double/partial
    marks flagged, unknown form via embedded schema, missing corner rejected.
- [x] 3. PaperForms UI: builder, print, scan + verify, submissions, sample submissions
  - Verified: e2e "PaperForms" journey.
- [x] 4. PaperApps renderer and runner — Verified: e2e "PaperApp" (rush + support = 1168.20).
- [x] 5. Dataset import/inference (`data/datasets.ts`), Data Lab pipeline builder
  - Verified: e2e "data lab pipeline", templates integration tests against an independent
    calculation.
- [ ] 6. OMR on real printed and photographed forms — needs a human.
