# Continuous integration policy

## Five workflow entry points

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| quality | Every PR, code push to main, manual or reusable | Current TypeSpec/IR/OpenAPI compiler and adapter unit tests (`npm run check:vnext`); legacy Python compatibility checks retained. |
| integration | Reusable after quality succeeds on a PR, manual, or scheduled regression | Scope selection and generated HTTP/PostgreSQL/browser acceptance. Stable integration-gate verifies every selected job passed. |
| regression | Monday 05:00 UTC, manual, and changes to the regression workflow itself | Complete maintained regression portfolio: all integration suites, CoCoME historical variants, R2 historical variants, independent acceptance, evolution, replay and offline reconciliation. |
| research | Manual, selected family | R1–R4 and conventional baseline. No product gate; no model API calls added. |
| release-v1.0.0 | Existing release manifest trigger | Preserve the immutable v1.0.0 release workflow byte-for-byte; no retagging. |

The regression suite is deliberately broader than integration; it is not an assertion that every historical experiment is runnable against today's compiler. Run a full regression before critical integrations or a new release and review the exact tested commit.

## Selection and fail-closed behavior

`scripts/ci/select-suites.mjs` computes the union of affected suites from the PR base to the checked-out merge candidate. Unknown executable files, CI configuration, lockfiles, shared compiler, CLI and generators select all integration suites. Documentation-only changes skip disposable runtime jobs; the gate itself always runs. A failed diff or failed/skipped selected job fails the gate. Manual integration defaults to full coverage. No PR-only filter can accidentally hide the stable gate.

Focused credit changes select the current foundation, disbursement and composed-command tests. The current foundation runs against the candidate compiler; the original frozen baseline check is preserved unchanged in the archive and runs against exact historical commit c473add2de6a0b9724726272cac1aee656d805ac via research/credit-frozen. These are different claims: current regression is not a new frozen holdout certification. The in-flight repayment candidate (#212) must migrate its own additional checks into this family before integration; do not re-add its standalone workflow. Changes to shared generators intentionally run a larger matrix. Credit-only integration now uses scope + native + two generated targets + final gate (5 runner jobs). Each target executes foundation, append and composed acceptance on separate generated apps and fresh Compose projects; native SQL tests use a freshly recreated disposable database between the mutating probes. Workshop and details pairs share one runner per target, while their app output paths and disposable databases remain distinct. No cross-PR compiled artifact is trusted. The public app:build command still recompiles vnext intentionally; the redundant second build in check:vnext was removed without changing the gauge verification.

The legacy Python checks keep their names to reduce branch protection migration risk. Do not remove required status contexts in repository settings until equivalent new checks are demonstrated and configured (quality-gate and integration / integration-gate). Required-check settings are administrative and must be reviewed by an authorized maintainer.

## Preservation

All 100 original workflow files from commit `e77a6830f671fb5e6aa1453d6e52a02b03baf887` are preserved verbatim in `.github/ci/archive/`, with their Git blob hashes in the manifest. `node scripts/ci/verify-archive.mjs` validates byte identity and the five-file workflow inventory. Original Git history, tags, scripts, tests and evidence are unchanged. Archived files are inert; to replay a historical experiment, use its pinned commit and commands, or deliberately port the archived job into the relevant existing family. Archived YAML is not an automatically running workflow.

No new milestone-specific workflows. Add a test to an existing suite and update the selection tests when necessary. Treat new shared code as all-suite by default. Do not disable a correctness test merely because it fails. Preserve independently observed acceptance and report limitations.

## Rollout

This change is an orchestration refactor, not a change to product semantics. Verify the new quality and integration checks on the exact candidate; run the additional regression jobs on this orchestration PR before relying on the new schedule. The regression workflow skips reusable core/integration calls on a PR because quality already calls integration only after all core jobs pass. The stable quality-gate verifies all core and selected integration outcomes; on scheduled regression, reusable integration depends on core. Inspect the GitHub required checks and adjust only after equivalents pass. If legacy contexts are required, migrate them explicitly; do not bypass branch protection. Existing in-flight PRs must rebase/merge main and adapt their CI additions to the new layout. The archived original definitions permit a reviewed rollback without losing test evidence.
