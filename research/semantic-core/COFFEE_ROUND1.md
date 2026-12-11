# CoffeeMaker round 1 / collection lifecycle

Builds on the native experiment and the verified guarded purchase. Two
bounded lifecycle operations bind the existing unversioned createDetails
edge. POST multi-delete accepts 1..20 identity strings, PUT replacement
accepts precisely the persisted header fields (excluding immutable identity)
and 1..20 typed children. The operation response is generated from the same
locked SQL statement; no follow-up read race. All parent and child read/write
authorities are required. Missing parents map to 404; constraint conflicts
409, invalid input and missing reference 400. No optimistic versioning, audit,
migration or new workflow family. Maximum batch of 20 is an explicit design
bound added to the candidate's original unbounded deletion wire; sufficient
for CoffeeMaker's cardinality three, not a general unbounded deletion claim.

R0 frozen source and acceptance JSON remain untouched. The round1 harness
executes the original 23 API scenario bodies byte-identically, changing
only the build target, fixture, namespace assertion and HTTP connection
header. It requires 23 PASS and seven NOT_RUN browser groups; reports
fullSystem NOT_APPROVED. Separate HTTP probes exercise explicit authority
denial, rollback, overlapping deletes, capacity and purchase composition,
restart and portable Passport. No handcrafted domain code in generated apps.
No browser claim until source-faithful UI generation and tests.
CI pending.
