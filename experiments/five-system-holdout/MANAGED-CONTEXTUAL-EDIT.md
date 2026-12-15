# Managed contextual attribute edit — internal candidate

Phase B of the roadmap. One body-only protected edit on the resource already exposed by the contextual read, stacked on the merged discovery surface (PR #369). The descriptor is closed: entity, operation, an explicit list of editable fields, relational rules taken from the read scope, an optional state precondition and an explicit concurrency policy.

```
@managedContextualEdit("{\"entity\":\"ProtectedRecord\",\"operation\":\"amendRecord\",\"fields\":[\"summary\"],
  \"rules\":[{\"capability\":\"record.self\",\"reference\":\"subject\"}],
  \"when\":{\"field\":\"state\",\"values\":[\"pending\"]},\"concurrency\":\"compareEdited\"}")
```

## Semantics
- **Fields:** an explicit list of at most 8 required, non-null, non-unique scalar fields that the read projection already shows (bounded string, bounded int32, or enum). The public key, every reference, every state-graph field and the precondition field are refused, so identity, relations and the state graph cannot be edited through this primitive. No mass assignment: input keys must be exactly `target`, `expected` and `values`, and each value object must hold exactly the declared fields.
- **Authority:** a separate edit capability, held together with the read gate and each declared relational scope by at least one role; it must differ from the read, transition, create, logout and administration capabilities. The relational rules must be a subset of the read rules.
- **Concurrency:** `compareEdited`. The client sends the values it last read; PostgreSQL locks the row (`FOR UPDATE`) after rechecking session and relationship, then compares current against expected and refuses a mismatch with 409. Concurrent writers with the same expectation serialize on the lock; exactly one wins. A value changed and changed back between reads (ABA) is accepted by design.
- **State precondition:** evaluated on the locked row; a resource outside the declared states returns 409.
- **Result:** the read projection of the updated row.
- **Audit:** `protocolia_context_edit_event` stores actor, resource, operation and the names of the fields that actually changed (no values). An unchanged edit is audited with an empty list. Audit failure rolls back the edit.
- **Runtime:** both targets dispatch create, list and edit through one shared body-command handler (allowlisted function name, status allowlist); the SQL function owns authority, validation and audit.

## Native local acceptance (2026-12-15)
State: VERIFIED_NATIVE locally on both targets; CI confirmation recorded in the PR. Contract `examples/vnext/managed-contextual-edit-candidate` (contract SHA-256 `e0ca78b8…762d`, IR `09dbd119…22d1`) built with `npm run app:build -- … --target {nestjs,modular-spring} --passport`; Passport verify `PASS_PORTABLE_INTEGRITY_ONLY` on both. The composed probe `scripts/vnext/probe-managed-identity-http.mjs` ran on disposable PostgreSQL 16 (Docker Compose) and printed `MANAGED_CONTEXTUAL_EDIT_HTTP_PASS` plus the identity, administration, read, transition, create and list markers for NestJS and modular Spring.

Witnessed through HTTP: exact edit of the declared field with every other column unchanged; stale expectation refused (409) with no change and no audit; unchanged edit audited with no changed fields; three concurrent writers with the same expectation produce exactly one 200 and two 409; a decided record is not editable (409); another patient (same role) gets 404 like a missing key; operator and administrator 403, anonymous 401; moving the relationship moves the edit authority; twenty malformed or mass-assignment bodies (extra top-level keys, identity, reference and state fields inside values, empty or 81-character summary, wrong types, invalid selectors) return 400 without change or audit, and the 80-character bound is accepted; generic PATCH/PUT/POST/DELETE routes on the entity are not served; audit failure returns 500 and leaves the row and audit unchanged; edits survive restart; logout and role change revoke editing.

Unit coverage (`tests/vnext/managed-contextual-edit.test.mjs`) adds typed int32 and enum fields, statement ordering (authorization before input, lock before comparison), the closed OpenAPI value objects and projection, and two edits sharing one audit table.

## Limits
- The generated React UI does not expose contextual operations yet (also true for read, transition, create and list); pending for Phase J.
- No nullable, pattern-constrained or relation-valued edits; relation changes belong to Phase C.
- One state precondition field; no per-field authority.
- Compare-and-set on the edited values, not a row version; ABA accepted.
- No iTrust2 source audit-code mapping.
