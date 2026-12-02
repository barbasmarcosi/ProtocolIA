# Inventory: optional storage location

Demo evolution proposal: record and edit a free-text storage location for an
item. This is an additional illustrative requirement, not a requirement attributed
to The Odin Project or an approved business policy. No stock allocation, uniqueness,
mandatory backfill, new permission is introduced.

Source baseline: `../odin-inventory`. Both Item and ItemRequest add
`@maxLength(120) storageLocation?: string | null`. Existing items keep null;
clients may omit it. New items may supply up to 120 characters.

Build this contract directly with `npm run app:build --
examples/vnext/odin-inventory-location --target nestjs --out /tmp/inventory-location
--passport` (or modular-spring with a fresh output path).

For an existing disposable inventory, the acceptance probe runs db:checkpoint,
db:preflight and evolve:verified, rebuilds the app against the same PostgreSQL
volume, compares all prior category/item/audit rows, and checks old clients,
new-field persistence, bounds and read-only authorization. It also creates an item
with the new field through the generated UI. No production migration is authorized.

Run the existing external-inventory workflow, or its README commands from the
repository root. The probe defaults to this evolved source; an optional third
CLI argument selects its path. Runtime evidence is pending until CI completes.

Nullable editing increment: PATCH /api/items/{sku}/location requires both
`expected` and `storageLocation`, each string or explicit null, with matching
120-character bound. Null is distinct from an omitted property. The generated UI
has an explicit "Borrar valor" checkbox; blank text does not silently clear data.
Updates use a null-safe atomic comparison, reject stale writes with 409, and audit
actual SQL nulls. Uses existing inventory.write; reader writes remain forbidden.
Compiler negative tests and dual-target browser/HTTP/concurrency acceptance cover
this extension. Runtime evidence for this increment is pending CI.
