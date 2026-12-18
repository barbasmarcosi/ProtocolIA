# ProtocolIA — Guidance for coding agents

## Operational entry point (2026-12-18)

Use [F1–F4: definitive product roadmap](docs/vnext/ROADMAP_DEFINITIVO.md) as the sole active product execution mandate. GEN-0…GEN-8 are historical executed stages; GEN-9/S33 failed on the frozen engine. Preserve the frozen results and scope; do not start GEN-10/S34 or restart previous milestones. Implement incremental F1–F4 and close with the bounded recovery, actual GastroApp and release gates. Existing invariants and CI policy below remain binding.

### Stable operating guidance (2026-12-01)

ProtocolIA's product path is reviewed requirements → TypeSpec → semantic IR and
OpenAPI → NestJS or modular Spring + React/PostgreSQL → independent tests →
Passport → guarded evolution. Domain decisions remain in reviewed contracts.

Start with `git status --short --branch`, `git log -5 --oneline`, package.json,
[workshop guide](docs/vnext/WORKSHOP_GUIDE.md) and
[completion criteria](docs/vnext/PRODUCT_COMPLETION.md). Recheck remote main and
relevant open PRs before integration. Read historical evidence only when needed
for the behavior being changed; do not restart completed milestones below.

- Current reference: `examples/vnext/workshop-itemized-guard`.
- PRs #183–193 include reproducible fixtures, practical Passport handoff, sealed
  operational SQL, workshop additive evolution, accessibility fixes, source
  candidate packaging and `app:doctor`.
- Exact tested code `be478658fcba2153690b0bb1841b40ab112a2966` passed both workshop
  targets in [CI 46641447968](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46641447968).
  This is bounded HTTP/PostgreSQL/browser/evolution evidence, not owner acceptance.
- First setup check: `npm run app:doctor -- --target nestjs` (or `modular-spring`).
  Then `npm ci`; `npm run check:vnext` builds and prepares fixtures before tests.
  Run focused tests first for an installed workspace; avoid concurrent rebuilds
  of shared compiler output. Use the guide for app generation and disposable tests.
- Remaining: owner daily-use acceptance, manual screen-reader/accessibility review,
  consolidated tagged release, and reviewed migration of legacy incomplete seals.
  Do not silently reseal old generated outputs or claim production readiness.
- R1–R4/Qwen cold-handoff are secondary research, never a product gate.
  Practical handoff assumes repository access and a real agent harness.
- Preserve immutable `v1.0.0`, historical evidence, user extensions and data.
  Report exact commands, observed results and residual limits for each increment.

## CI orchestration (current)

Use only the five existing workflow families (quality, integration, regression,
research, release). Add tests to an existing family, never a milestone-specific
workflow. See [CI policy](docs/CI.md). Prefer the strongest composed witness over repeated nested candidate deployments; keep distinct affected behaviors and the full scheduled/manual regression. Do not append every earlier witness to each new focus. Before publishing a new capability PR, run selectExecution on the complete merge diff and inspect the selected families. If it falls back to full, review whether the changes genuinely require full coverage; register a new exact bounded profile with its gate and selector tests in the same commit when justified. Never push first and discover accidental credit regressions afterward. Ordinary PRs with an all-full fallback now fail scope with CI_SCOPE_REVIEW_REQUIRED before expensive jobs start. Resolve the scope or explicitly authorize ci:full; do not bypass the gate. Scheduled/manual full regression remains available. Preserve exact historical workflow blobs
in .github/ci/archive; do not weaken authorization, transaction or frozen
acceptance checks to make a candidate green. A shared generator change must
pass broader integration unless a reviewed exact-path profile in the CI policy
requires a focused two-target runtime matrix. Unknown, mixed or sensitive
changes retain broader checks; full regression remains scheduled. Review
required check settings before retiring historical job contexts.

## Historical context (2026-10-30)

The following dated priority and milestones are retained as historical context.
The operational entry point above supersedes their old next-step instructions;
the invariants and delivery rules later in this file still apply.

## Current priority (2026-10-30)

The central mission is **reviewed TypeSpec contracts → complete working applications**. Evidence of a functioning API, persistent PostgreSQL, server-side authorization and generated browser UI matters more than additional deployment infrastructure, model-token ROI or ornamental planning.

