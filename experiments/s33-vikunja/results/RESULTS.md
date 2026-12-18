# S33 — GEN-9 frozen results (Vikunja v1.0.0, frozen engine 0469ced)

Frozen on 2026-12-18 before any root-cause analysis (S33.md §10 step 5). The analysis and the capability roadmap are in `../ANALYSIS.md`. No engine change was made, no generated file was edited, and nothing here was rerun to improve a number.

## Outcome

**S33 = FAIL** under the preregistered rule (S33.md §9: "`FAIL` if neither target starts"). The official contract compiles, but the generator refuses it on both targets, so no application exists for NestJS or Spring and no scenario, conformance check or browser flow ran against a target.

This is a measured negative result, not a blocked run: the oracle, the frozen suite, the browser flows and the scorer all ran, and the refusal is the engine's own diagnostic on a contract written from the specification.

## Inputs fixed for this run

| Item | Value |
|---|---|
| Engine commit | `0469cedb2e4cc59eb3ae337b65fea4892966c70b` |
| `packages` / `scripts/vnext` / `examples/vnext` | `8986b9fc…` / `5193ca55…` / `084ee530…` (full ids in S33.md §3) |
| `package.json` / `package-lock.json` | `3248ac38…` / `b687bafe…` |
| Freeze check at the results commit | `tools/freeze-check.sh` → `FROZEN-OK`, engine diff against 0469ced empty |
| Source | Vikunja commit `3ba5192b1bd0607998bdaf9259d795fb14530384`, swagger sha256 `ef7ef256…`, 105 paths, 145 operations (`sources.json`) |
| Oracle image | `vikunja/vikunja:1.0.0` digest `sha256:096e8d40…` with PostgreSQL 16 (S33.md §4) |
| Suite | `scenarios/FROZEN.sha256`: 10 files, 0 mismatches at the results commit |
| Official contract | `contract/contracts/main.tsp`, 43 lines, sha256 `e8cf6d8d33bf84feb145b83bcd3504d3a462d4e190814af8df834eaf71dfb829` |

## M1 expressivity

