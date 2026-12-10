# Round zero traceability — initial inventory, not complete acceptance

Source hashes verified in research run 48647907531 job 149515005536. Coffee and Wolf pages hash-locked; TPC-C PDF version/hash locked. RealWorld and iTrust commits locked. Initial RealWorld compile was invalid as an experiment: missing build:vnext resulted in absent local package dist files. Retain original log, correct runner, do not count against generator. No full system passes. Contract work is incomplete, not a proven impossibility.

## CoffeeMaker 2.0
Source: NC State CSC326 onboarding requirements-updated, UC1–UC7. Native witness uses existing createDetails, scalar bounds, references and uniqueness. Explicit implementation-only bounds (int32, string sizes, max 20 detail rows, supplied line ID) are limitations of this witness, not source requirements. Authentication is also a deviation from the source unspecified access model. No tests copied.
| Source | Independent acceptance intent | State |
|---|---|---|
| UC1 | All six menu actions navigate and return | not run |
| UC2 | Add recipe with ingredients; reject duplicate, invalid price/units, zero ingredients, fourth recipe | partial candidate; global max not bound |
| UC3 | Delete selected recipes; concurrent deletion refresh and error | not implemented |
| UC4 | Preload and edit ingredient list and price; reject invalid or concurrent removal | not implemented |
| UC5 | Add inventory quantities for all ingredients or none if invalid | not implemented |
| UC6 | Check sufficient stock and payment; exact change; all-or-nothing ingredient deductions, no stock change on failure | not implemented |
| UC7 | Add new ingredient, reject duplicate and invalid quantity | partial candidate |

## WolfScheduler
Source: NC State CSC216 ws-requirements UC1–UC10. Required behavior: import catalog text with invalid rows skipped and missing-file retry; rename including empty title; course details with arranged times; add course with name uniqueness and inclusive minute overlap guard across courses/events; remove course; add event with title uniqueness, day/time validation and conflict; remove event; reset to default title and empty schedule; final view including total credits; export mixed CSV with error handling. Each original UC remains open. No invented UI or service behavior counts as acceptance. File import/export and overlap guard require investigation before mapping.

## RealWorld
Pinned 19 routes verified against source. Initial wire candidate includes incomplete semantic bindings. First compile infrastructure failure; next preflight fixes workspace build. External Hurl and browser suite not yet executed. No score from missing bindings.

## iTrust2 / TPC-C
All original use cases/clauses retained. Full clause-by-clause inventories and independent acceptance mappings pending. Do not count scope inventory as completed translation.

## Acquisition correction (48649225274, job 149519737469)
Coffee and Wolf raw HTML hashes changed between runs; TPC-C PDF stayed exact. No previous raw content saved, so cannot prove old vs new prose equality. Re-acquire the requirements body twice with a defined normalization, check all UC headings and freeze canonical hash in a separate reviewed change. Keep original raw digests, do not report either HTML source as locked until canonical hash pinned. Independent source failures no longer block RealWorld compilation. Coffee/Wolf probes are exploratory until source lock. Wolf partial candidate covers course detail, add/remove, duplicate names and event add/remove only; tests also record overlap, invalid minute and reversed interval. Course fixture JSON replaces catalog import for this witness only, not UC1. Denormalized caller-provided courseName, integer times, surrogate IDs, missing arranged times and permissions are witness limitations; no full approval. No engine changes.
