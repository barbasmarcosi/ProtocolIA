# Relational collection candidate (native only)

The current batch operation accepts caller-supplied bounded positive deltas.
This candidate separates integer collection effects from source selection:
the same SQL body validates rows, applies updates in deterministic key
order, and rolls back on conflicts. The increment output is intended to
remain byte-identical. A new native-only planner consumes a parent key,
binds an existing createDetails edge plus a unique parent/target FK pair,
and selects canonical persisted quantities. It locks the parent FOR UPDATE
(conflicting with new FK key-share checks), reads at most limit+1 source
rows with FOR SHARE, rejects empty/oversized sets, and applies bounded
decrements. The source set is not supplied by a caller. A missing target or
insufficient balance causes rollback. Database privilege or disabled FK
constraints are outside scope. PostgreSQL deadlock aborts are not retried.

The plan records all three read authorities and the target write authority
but no HTTP binding exists; these are obligations for a later adapter
integration, NOT enforced by the native function. No payment, refund,
idempotency, edit/delete/reallocation of details, migrations, UI or full
CoffeeMaker approval. A native probe runs on the actual generated schema
in a disposable DB and installs the candidate function separately.
This is an engine-level experiment, not generated application acceptance.
