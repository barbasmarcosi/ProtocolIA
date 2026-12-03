# PackScheduler source restored — 2026-12-03 UTC

The original workspace became available again. Its clean branch
`feat/packscheduler-contract-baseline` contains the original five local commits,
ending at `f395b5e`. All 26 changed source files relative to `7ef1b54` have been
recovered directly from disk, including the compiler, both adapters, contract
fixtures, SQL tests and dependency lock. The earlier recovery inventory describes
the situation before this restoration, not the current missing-source status.

The GitHub connector publishes these files on the existing recovery PR because
local Git HTTPS push has no credentials. This preserves file contents from the
original workspace, but does not reproduce the original five commit objects on
the remote. The recovery branch has its own history.

## Reproduce without a hosting subscription

Requirements: Node 24, npm and Java 21 or newer for the numeric validation test.

```sh
npm ci --ignore-scripts
npm run check:packscheduler
```

The focused command builds the workspace, compiles the review and executable
kernel contracts, generates both targets and executes their baseline SQL in
separate disposable PGlite databases. It needs neither Railway nor Codespaces.
The recovery workflow runs the same command on Node 24 and Java 21.

Fresh local verification of original `f395b5e`: workspace build PASS; all ten
focused tests PASS. Cases cover capacity, waiting credits, inclusive schedule
boundaries, duplicate courses, FIFO promotion, rollback on event failure,
unsafe policy mappings, caller identity spoofing and public error redaction.
These are local results, not a claim of a completed CI run.

## Remaining product work

1. Bind enrollment and withdrawal to verified actors in generated HTTP handlers
   for both targets, using explicit contract operations and capabilities.
2. Verify ownership, roles and last-seat/cross-course races with independent
   PostgreSQL connections. PGlite's single connection cannot establish this.
3. Generate the enrollment UI and run browser acceptance against the handlers.
4. Continue the full UC0–UC25 requirements matrix; do not mark the whole app done
   based on this kernel. Directory/faculty and other unimplemented flows remain.

Docker, psql and Maven are absent in this restored environment. No deployment,
production database change, paid resource or v1.0.0 modification was performed.
