# Optical compiler — Requirements

## Introduction
Turn photographs of printed PaperOS cards or program sheets into a canonical program, with
every uncertainty surfaced to the user. Detection runs locally (zxing-wasm in a worker).

## Requirement 1 — Card encoding
1. Each card SHALL encode `PO1:` + JSON `{o,i,a,g?,n?}` + `#` + CRC-32.
2. WHEN a payload's CRC does not match THE SYSTEM SHALL reject it as `CHECKSUM_MISMATCH` and
   show where the card is in the image.
3. The printed card SHALL show category, operation, readable settings, id and checksum
   suffix. Decorative punch marks SHALL NOT be described as machine-readable.
4. Cards printed from a program SHALL carry the deck size `n`.

## Requirement 2 — Detection
1. THE SYSTEM SHALL detect multiple QR codes in one image and report each code's corners.
2. Detection SHALL run off the main thread and SHALL NOT load code from a CDN.
3. WHEN codes are missed in a first pass THE SYSTEM SHALL retry with lighting normalization
   and 2× upscaling, unless the decoded codes prove nothing is missing.

## Requirement 3 — Reading order (loose cards)
1. THE SYSTEM SHALL order cards in rows top-to-bottom, left-to-right, after compensating the
   scene's dominant rotation.
2. WHEN a card lies between rows, overlaps another card, or rows are closer than physically
   possible THE SYSTEM SHALL flag `AMBIGUOUS_LAYOUT` and require review.
3. WHEN a card is turned differently from the rest THE SYSTEM SHALL flag `ROTATED_CARD`.
4. WHEN two cards carry the same id THE SYSTEM SHALL block with `DUPLICATE_CARD` and offer
   "use as separate card" (new id) or "ignore copy".
5. WHEN fewer cards of a printed deck are recognized than its deck size THE SYSTEM SHALL warn
   `CARDS_MISSING_FROM_DECK`.
6. The user SHALL be able to correct the order manually.

## Requirement 4 — Program sheets (packages)
1. Each page SHALL carry a manifest code (package id, page n of m, count, instruction hash).
2. Order SHALL come from sequence numbers, not position.
3. THE SYSTEM SHALL report missing pages, missing positions, conflicting positions and
   mixed packages, and verify the instruction hash when complete.

## Requirement 5 — Safety
1. A scan SHALL NEVER execute automatically.
2. Payload content SHALL be validated against the registry; foreign QR codes are ignored with
   a warning; URLs in codes are never followed.

## Correctness properties
- O1 Any single-character change to a card payload is rejected (property P3b).
- O2 No silent incorrect reconstruction in the benchmark corpus: every wrong result is
  blocking or needs review.
