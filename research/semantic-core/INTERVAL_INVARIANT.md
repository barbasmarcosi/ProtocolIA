# Partitioned interval invariant

Source motivation: frozen WolfScheduler UC4.conflict and UC6.conflict in
experiments/five-system-holdout/wolf-acceptance.json, especially inclusive
endpoint and shared-day conflicts. The original contract, oracle and results
remain untouched. This new normalized single-day event witness is a deliberate
subset, not full UC6 approval. Multi-day membership and course/event joins
remain unsupported by this increment.

The contract declares @nonOverlapping("scope,day","start","endExclusive").
It means no two records with the same partition tuple have intersecting
nonempty half-open integer intervals. PostgreSQL EXCLUDE USING gist with
btree_gist provides concurrent integrity; 23P01 maps to 409. Existing
greaterThanField guarantees nonempty ranges. Source inclusive minute e maps
to exclusive e+1 (no arbitrary calendar/time conversion implied).
The generic primitive is restricted to one or two non-null string keys, bounded
int32 endpoints and ordinary protected CRUD/read-only graphs; no owner/tenant,
alternate writers or implicit cross-entity constraints. Existing schema
evolution is blocked for this profile until a migration gate can verify
existing records. Fresh generated builds need btree_gist installed or installable
by the database migration role.

The targeted research job exercises both real generated APIs and direct
PostgreSQL exclusion under concurrency, distinct partitions, inclusive source
boundary normalization, invalid ranges, authorization and restart. Quality
tests compile actual TypeSpec and reject malformed direct IR. No claim of
success until CI passes. This is a first set-level invariant, not a general
arbitrary EXISTS/COUNT/SUM implementation.
