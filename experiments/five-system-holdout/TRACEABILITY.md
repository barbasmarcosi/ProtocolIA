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

## First actual run 48649851813, job 149521979204
Canonical Coffee and Wolf texts equal on two downloads despite raw HTML hash drift; canonical digests now pinned in sources.json, require next successful re-verification. TPC-C raw digest unchanged. RealWorld actual compiler: 15 missing-behavior diagnostics, 19 routes present, no full build. Missing translation is not evidence of impossibility. Coffee original recipe partial blocked, build log retained in artifact; existing assertCreateDetails explicitly rejects a child FK other than parent relation (secondary ingredient FK), relevant source packages/adapters/create-details.mjs; exact diagnostic not in console, do not claim confirmed causal attribution until log inspected. Separate ingredient witness retains original blocked candidate and isolates UC7. Wolf generated NestJS ran 13 checks, 10 passed (3 fixture checks), failures: inclusive event/course overlap, reversed time, invalid minute accepted (201). No full UCs passed based on HTTP-only partial witness. Existing greaterThanField is strict while source permits equal start/end, so don't change rule to strict. Investigate minute-of-day encoding and same-minute conflict with separate acceptance tests. All full systems remain NOT_APPROVED.

## iTrust2 complete UC inventory (source pinned docs/UC1.md through UC14.md)
| UC | Required scope / acceptance focus | Current evidence |
|---|---|---|
| 1 | Admin lifecycle, role/active status, credential confirmation and log codes | pending |
| 2 | Login/logout, inactivity, account/IP temporary locks and repeat bans, logs | pending |
| 3 | Read/write/auth transaction codes, actor, secondary subject, timestamp | pending |
| 4 | Self and contextual HCP demographics, field validation, logging | pending |
| 5 | Add/delete/view hospital, formats, role and logs | partial registry candidate |
| 6 | Patient requests/list/delete; HCP approve/decline/upcoming; role and notification | pending |
| 7 | HCP document visits with related patient/hospital and metrics; patient read-only | pending; source references absent UC21/22 must be resolved, not discarded |
| 8 | Calendar-age-dependent required metrics, exact ranges, edit, patient read | pending |
| 9 | Drug catalog, visit prescriptions, dosage/date/renewals, patient history, logs | partial registry candidate |
| 10 | ICD catalog, visit diagnosis, patient history, logs | pending |
| 11 | Password change/confirmation, email reset, expiration/errors | pending |
| 12 | HCP patient edit, unsaved-change warning, valid/invalid fields | pending |
| 13 | Recent ten and date-filtered personal access log, invalid range | pending |
| 14 | Tracked email for password/appointment/lockout events | pending |
Global Requirements.md NFR1–5, C1–8 remain separate open gates (including stack deviation, private MID not URL, validation aggregation, coverage, deployed tests). Only synthetic data. Registry surrogate code and generic Basic demo auth are witness deviations, not UC1–3 implementation. No audit acceptance yet.

## TPC-C 5.11, February 2010
Source https://www.tpc.org/tpc_documents_current_versions/pdf/tpc-c_v5.11.0.pdf. Logical contract draft includes all nine table categories and five transaction signatures; incomplete table layouts/keys, tax/customer fields, generated IDs, terminal I/O and semantics; do not treat this as full translation. Detailed original clauses remain mandatory; no substitute transaction.
| Clause | Acceptance intent | Current evidence |
|---|---|---|
| 1 | Full logical schema and referential invariants | initial model |
| 2.1–2.3 | Terminal inputs/outputs, transaction requirements | pending |
| 2.4 | Atomic order creation with 5–15 lines, remote stock and invalid-item rollback | signature only |
| 2.5 | Payment updates customer, district and warehouse, history and name resolution | signature only |
| 2.6 | Read latest order and lines via ID or name | signature only |
| 2.7 | Deferred per-district oldest-order delivery, effects and completion log | signature only |
| 2.8 | Count distinct low-stock items from last 20 orders | signature only |
| 3 | Atomicity, consistency, isolation, durability tests | pending |
| 4–6 | Population, scale, workload, latency, terminal/driver profile | pending |
| 7–9 | Pricing, disclosure, audit | pending; separate from functional approval, no official metric claim |
No normative TPC-C compliance or throughput claim. All five signatures explicitly unbound rather than assigned a misleading CRUD behavior.

