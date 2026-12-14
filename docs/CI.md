# CI policy — fast feedback and full regression

Five active workflow families: quality, integration, regression, research, release. All 100 historical workflow blobs are preserved byte-for-byte and checked by quality.

## PR feedback

- Quality runs the current compiler and legacy checks in parallel. The duplicate gauge compilation remains removed from package.json.
- Integration runs independently of quality, so runner setup and the two generated targets can proceed in parallel. Both checks must be green before merge. Do not interpret a green focused run as full regression.
- Scope selects technical capabilities independently from business-domain regression families. Normal shared compiler/runtime changes run the semantic (both generated targets) and atomic (native PostgreSQL + generator preflight) witnesses. Direct input and relation changes run the semantic matrix only; exact arithmetic and replay select their respective native proofs. The shared integer-expression kernel selects semantic + atomic, not credit. Direct domain fixture/probe changes select their full family. Security-specific changes require full security; dependency changes, unknown executables or unverified merge metadata select full coverage. The selector compares the actual checked-out PR merge commit to its first parent, after verifying the second parent equals the PR head, never the potentially stale event base SHA.
- For broad compiler semantics, financial invariants, authorization or persistence require `ci:full` before merge. Add it before the next substantive push, or dispatch integration with `full: true` at the exact candidate ref and verify its SHA. Integration does not trigger on labels alone (research labels otherwise cancel/restart unrelated integration). Reviewed bounded input, relation and expression extractions are eligible for targeted witnesses plus quality; this does not establish full regression. Broader changes require full evidence, and the weekly full regression remains enabled.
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
