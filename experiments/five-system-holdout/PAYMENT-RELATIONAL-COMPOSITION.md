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
