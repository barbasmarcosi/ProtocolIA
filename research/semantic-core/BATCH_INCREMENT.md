# Atomic collection increment

UC5.add and UC5.atomic motivate a bounded lift of scalar increment. The
contract declares the entity, integer target field and array field with
@behavior("atomicBatchIncrement",...). Each row must contain exactly one
bounded identity string and one positive bounded int32 amount. Their names
are inferred from the two distinct typed properties, not entity names.
Return {updated:int32} with the exact number of updated rows; this is a
candidate response binding (R0 attempted IngredientPage). The original
acceptance oracle is unchanged. The incoming additions shape is retained.

Both backends invoke the same generated invoker-rights PostgreSQL function
in one transaction. It validates all rows before writes, rejects duplicate
identities, orders keys consistently, updates under a bounded overflow guard,
and aborts the whole operation on a missing target or overflow. HTTP 400
for malformed requests and 409 for conflict. No automatic retry/idempotency.
The authority equals ordinary create's protected write authority, and
sensitive/owner/tenant and other specialized write graphs fail closed.
Only bounded positive int32 increments (1..100 rows). This is NOT a generic
set query, arbitrary effect language, purchase or stock decrement engine.
No UI action, migration or full CoffeeMaker approval. Composes with existing
non-versioned nested header creation and cardinality; no new CI family.
Tests include compiler and direct IR/OpenAPI negatives and generated HTTP,
concurrent reversed-order updates, overflow, rollback, direct invocation,
auth, existing cardinality and restart. CI pending.
