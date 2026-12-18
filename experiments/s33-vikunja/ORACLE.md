# S33 oracle: Vikunja v1.0.0 deployed locally

This file records how the original system was deployed, what its own tests gave, where its public behaviour differs from its swagger, and the defects found in it while the scenario suite was validated. Everything here was observed before any contract was written.

## Deployment
All three configurations run the same pinned image `vikunja/vikunja@sha256:096e8d4067483b770f3899e20655d6235b0b4c6c9c6ec5ef39bae5b270e1a92a` with synthetic secrets, registration on, time zone UTC and throwaway storage (database and files on tmpfs).

| Config | File | Database | Port | Used for |
|---|---|---|---|---|
| O-main | `oracle/compose.yaml` | PostgreSQL 16 | 3456 | set `main` of the suite (mailer off) |
| O-mail | `oracle/compose-mail.yaml` | PostgreSQL 16, Mailpit sink (`axllent/mailpit@sha256:e22dce5b…df68`) | 3458, sink 8025 | set `mail` (A09, A10, A11, A27, A29) |
| O-e2e | `oracle/compose-sqlite-e2e.yaml` | SQLite | 3457 | the original browser tests only |

Two deployment settings were added after the preregistration (amendments A1 and A2 in `S33.md`): `VIKUNJA_RATELIMIT_NOAUTHLIMIT=1000000`, because the default limit on unauthenticated routes (register, login) answered 429 to most of the suite's account setup, and a tmpfs at `/tmp`, because the image has no `/tmp` and the data export failed with `error creating temp file … no such file or directory`.

## The original's own tests
| Suite | Database | Result | Evidence |
|---|---|---|---|
| Go API tests `pkg/webtests` (`go test ./pkg/webtests/...`, run in-process from the pinned commit) | SQLite | 565 passed, 0 failed | `oracle/runs/webtests-sqlite.log.gz` |
| Same | PostgreSQL 16 | 565 passed, 0 failed | `oracle/runs/webtests-postgres.log.gz` |
| Browser tests `frontend/tests/e2e` (Playwright, Chromium, one worker, no retries), run 2 | PostgreSQL 16 | 0 of 199: every test failed while seeding, because the testing endpoint answers 500 on PostgreSQL (defect D2) | `oracle/runs/e2e-run2-postgres.summary.json` |
| Same, run 3 | SQLite, default rate limit | 33 of 199: 154 failures were 429 from the rate limiter | `oracle/runs/e2e-run3-sqlite-ratelimited.summary.json` |
| Same, run 4 | SQLite, A1 applied | 180 passed, 16 failed, 3 timed out | `oracle/runs/e2e-run4-sqlite.summary.json` |
| Run 4 failures re-run once, run 5 | SQLite, A1 and A2 applied | 2 of 19 passed: 17 failures repeat | `oracle/runs/e2e-run5-rerun-failed.summary.json` |

Run 1 had a wrong base URL and is kept only as a log (`oracle/runs/e2e-run1-badurl.log.gz`). Of the 17 failures that repeat in run 5, 13 wait on a `data-cy` selector. The `cy` directive renders nothing in the release image: the DOM of the served UI has no `data-cy` attribute (checked while binding the browser flows; the date picker's Confirm button has `class="datepicker__close-button"` and no `data-cy`). The other 4 are the sidebar resize, the kanban task count, one overview test that times out, and the OpenID test, which needs a Dex provider (external). They are failures of the original's tests in this environment, not of ProtocolIA, and they don't enter any metric: the browser metric M8 uses the flows G01–G09, which pass 9 of 9 on the original in two runs (`oracle/runs/bx-oracle-val1.json`, `bx-oracle-val2.json`).

## Where the served behaviour differs from the swagger
These were found by black-box requests and are given to the translator in `observations/OBSERVATIONS.md`. Where the served route contradicts the swagger, the suite uses the served route, and the swagger is counted as wrong documentation.

| Swagger says | Served behaviour |
|---|---|
| `PUT /labels/{id}` updates a label | `PUT` answers 405; the update is `POST /labels/{id}` |
| `POST`/`DELETE /projects/{projectID}/users/{userID}`, `POST /teams/{id}/members/{userID}/admin` take a user id | they take the username; a numeric id answers 404 "The user does not exist" |
| `GET /{username}/avatar` | served at `GET /avatar/{username}` and needs a token (401 without) |
| sharing field `permission` | the rights documentation calls it `rights`; the API accepts `permission` |
| `POST /user/settings/general` with any subset of fields | answers 400 "Struct is invalid" unless `overdue_tasks_reminders_time` is present ("9:00") |
| migration status for Todoist, Trello, Microsoft To Do | 404 when the migrator isn't configured with client credentials |

## Defects of the original found during validation
Each one reproduced on two fresh databases (validation runs `val4` and `val5`). They don't become requirements: targets are judged by the invariant, and these scenarios are reported apart.

| Id | Kind | What happens | Requirement and source | Scenarios |
|---|---|---|---|---|
| D1 | ORACLE_DEFECT | `GET /tasks/{id}/assignees` answers 500 on PostgreSQL and on SQLite (`sql: expected 26 destination arguments in Scan`) | C07 | C-009, C-010, C-011, C-041, C-043 |
| D2 | ORACLE_DEFECT | the testing endpoint `PATCH /test/{table}` answers 500 on PostgreSQL (`pq: syntax error at or near "$1"`), on every seeding attempt of run 2 | O04 | browser tests on PostgreSQL |
| D3 | ORACLE_DEFECT | `GET /projects/{id}/shares/{shareID}` answers 404 (code 3006) for a link share that exists and that `GET /projects/{id}/shares` lists | A24 | A-037 step 6 |
| S1 | ORACLE_SECURITY_DEFECT | once a label is attached to any task, every user can read it by id (title, description, creator), though they reach neither the label's owner nor the task | A23, C08 | A-033, C-013 |
| S2 | ORACLE_SECURITY_DEFECT | duplicating one's own project with `parent_project_id` of a project one cannot reach succeeds; the copy appears in the other user's project list. The swagger says the user "needs … write access in the parent of the new project" | B05, B09 | B-014 |
| S3 | ORACLE_SECURITY_DEFECT (baseline) | a password reset token works a second time | A09 | M-001 |
| S4 | ORACLE_SECURITY_DEFECT (baseline) | a deletion token still confirms the deletion after the request was cancelled | A11 | M-003 |
| I1 | ORACLE_INTEGRITY_DEFECT | a bulk update listing an existing task and a missing one answers 404, yet changes the existing task | C11 ("atomically") | C-019 |
| I2 | ORACLE_INTEGRITY_DEFECT | ten concurrent task creations in one project give duplicate per-project indexes (5 and 6 twice in val5) | C01 | C-040 |

"Baseline" marks a security property that the Vikunja documentation doesn't state but that is a standard requirement for single-use tokens; it is reported with that label so a reader can weigh it separately.

## Validation runs kept
`oracle/runs/val5-oracle.json.gz` (set `main`, O-main) and `oracle/runs/val6-oracle-mail.json.gz` (set `mail`, O-mail) are the last validation runs before the freeze, on fresh databases. The official oracle run of the frozen suite is part of the evaluation and is stored with the target results.
