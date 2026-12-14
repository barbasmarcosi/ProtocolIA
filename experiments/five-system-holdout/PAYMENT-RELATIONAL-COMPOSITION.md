# Payment composition: ranked identity candidate

Source: TPC-C 5.11 clause 2.5, original holdout translation `examples/vnext/tpcc-holdout/contracts/main.tsp`, independent `payment_after` oracle and S9 local payment witness.

The S9 atomic command is scoped to one warehouse, resolves caller-supplied IDs, uses integer cents, and appends an amount-only diagnostic history. The source Payment request requires a nested customer selector (number or lower median by surname), potentially remote customer warehouse/district, decimal amount and authored History response. The current S9 profile is not equivalent.

## Implemented
The existing selected-read planner now shares its ranked candidate construction with a key-only planner. The returned descriptor includes exact input bounds, grants, selected position, 404/409 policy and serializable whole-transaction retry requirement. Existing selected-read SQL is deliberately preserved. No new HTTP behavior or SQL mutation is emitted.

## Next composition gates
1. Bind two independent roles (paying district/warehouse and customer district/warehouse) using proven FK and composite uniqueness; deny mismatched relationships. Resolve customer alternative inside the transaction, never through a prior HTTP call.
2. Establish authorization across both role graphs; do not simply disable the existing atomic contextual/neutral-scope restrictions. Define deterministic lock order, serializable retry policy, and command identity/replay without inventing source wire requirements.
3. Lower scale-two exact decimal deltas to integer minor units or exact NUMERIC with bounds; atomically update warehouse/district YTD, customer balance, paid amount, count, bad-credit data and persist actual History row. Preserve original response and errors; distinguish deliberate implementation bounds from source requirements.
4. Compose with the verified read candidate, not a domain-specific service; test local/remote, by-number/by-name, late write failure, concurrent updates, missing/ambiguous customers, overflow and recovery using independent witnesses. No claim of Payment or transaction runtime acceptance until executed.

## Independent role/effect candidate

`rankedTransactionPlan` binds independently ranked roots and required restrictive reference-derived roles, checks composite uniqueness for `only`, preserves read grants, deduplicates physical table locks and emits bound SQL for guarded exact decimal/int32 assignments. It reuses the existing integer range, row assignment and effect scheduling modules. Multiple aliases to the same entity cannot write the same physical field; lock queries order identities using PostgreSQL C collation. The plan explicitly has no mutation authority or execution binding. It is not a new HTTP behavior. Authored History creation, command authority, nested wire binding and transaction runtime remain open.

## Authored row and executable candidate

Added a candidate command binder requiring a declared operation, independent command authority, direct read grants and actual ordinary writer grants for every destination. Authored history uses a server-generated UUID, transaction timestamp, proven role references and bounded exact decimal values; it is a real row, not the former amount-only append. A PostgreSQL client executor resolves all roles, deduplicates and locks rows, applies guarded effects, inserts history and reads the response inside one SERIALIZABLE transaction. It retries only explicit 40001/40P01 failures after rollback; unknown commit outcomes are not replayed. Input is an internal normalized role/amount object, not the source HTTP DTO. Not wired into either generator. Fixture uses ordinary writers (a conservative candidate policy); server-owned history and operation-specific authorization still need review. No live DB acceptance.

Additional executor guards: an unknown COMMIT outcome discards the connection and is never retried; a failed rollback also discards it. Mock-client tests cover these branches, a late zero-row invariant, rollback, and same-warehouse key deduplication. No native runtime or database acceptance claimed.

## Source-wire binding

Added explicit path mappings from the original flat paying warehouse/district plus nested customer selector and decimal amount to the internal role/amount structure. The mapper refuses missing or unknown properties and path collisions; the executor still selects exactly one alternative and validates all values. The OpenAPI binder checks closed request/response shapes, required properties, scalar types and local schema references. Result projection can return a declared subset without exposing additional persisted state. The wrapper authenticates before normalizing input. No generated runtime binding or source TypeSpec compilation claimed.

## Compiler candidate and composed source

The new rankedTransaction behavior and decorator are checked by the compiler against the declared model shapes and by Passport against the closed graph/wire binding. The candidate `tpcc-payment-composed` preserves Order-Status and Stock-Level and adds Payment with its original nested request and response shape; added accounting fields are excluded from the original Payment customer projection. Existing HTTP generators intentionally do not support the new kind yet. The source contract and compiler test are committed but not natively compiled. History ordinary creation is a diagnostic authority, not the final server-owned policy; bad-credit text behavior, portable runtime and database acceptance remain open.

## Shared PostgreSQL lowering candidate

A single static PL/pgSQL function now lowers the checked plan and original nested wire mapping. It requires SERIALIZABLE isolation, validates closed JSON objects and scalar bounds, resolves alternatives and references, locks unique rows in physical order, executes guarded assignments, inserts History and returns the declared projection. SECURITY INVOKER and explicit PUBLIC revoke; no executable SQL from request or descriptor. Both adapters can call the same function using bound JSON, with the same grant checks and explicit retry/error policy. SQL structure is tested in isolation only: live PostgreSQL compilation/execution and HTTP wiring are still required.

## Both HTTP adapter bindings

Both generators now emit the same ranked-command DDL and a minimal manifest containing only the checked function and required grants. Nest executes on one pooled connection with explicit serializable BEGIN/COMMIT and bounded whole retries; Spring suspends the existing dispatch transaction with REQUIRES_NEW and runs the function through a serializable TransactionTemplate. Both deny unsupported routed database contexts and enforce authenticated capabilities before SQL. The Spring candidate consumes a second pool connection while dispatch is suspended; pool sizing and contention require validation. A native generator test is committed, not executed. No live PostgreSQL/HTTP acceptance yet.