## Verified run 48655034251, job 149540382632
All 5 source identities now verified (Coffee/Wolf canonical SHA256, TPC-C PDF, RealWorld/iTrust pinned commits; iTrust commit initially fetched via connector). Original Coffee recipe build blocked, isolated ingredient registry built and passed 4/4 checks. Wolf repeated same 10/13 including 3 fixtures; overlap/reversed/invalid minute admitted. iTrust registry blocked; source inspection confirms compiler explicitly restricts domain patterns to YYYY-MM, but exact build diagnostics must be retained and printed before attributing the particular run. TPC-C five missing-behavior diagnostics; RealWorld 15 missing-behavior; neither is a proof of lack of expressivity. Quality and integration passed. No complete system approved.

## Next contract-only attempts (no generator changes)
Coffee full use-case server signature inventory (UC1 menu, UC2 create with detail, UC3 multi-delete, UC4 edit, UC5 batch inventory, UC6 beverage order, UC7 ingredient registry). Explicit unbound operations, not complete semantic translation or original UI. Wolf full server signature inventory adds import, rename, reset, final and export, retaining original conflict and file semantics as acceptance gaps. API choices are internal design, not imposed by upstream desktop specification. RealWorld four previously bound routes isolated to avoid 15 unrelated missing-behavior diagnostics; keep same wire declaration; if refused identify exact contract mismatch. Original 19-route candidate unchanged.

Wolf interval candidate normalizes start to 0..1439 and stores inclusive end as exclusive boundary 1..1440, with strict greaterThanField. This preserves valid equal-minute event; no time parsing/formatting implementation or UI added. Original invalid HHMM still unimplemented; normalized bounds only. Add rename incl empty, forged denormalized course name, and same-minute conflict witnesses; do not remove earlier failing tests. This representation is a contract alternative, not requirement relaxation. New contract attempts do not justify scoring any untested full UC as pass. Report actual diagnostics for all blocked builds rather than hide behind artifacts.

## Verified run 48657889355 (job 149550543482)
Quality and integration passed. Coffee partial precise compiler error protocolia-invalid-create-details. iTrust pattern errors confirmed five (name/address/state/zip/NDC). RealWorld isolated four routes compile but are not wire/runtime approved. Wolf interval witness 15/18 (3 fixture checks); reversed/boundary rejected, equal original minute and midnight accepted; overlap 201, empty title 400, forged courseName 201. Full Wolf attempt 4 unbound operations; Coffee attempt 6 errors (one invalid detail + five unbound). TPC-C five unbound. No full system passes.

## CoffeeMaker full gate
30 grouped criteria preregistered in coffee-acceptance.json from UC1–UC7, 23 API groups and 7 browser groups (browser not yet implemented). Full build attempted via original CLI with Passport, no generated code edits. On build refusal record all 30 BLOCKED_BUILD, not 30 failing business tests. If deployed, run actual API tests with state readback and original expected business rules; test-only transport design, no fixture code implementing behaviors. Purchase refund mapped explicitly to a numeric response field; API is local contract design. Browser, concurrency with simultaneous requests (stale state scenarios are sequential independent requests), auth/UI, original menu must still be verified. Test state setup dependencies may cascade; per-case results are not independent pass estimates. A compiler-only differential removes one FK in a transient diagnostic contract, NEVER deploy or accept that variant. If the result is not a one-variable causal witness, investigate rather than claim attribution. No generator modifications. This is a complete acceptance inventory, not a complete working system.

## Verified run 48659849899 (job 149557527003)
Quality and integration success. Exact one-variable differential: original @createDetails with second Ingredient FK exit1 protocolia-invalid-create-details; remove only secondary FK exit0. Confirms compiler restriction causally. Removal invalidates source integrity and is never approved. Full CoffeeMaker build exit1 with 6 diagnostics; all 30 acceptance groups BLOCKED_BUILD, not failed and not executed. No full system approved.

