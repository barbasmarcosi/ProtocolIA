# Backlog after this stage

Capabilities found while closing phase I and left for a later stage. None of them
is supported now; each is refused or absent, as stated. Items are listed in the
order they were found, not by priority.

## Generalization (next-stage priority)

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

## CI

- packages/cli/runtime-stage.mjs is not among the evolution guards of the CI
  selector, so a change to it together with the workshop probe falls back to the
  full suite. Changes to it have been sent as separate pull requests. Adding it
  to the guards is a CI configuration change for the owner to decide.
