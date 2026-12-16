# Product journey

This page follows one owner through ProtocolIA, from a list of requirements to
an evolved and recovered application, on the reference workshop application
(examples/vnext/workshop-itemized-guard). Each stage names what the owner runs
and the automated check that covers it. Stages that need a person are listed
separately at the end, and no automated run stands in for them.

The automated checks run in the workshop job of the Integration workflow,
`workshop-lines-generated-itemized-acceptance`, on NestJS and modular Spring.
The job builds the application with its Passport, starts it with PostgreSQL and
runs scripts/vnext/probe-workshop-itemized.mjs against it. A stage marked
VERIFIED_NATIVE passed in that job on both targets; the pass line it prints is
given so a run log can be checked.

## Automated stages

| Stage | What the owner does | Automated check (pass line) | Status |
| --- | --- | --- | --- |
| Requirements intake | Writes a requirement map (examples/vnext/workshop-context/requirements.json) and passes it with `--passport-requirements` | The map binds to operations the contract has; every requirement stays NOT_RUN until its owner checks it; open gaps keep no operations (`PROTOCOLIA_WORKSHOP_DELIVERY_JOURNEY_PASS`) | VERIFIED_NATIVE |
| Contract modelling | Edits the TypeSpec contract; WORKSHOP_GUIDE.md, "Continue with an agent" | The contract compiles to IR and OpenAPI with pinned toolchain versions recorded in protocolia-build.json | VERIFIED_NATIVE |
| Error diagnosis | Builds a contract with a mistake | The build stops with the file, line, column and rule (`protocolia-invalid-reference`) and leaves no application (`PROTOCOLIA_WORKSHOP_DELIVERY_JOURNEY_PASS`); `app:doctor` reports missing tools | VERIFIED_NATIVE |
| Generation | `npm run app:build -- <contract> --target <target> --out <dir> --passport` | Both targets build, sealed, with Passport | VERIFIED_NATIVE |
| Configuration | Copies .env.example to a private .env with new credentials; WORKSHOP_GUIDE.md, "Generate and test" | The job starts the app from a private env file with generated credentials and demo sign-in opted in | VERIFIED_NATIVE |
| Local run | `npm run app:run -- <dir>` (interactive) or `npm run app:test -- <dir>` (disposable) | The app reaches /health on its own Compose project | VERIFIED_NATIVE |
| Persistence | Creates and reloads records | Rows, journal and audit survive restarts and every evolution step (`PROTOCOLIA_S2B_ITEMIZED_PASS`, row digests in each evolution step) | VERIFIED_NATIVE |
| Authorization | Signs in as manager or reader | Reader writes are refused with 403 and change nothing; manager adjustments record their actor in the audit (`PROTOCOLIA_S2B_ITEMIZED_PASS S2B-04`, `PROTOCOLIA_S2C1B1_ADJUST_PASS`) | VERIFIED_NATIVE |
| Generated frontend, forms and lists | Uses the React UI on desktop and mobile | Mobile flows, lists, create and adjustment forms (`PROTOCOLIA_S2B_ITEMIZED_MOBILE_PASS`, `PROTOCOLIA_S2C1B2_MOBILE_ADJUST_PASS`) | VERIFIED_NATIVE |
| Relations | Picks a vehicle for an order, a customer for a vehicle | References are enforced by the database and the API; evolution adds and removes references (`PROTOCOLIA_WORKSHOP_VERIFIED_REFERENCE_CHANGE_EVOLUTION_PASS`) | VERIFIED_NATIVE |
| States | Reverses a payment, reconciles an order | Lifecycle and reversal rules hold under concurrency (`PROTOCOLIA_S2C1B3_CAS_PASS`) | VERIFIED_NATIVE |
| Business operations | Opens an order with charge lines, takes payments, adjusts | Exact money guards, idempotent provider proofs and adjustments (`PROTOCOLIA_S2B_ITEMIZED_ALL_PASS`, `PROTOCOLIA_S2C1B6_PROVIDER_PROOF_PASS`) | VERIFIED_NATIVE |
| Error messages | Submits an invalid form or an overpayment | Field errors are tied to their field, focus moves to the first invalid field, and refused payments change nothing (`PROTOCOLIA_S2B_ACCESSIBLE_VALIDATION_PASS`) | VERIFIED_NATIVE |
| Accessibility | Uses the keyboard and assistive technology | Automated axe checks, keyboard dialog focus and stable accessible names (`PROTOCOLIA_WORKSHOP_AXE_PASS`, `PROTOCOLIA_S2B_KEYBOARD_DIALOG_PASS`); manual screen-reader review is a human stage below | VERIFIED_NATIVE for the automated part |
| Documentation | Reads AGENTS.md, PROJECT_HANDOFF.md and WORKSHOP_GUIDE.md | The generated handoff lists its own verification commands | VERIFIED_NATIVE |
| Passport | Runs the handoff's source and Passport checks | Both commands pass as written in PROJECT_HANDOFF.md, before and after evolution (`PROTOCOLIA_WORKSHOP_DELIVERY_JOURNEY_PASS`, `PROTOCOLIA_WORKSHOP_DELIVERY_AFTER_EVOLUTION_PASS`) | VERIFIED_NATIVE |
| Delivery | Downloads the source archive of a tested commit | The job `workshop-lines-verified-source-bundle`, which runs at the full workshop level, packages the tested commit with a manifest and checksums only after both targets pass; WORKSHOP_GUIDE.md, "Source candidate access" | VERIFIED_NATIVE in its last full run (see Evidence) |
| Evolution | `app:plan`, `app:db:checkpoint`, `app:db:preflight`, `app:evolve:verified` | Every supported change kind, each with the evolved schema equal to a fresh build; owned extensions preserved (see PRODUCT_COMPLETION.md, "Evolution audit") | VERIFIED_NATIVE |
| Recovery | `app:db:stage`, `app:deploy:recovery:drill` | The old image recovers from an injected outage on a restored copy; the live database is not touched (`PROTOCOLIA_WORKSHOP_RECOVERY_DRILL_PASS`) | VERIFIED_NATIVE |