**Repository reality (not historical plans):**
- The **immutable `v1.0.0` release tag** points to baseline `cf4f768a` (Spring Boot, NestJS, PostgreSQL, generated React and B17). **`main` is now an advancing integration branch**: verified PR #55 and PR #56 were merged during the 2026-10-30 session. Never force-push/rewrite the tag; always recheck live `main` HEAD before subsequent integration, never assume this text is current.
- **Merged [PR #55](https://github.com/barbasmarcosi/ProtocolIA/pull/55)** supplies the bounded v1.1 line: generic If-Match conformance, generated batch editor, checkpoint/preflight, additive evolution and disposable one-shot migrator recovery. Exact-image SIGKILL recovery was verified in both generated adapters on real GitHub-hosted PostgreSQL/Chromium, but **no production release or live cutover is certified**. The v1.0.0 release tag must not be rewritten; `main` advances by reviewed, verified merge commits only.
- **Merged [PR #56](https://github.com/barbasmarcosi/ProtocolIA/pull/56)** contains the independent v1.2 bounded customer-style acceptance, still nonproduction. The CommunityArchive contract is deliberately independent from Taller/Books/Maintenance; **scoped TypeSpec → generated Spring/Nest/PostgreSQL/Chromium acceptance is VERIFIED ×2** by [public Actions run #41000626735](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41000626735), including real mobile FK-picker creation, reader isolation, and zero browser JS errors. The frozen 12-case customer-style [rubric](docs/vnext/acceptance/COMMUNITY_ARCHIVE_BLACKBOX_RUBRIC.md) also passed **12/12 on both adapters** in [CI #41001733630](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41001733630). This is a project-authored simulated customer rubric, not external customer signoff. Full external customer acceptance and production readiness remain open. Do not retrospectively change the frozen A13 13/16 score.
- **v1.2c workshop proof:** independent [workshop ledger business brief](docs/vnext/acceptance/WORKSHOP_LEDGER_BUSINESS_BRIEF.md) and [exact two-target evidence](docs/vnext/evidence/V12_WORKSHOP_LEDGER_20261030.md). Four TypeSpec-only linked resources, server audit, query filtering, guarded transitions and exact payment strings achieved **TL-01…TL-12 12/12 PASS in both Spring and Nest** at [real PostgreSQL/Chromium CI #41084878066](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41084878066). Required finance balance and overpayment safety, PDF/Excel and external backups are **UNSUPPORTED/NOT VERIFIED**; never describe this bounded working skeleton as a complete financial application.
- **v1.2d bounded finance safety:** merged [PR #58](https://github.com/barbasmarcosi/ProtocolIA/pull/58) adds a TypeSpec-only workshop receipt guard using existing general decimal debit, reversal and reconciliation primitives. [Actual dual-engine PostgreSQL CI #41088807245](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41088807245) confirms **11/11 per-engine scenarios** and PG-12 cross-target parity, including exactly 3 commits and 7 conflicts for ten simultaneous 1.00 receipts against 3.00. See [scope](docs/vnext/acceptance/WORKSHOP_EXACT_PAYMENT_GUARD_20261030.md) and [evidence](docs/vnext/evidence/V12D_EXACT_WORKSHOP_PAYMENT_20261030.md). **v1.2e update:** starting `openingBalance`/`available` are now checked against source-declared exact `laborCharge` in [real CI #41095976944](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41095976944), including forged-balance HTTP negatives and invalid TypeSpec source rejection. See [amendment](docs/vnext/acceptance/WORKSHOP_EXACT_CHARGE_SOURCE_20261030.md) and [evidence](docs/vnext/evidence/V12E_EXACT_CHARGE_SOURCE_20261030.md). **v1.2f verified:** CREATE no longer accepts or requires redundant balances when `@reconcileExact(..., chargeSource, true)` is declared; both generated backends and real Chromium passed [CI #41149861215](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41149861215), including server-side derivation, forged field rejection, no client POST balances, 11/11 prior financial scenarios and 5 fail-closed TypeSpec negatives. See [evidence](docs/vnext/evidence/V12F_SERVER_ONLY_EXACT_OPENING_20261030.md). **v1.2f historical limit:** this stage used one immutable `laborCharge`; v1.2g later covered validated labor+parts. Production finance remains unverified and issue #57 OPEN.
- **v1.2g bounded multi-charge:** merged [PR #59](https://github.com/barbasmarcosi/ProtocolIA/pull/59), frozen [rubric](docs/vnext/acceptance/V12G_EXACT_MULTICHARGE_20261030.md), [real two-target PostgreSQL/Chromium CI #41152843250](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41152843250), [evidence](docs/vnext/evidence/V12G_EXACT_MULTICHARGE_20261030.md). Immutable `laborCharge + partsCharge` initializes server-only exact money on both adapters, forbids unsafe/derived source vectors, returns 400 on overflowing sums before INSERT, preserves 11 prior financial tests and mobile POST. **Not** dynamic parts, tax, fee, discount, payment provider, refund, real invoice or production tenant security. TL-14/issue #57 still OPEN.
- **v1.2h-S1 exact receipt-coverage lifecycle:** merged [PR #60](https://github.com/barbasmarcosi/ProtocolIA/pull/60), frozen [rubric](docs/vnext/acceptance/V12H_S1_LEDGER_COVERAGE_20261030.md), [real dual-engine CI #41154795377](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41154795377), and [evidence](docs/vnext/evidence/V12H_S1_EXACT_LEDGER_COVERAGE_20261030.md). Optional ninth reconciliation field `coverageState` classifies `no_charge/unpaid/partial/covered/inconsistent` **solely from the same PostgreSQL snapshot**, not a mutable payment-state column. Both engines proved exact concurrent receipts, reversal to earlier coverage, test-only deliberately inconsistent PostgreSQL balance detection, 14 TypeSpec negative cases, legacy eight-field **compiler** opt-out and mobile Chromium. **Covered = internally recorded**, NOT bank settlement. TL-14/issue #57 still OPEN; no production use.
- **v1.2h-S2a safe ledger writes:** [PR #61](https://github.com/barbasmarcosi/ProtocolIA/pull/61), successor to #60. New conditional precondition locks the exact parent ledger first, then reads fresh reconciliation on that DB transaction before any receipt POST or reverse; corrupt ledger returns HTTP 409 without partial mutation or audit. [Real dual backend CI #41156645175](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/41156645175) SUCCESS with test-only PostgreSQL corruption, repair/reversal, 11/11 previous payment cases, 10-way 3/7 concurrency and mobile Chromium. [Evidence](docs/vnext/evidence/V12H_S2A_EXACT_DRIFT_GUARD_20261030.md). This does NOT add line items, refunds, production settlement, IAM or backups. Issue #57 still OPEN.
- Historic branches A14 `@filterBy` and UX6 are superseded by integrated `@queryFilter`/`@queryOrder` and unsaved-form guards; do not cherry-pick their old implementations. Preserve divergence and comparison oracles.

**Immediate objective (v1.2h-S2b):** exact ledger S2a write precondition is verified. Next freeze a separate bounded contract for **immutable, itemized exact charge rows in one atomic parent creation**, proving each declared charge total agrees with the authoritative row details, no append/patch/delete after posting, and no bypass. Avoid duplicating existing createDetails, sumDetails and debitExact. Check all generated Spring/Nest PG/Chromium regressions and negative contracts before merging a new itemization feature. Original note: v1.2h-S1 read-only coverage is verified. Before adding financial writes, freeze a separately reviewed **typed charge-line-item and restricted repricing** business contract, define exact limits, payment-state race/lock and ledger idempotency, transactional audit and failure recovery. Prefer existing generic `createDetails`, `sumDetails`, `debitExact`, `reverseExact`, not a bespoke second payments engine. Validate both generated Spring/Nest on PostgreSQL and Chromium with v1.2g/v1.2h-S1/11-PG regressions. Never claim external settlement, refund accounting, production identity/backups or full TL-14; keep issue #57 OPEN.

**Read before making changes:** [normative product requirements](docs/vnext/00_PRODUCT_REQUIREMENTS.md), [architecture](docs/vnext/01_ARCHITECTURE_ADR.md), [acceptance matrix](docs/vnext/03_ACCEPTANCE_MATRIX.md), [v1 scope](docs/releases/v1.0.0.md), [v1.1 SIGKILL evidence](docs/vnext/evidence/V11_REAL_SIGKILL_RECOVERY_20261029.md).

Never equate historical A0–A5 plans or prior NOT RUN statements with the current repository status; always cite exact applicable, successfully completed CI run.

## Invariants

- Current v0.1–v0.4 Python/JSON, G0–G5 Books and P3/P4 experiments are
  historical, useful and not proof of vNext. Preserve them and their
  frozen benchmarking artifacts. The experiment branch
  `experiments/p5-taller-real-requirements-v1` is the manual Taller
  comparison oracle, **not** an implementation starting branch.
- TypeSpec contracts and ProtocolIA-owned semantic decorators define
  the domain; JDL, OpenAPI, JSON Schema, ORM metadata, UI manifests,
  database/migration files and HTTP implementations are **derived**.
- Every adapter must reject unsupported or ambiguous domain behavior
  **before** emitting an app. No 501 placeholder or HTTP 200 fake success
  counts as implementation.
- Keep business semantics platform-neutral. A tool's internal SQL primary
  key cannot silently change the contract's public identity.
- Put generated and consumer-owned files in separate managed trees;
  fail closed on accidental overwrite and destructive migration.
- Do not embed production secrets, use paid model APIs or consume GitHub
  Actions minutes as required prerequisites. Real builds/tests may use
  local/isolated Docker.
- Demonstrate progress through an actual user-visible behavior and a
  small reproducible test. Record observed PASS/FAIL/BLOCKED honestly
  with commit, toolchain and command; no ornamental quality bureaucracy.
- Implement incrementally and continue until the milestone has either
  runnable evidence or an actionable concrete blocker. Do not create
  arbitrary step/retry limits solely for reporting.
- Keep P3 privileged-agent action permissions distinct from security
  capabilities enforced by generated business applications.

## Delivery/communication

For each stage, use a short feature branch, report exactly which
acceptance IDs passed, and update `docs/vnext/evidence/Ax.md` only
after observing the corresponding execution. Do not describe
A0–A5 as implemented until that evidence exists.
