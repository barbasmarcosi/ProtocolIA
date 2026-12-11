# Bounded collection lifecycle candidate

Native experiment only, on a copy of the current generated database. Existing
versioned replaceDetails, audit and If-Match contracts are not relaxed.
An existing plain createDetails edge with bounded typed fields and no incoming
references other than its exclusive child FK determines the mutation. Whole
collection replacement retains the parent identity and replaces mutable
header fields and child rows in one statement. Multi-delete validates all
keys, locks all parents in canonical order, rejects a missing parent before
deleting anything, then removes children and parents. Existing cardinality
triggers release slots in the same transaction. Both operations reject
collections with more than 20 persisted child rows rather than truncating.
Plain child fields are validated before writes; database uniqueness and FK
constraints arbitrate conflicts. All transaction failures roll back.
Uses parent FOR UPDATE, the same lock as existing canonical consumption.
No optimistic versioning (last successful replacement wins), automatic retry,
audit, migration, external incoming references, contextual authorization,
or generated HTTP routes. The planner records parent/child read and write
authority obligations; native SQL does not enforce them. Existing privileged
database access is outside the trust boundary. Native tests on both generated
schemas cover UC3/UC4 semantics, not original API/browser acceptance.
The frozen oracle stays unchanged. CI pending.
