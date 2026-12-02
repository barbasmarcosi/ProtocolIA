# External inventory pilot — baseline 2026-12-01

Source: https://www.theodinproject.com/lessons/node-path-nodejs-inventory-application
Retrieved 2026-12-01. Independent paraphrase; no solution code copied.

Frozen functional requirements before implementation:
- INV-01: categories and related items, with category-specific item browsing.
- INV-02: create, read, update and delete both resources.
- INV-03: forms for creation and editing.
- INV-04: explicitly decide what happens to items when removing a category.
- INV-05: demonstration data and deployment.

The source calls for Express/PostgreSQL. This experiment replaces Express with
ProtocolIA's NestJS/Spring targets; it does not claim literal curriculum completion.

Demo design proposals, not approved business policies: musical-instrument
catalog; immutable category code and item SKU; name/description fields; one
category per item. Nonempty category deletion is restricted. Reclassification
is explicit. Existing generated manager/reader authentication is used instead of
anonymous writes. No production privileges are changed.

Acceptance: create two categories, add items, filter without cross-category
leakage, edit names/descriptions, reclassify, reject dangling references and
nonempty deletion, delete item then empty category. Browser acceptance must
separately assess the required category-to-items navigation; API success is not
UI acceptance. Deployment requires separate authorization.

## Implemented slice and evidence

PR #199 closed root multi-field editing and search-route precedence; #200 added
category navigation and browser creation/deletion. PRs #201–202 added optional
location evolution, nullable audited editing and null-safe concurrent writes.
Both targets passed real disposable PostgreSQL/mobile-browser acceptance at the
exact source and CI linked below. This is not owner or production acceptance.

Initial observed gap: both generators rejected multiple patchFields on root
entities, and the root dialog exposed only one edit. The implementation reused
existing audited operations instead of fake parents or compound keys. The
historical failures and subsequent evidence remain recorded in PRs #199–202.

## Complete practical handoff

Build with the explicit source claims and unresolved decision ledger (from the
repository root, using a fresh output directory):

```sh
npm run app:build -- examples/vnext/odin-inventory --target nestjs --out /tmp/inventory-context --passport --passport-requirements examples/vnext/odin-inventory-context/requirements.json --passport-decisions examples/vnext/odin-inventory-context/decisions.json
npm run app:test -- /tmp/inventory-context
npm install --no-save --ignore-scripts playwright@1.56.1
npx playwright install --with-deps chromium
node scripts/vnext/probe-external-inventory.mjs /tmp/inventory-context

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
