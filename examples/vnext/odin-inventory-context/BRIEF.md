# Inventory pilot: source brief and boundaries

External source: https://www.theodinproject.com/lessons/node-path-nodejs-inventory-application
Reviewed 2026-12-01. Independent paraphrase, not copied solution code.

The assignment asks for related categories/items, CRUD, forms, category-specific
browsing, an explicit nonempty-category deletion choice, demo data and deployment.
Its original backend is Express/PostgreSQL. This pilot substitutes NestJS/Spring.

Demo proposals: musical-instrument catalog; immutable code/SKU; one category per
item; restrict deletion of a nonempty category; manager/reader demonstration auth;
separate reassignment capability. These are not authenticated owner approvals.

The optional storageLocation and its audited editor are later agent-proposed demo
requirements, not requirements attributed to the external assignment. No inventory
allocation, stock quantities, price policy, production IAM or deployment is implied.

Runtime evidence is recorded in PRs #199–202 and their exact CI runs. Passport
operation mappings are declarations, not assertions that tests ran or that a
business owner accepted the application. A future agent must inspect both.
