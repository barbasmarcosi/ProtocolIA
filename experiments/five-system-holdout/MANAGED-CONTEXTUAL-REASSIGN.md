# Managed contextual reassignment — internal candidate

Phase C of the roadmap. One body-only protected handoff of a relational scope reference, stacked on the contextual edit surface (Phase B). The descriptor is closed: entity, operation, the reference to move, the relational rules taken from the read scope, an optional state precondition and an explicit concurrency policy.

```
@managedContextualReassign("{\"entity\":\"ProtectedRecord\",\"operation\":\"reassignRecord\",\"reference\":\"assigned\",
  \"rules\":[{\"capability\":\"record.assigned\",\"reference\":\"assigned\"}],
  \"when\":{\"field\":\"state\",\"values\":[\"pending\"]},\"concurrency\":\"compareReference\"}")
```

## Semantics
- **Reference:** exactly one reference to the managed identity entity that the read rules already use as a relational scope (the "grant"). Keys, scalar fields, references to other entities and references outside the read scope are refused. The other relations of the record (for example its subject) cannot be moved by this primitive, and the generic CRUD surface exposes no route that writes the reference.
- **Recipients:** only enabled identities whose role holds the read gate and the grant capability. Disabled accounts, missing identities and identities of other roles are refused with 409 and nothing changes.
- **Authority:** a separate reassign capability, distinct from the read, rules, transition, create, edit, logout and administration capabilities; the caller must also hold the declared relational scope on the record.
- **Concurrency and lock order:** `compareReference`. The client sends the holder it last read. PostgreSQL first locks the recipient identity row `FOR SHARE` (so it cannot be disabled or demoted mid-handoff), then locks the resource `FOR UPDATE` with the relational predicate. The fixed order (identity, then resource) avoids lock cycles with administration. A stale expectation, a no-op (`to` equal to the current holder) or an ineligible recipient returns 409.
- **Ordering of answers:** 401 → 403 → 400 (closed body `{target, expected, to}`, three canonical lowercase UUID selectors) → 404 when the caller has no scope on the record → 409 for state, expectation or recipient. A caller without scope never learns anything about the recipient.
- **Concurrent handoffs:** callers holding the same expectation serialize on the row lock. Exactly one wins; the others re-evaluate the predicate on the locked row, have lost the scope and answer 404.
- **Result:** 204 without a body.
- **Audit:** `protocolia_context_reassign_event` stores actor, resource, operation, previous holder and new holder (`CHECK from_id<>to_id`). Audit failure rolls back the handoff.
- **Runtime:** both targets dispatch create, list, edit and reassign through the shared body-command handler (allowlisted function name, status allowlist, 204 sent bodiless); the SQL function owns authority, validation and audit.

## Native local acceptance (2026-12-15)
Contract `examples/vnext/managed-contextual-reassign-candidate` (contract SHA-256 `a88b18cd…4c91`, IR `72d9f955…51d3`) built with `npm run app:build -- … --target {nestjs,modular-spring} --passport`. The composed probe `scripts/vnext/probe-managed-identity-http.mjs` runs on disposable PostgreSQL 16 and prints `MANAGED_CONTEXTUAL_REASSIGN_HTTP_PASS` plus the identity, administration, read, transition, create, list and edit markers. The state reached is recorded in the PR.

Witnessed through HTTP: handoff moves exactly the reference and audits from/to; the former holder loses read and reassign scope (404) and the recipient gains read scope; stale and no-op expectations 409; recipients that are patients, administrators, missing or disabled 409 with no change or audit; foreign and missing records 404 before any recipient check; patient and administrator 403, anonymous 401; approved record 409; three concurrent handoffs produce one 204 and two 404; ten malformed bodies 400; generic PATCH/PUT/POST/DELETE routes on the entity and the relation are not served; audit failure 500 with no change; handoffs survive restart; logout revokes.

Unit coverage (`tests/vnext/managed-contextual-reassign.test.mjs`) adds statement and lock ordering, refusal of scalar, key, non-scope and missing references, shared or open authority, closed OpenAPI selectors with a bodyless 204, and two reassignments sharing one audit table.

## Limits
- The generated React UI does not expose contextual operations yet; pending for Phase J.
- One reference per operation; no multi-holder collections, no add/remove membership, no cascading handoff of dependent records.
- Compare-and-set on the holder, not a row version; ABA accepted.
- Recipient eligibility is role based; no per-recipient workload or availability rules.
- No iTrust2 source audit-code mapping.
