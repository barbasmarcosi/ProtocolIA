# CI policy — fast feedback and full regression

Five active workflow families: quality, integration, regression, research, release. All 100 historical workflow blobs are preserved byte-for-byte and checked by quality.

## PR feedback

- Quality runs the current compiler and legacy checks in parallel. The duplicate gauge compilation remains removed from package.json.
- Integration runs independently of quality, so runner setup and the two generated targets can proceed in parallel. Both checks must be green before merge. Do not interpret a green focused run as full regression.
- Scope selects technical capabilities independently from business-domain regression families. Normal shared compiler/runtime changes run the semantic (both generated targets) and atomic (native PostgreSQL + generator preflight) witnesses. Direct input and relation changes run the semantic matrix only; exact arithmetic and replay select their respective native proofs. The shared integer-expression kernel selects semantic + atomic, not credit. Direct domain fixture/probe changes select their full family. Security-specific changes require full security; dependency changes, unknown executables or unverified merge metadata select full coverage. The selector compares the actual checked-out PR merge commit to its first parent, after verifying the second parent equals the PR head, never the potentially stale event base SHA.
- Require affected-capability evidence before merge, not a blanket `ci:full` for every compiler/persistence change. A reviewed, exact bounded composition may run the relevant complete application witnesses, atomic PostgreSQL proof and quality instead. Security/authorization changes retain dedicated security coverage; direct financial changes retain their financial family. Unknown executables, dependencies and unverifiable scope still select full. Explicit `ci:full` is reserved for requested full evidence, release candidates and changes that cannot be safely bounded. Integration does not trigger on labels alone. Scheduled/manual full regression remains enabled and is mandatory before claiming release-wide compatibility. Do not restart successful unrelated jobs to recover an infrastructure failure; use failed-job retry on the same SHA when full evidence is needed.
- The goal is useful feedback within five minutes for ordinary PRs; measure wall-clock and runner minutes independently. It is not a guarantee, and a full security or finance run may take longer.

## Regression and research

Regression runs Monday 05:00 UTC and on demand, not every PR. It invokes quality and full integration plus historical maintained regression jobs. Research is manual, including pinned frozen credit proof (c473add2de6a0b9724726272cac1aee656d805ac). Frozen compiler proof and live current-compiler regression remain distinct. The release workflow is byte-identical to the immutable historical version.

## Preservation and safety

The archived 100 original YAML blobs match the manifest and original commit e77a6830f671fb5e6aa1453d6e52a02b03baf887. No new workflow per capability. No test deletion or weakening; historical job bodies are restored to the previously green parallel orchestration. Test apps retain separate disposable databases. No cross-PR compiled artifact is trusted. Explicitly measure before sharing build outputs. The PR #212 repayment acceptance must be migrated into the existing credit family before integration. Do not bypass required checks or branch protection; administrative settings remain unverified.

The previous serialized optimization caused a failed regression run whose job logs could not be retrieved due to GitHub API timeouts. This change restores the exact previously green regression job definitions, and removes its automatic PR trigger; run full regression manually before relying on release evidence.

The technical atomic, exact and replay jobs reuse the existing native PostgreSQL job bodies, without launching separate full-domain app builds or duplicating those jobs in full regression. All existing credit app, repayment, replay, browser and other domain jobs remain selected in full mode. The integration gate validates selected versus skipped results, including the technical aliases.

## Focused presentation execution

An exact allowlist of presentation files and their probes can select the two-target
semantic job in UI mode. It runs the versioned-draft browser witness, task menus,
and account/file/relationship browser flows, including existing server-side denial
checks. It does not run credit or unrelated full security jobs. Any contract,
compiler, backend, dependency or unknown executable mixed into the PR restores the
existing conservative selection; ci:full and scheduled regression override focus.
The integration gate verifies the selection. The ordinary quality suite remains.

The semantic job installs pinned Playwright/axe/Chromium once per target instead
of three times. In full mode, the account-notes and wolf-files browser probes reuse
the artifacts generated for the preceding HTTP probes, with fresh random Compose
projects and databases. The full matrix still exercises every original assertion;
no runtime or acceptance scenarios were removed. Measured duration improvement
requires the next representative runs.

## Witness-only execution and repeated build reduction

