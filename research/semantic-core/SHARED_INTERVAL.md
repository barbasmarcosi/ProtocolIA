# Shared interval invariants

Extend existing nonOverlapping with an optional group and a finite member
alphabet. A group joins direct intervals and intervals reached through a
single required identity reference. The initial implementation requires two
partition expressions: a local scope FK shared by participants, and a
nonempty set of distinct uppercase member symbols. All members use one common
read/write capability pair; this intentionally shares conflict information
within that write authority. In the candidate Wolf contract both Event and
ScheduledCourse use courses.read and scheduled-courses.write. The source
Course read authority must match. This is a candidate security policy, not
a claim of original source requirements.

A database-maintained normalized occupancy table has a GiST exclusion on
(scope, member, half-open range). Source INSERT/DELETE triggers project rows
in deterministic member order, with a transaction advisory lock per group
and scope. Conflict rolls back source and projection together. Immutable
source identity, scope, reference and interval fields are protected against
ordinary UPDATE/TRUNCATE; direct source inserts/deletes execute the same
triggers. Source records may be removed; referenced catalog deletion is
still restricted by its original FK. This is not protection against a
privileged database owner disabling triggers or directly tampering with
the internal projection. Production least privilege and migration support
remain separate work. No update/reschedule, arranged courses, arbitrary
joins, tenant scope, or full system approval. Existing local nonOverlap
syntax and SQL remain unchanged.

Frozen UC4.conflict / UC6.conflict motivate this witness: same-day inclusive
endpoint conflict, shared day, different days, multiple source types.
The original R0 witness remains untouched. The derived reference contract
is copied and explicitly extended; finite alphabet MTWHFSU chosen for the
candidate. Full exact source day/arranged semantics and import/export/UI
remain unresolved. Tests target actual Nest/Spring generated APIs and
PostgreSQL, mixed races, rollback, direct source writes, delete/reuse and
restart. CI pending.
