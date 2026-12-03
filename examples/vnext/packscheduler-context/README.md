# PackScheduler: external specification pilot

## Current increment — 2026-12-03 UTC

The executable sibling `../packscheduler-admission-kernel` now generates
self-enrollment and withdrawal handlers for both targets. Actual HTTP/PostgreSQL
acceptance passed for authentication, actor binding, last-seat and credit races,
withdrawal and FIFO promotion. See
[exact evidence](../../../docs/vnext/evidence/PACKSCHEDULER_HTTP_20261203.md).
This does not complete UC14/15 end-to-end: their UI and remaining workflows are
still pending. The dated review inventory below records the earlier state.


Status: SELECTED; contract draft, not a generated application.
Baseline: ProtocolIA `7ef1b54`; inspected 2026-12-02.

## Source and scope

[NC State CSC217 Lab 11 requirements](https://courses.csc.ncsu.edu/csc217/labs/11-lab/11-lab-requirements/)
is the selected source edition, not a claim about the latest edition.
Keep UC0–UC25 and the three record formats in the coverage denominator.
Do not combine rules from WolfScheduler or other PackScheduler editions.
The URL is mutable: a source-content digest is still required before declaring
the acceptance baseline frozen. No external implementation has been imported.

Why this candidate: explicit actors, alternative flows and cross-record business
invariants make it a useful independent challenge to the generator. Selection
does not mean that the specification is complete or that ProtocolIA supports it.

Source summary: registration has bounded enrollment and ten waitlist places;
withdrawal promotes the oldest waiting student. Duplicate course names and
overlapping meeting times are rejected. Faculty assignment also checks conflicts.
The original interaction uses desktop windows, files and one logged-in user.

## Coverage ledger

| Source IDs | Contract | Generated behavior | Acceptance |
| --- | --- | --- | --- |
| UC0–UC1 | Pending adaptation decision | NOT GENERATED | NOT RUN |
| UC2–UC6 | Pending | NOT GENERATED | NOT RUN |
| UC7–UC11 | Partial scalar draft only | NOT GENERATED | NOT RUN |
| UC12–UC17 | UC14/15 HTTP proposal; transactional semantics pending | NOT GENERATED | NOT RUN |
| UC18–UC22 | Pending | NOT GENERATED | NOT RUN |
| UC23–UC25 | Pending transactional semantics | NOT GENERATED | NOT RUN |
| Record formats | Partial scalar draft only | NOT GENERATED | NOT RUN |

No use case is complete. The groups enumerate all 26 IDs without removing the
hard cases from the denominator. Before functional acceptance, split them into
individual scenarios including each applicable alternative flow.

## Approved adaptation decisions

On 2026-12-02 the owner answered "Apruebo" to both proposed choices and then
authorized continuing implementation. This records conversation approval, not
external university endorsement or a cryptographic authorization artifact:

- Web multiuser application, with differences from the desktop edition documented.
- Both enrolled and waiting entries reserve credits and timetable space from
  admission. FIFO promotion does not acquire a second credit/time reservation.

Production identity-provider selection, deployment and grants beyond the source
roles remain outside this approval. No additional confirmation is needed for the
two choices above.

## Remaining questions, not inferred policies

- UC0: production identity-provider and credential migration choices.
- UC14–UC15: specify withdrawal of a waiting entry without promoting a second entry.
- UC6/UC11/UC22: effects of deletion on existing relationships need clarification.
- UC16–UC17: events appear without a corresponding event-management workflow.

These questions block their dependent behavior, not scalar modeling or analysis.
Do not silently choose cascade deletion, skip an ineligible waiting student, grant
new permissions, or substitute demo capability headers for accepted identity.
Any web adaptation must be labeled and reviewed separately from source fidelity.

## Engineering gap and implementation sequence

Inspection of `packages/contracts/lib/main.tsp` found reserve/release,
ownerIdentity, uniqueTogether and scalar constraints. Those are reusable pieces;
they do not by themselves express the complete enrollment transaction. In
particular, reserve/release is not evidence for FIFO promotion or weekly conflict
checks. A deeper adapter audit is needed before proposing new decorators.

1. Finish source pinning and rule-to-scenario mapping; resolve only decisions
   required by the next behavior. Preserve source ambiguities explicitly.
2. Specify enrollment and withdrawal as atomic domain commands. Define actor
   ownership, lock ordering and failure rollback alongside the contract. Review
   existing primitives before extending the compiler; no per-example SQL patch.
3. Generate the first complete enrollment flow on both targets. Acceptance must
   observe seats, memberships, queue order and unchanged state after rejection.
   Include competing requests for the last seat and simultaneous withdrawal.
4. Add the remaining catalog, directories, schedules and faculty workflows,
   including file interoperability or an explicitly accepted adaptation.
5. Exercise UI, Passport reconstruction and one data-preserving evolution.

The first functional milestone is enrollment through an independently checked
HTTP interface, not another standalone CRUD demonstration. Concurrent checks are
engineering acceptance for a proposed web adaptation, not attributed to the
original desktop specification.

## Draft and validation

`contracts/domain-draft.tsp` intentionally has no HTTP operations, entity
decorators or application-generation configuration. It captures only unambiguous
scalar constraints; do not point `app:build` at it as a completed contract.

`contracts/enrollment-review.tsp` adds a **review-only HTTP proposal** for UC14/15.
Its paths, response codes and actor binding are engineering proposals, not rules
quoted from the source. Web adaptation and waiting-credit treatment are approved above. No identity provider or new permission has been implemented.
The local `tspconfig.yaml` emits OpenAPI only, never ProtocolIA IR or an app.

```sh
npx --no-install tsp compile examples/vnext/packscheduler-context
node --test tests/vnext/packscheduler-review-contract.test.mjs
```

The contract distinguishes admitted/waiting results, keeps section identifiers
as strings, and does not include a student ID in caller input or expose another
student in withdrawal output. These are schema properties, not runtime security
evidence. No claim of request rejection follows from an OpenAPI field's absence.

Inspection also found `owner-unsupported-behavior` in the compiler: owned entities
currently require create/get/listPage with a restricted optional string PATCH.
Withdrawal/promotion therefore needs explicit compiler and adapter work, not
merely applying `@reserve` and `@release` to a new entity.

Direct retrieval for a raw source hash returned HTTP 403 on 2026-12-02.
The page was readable through web retrieval; raw-byte source pinning remains open.

```sh
npx --no-install tsp compile examples/vnext/packscheduler-context/contracts/domain-draft.tsp --no-emit
```

This validates TypeSpec syntax and type declarations only. It does not validate
runtime input, IR, OpenAPI, SQL, authorization, queue behavior or source coverage.
Meeting-day sets, valid clock minutes and cross-record constraints remain absent.

Observed locally on 2026-12-02: the command above passed with TypeSpec 1.17.0.
No application runtime tests were executed for the initial draft.

Follow-up validation: OpenAPI emission PASS; the focused review-contract test
PASS (1/1, local). It checks composite identity, leading zeroes, caller fields,
admission states and response shape. Application behavior remains NOT RUN.

Initial HTTP draft commit: `98b6e05`.


## Implemented dependency: inclusive field ordering

`@atLeastField("startMinute")` is available for numeric fields in the compiler,
NestJS, Spring, generated SQL and shared React form. `MeetingTimeRange` uses it
with minutes since midnight (0–1439). This is an engineering wire representation;
source-file HHMM conversion and weekly collision checks are still unimplemented.
It preserves the source's allowed equality without weakening strict comparison
in existing contracts. Exact decimal comparisons also retain lossless arithmetic.

Reproduce the focused verification after `npm run build:vnext`:

```sh
node --test tests/vnext/inclusive-comparison.test.mjs
```

This tests compiler diagnostics, both generated SQL predicates, actual Nest
validation helpers, the Spring comparison loop executed with Java, and React
form validation. These are isolated runtime checks, not HTTP/database/browser
acceptance of PackScheduler. PostgreSQL and full Spring builds were not run.
Changes between strict/inclusive constraints require a reviewed migration;
additive evolution rejects changing the existing field metadata.

Observed locally on 2026-12-02: workspace build PASS; inclusive comparison
suite 4/4 PASS; HTTP review contract 1/1 PASS; existing adapter tests 11/11 PASS;
existing date/decimal tests 18/18 PASS. The React test harness initially needed
JSX transpilation; corrected and rerun successfully. No CI/production claim.

Recommended commit: `feat(contracts): support inclusive numeric field constraints`.

The next database increment now exists in
`../packscheduler-admission-kernel`: source-declared policy and generated SQL for
atomic enrollment/withdrawal, FIFO, credit aggregation and weekly conflicts.
Both targets' SQL passed disposable PGlite execution, including injected rollback.
Authenticated HTTP commands, actor isolation at the API boundary, independent
connection concurrency and enrollment UI remain pending. No UC is marked done.
