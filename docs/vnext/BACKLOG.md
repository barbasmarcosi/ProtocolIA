# Backlog after this stage

Capabilities found while closing phase I and left for a later stage. None of them
is supported now; each is refused or absent, as stated. Items are listed in the
order they were found, not by priority.

## Generalization (historical; final roadmap takes priority)

The only active delivery mandate is [F1–F4](ROADMAP_DEFINITIVO.md). GEN-0…GEN-9 is historical; GEN-9 failed on the frozen engine. Items below remain deferred unless required for the explicit F1–F4 gates. Do not restart GEN-0 or add a new holdout.

- Generalization to systems the engine has not seen is not solved. S31 passed its
  automated witnesses on one engine tree but is not 5/5
  (experiments/five-system-holdout/S31.md). S32, the sixth system, ended
  PARTIAL in its frozen first run and in its separate second run, where 0 of 85
  comparable scenarios agreed with the original on either target
  (experiments/five-system-holdout/S32-RUN1.md and S32-RUN2.md). Both stay as
  evidence. Any later improvement is reported as evolution after the holdout
  test, never as a holdout result.

## Evolution

- Computed rule changes that need another column type (for example a rounded
  product in place of an exact one), or a computed value that a rule, operation
  or other field reads. Refused by the planner; they need a fresh build.
- Bound changes on money totals and balances that a rule keeps, the minimum of a
  money rule's amount, and any change to a decimal's precision or scale. Refused.
- Pointing an existing reference at a different entity. Refused.
- Rewrites of stored values other than a declared rewrite of a removed choice
  value. Refused.
- Production cutover and rollback commands. Absent; acceptance row E9-09.

## Release and security

- The TypeSpec toolchain is pinned at 1.17.0. `npm audit` reports 7 advisories
  (3 high, 4 moderate) in its development dependencies; the fix needs
  `@typespec/compiler` 1.19.0, a toolchain change that needs its own review and
  full regression.
- The dependencies of generated applications were not audited in this stage.
- Maven's compiled Spring jar is not byte-identical between builds (timestamps);
  generated sources are. Reproducible jars would need Maven's reproducible-build
  settings.

## CI

- packages/cli/runtime-stage.mjs is not among the evolution guards of the CI
  selector, so a change to it together with the workshop probe falls back to the
  full suite. Changes to it have been sent as separate pull requests. Adding it
  to the guards is a CI configuration change for the owner to decide.
