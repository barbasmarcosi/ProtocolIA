# Derived reference mode

Extend @referenceTogether with optional "derive" mode; absent mode retains
the previously verified behavior and SQL. The contract declares an identity
anchor and copied attributes. The CREATE DTO omits copied attributes, the UI
marks them serverDerived, and both generated backends validate the caller's
identity input, require the target read capability, look up canonical values,
and reject supplied copies even if correct. The database composite FK remains
the final authority if the catalog changes between lookup and insert; no
inconsistent row can be committed. This is a persisted copy, not a live join.

Initial policy: target and child GET/list share one protected read capability
to avoid widening access to the derived values. In the new Wolf fixture this
means explicitly switching ScheduledCourse reads to courses.read. This is a
candidate policy decision, not a claim about the original source's auth
requirements. No field-level or tenant/owner authorization, chained derivation,
or migration support. Existing contracts and historical witnesses are
unchanged. Both ordinary and derived reference variants run in the existing
compound-reference research suite; no additional workflow family.

Tests cover TypeSpec and direct IR/OpenAPI, caller spoofing, canonical result,
read authority, duplicate sections and concurrent uniqueness, database
bypass, restart and regression of the original supplied-tuple mode. No full
Wolf approval and no claim of passing until CI.