| Measure | All | Local |
|---|---|---|
| Operations TRANSLATED | **2 / 145** (OP114 `GET /user`, OP140 `GET /users`) | **2 / 134** |
| COMPILER_REJECTED | 62 | 62 |
| NOT_EXPRESSIBLE | 70 | 70 |
| OUT_OF_SCOPE (external service) | 11 | 0 |
| M1-near (nearest form with the source's method and path compiles) | 3 (adds OP015 `POST /login` without `totp_passcode`/`long_token`) | 3 |
| Requirements represented in full | **0 / 106** | **0 / 103** |
| Requirements represented in nearest form | 1 / 106 (A03 login) | 1 / 103 |

OP114 represents A05 only in part: the reply cannot carry the account id or the settings. OP140 compiles as a plain page of accounts, but A08 (search by username, and by name or email only with that user's consent) is not represented. Per-operation detail, with the attempt and the compiler diagnostic, is in `../translation/TRANSLATION.md`.

## M2 execution

| Stage | NestJS | Spring |
|---|---|---|
| Contract compiles | yes (attempt 8) | yes (attempt 8) |
| Generation | **no**: `PROTOCOLIA_APP_BUILD_FAILED Invalid self-only account profile Account` | **no**: same |
| Build, start on PostgreSQL, routing, persistence after restart | not reached | not reached |

Attempt 7 (with OP140) failed generation on both targets with `Generated account identity requires self-only profile`; attempt 8 removed OP140 and failed with the message above, because a self-only account also needs a signup operation, and the source's signup (`POST /register`, 200) is refused by the compiler (`create-http`). Logs: `../translation/official/07-build-*.log`, `08-build-*.log`.

## M3 functional equivalence

| Set | Oracle comparable | NestJS agree | Spring agree | Status-only (both) |
|---|---|---|---|---|
| main | 135 | **0 / 135** | **0 / 135** | 0 / 135 |
| mail | 3 | **0 / 3** | **0 / 3** | 0 / 3 |

By group (main, each target): positive 0/78, negative 0/25, security 0/28, concurrent 0/4. By area: A 0/47, B 0/21, C 0/31, D 0/9, E 0/16, F 0/5, O 0/6. Every target verdict is `NOT_AVAILABLE` with the reason recorded in `score-main.json` and `score-mail.json`. The per-step diagnostic of amendment A8 has no target steps.

**Oracle classes (main, 145 scenarios):** OK 135; `ORACLE_DEFECT` 5 (C-009, C-010, C-011, C-041, C-043); `ORACLE_SECURITY_DEFECT` 3 (A-033, B-014, C-013); `ORACLE_INTEGRITY_DEFECT` 2 (C-019, C-040). Mail (5 scenarios): OK 3; 2 invariant failures of the original (M-001, M-003), classed by the scorer as integrity because their group is positive and described in `../ORACLE.md` as security baseline findings S3/S4. A vulnerability of the original is never a requirement for the targets.

**Reproducibility ceiling of the oracle itself** (two runs on fresh databases, `score-oracle-reproducibility.json`): 127 / 135 agree, status-only 133 / 135, invariants 438 / 445. The 5 invariant failures are exactly the 5 oracle security and integrity defects above. The 8 disagreements are A-016 (avatar bytes), A-025 (member order), A-044 (server-set export expiry), C-031, C-044, C-045 and D-040 (concurrency and notification order) and F-003 (relative dates). Any target figure must be read against this ceiling, not against 135.

## M4 conformance to the swagger

| System | Valid / checked |
|---|---|
| Oracle, main | 962 / 1550 (141 responses for statuses the swagger does not declare) |
| Oracle, mail | 29 / 32 (3 undeclared) |
| NestJS | 0 / 0 (no responses) |
| Spring | 0 / 0 (no responses) |

Most of the original's own failures are `null` where the swagger declares an array or object. The baseline shows that the swagger schemas are weak; it is not a target score.

## M5 intervention

| Measure | Value |
|---|---|
| Engine changes | **0** (freeze check above) |
| Edits to generated code | **0** (no official app was generated; the diagnostic apps were regenerated into a temporary directory and differed in 0 entries) |
| Official contract | 43 lines, 3 declarations (OP015 near form, OP114, plus the account) |
| Compile attempts, official | 8 plus one probe contract (`translation/official/01…08`, `05-probes`) |
| Translation time | 16:40–16:49Z for attempts 1–8 by the container clock, after reading the swagger, the docs and `observations/` |

## M6 security and integrity coverage

| Set | Invariant checks run | NestJS passed | Spring passed |
|---|---|---|---|
| main | 445 | **0** | **0** |
| mail | 9 | **0** | **0** |

No target ran, so every check counts as failed, and every security scenario is listed by name in `score-main.json` (`M6_scenarios_failed`). No aggregate hides them.

## M7 target equivalence

Not measurable: no scenario ran on both targets (0 / 0).

## M8 interface

| System | Browser flows passed |
|---|---|
| Oracle | 9 / 9 (`bx-oracle-official.json`; also 9/9 twice during validation) |
| NestJS | 0 / 9 (no application) |
| Spring | 0 / 9 (no application) |

## Diagnostic variant (not counted in M1–M8)

To learn what the engine *can* run in this domain, a second contract (`../diagnostic/contracts/main.tsp`, 127 lines) moves every declaration to the nearest form the engine accepts: register with 201, PUT title edit, POST archive transitions, tasks posted to `/api/v1/tasks` with an unreferenced `project_id`, labels and teams. It departs from the source's methods, paths, statuses and permission model, so it measures nothing about Vikunja equivalence.

| Check | NestJS | Spring |
|---|---|---|
| Generation, build, start on PostgreSQL | yes | yes |
| Persistence after app restart | yes | yes |
| Semantic probe (`tools/diagnostic_probe.py`) | 23 / 26 | 23 / 26 |

The 3 failures are the same on both targets and all concern integrity: bob creates a task in alice's project (201), a task points to a project that does not exist (201), and tasks survive the deletion of their project. They come from dropping the reference to reach generation (`Invalid S1d owner relation`, attempt d02). Attempts d01–d05 and their diagnostics are in `../translation/diagnostic/`.

## Reproduction

```
export PATH=/opt/node24/bin:$PATH            # Node 24.22.3
cd experiments/s33-vikunja && bash tools/freeze-check.sh && sha256sum -c scenarios/FROZEN.sha256
# Oracle (fresh database)
docker compose -p s33-oracle -f oracle/compose.yaml down -v && docker compose -p s33-oracle -f oracle/compose.yaml up -d
python3 -I tools/runner.py --base http://127.0.0.1:3456/api/v1 --system oracle --suite scenarios/suite.py --set main --out results/run-oracle-main.json
docker compose -p s33-oracle-mail -f oracle/compose-mail.yaml up -d     # Mailpit on 8025
python3 -I tools/runner.py --base http://127.0.0.1:3458/api/v1 --system oracle --suite scenarios/suite.py --set mail --out results/run-oracle-mail.json
node browser/flows.mjs oracle http://127.0.0.1:3456 http://127.0.0.1:3456/api/v1 results/bx-oracle-official.json
# Translation and generation (from the repository root)
npx tsp compile experiments/s33-vikunja/contract
npm run app:build -- experiments/s33-vikunja/contract --target nestjs --out /tmp/s33-nest --passport
npm run app:build -- experiments/s33-vikunja/contract --target modular-spring --out /tmp/s33-spring --passport
# Scoring
R="GENERATOR_REJECTED (Invalid self-only account profile Account): no application was generated from the official contract"
python3 -I tools/compare.py --suite scenarios/suite.py --set main --oracle results/run-oracle-main.json \
  --target "nestjs=ABSENT:$R" --target "spring=ABSENT:$R" --out results/score-main.json
python3 -I tools/conformance.py <vikunja>/pkg/swagger/swagger.json results/run-oracle-main.json results/m4-oracle-main.json
python3 -I tools/translation_table.py
```

Both generation commands are expected to fail with the diagnostic in M2.
