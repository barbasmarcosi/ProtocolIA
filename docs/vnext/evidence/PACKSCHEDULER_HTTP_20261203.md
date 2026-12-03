# PackScheduler authenticated admission — 2026-12-03 UTC

Exact tested implementation: `0d68e28f5e8c4e1c6bee7dffffd0d1fd1aed1f63`.
[CI run 47008984724](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47008984724)
completed successfully for the kernel, NestJS HTTP/PostgreSQL and modular Spring
HTTP/PostgreSQL jobs. This supersedes the pending-HTTP status of the earlier
recovery note; it does not transfer success to untested future code.

## Implemented behavior

TypeSpec `admitSelf` and `withdrawSelf` operations now compile into IR and
parameterized, authenticated handlers in both targets. The existing auth layer
supplies the actor. The declared `enrollment.self` capability is required; request
payloads cannot choose another participant. SQL retains one atomic transaction
for capacity, credits, schedule validation, waiting, withdrawal and promotion.

## Observed evidence

| Check | Execution | Result |
| --- | --- | --- |
| Workspace build and 13 focused tests | Local Node 24/Java 21, then clean CI install | PASS |
| Existing modular generator tests | Local, 7 tests | PASS |
| Generate and build NestJS application | GitHub Actions disposable Compose | PASS |
| Generate and build modular Spring application | GitHub Actions disposable Compose | PASS |
| Anonymous request and reader capability rejection | Actual HTTP, both targets | 401 and 403 |
| Supplied actor field/query rejection | Actual HTTP, both targets | 400 before mutation |
| Forged identity header | Actual HTTP with real demo credentials, both targets | Authenticated actor preserved |
| Two callers racing for the last seat | Actual HTTP and PostgreSQL, both targets | One enrolled, one waitlisted; enrolled count remains 10 |
| Duplicate enrollment | Actual HTTP, both targets | 409 |
| Self-withdrawal and promotion | Actual HTTP and PostgreSQL, both targets | 204, FIFO promotion, no promoted identity in response |
| Repeated withdrawal | Actual HTTP, both targets | 404 |
| Two courses competing for one actor's remaining credits | Concurrent HTTP and PostgreSQL, both targets | One 201, one 409; one membership |
| Disposable teardown | Both CI jobs | Compose containers and volumes removed |

Both HTTP logs contain `PACKSCHEDULER_HTTP_POSTGRES_PASS` with all six summary
flags true. The local SQL suite separately covers inclusive timetable conflicts,
full waiting capacity, waiting-credit reservations and rollback after an injected
promotion-event failure. Those SQL cases use PGlite; do not relabel them as HTTP
or independent-connection PostgreSQL cases.

## Reproduce

```sh
npm ci --ignore-scripts
npm run check:packscheduler
npm run app:build -- examples/vnext/packscheduler-admission-kernel --target nestjs --out /tmp/packscheduler-nest
node scripts/vnext/probe-packscheduler.mjs /tmp/packscheduler-nest
```

Repeat the last two commands using `modular-spring` and a fresh output directory.
The HTTP probe requires Docker; it uses only a random disposable Compose project,
random demo passwords and fictitious data. No external hosting account is needed.
Local CLI app-build verification did not finish because network approval was
cancelled; the complete generation/build/HTTP results above are from CI.

## Limits and next increment

- No enrollment UI or authenticated schedule-list endpoint yet. Next increment:
  own enrollment read model and generated enrollment/withdrawal controls.
- Full UC0–UC25 remains the denominator. Directory administration, faculty flows,
  credential provisioning and remaining source requirements are not complete.
- HTTP evidence uses explicitly enabled demo Basic authentication. Existing JWT
  integration is reused by the handlers, but this run does not certify production
  identity-provider grants or deployments.
- The executable slice uses the adapters' existing `message` error envelope;
  the review-only proposal's separate `code` field remains unimplemented.
- Owner-managed/tenant-scoped admission profiles fail closed. No real database,
  production permission, paid service or immutable v1.0.0 release was modified.
