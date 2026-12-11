# Bounded cardinality invariants

Source: frozen CoffeeMaker UC2.limit specifies three recipes accepted and
fourth rejected without changing count. A copy of the existing partial
recipe contract adds only @maxCardinality(3). The independent synthetic
warehouse contract uses @maxCardinality(2,"warehouseCode") to test scoped
reuse, not an external holdout. Both use the same compiler and adapters.

The semantic rule constrains the total persisted row count or count per
required scalar restrict FK. An internal table keyed by scope tracks used
slots. AFTER INSERT performs a conditional atomic upsert; AFTER DELETE
decrements. A failed transaction rolls back the counter as well as source
rows. PostgreSQL serializes concurrent upserts on the same key at READ
COMMITTED. A full counter returns PZ409 (HTTP 409). AFTER triggers also avoid
counting skipped INSERT ON CONFLICT DO NOTHING rows. Identity/scope updates
and source TRUNCATE are blocked. Zero counters retained; no claim of bounded
number of historical scopes. Counter tables are internal, not HTTP resources;
privileged direct mutation or disabled triggers are outside this guarantee.
Least privilege and existing-data migrations are not covered.

Initial support: 1..1,000,000 limit, ordinary protected CRUD and existing
non-versioned plain nested creation for a limited header. Scoped field is a
required non-null FK; scope reassignment, nested limited children, other
specialized writes, field-level/owner/tenant authorization and mixed interval
or compound-reference invariants are rejected. Capacity conflicts expose
availability to authorized writers. No new workflow family.
Tests target generated Nest/Spring apps and real PostgreSQL: exact three
recipes, rollback after failed child creation, one remaining slot under
eight simultaneous requests, direct SQL, deletion/reuse, per-warehouse
isolation, multirow rollback and restart. No full Coffee approval: deletion
via HTTP of composed recipes, editing, purchasing, stock and UI remain
unverified. CI pending.
