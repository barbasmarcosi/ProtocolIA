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

Initial evidence: NOT EXECUTED. INV-04 needs owner review; INV-05 deployment
not authorized. No claims of full requirement coverage before execution.

## First observed gap

TypeSpec and official OpenAPI compile. Both generators reject multiple patchFields
on Category/Item because they allow multiple field edits only for createDetails
children. The generated main detail dialog also exposes only one patchFields
operation. patchTogether cannot substitute: it requires compound-key fields.
Do not add a fake parent or artificial unique key to bypass this limitation.

Required product increment: general independent field editors on root entities,
with matching authorization and audited updates in both targets and generated UI.
The accompanying HTTP probe is an acceptance oracle, NOT observed passing evidence.
Category navigation, browser forms, deployment and an evolved requirement remain
unverified. This pilot is not complete. Demo inventory.assign is a proposed
independent reassignment capability, not production permission approval.

## Root editor implementation in progress

Both generators now accept up to three distinct audited root field edits,
reusing the existing expected-value backend operations and manifest options.
The shared detail UI selects an authorized field, submits its original expected
value and retains existing conflict reporting. Adapter generation passed locally
for both targets; actual HTTP/browser acceptance must pass before completion.
The earlier gap above records the baseline, not the proposed final behavior.