PRs that only change an explicitly recognized acceptance fixture, probe or unit
test select the matching HTTP witnesses on both targets, without unrelated
CoffeeMaker, credit, or security-regression runs. Mixed or unknown files and
explicit ci:full keep the original conservative plan. A shared runtime/compiler
change is not eligible. Full regression keeps all previously selected witnesses.
The same generated versioned purchase draft is also reused in Nest's full run.

The legacy Python quality jobs are skipped only for a verified PR merge diff
containing exclusively recognized vNext paths. The full vNext quality job is
unchanged. Unknown/mixed paths, failed scope discovery, ci:full, main pushes,
manual and scheduled regression still run legacy quality. No Python checks have
been removed; the first CI change itself runs the ordinary quality suite.

All three TypeScript projects use native incremental compilation with build-info
inside their ignored dist directories and no emission on errors. Each fresh
runner still compiles the complete compiler on first use; later builds in that
same runner reuse TypeScript's dependency-aware cache. No cache is shared across
PRs or runners. Deleting dist invalidates the local cache.

Baseline from PR #333 (run 49198196374): the Spring semantic job ran from
02:26:24 to 02:42:06 UTC (about 15m42s); the preceding quality run 49198196341
spent about 1m57s on check:vnext. These are measured baselines, not claims about
post-change runtime. Compare actual wall and runner minutes after validation.

## December 14: composition feedback budget

PR #339's focused run 49208666097 completed both targets in about three minutes; the explicit full run 49209737453 selected unrelated credit families and a Spring JWT build failed resolving Maven's dependency plugin. This is an infrastructure failure, not proof that the security suite passed; retain it in the history and resolve/retry it for full release evidence. The reviewed combined Wolf stack selects CoffeeMaker (strengthened UC4 retained), WolfScheduler, native atomic PostgreSQL and its generated dependent-write witness, plus quality. The integration gate enforces the exact two candidate markers and atomic group. No financial suite is removed; full, direct financial changes, scheduled regression and unknown changes retain coverage. Do not relabel ordinary work ci:full reflexively. Track actual runtime; five minutes remains a target rather than a hard claim.

Reviewed account-only transport increment: the exact account edge paths select the existing account and external-error witnesses plus the local account-only identity collision witness on both targets. No change to the RS256 verification algorithm, tenant or financial rules. Other security changes fall back to their usual scope; full scheduled/release mode still runs this new witness. This is focused authorization evidence, not a full security certification.

GEN-0 declared login lookup (S32 recovery): the account edge paths plus the login-wire module, its PostgreSQL login-key guard, the generated login field and an independent coworking contract select the same three account witnesses plus `account-lifecycle` on both targets. That witness compiles the second-domain contract, runs HTTP/PostgreSQL assertions (two login fields, token-only session, cross-field collision refusal in the database, concurrent contested sign-ups, fail-closed legacy ambiguity, owner-private bookings) and the generated sign-in screen in a browser. It installs the pinned browser tools only when selected. No financial, tenant or JWT-verifier change; any other executable path falls back to the conservative selection.

GEN-1 declared account lifecycle: the login-edge paths plus the role and key-availability modules, the shared account token helper, the Spring Compose bootstrap variable, the boolean-literal codegen relaxation (inactive unless the contract has boolean enums) and the library contract select the four account witnesses above plus `local-account-related` (removal guards owner rows) and `library-accounts` on both targets. The new witness covers acknowledged sign-up, key availability, declared roles with operator bootstrap after a restart, concurrent mutual demotion, removal refused while records are owned, revoked tokens of a removed account, declared password bounds and the generated sign-up screen in a browser. No financial, tenant or JWT-verifier change; any other executable path falls back to the conservative selection.

GEN-2 typed storage: the typed-storage module, both generators and runtimes, the shared create form, the compiler, contracts, JHipster planner, Passport validator and the inspection-log contract select `account`, `error-format`, `coffee-common`, `wolf-composed` and the new `typed-storage` witness on both targets. The shared create/validation paths and the create form changed, so the CoffeeMaker (API and browser), composed WolfScheduler, account and external error-body witnesses replay them; the new witness covers PostgreSQL column types, defaults on absence versus explicit null, refused client and raw-SQL forged identities, integer path parsing before SQL, a boolean patch, a typed restrict reference, concurrent inserts with distinct identities and the generated boolean screens in a browser. No financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

