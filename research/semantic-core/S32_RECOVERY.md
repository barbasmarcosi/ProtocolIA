# S32 recovery — separate candidate

Base: b0ec9ec6f4b76bd41ab60b6d84d5f306f1655af8. Preserve S32 RUN1/RUN2 unchanged.

S32 first translated 5/54 operations. Both apps first failed startup due to a reserved SQL identifier; #398 refuses it. In run 2, 45 comparable scenarios had no route, 14 needed a token, 10 differed in status, and 16 had unequal bodies. Another 15 were oracle defects. Keep the strict translation rubric, but separately adjudicate documented principal-shaped query parameters and distinguish business failures from transport failures.

The compiler already permits flat bodies. Blockers are single login lookup, forced profile+token response, registration/current-account coupling and rigid resource/authorization profiles.

## First increment: independent login-wire planner

This increment validates explicit IR metadata for generated local accounts: alternative unique lookup columns and closed token-only response, with an optional authentication scheme field. It is independent of domain name and route. It rejects ambiguous SQL columns, internal identity, missing or duplicate fields, managed accounts, sensitive response fields, and incompatible OpenAPI shape. The second candidate commit connects the planner to TypeSpec/IR, both generators and their login templates. It introduces @loginBy(input, fields) and extends @issueToken(field, schemeField?) for a token-only response. The generic account UI submits the declared login input; publication UI fails closed for the new profile. Native validation: see below.

Planner: 13 assertions passed in isolated JS. Native TypeSpec compile, generated apps, PostgreSQL, browser and S32 differential acceptance NOT_RUN. No Docker/psql and direct repository DNS blocked in the available runtime. Candidate, not a release or verified integration.

## Native verification (GEN-0, 2026-12-17)

Branch `feat/gen0-recovery-integration`: roadmap 6e98b29 plus clean cherry-picks of b6b5a46 and 7fced8a on main 5eb8add. Results are local Docker runs with fresh databases; CI evidence is recorded on the PR.

- Defect found only natively: Passport refused the new import edge `account-profile.mjs → account-login-wire.mjs`, so every account app failed to build. Fixed by registering the module as a reviewed dependency with its exact edge.
- Defect found by design review: two login columns could hold the same value in different rows (Bob's e-mail equal to Ana's handle), because per-column UNIQUE does not cover cross-column collisions. The runtime OR lookup with `LIMIT 2` already refused such a value, but sign-up accepted it and locked the second account out. Added a generated PostgreSQL guard: a trigger on every declared login column takes a transaction advisory lock per value and raises SQLSTATE 23505 with the column's constraint name, so both runtimes report the existing field-specific 409. Ambiguous legacy rows (guard disabled) still fail closed with 401.
- Independent witness: `examples/vnext/account-lifecycle` (coworking members and desk bookings; Bearer scheme, generated UUID identity, `/api/sessions`). `scripts/vnext/probe-account-lifecycle-http.mjs` asserts sign-in by handle and by e-mail, exact token-only body with `Cache-Control: no-store`, refusal of wrong/unknown/cross-account secrets without detail, a closed request wire, same-field and cross-field collisions (HTTP and direct SQL), 12 concurrent contested sign-ups with exactly one winner, fail-closed ambiguity, salted hashes only, owner-private bookings across both login paths, and the generated sign-in screen (declared `identifier` input, error alert, both login paths, sign-out) in Chromium.
- Results, both `modular-spring` and `nestjs`: ACCOUNT_LIFECYCLE_PASS and ACCOUNT_LIFECYCLE_BROWSER_PASS; legacy `realworld-account-edge` REALWORLD_ACCOUNT_EDGE_PASS; legacy account-notes browser ACCOUNT_UI_PASS (7 checks); `npm run check:vnext` 806 passing, exit 0. Compile-negative variants (identity field, non-unique field, single field, duplicate field, missing primary login, input equal to the secret, lookup on sign-up, profile leak in the token answer, scheme field that is an account field, optional login input) are refused.
- Not done here: S32 differential re-run (GEN-7), registration acknowledgment without token and current account without token (GEN-1).

## Next gates

- Registration acknowledgment without forced token; current-account response without token; faithful error/status mapping. Second independent contract.
- Numeric generated identity, persisted boolean; separate wire DTOs and storage.
- General page/size and response binding; reusable relation queries, nested child resources without alias dependency.
- Composable owner OR admin rules, multi-field PUT, delete response shapes, arbitrary relation references with security invariants.
- Nested DTO and scalar collection representation.
- Re-run original S32 separately; retain its oracle defects and scores. Run affected S31 regressions on the new engine before merge.

No new CI workflows; no changes to main, I–K or frozen S32.
