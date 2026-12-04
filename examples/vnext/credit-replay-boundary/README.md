# Credit replay boundary

Extends the cumulative disbursement fixture with contract-declared historical payment and reversal commands. Same scoped resource graph and outcome storage; sequence and received are locked state, schedule is exact and declarative, posting differences are append-only. No separately seeded replay book. Both operations must agree on the shared history profile. Initial fixture data is operator-seeded; period close, full origination, read-side per-event allocation and unified ledger remain outside this slice. Candidate requires actual two-target runtime verification.

## Period close candidate

The contract now declares a separate period command on the same scoped cash pool. It seals the current business day, advances exactly one day, uses the existing immutable command outcome for idempotency, and shares the pool lock with repayments and reversals. The generated tests cover unauthorized close, stale/future date, sealed payment and reversal, close/payment concurrency, and the mobile form. This is a day-boundary primitive, not yet the required delinquency snapshot or unified accounting report. All results remain pending until both generated targets pass.

## Originator / checker candidate

The fixture now admits draft -> submitted -> approved/rejected using three declarative commands. The checker identity must differ from the immutable submit outcome actor. This is a preseeded draft boundary, not yet product-version or customer creation. Both generated targets use two distinct authenticated identities in the same scope; the existing cross-scope tests run before switching the disposable scoped credential. No new workflow.

## Master data and creation candidate

Generated atomic creation accepts synthetic customer, immutable product-version registry, and application with scoped linked customer/product/pool. Compound (branch,family,version) uniqueness and exact outcome replay; terms copied from locked product version in the fixture, never from applicant-controlled fields. Draft state and zero receipts/sequence are compiler-checked; disbursement initializes effective day from locked pool business day. The older replay vectors seed master records, while origin acceptance creates master records and drafts through actual HTTP. Still no initial institution/cash journal, unified ledger or delinquency report. Candidate unverified until both backends pass.

## Opening and unified ledger candidate

The opening command requires zero balance, current open date, separate capability and no earlier posting outcome on the same pool. It records debit CASH / credit EQUITY. The compiler checks an explicit four-source journal mapping; historical disbursement codes are normalized to the same chart as repayment/reversal. Generated SQL views expose normalized journal and balances to the database, not an external read API. The independent test-only oracle reconstructs every committed loan and journal entry from the disposable generated database, checks exact schedules and per-pool cash, and detects deliberately induced one-unit drift. Existing pools/branch are still operator-seeded at zero. Delinquency close snapshot, authenticated report API and load remain pending. No new workflows.

## Immutable closing snapshot candidate

The scoped period command persists four exact measures under the existing pool lock: overdue amount, total outstanding, delinquent count and active count. Due dates strictly before the closed day count as overdue (frozen oracle rule). Schedule rows are joined to the disbursement outcome; oldest-installment-first allocation means net received is sufficient for aggregate overdue amount. The profile checks its schedule and scope against replay; the outcome preserves the historical closing snapshot, and the existing pool read exposes the latest one. The independent oracle checks every historical close after subsequent payments and reversals. Per-loan interactive schedules and dedicated historical report API remain outstanding. No new workflow.

## Acceptance load and restart candidate

The existing disposable runner now runs a small 10-loan/5-client smoke and then verifies the database restart with exact original command retry and independent reconciliation. The research workflow's explicit `credit-load` suite runs 1,000 loans, 100 concurrent logical HTTP clients, 10 pools and 10 deterministic event rounds (10,000 payment/reversal events), plus real HTTP creation, submission, approval, disbursement, exact retries and period closure. It requires at least 100,000 actual persisted rows, records per-phase p50/p95/p99, failures/retries, host and PostgreSQL usage, and checks every journal and schedule against the independent oracle after restart. Logical clients share synthetic authorized credentials; this is not a 100-distinct-identity security claim. Full run opt-in only; no extra workflow and no performance claim before results. Structural branch/pool setup remains disposable seeded data.

## Browser lifecycle acceptance

A second mobile Playwright witness uses distinct same-branch maker and manager browser sessions to create a customer and immutable product, originate and approve a draft, open cash, disburse, inspect generated installments, pay off, reverse, repay and close the period. A read-only browser reloads the protected record and checks no command panel is exposed; database reconciliation and actor audit follow. The historical schedule and postings are shown in command results; a dedicated historical read API is still absent. Full load can be explicitly requested by `ci:credit-load` PR label or manual research dispatch; no new workflow. Existing small load still runs in integration.

## Database connection recovery

The small Spring workload completed and recovered after PostgreSQL restart; the NestJS workload and initial reconciliation passed but its HTTP process became unreachable. Nest's five pool construction paths lacked an idle-client `error` listener. The candidate installs one before first use (pg handles eviction/reconnection), logs only a bounded error code, and does not automatically retry writes. The acceptance runner now checks container ID, start time and restart count before/after the database restart. This diagnosis is based on source and observed failure; the fix requires rerun. No application restart may substitute for recovery.

## Guarded scope metadata evolution candidate

Only an optional nullable plain-text field on the existing read-only scope entity is admitted; exact IR aside from that field, generated atomic SQL, scope, authority, request/response behavior and all financial constraints must remain identical. The ordinary unverified evolve command refuses this profile. The existing checkpoint/preflight/evolve:verified sequence is exercised by the explicit `credit-evolution` research suite: real generated data, independent isolated rehearsal, negative financial policy change, preserved V1, deployment on the existing disposable volume, exact historical row snapshot and replay, portable Passport verification. Scope metadata remains read-only in this profile. No claim of successful migration until the two target executions pass.

## Protected historical reads candidate

Closed `atomicHistory` behavior binds to an existing immutable command collection, canonical journal or verified period outcome. Generated GET operations use session scope, protected parent existence, all related read capabilities and one bounded statement snapshot (limit 1–50, offset 0–1,000,000). Missing/foreign records both return 404; unknown/duplicate query parameters are rejected. Schedule, pool journal and historical close pages are available without retrying mutations. Browser test reloads and reads them as an independent read-only operator; verifies pagination, isolation and exact stored amounts. No arbitrary SQL or domain hardcoding in runtime. Candidate not verified yet.
