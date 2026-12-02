# Portable packages

A PaperOS program can travel in two equivalent forms. Both contain the same canonical program.

## Printed package (Print Studio → Package)
- Every page: a manifest code with package id, page number, page count, instruction count,
  first 16 hex of the instruction hash, program id and name.
- 21 numbered instruction codes per A4 page, each with its sequence number.
- Scanning: photograph all pages (any order, any number of photos). PaperOS groups by
  package, reports missing pages and positions, merges duplicate photos, rejects two
  different instructions at one position, and verifies the hash. "Checksum verified" means
  every instruction was read and matches what was printed.

## Digital package (`.paperos`)
```json
{ "format": "paperos.package", "formatVersion": 1,
  "program": { "format": "paperos.program", "schemaVersion": 1, "id": "…", "instructions": [ … ] },
  "manifest": { "inputs": [ … ], "datasets": [ { "source": "expenses.csv", … } ], "forms": [], "capabilities": ["export"] },
  "programHash": "<sha-256>", "instructionsHash": "<sha-256>", "createdAt": "…", "generator": "PaperOS 1.0" }
```
Import validates with zod, re-normalizes the program, and rejects the file if the
instruction hash does not match. The embedded manifest is informational; PaperOS
recomputes it.

## Dependencies are listed, never embedded
Datasets and form submissions are not printed or packaged. The manifest lists required
dataset slots (e.g. `expenses.csv`); the recipient attaches their own file when running.
Credentials cannot be expressed in PaperCode at all.

Sample packages: `public/samples/packages/*.paperos` (one per template).
