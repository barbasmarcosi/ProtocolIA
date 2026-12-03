# Unified ledger composition boundary — 2026-12-03

## Frozen evidence

Main 33a7e5c92dc4eea3e712cce55ede06bea3da95ab: PR #209 merged; 12/12 triggered regression workflows and all 3 focused jobs passed. Both generated disbursement targets have functional HTTP and mobile browser evidence; no complete C01–C15 gate claimed.

Candidate replay admission ca0da8d5cb16a46f360e8b098f0e8089743bcd8f passed 47194741497. Candidate journal/close 877c346757ce6bcadc0d0f89ff1e3b64acce877f passed 47201439213 plus 5 quality jobs. In that close/payment race the close won and all eight same-day payments were rejected; it does not alone demonstrate the other interleaving.

## New experiment

Branch experiment/unified-ledger-boundary starts from main. Three previously verified candidate modules are copied byte-for-byte. The test compiles existing TypeSpec, invokes both actual generators, loads their emitted PostgreSQL schemas into distinct disposable databases, and installs test-only replay + bridge SQL. It does not modify compiler, adapters, public API or UI. No generated replay or complete app claim. Exact head ebe5f87927d5f8e65f859e07e29f6bcb7bf82d26, CI 47204981532 (pending at registration).

Witness commands use a single branch clock lock, branch-global retry key, single pool, preapproved records, generated disbursement, persisted schedule rows, compensated replay postings, combined opening/disbursement/event ledger and close snapshot. Verify actual cash against combined journal, receivable against total principal outstanding at close; reject insufficient cash reversals and period-crossing commands. Both target schemas must give identical ledger totals for deterministic operations. Concurrent close/disbursement outcome may vary but must match its own snapshot. Inject final write failure after payment and cash updates, then retry.

## Boundary and decisions

The bridge is deliberately handwritten TEST code to discover the next general capability. Existing atomic command public route would bypass it; raw SQL runs as privileged test operator. It is not a valid generated unified application. Opening balance is synthetic seeded journal representation; no authorized opening command, no maker/checker, no role distinction on close, no product version binding, no independent historical reads. CreditCase state remains active; settled/open is replay projection, not yet a coordinated persisted loan state. One pool per branch, fixed priority, same-day disbursement; no separate business-date advance within open period. Do not infer full C04/C05/C06/C07/C08/C09/C10/C11 acceptance.

## Native follow-on requirements

One declarative composition profile must bind (1) existing generated command and named output collection, (2) event stream identity and immutable demand derived from confirmed append, (3) scope-wide authoritative clock, (4) account mapping and balance resource, (5) append-only journal and globally scoped idempotency, (6) workflow transitions and roles. All resource identifiers resolved via canonical IR, no raw SQL escape hatch. Reject an unprotected alternate mutation path including direct disbursement. Same transaction and lock ordering for every command, validate results against OpenAPI and persist exact original response. Generate both targets and mobile UI; independently test both lock interleavings, faults, closed boundary, historical queries and signed identity. Only then expand toward product/version/approval workflow and full preregistered benchmark. No production or productivity claim.