## Composed acceptance prepared

Existing protocol-selection HTTP witness now recognizes `TpccPaymentComposed`, retains Stock-Level/Order-Status cases and adds local and remote payments, independent Python monetary oracle, grant denial, bad body/amount/alternative, missing customer, late overflow rollback and concurrent serialized effects with history count. The existing workflow's protocol-selection step runs the composed candidate and separate ticket example. Reviewed diff selects semantic witnesses and existing atomic smoke; no new workflow or credit suite. Pending actual execution. The candidate is deliberately incomplete for bad-credit data and server-only History policy, and must not be called full Payment acceptance.

## First native campaign (PR #359)

Both NestJS and Spring generated and started the composed candidate and reached the real Payment endpoint. Stock-Level passed; the initial Payment assertion expected C2 but the prior Order-Status case had inserted C7 (AARON), changing the lower median from BOB to ALICE (C1). Both returned C1 correctly. The acceptance now derives the expected identity from the independent Python oracle on the actual fixture, verifies C1 explicitly, and checks C2 remains unchanged. Quality 49365451109: 601 passed, one failed at the direct emitter object boundary; normalize the emitter result through the same JSON serialization used by the CLI before checking/generating. This explanation is a hypothesis until the next native run. Research 49365451133 PASS. Integration 49365451524 failed, so no Payment acceptance yet. The original monetary, rollback and concurrent assertions remain mandatory.

## Second native campaign (PR #359)

Quality 49367786482 and Research 49367786559 PASS. Integration 49367786692: both real HTTP jobs (151932194690 and 151932194834) reported `RANKED_PAYMENT_HTTP_PASS` with all three concurrent payments committed, `WINDOWED_DISTINCT_HTTP_PASS`, `PROTOCOL_SELECTION_PASS` for TPC-C and tickets, and original RealWorld HTTP regression. Atomic composition native 151932194236 PASS. Actual tested merge engine `36dfb23c3718609c8b1fb41da6da83ed8c828264`. Only the final gate failed: it did not permit the selector's witness+atomic smoke combination. Define a distinct ranked-composition focus with exactly these required witnesses and mandatory atomic smoke, leaving existing gates intact. Do not report full Payment: bad-credit and server-owned history remain separate. No merge until green gate.


## Server-owned history candidate

Separate branch `feat/ranked-server-owned-history` adds an explicit `create.serverOwned: true` policy. It rejects direct History mutations and unreviewed indirect write families, requires the actual writer grants of updated resources plus command authority, and permits read-only history endpoints. Both generators recognize the server-authored entity without requiring a create route. The composed TypeSpec no longer exposes createHistory; the HTTP witness requires an attempted manager create to fail and history count to stay unchanged. This is an API/graph policy, not database privilege isolation; the ordinary application database role still owns its generated tables in the default deployment. Native generation and real HTTP proof remain pending.

## Conditional bounded text candidate

The ranked transaction planner accepts an optional closed textEffects list. Each effect condition compares a declared required text field with a safe constant; the destination is a required bounded text field; prefix operands are locked role scalar fields that cannot be mutated by the command, or exact decimal amounts. PostgreSQL concatenates the operands, prepends the old value and truncates by character count. Both candidate execution paths share the same SQL. The command binder includes the text fields in its integrity checks. TPC-C candidate sets credit/data and binds customer number, customer district/warehouse, paying district/warehouse and amount, with BC-only modification and 500-character truncation; GC remains unchanged. The original response projection is unchanged. This uses warehouse public identities rather than asserting a complete physical TPC-C schema. Native and real HTTP verification still pending; separate from the successful monetary candidate.

## Acceptance of the extensions prepared

Core #359 merged at `6b256bb` after all three required runs succeeded. Extension tests additionally reject indirect create behavior on the server-owned profile, require no History POST in the emitted API, check BC data against an independent Python witness on two payments, enforce length 500, compare home resources, verify actual history GET, and check rejected remote payment preserves the entire BC customer and accounting state. GC data remains unchanged after concurrency. New exact reviewed scope preserves atomic and semantic HTTP witnesses. No new workflows. The history guard is application-level, and the candidate still does not claim a physical TPC-C schema or full performance/terminal conformance.

Credit now uses the existing TypeSpec string-enum profile (`GC`/`BC`); the conditional binder checks enum membership and the probe rejects invalid credit at ordinary creation. History GET comparison checks the same instant at the command's millisecond precision and all other fields exactly (ordinary GET may retain microseconds). These changes are pending native acceptance.

## First extension campaign

Quality 49371349237: 604 PASS, 1 FAIL. The existing string enum profile only permits lowercase portable enum values; the source GC/BC strings were correctly rejected by the compiler. Preserve uppercase source values via the existing portable pattern `^(GC|BC)$` and explicit length 2, with database constraints and ordinary wire validation. The text condition binder verifies membership for finite literal patterns without evaluating arbitrary regular expressions from IR. The negative invalid-credit HTTP assertion is retained. Native rerun required; no relaxation of enum semantics.


## Extension integrated

PR #360 merged at 2a185f1f3dc676668ed5dfda05831fc51433308c after Quality 49372074121, Research 49372074294 and Integration 49372074226 succeeded. Both HTTP jobs reported RANKED_PAYMENT_HISTORY_CREDIT_PASS and RANKED_PAYMENT_HTTP_PASS concurrent_commits=3. The bounded candidate is integrated; full source compliance (including terminal output and physical layouts) is not established. New-Order and Delivery remain open.