## RealWorld acceptance attempt
Source pinned 4248dbe042138a357578c15a655a38c12abba353. Upstream response documentation and Hurl agree list articles exclude body (since 2024-08-16); initial TypeSpec incorrectly included it; use ArticleSummary for lists/feed, preserve article detail. If OpenAPI conflicts with prose/tests record discrepancy rather than change external tests. Audit exact 12 Hurl files and 12 Playwright spec files with SHA256 and original runner/selector hashes. Actual app:build with Passport for full 19-route candidate and isolated four-route candidate (compile pass alone was not delivery). Do not conflate failure of full build with runtime assertions. On successful generated deployment, direct public empty-list witness, then execute official Hurl files unchanged against disposable loopback, original runner and distinct UID. No proxy, handwritten app logic, or modifications to expected assertions; report file-level statuses, not request-level pass rates. Browser specs inventoried but not executed; tool unavailability explicit. Partial candidate never counted as complete system even if individual Hurl files pass. Hurl installation via distro package may not be available/compatible; report tooling separately. Engine remains frozen.

## Run 48661491160/48661491274
Research runner stopped on erroneous 12 Hurl file assertion (actual 13; source git tree verified, 12 browser specs). Distro apt hurl unavailable. No external acceptance executed. Fix inventory and use official Hurl release 7.1.0 Linux x86_64 pinned SHA256 bed802fea307d330d899935e76614ae1d9bdd1b3139e5cf77cb717033260880c (release asset digest); no tests edited. Integration two Spring jobs failed on Maven Central HTTP429 dependency downloads, not a demonstrated code regression; quality passed. Preserve original run evidence; new run requested only once after batched change.

## Wolf full gate
28 grouped criteria across UC1–10 (18 API and 10 browser groups), 17 API groups implemented in probe-wolf-complete.mjs; exact mixed CSV export and 10 browser interactions NOT_RUN until implemented, no approximate acceptance. Full normalized contract retains four unbound import/reset/final/export operations; existing interval and rename candidate preserved. Build via original CLI and Passport; all 28 BLOCKED_BUILD if not generated. If deployed, compare state and original expected behavior (fixture courses are test setup only; UC1 import still tested independently). Source-specific CSV layout needs verification, arranged data mapping and original desktop constraints still open; normalized time bounds are not validation of source HHMM input. Partial acceptance results must not become full system approval. Engine unchanged.

## Verified run 48663481435 (job 149570297635)
RealWorld full actual build blocked on 15 unbound operations; all 13 official Hurl and 12 browser files BLOCKED_BUILD. Four-route candidate actual app:build failed on mandatory health operation (semantic compiler passed). Preserve that baseline; separate health-only diagnostic candidate added, not a source route or full approval. Hurl pinned binary downloaded successfully, execution still not reached. Full Wolf normalized build blocked on import/reset/final/export, 28 grouped criteria BLOCKED_BUILD. Coffee exact second FK causal witness reproduced. Quality passed. Integration 48663481496 one Spring job failed Maven Central HTTP429, gate failed; no demonstrated application regression. No complete system approved.

## iTrust2 original features and contextual witness
Pin all 14 UCs, global requirements and 11 original Cucumber feature files by actual SHA256, count scenario declarations (not expanded outlines). No original UI step adaptation yet. UC6 contract witness uses authenticated patient owner, provider string and distinct decision capability. Direct test of patient request, ownership, unrelated read denial, unauthorized patient decision, assigned HCP read and approval; source also requires appointment types, format, deletion, filtered views and audit codes/email, not satisfied here. Generic owner-only read may prevent legitimate HCP access; witness must record both desired success and negative behavior, not weaken patient privacy. Provider is test account name, no claim of dynamic account provisioning or provider registry. Clinical data synthetic only. 

## TPC-C selected oracle and full build gate
Pure Python reference functions for stock threshold branch (2.4), last-name lower median (2.5/2.6), payment deltas, latest order, oldest pending delivery and distinct last-20 stock counts (2.8), six test groups. Exact tie ordering for equal first names uses deterministic ID only for the witness; not claimed normative. Not a full database implementation, no generated acceptance or ACID claim from oracle self-tests. Actual app:build with Passport for original logical candidate, full clause gates BLOCKED_BUILD on refusal. Remaining complete schema, remote transaction effects, workload, browser/terminal, ACID and independent generated differential still required. Engine unchanged.
