# PackScheduler admission transaction kernel

This is a **bounded self-service admission increment**, not a complete PackScheduler
application. The source emits admission SQL plus authenticated enrollment and
withdrawal handlers through NestJS and modular Spring. The generated CRUD UI does
not yet expose enrollment controls; it is not the finished product.

The policy implements admission, bounded FIFO waiting, reserved credit totals,
weekly time conflicts, withdrawal and promotion. Both enrolled and waiting rows
participate in credit and schedule checks, as approved by the owner on 2026-12-02.
Removing a waiting row does not free an occupied seat. Rejoining goes to the tail.
Membership changes and event records commit or roll back together.

## Reproduce

```sh
npm ci
npm run check:packscheduler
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
- Actor identity is supplied by the generated authenticated handler, never the
  body. The SQL kernel by itself is **not** an authentication boundary. The SQL
  tests alone do not establish HTTP ownership or role enforcement. Functions use SECURITY INVOKER
  and revoke PUBLIC execution; runtime grants are not introduced here.
- Course `code` is a technical row identity; admission looks up the unique
  `name,section` pair. Student IDs must match the trusted authentication subject. Provisioning identities
  and assigning provider capabilities remain operator responsibilities.
- Days use a bitmask (Monday=1 through Friday=16); zero means arranged. Times are
  minutes since midnight; arranged rows use zero for both times. Import/export
  conversion from the original specification is not implemented.
- This fixture omits full course-name/section format checks, directory workflows,
  credential handling, faculty assignment and production operations. Those remain
  in the full requirements denominator; no use case is marked complete.
- Direct privileged SQL modification of catalog, quotas or memberships is outside
  the kernel's guarantees. The generated API forbids their mutation paths.

Current HTTP status: **PASS for both targets**, exact commit `0d68e28f`,
[CI and bounded evidence](../../../docs/vnext/evidence/PACKSCHEDULER_HTTP_20261203.md).

## Self-service HTTP commands

- `POST /api/me/enrollments`: exact JSON `{ "name": "CSC217", "section": "001" }`;
  returns 201 with `{course: {name, section}, state: "enrolled" | "waitlisted"}`.
- `DELETE /api/me/enrollments/{name}/{section}`: no body or query; returns 204
  without exposing the promoted participant. Missing membership returns 404.
- Both declare `enrollment.self`. They take the actor from the existing verified
  server session, reject supplied actor fields and check capability before SQL.
  The fixture declares authority but does not provision users or alter production
  identity-provider grants. The existing opt-in demo manager has all declared
  capabilities; the scoped demo user can be limited to `enrollment.self`.
- Known business conflicts return 409; unknown database errors are redacted.
  This executable slice uses the existing adapters' `message` error envelope;
  the review-only proposal's separate `code` field is not yet implemented.
- Both adapters reject request/response drift before generation. This bounded
  transport profile uses the PackScheduler name/section syntax. Owner-managed
  and tenant-scoped admission profiles are rejected, not silently combined.

Reproduce actual HTTP/PostgreSQL acceptance (requires Docker):

```sh
npm run app:build -- examples/vnext/packscheduler-admission-kernel --target nestjs --out /tmp/packscheduler-nest
node scripts/vnext/probe-packscheduler.mjs /tmp/packscheduler-nest
```

Repeat with `--target modular-spring` and a fresh directory. The probe creates a
random isolated Compose project with fictitious users and removes its volumes
in `finally`. It checks actual authentication/capability rejection, actor spoofing,
last-seat races, credit races, self-withdrawal and FIFO promotion. It uses explicit
demo Basic authentication; it does not certify production OIDC configuration.
The recovery workflow runs this probe on both targets after the focused checks.

Next: generated enrollment UI and full UC0–UC25 acceptance. Preserve unresolved
requirements in `../packscheduler-context/README.md`. See the PR's exact CI runs
for observed HTTP results; adding a workflow is not evidence that it passed.
