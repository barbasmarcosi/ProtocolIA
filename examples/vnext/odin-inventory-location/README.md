# Inventory: optional storage location

Demo proposal: record and edit a free-text storage location for an item. This is
an illustrative addition, not a requirement attributed to The Odin Project or an
approved owner policy. No stock allocation, uniqueness or mandatory backfill.

Baseline: `../odin-inventory`. Item and ItemRequest add
`@maxLength(120) storageLocation?: string | null`. Existing items keep null and
old clients may omit it. PATCH /api/items/{sku}/location requires explicit
`expected` and `storageLocation`, both string or null with matching constraints.
Missing properties are invalid. Existing inventory.write is reused; no new grant.

The UI exposes an explicit “Borrar valor” checkbox. Blank text does not silently
clear data. Null-safe atomic comparison rejects stale writes with 409; successful
changes audit actual SQL nulls. Tests cover browser null → text → null, concurrent
writers, malformed input, reader denial, persistence and data preservation.

The disposable baseline probe runs db:checkpoint, db:preflight and evolve:verified
against the same populated PostgreSQL volume, then exercises this new contract.
This does not authorize any production migration.

## Complete practical handoff

Build with the explicit source claims and unresolved decision ledger (from the
repository root, using a fresh output directory):

```sh
npm run app:build -- examples/vnext/odin-inventory-location --target nestjs --out /tmp/inventory-context --passport --passport-requirements examples/vnext/odin-inventory-context/requirements.json --passport-decisions examples/vnext/odin-inventory-context/decisions.json
npm run app:test -- /tmp/inventory-context
npm install --no-save --ignore-scripts playwright@1.56.1
npx playwright install --with-deps chromium

```

Use `modular-spring` with a separate output path for Spring. The full evolution
probe starts from **odin-inventory**, not from the already evolved variant.
The external-inventory workflow now supplies both Passport inputs explicitly;
bare --passport produces source-only documentation and does not satisfy the
context-aware inventory acceptance probe.

In the generated app, begin with AGENTS.md and PROJECT_HANDOFF.md. The Passport
contains declared requirement-to-operation mappings and open decisions. Source
requirements are unverified; demo location assumptions deliberately claim no
executable requirement coverage. Generated `verification: NOT_RUN` is retained:
CI evidence lives separately, and no generated document grants owner approval.
Verified evolution preserves these exact inputs and regenerates documentation
against the new IR. A new unmapped operation remains visible for later review.

Runtime editing/evolution already passed both targets at `adbb5e0` in
[CI 46812168277](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46812168277).
Context-preservation evidence for this increment is recorded in its PR after
execution.
