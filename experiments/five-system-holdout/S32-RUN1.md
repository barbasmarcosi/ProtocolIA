# S32 step 5 — first run of Blog

Pre-registration: [S32.md](S32.md). Translation: [S32-TRANSLATION.md](S32-TRANSLATION.md). Oracle: [S32-ORACLE.md](S32-ORACLE.md).

**Result: `PARTIAL`.** Both targets build, and neither starts on PostgreSQL. No differential scenario could run on either target, so M3 and M4 are `NOT_RUN`. This result is frozen; any later improvement is measured separately and does not change it.

## Setup

- **Date:** 2026-12-15 (UTC).
- **Engine:** `main` at `35697c9`. `git diff --exit-code 79dd9fa 35697c9 -- packages package.json package-lock.json` is empty, so the engine is the frozen CRITERIA_SHA engine.
- **Contract:** written from the fenced blocks in S32-TRANSLATION.md to `examples/vnext/s32-blog/` in a scratch worktree at `35697c9`. Hashes match the record: `main.tsp` f0ab65890b3707a9c77b89a136860278106eb7cf5e5883e4dc9de3a7e50a8beb, `tspconfig.yaml` 56504190dcf64dc1f8048d29987ca864405fe1f5d571af2994629bc1e793d893.
- **Build:** `node packages/cli/protocolia.mjs build examples/vnext/s32-blog --target nestjs|modular-spring --out DIR`. Both exited 0.
- **Start:** each target's generated `compose.yaml`, PostgreSQL `postgres:16.15-alpine` (`sha256:aa6cb33cf4c19c765cefcf48d96176258800870a9a1e930ad126200f9d825139`), demo authentication, account secret and passwords from random values, no other settings.
- **Build environment:** the run host reaches package registries only through a TLS-inspecting proxy. The NestJS image was therefore built from a copy of the generated `Dockerfile` that adds the proxy's CA bundle to the `npm ci` step only (`NODE_EXTRA_CA_CERTS`). The application files, the schema and the compose file were used as generated. The Spring image built from the generated `Dockerfile` unchanged.

## Measurements

| Metric | NestJS | Modular Spring |
|---|---|---|
| M1 | 5 `TRANSLATED`, 49 `NOT_EXPRESSIBLE`, 0 `OUT_OF_SCOPE` (shared contract) | same |
| M2 build | PASS | PASS |
| M2 start on PostgreSQL | FAIL | FAIL |
| M3 differential agreement | `NOT_RUN` (target did not start) | `NOT_RUN` (target did not start) |
| M4 schema conformance | `NOT_RUN` | `NOT_RUN` |
| M5 engine changes needed | 1 (below) | 1 (below) |

No scenario ran against the oracle either, because a scenario needs a target to compare with. No oracle defect was counted.

## Why neither target starts

The contract's account entity is named `User`. Both generators map it to an unquoted table name `user`, which is a reserved word in PostgreSQL.

- **NestJS:** `src/schema.sql` line 36 is `CREATE TABLE user (`. Boot fails with `PROTOCOLIA_NEST_BOOT_FAILED error: syntax error at or near "user"`.
- **Modular Spring:** Flyway migration `db/migration/V1__contract_baseline.sql` line 37 is `CREATE TABLE user (`. Boot fails with `org.postgresql.util.PSQLException: ERROR: syntax error at or near "user"`.

The compiler and both generators accepted the contract without a diagnostic. This is a second instance of the gap recorded in S32-TRANSLATION.md (engine finding 1): the engine's acceptance of a contract does not mean the generated application can run. No example in the repository declares an entity named `User` (the RealWorld examples use `User` only as a response model), so no existing check exercised this.

## M5

The first run allows no engine change, so none was made. One change is needed for this contract to start: the engine must either quote generated SQL identifiers or refuse, at compile time, entity and field names whose SQL identifier is reserved in PostgreSQL. Either change is general and is not specific to Blog. It is recorded here and measured in a separate, later run that does not replace this one.
