# PaperSync, PaperHistory and portable packages — Requirements

## Requirement 1 — Round trips
1. Printing then scanning a program SHALL reproduce the same instruction ids, ops and
   normalized settings (semantic hash equal).
2. Node positions are not part of the program; layout differences SHALL never count as
   changes.
3. WHEN a scanned deck carries the id of a program on this device THE SYSTEM SHALL offer
   "Compare & update" with a diff, or "Save as copy". Updating SHALL first store the current
   version as a save point.

## Requirement 2 — Version history
1. Revisions are created on create, scan, import, restore, explicit save point, run (if
   semantics changed) and when leaving the editor with changes.
2. THE diff SHALL match by instruction id and report added, removed, moved (LCS), modified
   settings and control-flow cards affected, plus whether behavior is identical.
3. Restoring SHALL never overwrite without first creating a save point. No automatic merge
   is claimed or provided.

## Requirement 3 — Packages
1. `.paperos` files contain the canonical program, manifest (inputs, datasets, forms,
   capabilities), program hash and instruction hash; import re-validates and rejects a
   mismatched instruction hash.
2. Printed packages carry a manifest per page; another device SHALL reconstruct the exact
   program from the pages alone and verify it.
3. Datasets and credentials are never embedded; required datasets are listed by name.
