# Inventory: optional storage location

Demo evolution proposal: record a free-text storage location when creating an
item. This is an additional illustrative requirement, not a requirement attributed
to The Odin Project or an approved business policy. No stock allocation, uniqueness,
mandatory backfill, new permission or location-edit endpoint is introduced.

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