GEN-3 transport wire: the transport-wire guard, query plan, compound patch, read-response guard, both generators and runtimes (including the Spring container error path), the shared screens, the compiler, contracts and the notice-board contract and probe select `account`, `error-format`, `realworld-account`, `related-query`, `aggregate-read`, `coffee-common`, `wolf-composed`, `typed-storage` and the new `transport-wire` witness on both targets. The list statement of both runtimes, the queryPage binding, the error body and the shared list screen changed, so the account, error-body, RealWorld account, related-query, aggregate-read, typed-storage, CoffeeMaker (API and browser) and composed WolfScheduler witnesses replay them; the new witness covers page/size envelopes with base 0 or 1, the delete acknowledgment, PUT/PATCH forms, body envelopes, per-operation projections, freely named path parameters bound to a server int32 identity and the generated screens in a browser, plus OpenAPI 3.1 request/response conformance. No financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

GEN-4 relational scope: the parent-path guard, the query plan, the transport-wire and typed-storage guards, both generators and runtimes, the shared screen's routing and related navigation, the compiler, contracts and the course-catalog contract and probe select every GEN-3 witness plus the new `relational-scope` witness on both targets. The dispatch, create and queryPage paths of both runtimes and the shared list screen changed, so the GEN-3 witnesses replay them; the new witness covers children addressed under their parent, a parent named by a unique slug, reads through a link entity on the path and on a query filter, parent read grants, scoped totals, a parent removed during concurrent creates and the generated screens in a browser, plus OpenAPI 3.1 request/response conformance. The browser tools step also runs for this profile. No financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

GEN-5 owner composition: the guarded-write plan, the owner-scope compiler, the read-response guard, the passport bundle, every GEN-4 path and the recipe-share contract and probe select every GEN-4 witness, the local-owner witness and the new `owner-composition` witness on both targets. The dispatch and create paths of both runtimes, the owner-scope compiler and the shared screen changed, so the earlier witnesses replay them; the new witness covers an owner override capability, the parent's owner deleting a child, PUT replace and PATCH partial edits limited to declared fields, boolean transitions, owner-checked deletes, reference read grants, concurrent writes on one row, tampered bodies and the generated screens in a browser, plus OpenAPI 3.1 request/response conformance. The browser tools step also runs for this profile. No financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

GEN-6 structured values: the structured-values module, every GEN-5 path, the JHipster planner, the Passport validator, the shared screen's stylesheet and the venue-directory contract and probe select every GEN-5 witness plus the new `structured-values` witness on both targets. The create, edit, read and column paths of both runtimes, the guarded-write plan and the shared create/edit forms changed, so the earlier witnesses replay them; the new witness covers embedded objects up to three levels with nullable parts, bounded scalar lists with duplicate refusal, ordered reference lists by a unique key in existing and create modes (create grant required, rollback on refusal), precise item paths in 400 issues, PATCH and PUT of nested values and the generated screens in a browser, plus OpenAPI 3.1 request/response conformance. The browser tools step also runs for this profile. No financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

GEN-7 refusal bodies and composed public reads: the public-read guard, the Spring security entry point, the external-error-format and recipe-share contracts, their probes and the error-format, public-read and ownership tests, together with every GEN-6 path, select every GEN-6 witness on both targets (no new witness name). The external-error-format witness now covers refusal bodies by cause (owner, unauthenticated, missing) and a declared issue list naming every independent field issue; the recipe-share witness covers an anonymous cuisine catalog composed with owner writes and a restricting reference, and a create that states a transition default. The public-read representatives run in Research as for any shared engine change. No workflow change; no financial, tenant, JWT or provider change; any other executable path falls back to the conservative selection.

## December 15 — bounded contextual feedback budget

Measured baseline: PR #380 Integration 49462329122, Spring job 152262243688, first/last log timestamps 04:21:15–04:30:16 UTC (542 seconds). It selected 13 semantic checks, including separate identity, administration, edit and list deployments, although the reassignment probe executes all those lifecycle assertions. Research also selected four historical public-read representatives; its s10-read-through runner started at 04:34:14 UTC. Quality vNext took about 120 seconds. These are measured prior-run times, not a post-change benchmark.

