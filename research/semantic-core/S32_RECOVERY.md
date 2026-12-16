# S32 recovery — separate candidate

Base: b0ec9ec6f4b76bd41ab60b6d84d5f306f1655af8. Preserve S32 RUN1/RUN2 unchanged.

S32 first translated 5/54 operations. Both apps first failed startup due to a reserved SQL identifier; #398 refuses it. In run 2, 45 comparable scenarios had no route, 14 needed a token, 10 differed in status, and 16 had unequal bodies. Another 15 were oracle defects. Keep the strict translation rubric, but separately adjudicate documented principal-shaped query parameters and distinguish business failures from transport failures.

The compiler already permits flat bodies. Blockers are single login lookup, forced profile+token response, registration/current-account coupling and rigid resource/authorization profiles.

## First increment: independent login-wire planner

This increment validates explicit IR metadata for generated local accounts: alternative unique lookup columns and closed token-only response, with an optional authentication scheme field. It is independent of domain name and route. It rejects ambiguous SQL columns, internal identity, missing or duplicate fields, managed accounts, sensitive response fields, and incompatible OpenAPI shape. The second candidate commit connects the planner to TypeSpec/IR, both generators and their login templates. It introduces @loginBy(input, fields) and extends @issueToken(field, schemeField?) for a token-only response. The generic account UI submits the declared login input; publication UI fails closed for the new profile. Native validation remains pending.

Planner: 13 assertions passed in isolated JS. Native TypeSpec compile, generated apps, PostgreSQL, browser and S32 differential acceptance NOT_RUN. No Docker/psql and direct repository DNS blocked in the available runtime. Candidate, not a release or verified integration.

## Next gates

- Verify the candidate TypeSpec/IR and both runtimes natively. Both must bind the credential as a parameter; deny if more than one distinct account matches; no profile leak. Preserve old full-profile behavior. Add runtime and negative integration probes.
- Registration acknowledgment without forced token; current-account response without token; faithful error/status mapping. Second independent contract.
- Numeric generated identity, persisted boolean; separate wire DTOs and storage.
- General page/size and response binding; reusable relation queries, nested child resources without alias dependency.
- Composable owner OR admin rules, multi-field PUT, delete response shapes, arbitrary relation references with security invariants.
- Nested DTO and scalar collection representation.
- Re-run original S32 separately; retain its oracle defects and scores. Run affected S31 regressions on the new engine before merge.

No new CI workflows; no changes to main, I–K or frozen S32.
