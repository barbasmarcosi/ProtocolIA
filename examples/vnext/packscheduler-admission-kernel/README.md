# PackScheduler admission transaction kernel

This is a **database-layer increment**, not a complete PackScheduler application.
The source emits the same admission functions through NestJS and modular Spring.
The generated catalog/student endpoints do not expose enrollment or withdrawal.
Do not present their generated CRUD UI as the finished product.

The policy implements admission, bounded FIFO waiting, reserved credit totals,
weekly time conflicts, withdrawal and promotion. Both enrolled and waiting rows
participate in credit and schedule checks, as approved by the owner on 2026-12-02.
Removing a waiting row does not free an occupied seat. Rejoining goes to the tail.
Membership changes and event records commit or roll back together.

## Reproduce

```sh
npm ci
npm run build:vnext
node --test tests/vnext/admission-policy.test.mjs
```

The test compiles TypeSpec, generates both targets, and executes each target's
entire baseline SQL in an independent disposable PGlite database. PGlite 0.6.1
is a pinned development dependency so these SQL checks can run without Docker.
It is not a generated application dependency or a replacement production DB.
Its single connection does **not** prove concurrent multi-connection behavior.

Observed on 2026-12-02: both generated SQL suites passed, including full capacity,
full queue, duplicate sections, same-minute conflicts, waiting-credit limits,
FIFO promotion, waiting withdrawal, repeated withdrawal, rejoining, and rollback
when promotion's event insert fails. The policy validation/evolution test passed.

## Contract and trust boundaries

- One policy per application. Required resource and participant data are immutable
  through generated operations. Policy changes require a dedicated migration;
  additive evolution refuses adding/removing/changing the policy.
- A policy-wide database row lock serializes enrollment changes. This intentionally
  favors correctness over throughput. Only READ COMMITTED is supported.
- Actor identity is a function argument for the future authenticated adapter to
  supply. The SQL kernel is **not** an authentication boundary. No HTTP ownership
  or role-enforcement claim is made by these tests. Functions use SECURITY INVOKER
  and revoke PUBLIC execution; runtime grants are not introduced here.
- Course `code` is a technical row identity; admission looks up the unique
  `name,section` pair. Actor IDs must eventually be bound to trusted identities.
- Days use a bitmask (Monday=1 through Friday=16); zero means arranged. Times are
  minutes since midnight; arranged rows use zero for both times. Import/export
  conversion from the original specification is not implemented.
- This fixture omits full course-name/section format checks, directory workflows,
  credential handling, faculty assignment and production operations. Those remain
  in the full requirements denominator; no use case is marked complete.
- Direct privileged SQL modification of catalog, quotas or memberships is outside
  the kernel's guarantees. The generated API forbids their mutation paths.

Next: authenticated HTTP commands using these generated functions, independent
PostgreSQL connections for last-seat/cross-course races, then generated enrollment
UI and end-to-end acceptance. Preserve the unresolved requirements in
`../packscheduler-context/README.md`.

The transport helper in `packages/adapters/admission-request.mjs` now validates
the two course selectors, accepts actor identity only as a separate trusted
argument, rejects extra payload fields, and maps recognized SQL failures to
public error codes. Both generated-SQL tests use its argument binding. Separate
tests check spoofed identity fields and error redaction. **The generated HTTP
controllers are not wired to this helper yet**; these checks do not establish
HTTP authentication or authorization. Spring still needs an equivalent binding.