For the existing reviewed shared transaction-log scope retain the composed iTrust2 transaction log, UC6, the full all-family reassignment witness, the legacy account/RealWorld witnesses and mixed TPC-C (9 checks instead of 13). Reassignment, edit and UC6 focus no longer separately rerun the nested list/edit witnesses already executed by the selected composed candidate. Only the exact six-path isolated transaction-log/identity-event/outbox scope uses transaction-log-local: iTrust2 composed log plus the no-log reassignment application, two deployments per target. No shared compiler, runtime, contract library, dependency, routing or other executable changes qualify for this narrow scope. Research reuses the same verified scope for that exact local profile only; direct public-read cases, shared changes, registry/routing changes, unverified merge metadata and explicit fast/full keep their existing selection. The integration gate pins each exact check set. All full regression bodies, original acceptance assertions, security/finance controls and scheduled/manual runs are preserved. Full regression is still required before release-wide compatibility claims.

Do not accumulate the entire history of earlier candidates in each new focused profile. Identify the strongest composed witness, retain distinct affected behaviors and representative cross-domain regressions only where shared code changed. Record actual timings from the next representative PR; the reduction in selected checks is not a measured speedup. Do not select a reduced scope merely because a path has a familiar prefix.

### Password recovery and pre-push scope review
PR #381 run 49468141302 selected every family because the new exact reset diff was unregistered, not because of a full label. The reviewed reset profile retains security smoke, both generated backends with the composed credential/reset/notification and reassignment probes, independent appointment and account/RealWorld regressions, and the public-read Research representatives. Full security/financial regression remains available and scheduled. No claim that recovery is production-safe: account enumeration, request rate limits and temporary secret delivery require separate review. Before pushing a new capability PR, evaluate selectExecution on the complete proposed merge diff; if a bounded profile is appropriate, register the exact affected paths, gate requirements and selector test in the same commit. Never blindly reuse a past allowlist, and never waive necessary security checks to avoid CI. Unknown/mixed scope remains conservative.

### Administered catalog (iTrust2 UC5)
The catalog increment touches the shared compiler, contract library, Passport bundle and both runtimes' contextual dispatch, the same shared surface as the UC4/UC12 account-profile increment, and adds no public route or security configuration. Its exact path set is registered on the existing `transaction-log` focus (the nine checks the gate already pins): the composed iTrust2 transaction-log probe runs every catalog family natively on both targets, and the other witnesses cover the shared dispatch and compiler. No new focus name or gate line was needed. Adding any other executable path, a security configuration or a dependency manifest falls back to the conservative selection.

### Catalog resources (iTrust2 UC9 and UC10)
The drug and ICD-10 catalogs add two resources to the composed contract and change shared code in three bounded ways: catalog values may carry text up to 1024 characters (contextual records keep 500), one managed identity may govern up to eight contextual resources (was four), and the catalog tests cover three resources. Its exact path set is registered on the existing `transaction-log` focus with the same nine checks: the composed probe runs the hospital, drug and ICD-10 catalogs natively on both targets, and the reassignment and account witnesses run the shared value and policy code natively. Adding any other executable path, a security configuration or a dependency file falls back to the conservative selection.

## December 15 — prevent accidental full integration at the execution boundary

PR #400 (run 49552287048) changed only regeneration.mjs, its unit test and probe-workshop-itemized.mjs; it accidentally selected every family. The stable reviewed regeneration scope now selects Workshop smoke only: both generated backends, actual populated-DB evolution, existing financial and authorization assertions, Passport/conformance, browser checks and schema comparison. Direct unrelated/mixed changes keep the conservative selection. Public-read Research does not repeat its historical campaigns for that isolated scope; direct public-read, shared compiler/adapter and explicit fast/full requests are unchanged.

**New execution guard:** the pure selector still returns all-full for unknown changes and dependencies. An ordinary PR that would automatically execute all eleven families, or whose merge diff cannot be verified, now fails the scope job with CI_SCOPE_REVIEW_REQUIRED before expensive integration jobs start. This is a blocking failure, not a green or skipped gate. Review the printed paths, add a justified affected-capability route and regression test, or explicitly authorize full by adding ci:full and synchronizing/reopening the PR. Manual/weekly full regression and explicit full remain unchanged. Direct financial/security scopes continue to run their required families. No acceptance assertions are deleted. Verify exact plan before pushing. Do not fix a failed gate by treating unknown files as docs or by weakening its checks.
