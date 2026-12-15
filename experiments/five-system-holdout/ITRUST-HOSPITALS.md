# iTrust2 UC5 — hospitals as an administered catalog

Eighth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC5.md` S1, S2, E1; `TransactionType.java` codes 500–503; `APIHospitalController.java`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC5 S1 (add), S2 (delete) and E1 (format errors), together with the view, list and edit that the source controller exposes, are MERGED (PR #382, merge 4d3c0de) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. The UI page for hospitals is NOT_RUN: the catalog is API-only, like the other managed resources.

## Engine: a generic administered catalog
`packages/adapters/managed-catalog.mjs` adds five families to the managed contextual policy: `catalog_create`, `catalog_view`, `catalog_list`, `catalog_edit` and `catalog_delete`. They are not specific to hospitals. Any managed contract can declare a catalog: a resource that belongs to no account, with an opaque generated identity, exactly one unique natural key, closed scalar fields and no reference. UC9 (drugs) and UC10 (ICD codes) reuse it; see ITRUST-CATALOGS.md.

- **Declaration:** `@behavior("managedCatalog<Family>",Entity)` and `@managedCatalog("{entity,operation[,maximum]}")` on a body-only `POST`. The compiler accepts only the exact status set of each family, a non-public capability and a success body except for delete.
- **Binding:** every operation's capability must be held by some role of the managed identity. The resource carries only catalog operations, at most one per family, and must be created through its own create operation. The list is bounded (1–100).
- **SQL:** one function per operation, which checks the session and the capability, validates the closed body, locks, writes and audits in one transaction:
  - create: a natural-key clash is 409 (`ON CONFLICT DO NOTHING`)
  - view: `FOR SHARE`, 404 when absent
  - list: paged by identity in `COLLATE "C"` order, with an index created for it
  - edit: `FOR UPDATE`, 409 when the expected values are stale or the new name is taken
  - delete: 409 when stale or still referenced, 404 when absent
  Each family has its own closed audit table, which the transaction log reads.
- **OpenAPI check:** the exact DTO of each family (opaque 36-character selectors and cursors, the field schemas of the entity, the bounded page) is asserted before any SQL is emitted.
- **Runtimes:** NestJS and modular Spring add the five kinds to their closed body-command dispatch, each with its function name pattern and status set. The Spring dispatch table now uses `Map.ofEntries`, since it holds more than ten commands.
- **Passport:** the catalog module is a reviewed dependency of the sealed verifier, and the five kinds are known to the Passport.

## What the candidate declares
`examples/vnext/itrust-composed` adds `Hospital {code, name (unique), address, state, zip}` with the UC5 data formats, and five operations under `/api/hospitals/{create,view,list,edit,delete}`. `hospitals.manage` (create, edit, delete) is held by the administrator. `hospitals.read` (view, list) is held by every role, since the source controller leaves its reads to any signed-in user. Log codes: create 500, view 501, edit 502, delete 503, list 599.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
- `node --test tests/vnext/managed-catalog.test.mjs`: 6/6. It checks the binding, the SQL of each family, 17 refused declarations, 8 refused OpenAPI shapes and 3 compiler refusals.
- `node --test tests/vnext/managed-*.test.mjs tests/vnext/semantic-surface.test.mjs`: 65/65, with the family table, the log mapping (500–503, 599) and the profile order updated.
- The generated schema applies cleanly to PostgreSQL 16 (`hospital` with its unique name, the order index, five audit tables and five functions).
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on fresh builds: `catalog_create=pass catalog_view=pass catalog_list=pass catalog_edit=pass catalog_delete=pass catalog_log=pass catalog_closed=pass` together with every earlier check, EXIT 0 on both NestJS and modular Spring. It covers:
  - E1 on create: bad zip, unknown state, symbols outside the name format, an empty address, an unknown field, a missing body and a client-chosen identity (400), with nothing logged
  - 401 without a session, 403 for HCP and patient on create, edit and delete
  - a duplicate name (409) on create and on edit
  - view by any role, 404 for an unknown hospital, 400 for a non-opaque selector
  - two pages chained through `next`; out-of-range limits and a malformed cursor (400)
  - edit against stale expected values (409) and with a bad zip (400)
  - delete against stale values (409), then success (204), then 404
  - the exact log sequence `500,500,501,501,599,599,502,503` with the acting account and no secondary, and the patient's own view entry in their access log
  - the database refuses an audit row for an operation outside its family, a duplicate name and a state outside the list

## Deviations from the source, recorded rather than hidden
- **Codes:** `docs/UC5.md` lists 501–504, while the source `TransactionType` logs 500–503. This candidate follows the source.
- **List code:** iTrust2 does not log the hospital list. Every operation of this engine is logged with its own code, so the list uses 599, which is a ProtocolIA code and not an iTrust2 one.
- **Identity:** iTrust2 identifies a hospital by its name in the URL. Here a hospital has an opaque generated identity, the name stays unique, and every call is a body-only `POST`.
- **Concurrency:** edit and delete carry the values the caller last read and are refused when they changed. The source has no such check.
- **States:** the state format is the same list as UC4 demographics, which includes DC as the source `State` enum does, although `docs/UC5.md` says "50 US States".
- **Delete answer:** the source answers 200 with the name; here a delete answers 204 with no body.
