# ProtocolIA

> [Roadmap de generalización · S21–S32](docs/vnext/GENERALIZACION.md) · **Etapa cerrada el 16/12/2026** con la [versión consolidada](docs/releases/consolidated-2026-12-16.md). La generalización a sistemas desconocidos no está resuelta (S31 y S32) y es la prioridad siguiente.

**Contracts before code. Evidence before claims. Intelligence only where it is needed.**

ProtocolIA is a provider-independent research and engineering project for compiling typed software contracts into deterministic artifacts, and into narrowly constrained, auditable local action plans (v0.4). A separate experimental read-only Docker tool is supported only via a trusted host; arbitrary privileged/external agent tools remain unsupported. It is **not** a general-purpose programming language, a replacement for LLMs, or an autonomous coding agent.

## Current development workflow

See the [consolidated release of 2026-12-16](docs/releases/consolidated-2026-12-16.md)
for exact source retrieval, clean-install and reproducibility results, verified
scope, security findings and limits. The [owner's journey](docs/vnext/PRODUCT_JOURNEY.md)
maps each stage of using the product to its automated check and lists the stages
that need a person. Work left for later is in the [backlog](docs/vnext/BACKLOG.md).
The earlier [developer candidate of 2026-12-01](docs/releases/developer-candidate-2026-12-01.md)
is kept as history.

Agents continuing development should start with [the operational entry point](AGENTS.md).
Check tool availability with `npm run app:doctor -- --target nestjs` (or
`modular-spring`) before generation. Research experiments are separate from
product acceptance and do not block this workflow.

`main` includes version-aware CLI conformance, generated bulk editing,
verified additive evolution, and optional Passport bundles with TypeSpec sources.
Build with `--passport` to include root `AGENTS.md` guidance and
`PROJECT_HANDOFF.md` verification commands for a repository-equipped agent.
Follow the [current workshop guide](docs/vnext/WORKSHOP_GUIDE.md) for generation, handoff and verified evolution.
See the [product completion checklist](docs/vnext/PRODUCT_COMPLETION.md)
for acceptance criteria and remaining product decisions.

## Historical v1.0.0 baseline (2026-10-20)

**First bounded, reproducible vNext release.** ProtocolIA compiles validated
TypeSpec contracts into semantic IR/OpenAPI and can generate functioning
PostgreSQL-backed applications with **modular Spring Boot/Java 21** or
**NestJS**, plus a shared, contract-derived React UI, Docker Compose and
conformance tests. Domain behavior is generated **for supported declarative
patterns**, not for arbitrary code or unconstrained business requirements.

For the verified document/collection profile, the generated application
supports creation, filtered read, constrained append, audited compare-and-swap
edit, audited removal, **atomic whole-collection replacement**, optimistic
document versions with `ETag`/`If-Match`, and irreversible terminal closure.
The React UI supports version-aware individual edits, adding/removing lines,
conflict recovery and closure; **a bulk-replacement editor is not yet generated**.

**Not production-certified.** This is a scoped developer-facing v1 baseline.
Notably still missing: automatic in-place migrations for existing databases,
instance/owner-level permission enforcement for all profiles, general
`If-Match` conformance through the ordinary CLI, a generated batch editor,
comprehensive accessibility review and operational hardening/backups. Do not
deploy sensitive production data without independent security and operational
review. Read [v1 release scope](docs/releases/v1.0.0.md) and
[the verified B17.5b matrix](docs/vnext/evidence/B17_ATOMIC_COLLECTION_REPLACE_20261020.md).

### Generate a supported example

Requires Node.js 24, npm, Docker for running the generated stack and
Java 21/Maven for `modular-spring`. The Spring build checks both tools before compiling the contract or writing application files. From a clean checkout:

```sh
npm ci
npm run app:build -- examples/vnext/dynamic-order-versioned \
  --target nestjs --out /tmp/protocolia-v1-nest
npm run app:test -- /tmp/protocolia-v1-nest
```

With `--passport`, requirements and decision declarations are validated against
the compiled IR before application generation. Invalid declarations leave the
application output untouched so you can correct them and retry.

For a local compiler and generator check after `npm ci`, run `npm run check:vnext`.
It compiles the contracts used by the test suite before running its assertions.
Run `app:test` separately for the generated stack.

For versioned detail mutations, `app:test` reads the parent document and sends
its ETag in `If-Match`. To exercise stale writes and the generated batch editor
on both targets, use the version-aware acceptance jobs of the Regression workflow
(the original [version-aware workflow](.github/ci/archive/v11-generic-if-match.yml) is archived).
For Spring Boot use `--target modular-spring` with an empty output directory.

**Architecture:** `@protocolia/domain` TypeSpec decorators → canonical
semantic IR and OpenAPI → separate Spring/Nest adapters → React UI and
PostgreSQL-backed generated business operations. JHipster is an evaluated
historical adapter/spike, **not** the complete v1 runtime.

**Specifications and history:**
- [Requirements](docs/vnext/00_PRODUCT_REQUIREMENTS.md)
- [Architecture decisions](docs/vnext/01_ARCHITECTURE_ADR.md)
- [Original execution plan](docs/vnext/02_IMPLEMENTATION_PLAN.md)
- [Business acceptance matrix](docs/vnext/03_ACCEPTANCE_MATRIX.md)
- [Release scope, evidence and deferred risks](docs/releases/v1.0.0.md)


## Verified development upgrades on main

Use a checkout of `main` for the verified evolution workflow introduced by
[PR #55](https://github.com/barbasmarcosi/ProtocolIA/pull/55).
The `v1.0.0` tag preserves the October 20 baseline.

The integrated workflow includes a generated React bulk editor, a
version-aware generic `app:test`, explicit PostgreSQL checkpoint/restore
rehearsals, and a guarded **`app:evolve:verified`** command. The guarded
command requires a successful `app:db:preflight` report plus its original
verified checkpoint and binds the exact old contract, proposed IR and SQL
before replacing generated artifacts. The legacy `app:evolve` is retained
for development and is **not** protected by that gate.

For supported additive TypeSpec changes, follow the four explicit steps in
[the current workshop evolution guide](docs/vnext/WORKSHOP_GUIDE.md). This is a local integrity barrier,
not signed production authorization or a universal rollback mechanism.


## Start a Java/Spring project from a contract

With Python 3.11+ and a checked-out copy of ProtocolIA:

```sh
python -m pip install .
protocolia init-java examples/catalog-vertical/contract.json --out my-service
cd my-service
mvn -B -ntp clean verify
```

The command generates **one runnable Spring Boot 4 / Java 21 module**, with
typed API records, an MVC controller, validation, a demo-only authentication
configuration and a **user-owned** `src/main/java/dev/protocolia/generated/custom/StarterHandlers.java`.
Edit that file to implement your domain rules. Until then, authenticated business
requests intentionally return HTTP **501**, not a fake success. To start the
service, configure `PROTOCOLIA_USER`, `PROTOCOLIA_PASSWORD` (16+ characters) and
`PROTOCOLIA_SCOPES` for your contract before running
`mvn spring-boot:run` (local demonstration only; never commit credentials).

After changing the contract, rerun **the same** `init-java` command with the
same output path. ProtocolIA regenerates *owned* files but never overwrites
your `StarterHandlers.java`. If method signatures change, fix that service
yourself; Maven compilation will report the missing implementations. For an
already-implemented tutorial, see [catalog vertical example](examples/catalog-vertical/README.md).
A previous `java-spring/0.3` directory must be migrated explicitly into a new output
directory rather than silently overwritten.

## G5 — verified bounded full-stack pilot

G0–G5 are implemented and verified for a bounded, nonproduction Books slice.
[The exact-source G5 closeout](docs/G5_CONTRACT_EVOLUTION_PROGRESS.md)
records **221 Python tests (one skipped)**, **11 PostgreSQL/JUnit**, **8 signed
JWT/PostgreSQL JUnit**, **5 real Chromium Playwright**, two-JVM data durability,
two-pass deterministic code generation, plus an independently generated Widgets
resource. No paid LLM provider or GitHub Actions minutes were used.

Try the [versioned Books example](examples/books-evolution-v04/README.md),
including `publishedAt` optional-nullable and the `renameBook` operation.
Use the dedicated `examples/books-web-v04` frontend; the historical v0.3
G3 app remains isolated and builds from its original contract.

**Important:** the hosted demo serves only `/health`. Production OIDC,
managed PostgreSQL, backups and operational release hardening are **not**
part of the verified pilot; P4 ROI, P5 adoption and P6 release remain open.

## Product-first Java vertical slice

**Historical product-first stage (2026-10-11):** this pilot built a generated Spring Boot application with an implementer-owned typed handler; it is no longer the current product scope. The vNext goal above removes per-resource handwritten implementations for supported operations. See [historical product execution plan](docs/PRODUCT_FIRST_PLAN.md), [catalog example](examples/catalog-vertical/README.md) and [vNext plan](docs/vnext/02_IMPLEMENTATION_PLAN.md). P3/P4 experimental records remain separate.

## Why

LLMs can help resolve ambiguous requirements and propose contracts. ProtocolIA's **primary vNext goal** is compiling reviewed contracts into complete, functioning software for declared supported profiles. Historical token-efficiency and agent-economics experiments are secondary and do not gate application generation.

## P1: formal versioned contracts (v0.2)

The `0.1` compiler remains supported with byte-identical golden outputs. Opt-in `0.2` contracts additionally support strict scalar bounds, limited safe anchored patterns and typed enums with executable `validate_payload`, exactly bound URI parameters, generated JSON Schema, conservative compatibility diagnostics and explicit migration.

```sh
protocolia validate examples/sales-v0.2.json
protocolia compile examples/sales-v0.2.json --out generated-v02
protocolia preview examples/sales-v0.2.json --out generated-v02
protocolia migrate examples/sales.json > migrated.json
protocolia diff migrated.json examples/sales-v0.2.json
```

Cross-version diff requires explicit migration to the same contract version; `migrate` never writes or applies database changes. Existing v0.1-owned outputs must not be reused as v0.2 output directories.

See [v0.2 semantics](docs/P1-V02-CONTRACT.md), [standards/interop ADR](docs/ADR-001-MODELING-STANDARDS.md), [roadmap](docs/ROADMAP.md), and [execution evidence](docs/EXECUTION_STATE.md). `0.2` remains an experimental contract language; *no generated server, production authorization, business transaction correctness, or model-token savings are claimed.*


## What actually works in v0.1

- Strict JSON contract validation, unknown-field rejection, reference checks, unique endpoints, typed dependencies, stable topological order, explicit capabilities and read/write effects.
- Deterministic IR (`ir.json`), OpenAPI 3.1 (`openapi.json`), TypeScript wire types (`types.ts`), and SHA-256 artifact manifest (`manifest.json`).
- Protected regeneration: refuses to overwrite manually modified/unmanaged output files; rejects symlinked output directories and filenames.
- Python standard library only. No model, API key, network service, database, cloud platform, or dynamic execution required.

**Historical v0.1 scope:** this paragraph refers to the original Python-only compiler, not the supported vNext application profiles above. The original compiler did not implement runtime business invariants, server generation or database migrations. An OpenAPI schema alone is **not** proof that an implementation is secure or correct.

## P0 installation and independent verification

A published console entry point is provided by `pip install .` (Python 3.11+). GitHub CI validates the generated OpenAPI 3.1 with `openapi-spec-validator==0.7.2` and checks emitted wire types with TypeScript 5.8.3. These are **test-only dependencies**: ProtocolIA itself still has no runtime external packages or model API dependency.

The independent [ProtocolIA-Test](https://github.com/barbasmarcosi/ProtocolIA-Test/pull/1) repository pins the upstream compiler to a verified commit and runs separate inventory fixtures. See [execution state](docs/EXECUTION_STATE.md) and [benchmark registration](benchmarks/README.md). **This statement applies to the historical v0.1 Python compiler;** vNext's bounded profiles are described above.

## Try it

Requires Python >=3.11. From the repository root:

```sh
python -m pip install .
protocolia validate examples/sales.json
protocolia compile examples/sales.json --out generated
python -m unittest discover -s tests -v
```

Inspect `generated/openapi.json`, `generated/types.ts`, `generated/ir.json`, and `generated/manifest.json`. Output is ignored by Git. Changing a contract regenerates its outputs; manually editing a generated file instead causes a fail-closed error. Delete a generated output folder consciously if you need to discard local edits.

## Design principles

1. **Semantics before syntax.** Contracts express supported structure and effects, not free-form instructions that are silently treated as executable truth.
2. **Never fabricate enforcement.** Historical contract-only metadata must not be confused with generated runtime checks. Supported vNext capabilities are enforced by the generated runtime; broader per-instance authorization still needs dedicated proof.
3. **Fail closed.** Reject unknown grammar, references, routes, effects, or modified artifacts.
4. **Provider-free core.** AI proposes contracts; ProtocolIA validates/compiles them deterministically.
5. **Reproducible first.** Stable output order, explicit spec version, pinned transformations, recorded content hashes.
6. **Adopt standards.** Generate OpenAPI; evaluate Smithy, CUE, JSON Schema, and Spec Kit rather than inventing a language casually.
7. **Measured benefit.** Optimize cost per *verified successful* task, correctness, latency, and verifiable evidence—not code volume or token count alone.
8. **Adapter architecture.** ProtocolIA's core must not import TrueMaestro or a single model SDK.

## Navigating the project

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): component boundaries, contract semantics and future IR/runtime design
- [`docs/RESEARCH.md`](docs/RESEARCH.md): prior art, hypothesis, experiment design and kill criteria
- [`docs/ROADMAP.md`](docs/ROADMAP.md): incremental milestones and gates
- [`docs/SECURITY.md`](docs/SECURITY.md): threat model and explicit non-guarantees
- [`examples/sales.json`](examples/sales.json): example contract

ProtocolIA starts with a narrow, falsifiable vertical slice. The vision is broad; the implemented scope is intentionally small.

## License
MIT; see [`LICENSE`](LICENSE).

## P3: verified local action engine (v0.4)

ProtocolIA generates and validates a separate agent action DAG. The provider-free runtime supports only closed local operations (literal, SHA-256, equality assertion, SQLite key/value access), with exact-scoped host policy, atomic event/evidence journal, replay invalidation, concurrency-safe deduplication and evidence expiry. Try `protocolia action-preview examples/action-plan-v0.4.json --policy examples/action-policy-v0.4.json`. For effectful execution, pass `action-run` with `--environment` and an existing, trusted workspace as `--out`. This is **not** an OS sandbox or autonomous shell/network executor; see [P3 boundaries](docs/P3-ACTION-RUNTIME.md) and [execution state](docs/EXECUTION_STATE.md).

## P3-B1: external read-only Docker proof

A second, explicitly bounded host API and CLI now supports only immutable, allowlisted file hashing in Docker: `python -m protocolia.sandbox_cli preview/approve/run/revoke`. It requires an operator-managed HMAC secret and input/ledger directories, an immutable local image ID, zero-dollar policy and trusted Docker daemon. External plan effects **are not wired into the P3-A DAG**. The host must authenticate operators and protect its approval secret; the CLI does not provide human identity. See [sandbox threat model](docs/P3-DOCKER-ADAPTER.md) and [exact CI evidence](docs/EXECUTION_STATE.md).

## P3-B2.1 — typed host-approved read-only broker

The provider-free action_broker provides validate_broker_plan, preview_plan, approve_plan and run_plan for a strict v0.5 DAG: pure computations and exactly one Docker file.sha256 read. The trusted host, never the model, chooses credentials, image and resource grants and issues a signed approval tied to the entire plan and policy. The v0.4 local SQLite executor remains separate; no general external writer, human login, paid cost ledger or atomic cross-process transaction is claimed. See docs/P3-B2-READONLY-BROKER.md and docs/EXECUTION_STATE.md.

## P3-B2.2 — operator-signed approvals (opt-in)

Install optional Ed25519 support: `python -m pip install '.[operator-auth]'`. The new `protocolia.operator_auth` gateway authenticates possession of an operator's registered Ed25519 key and checks exact resource permissions against a host-owned registry. The operator's **offline** `python -m protocolia.operator_signer` CLI creates a local 0600 key and signs a reviewed plan/resource intent; the executor holds only the public registry and a private 32-byte host HMAC key. Signatures are domain separated, short-lived, nonce-unique and invalidated on key revocation/registry change. [Operator authentication threat model](docs/P3-B2-OPERATOR-AUTH.md) and [exact independent CI](docs/EXECUTION_STATE.md). This is **not** an OIDC/MFA human login service, unrestricted agent, paid tool or writable external executor. The underlying direct HMAC approval APIs are trusted-host internal only and must not be exposed to models.

## P3-B3/B4: local operator approval service and cost reservation

Linux-only, trusted-host entry point: `python -m protocolia.operator_service --config /ABSOLUTE/private-host-config.json`. It binds a 0600 Unix socket in a dedicated 0700 host workspace, checks Linux SO_PEERCRED, uses an operator-held Ed25519 signature, and permits only one already-scoped Docker file hash operation. The model cannot choose host keys, policy or image. The service must run under a separate trusted OS UID, not the model process. See [host service](docs/P3-HOST-AND-COST.md).

CostLedger offers SQLite-backed integer micro-USD reservation and signed usage-settlement **primitives**: trusted quote, immutable budget ceiling, durable `started` marker and no refund after an ambiguous started call. No paid provider is integrated and no production identity/MFA or general writable tool has been demonstrated; P3 remains IN PROGRESS. [Execution evidence](docs/EXECUTION_STATE.md).

## P4 — Compare Codex/Claude Code subscriptions, no API keys

A provider-free empirical study harness is available as `python -m protocolia.p4_benchmark`. It freezes balanced direct-agent / conventional generator / ProtocolIA trials against independently pinned Java/Spring task specs. Choose a separately preregistered Codex or Claude Code pilot; run the agent **locally on your own already-authenticated subscription CLI**, not in CI or using OpenAI/Anthropic API keys. Import CLI-reported token counters (null if unavailable), elapsed time, trial repairs and independent HTTP verdicts; completed records preserve hashes, not raw conversations. A frozen study is not a benchmark outcome: **no real agent trials or subscription savings have been measured**. Full commands and limitations: [P4 CLI runbook](docs/P4-SUBSCRIPTION-CLI.md).

## P4 local subscribed-agent trial execution

The P4 study now has a local, explicit-opt-in runner (`python -m protocolia.p4_local_runner prepare` / `run --execute`) and independent verifier importer (`python -m protocolia.p4_trial_finalize`). It checks exact Git-pinned tasks and prompt hashes, requires a model name, saves raw CLI traces privately, runs the independently pinned black-box verifier, and records failed as well as successful attempts without fabricating subscription USD. Real agent quota is consumed ONLY on a user's own installed/logged-in Codex or Claude CLI, never in GitHub Actions. See [local runner guide](docs/P4-LOCAL-RUNNER.md). **All CI used fake CLIs; no genuine agent runs or economic savings have been observed.**