## Evidence

- Every stage marked VERIFIED_NATIVE except delivery passed on both targets in
  Integration run https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49721846335
  (PR #425, merged as ed5248d). Its workshop jobs print the pass lines named
  above.
- Delivery: the source bundle job passed in the full regression runs
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49725888383 (ed5248d)
  and https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49736613014
  (0a8045e, the consolidated commit).
- A clean clone of 0a8045e installs and builds on both targets; see the
  [consolidated release](../releases/consolidated-2026-12-16.md).

## Human stages

These need a person and are not simulated. A CI result never marks them.

| Stage | What it needs | Status |
| --- | --- | --- |
| Owner confirmation of requirements | The owner confirms or corrects W01 to W09 and decides the open gaps in examples/vnext/workshop-context/requirements.json | NOT_RUN |
| Real-use walkthrough | The ten steps in WORKSHOP_GUIDE.md, "Recorrido de aceptación de uso real", recorded by an evaluator | NOT_RUN |
| Manual screen-reader review | Step 8 of that walkthrough, with the tool and version recorded | NOT_RUN |
| Daily-use acceptance | The owner states which daily tasks the profile covers and which it lacks | NOT_RUN |
| Business approval and deployment authorization | A decision by the owner; no artifact here grants it | NOT_RUN |

## Limits

- The journey covers the bounded workshop scope: customers, vehicles, work
  orders with itemized charges, exact payments, reversals, reconciliation and
  adjustments. Invoices, taxes, external refunds, provider settlement and
  operational backups are outside it.
- There is no production deployment, cutover or rollback command.
- Generalization to systems the engine has not seen is not established; see
  BACKLOG.md.
