# CI policy — fast feedback and full regression

Five active workflow families: quality, integration, regression, research, release. All 100 historical workflow blobs are preserved byte-for-byte and checked by quality.

## PR feedback

- Quality runs the current compiler and legacy checks in parallel. The duplicate gauge compilation remains removed from package.json.
- Integration runs independently of quality, so runner setup and the two generated targets can proceed in parallel. Both checks must be green before merge. Do not interpret a green focused run as full regression.
- Scope selects none, smoke or full per family. A reviewed operation-input profile (exact changed-path allowlist plus its shared entrypoints) runs the semantic integration matrix: original 23 CoffeeMaker API cases and collection lifecycle on both targets. The same matrix runs for routing-only changes and full regression. Unknown or mixed executable changes retain broad routing; security-sensitive changes retain full security. No label can request a reduced scope. Docs do not launch runtimes. A focused atomic engine change runs exact SQL, native append, native composition and the two composed generated targets. Direct fixtures run their whole family. Known shared code runs representative cases in every family. Security-sensitive changes require full security. Unknown executable source and missing PR base fail closed to full.
- For broad compiler semantics, financial invariants, authorization or persistence require `ci:full` before merge. Add it before the next substantive push, or dispatch integration with `full: true` at the exact candidate ref and verify its SHA. Integration does not trigger on labels alone (research labels otherwise cancel/restart unrelated integration). The reviewed narrow operation-input profile is eligible for its targeted matrix plus quality; it does not establish full regression. Broader changes require full evidence, and the weekly full regression remains enabled.
- The goal is useful feedback within five minutes for ordinary PRs; measure wall-clock and runner minutes independently. It is not a guarantee, and a full security or finance run may take longer.

## Regression and research

Regression runs Monday 05:00 UTC and on demand, not every PR. It invokes quality and full integration plus historical maintained regression jobs. Research is manual, including pinned frozen credit proof (c473add2de6a0b9724726272cac1aee656d805ac). Frozen compiler proof and live current-compiler regression remain distinct. The release workflow is byte-identical to the immutable historical version.

## Preservation and safety

The archived 100 original YAML blobs match the manifest and original commit e77a6830f671fb5e6aa1453d6e52a02b03baf887. No new workflow per capability. No test deletion or weakening; historical job bodies are restored to the previously green parallel orchestration. Test apps retain separate disposable databases. No cross-PR compiled artifact is trusted. Explicitly measure before sharing build outputs. The PR #212 repayment acceptance must be migrated into the existing credit family before integration. Do not bypass required checks or branch protection; administrative settings remain unverified.

The previous serialized optimization caused a failed regression run whose job logs could not be retrieved due to GitHub API timeouts. This change restores the exact previously green regression job definitions, and removes its automatic PR trigger; run full regression manually before relying on release evidence.

The shared integer-expression extraction has a reviewed exact-path profile: semantic and credit smoke matrices because both actual consumers use the arithmetic kernel. This is not a generic compiler-change exemption. Broader arithmetic semantics changes still require full regression before critical merge.
