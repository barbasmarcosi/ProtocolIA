# Composable semantic core — development baseline

> [Roadmap de generalización · S21–S32](../../docs/vnext/GENERALIZACION.md) · **Punto de continuación vigente: 14 de diciembre de 2026.** CoffeeMaker y WolfScheduler integrados con aceptación automatizada individual; RealWorld en desarrollo. Consultar ahí el estado de ramas, evidencias y próximos pasos. El texto siguiente conserva la línea de base histórica del núcleo semántico.

## Objective and constraints

Evolve reviewed TypeSpec contracts into a composable, bounded semantic
compiler for transactional information systems. Domain decisions belong in
contracts, not generated patches or special cases named after benchmarks.
Keep current IR wire format, Passport ownership, exact arithmetic, PostgreSQL
integrity, authorization and existing NestJS/Spring acceptance intact.
Do not promise arbitrary computation or full-system acceptance.

Baseline main: 3a116d0880e76f5e4969db37ccaf6a4e03be2cc2 (frozen generator
1b88e4e7ecebefb30b129298da37ceac3316301c, PR #243). PR #244 is a separate
bounded catalog-reference expansion; its initial Spring job lacked Java 21.
Neither a green research workflow nor an oracle's own tests establish full
system acceptance. Original evidence stays immutable.

## Initial source inventory

The compiler whitelist and IrOperation.behavior.kind union currently have
28 operation kinds. The test tests/vnext/semantic-surface.test.mjs reads both
using the TypeScript AST and verifies a reviewed primary classification:
6 resource, 3 projection, 4 lifecycle, 4 operational, 3 composition-engine
and 8 bounded-profile kinds. These are names, not coverage or independence
claims. Decorator metadata on create and transition also changes semantics
(e.g. reserve, moveBatch, createDetails, reverseExact), so the next inventory
must examine combinations and exclusions, not merely count operation names.

Source boundaries:
- packages/contracts/lib/main.tsp: declarations and contract frontend.
- packages/compiler/src/index.ts: parsing, bindings, semantic rejection,
  and IR emission. It imports IR types from the historical JHipster adapter.
- packages/adapters/jhipster/src/index.ts: IR interface ownership and legacy
  JDL projection. Separate these responsibilities without changing wire bytes.
- packages/adapters/atomic-command.mjs: existing bounded expression/guard/
  effect/append planner, typed binding, SQL/runtime generation. Reuse it before
  inventing a second command language. Current resource binding rejects two
  aliases for the same physical table and requires a scope/key/parameter;
  profiles and authorization have further restrictions. These are real
  barriers to investigate, not authorization to remove guards.
- packages/adapters/create-details.mjs: independent adapter-level guard.
  Keep this defense even if validation rules are factored or normalized.

## Evidence-directed backlog

| Candidate | Observed evidence | Next discriminating test |
|---|---|---|
| Composition of ordinary references | CoffeeMaker secondary FK differential in R0 | Complete #244 both targets, including invalid later row rollback, duplicate and authorization |
| Predicates over a set | WolfScheduler normalized interval still accepts overlap | Freeze interval-overlap semantics, same-day versus disjoint day, equal endpoints, concurrent inserts; compare a generic set-predicate strategy against native constraints |
| Relational access policies | iTrust2 owner + transition refused; RealWorld public-read/protected-write refused | Separate operation grants, row predicates and field visibility; negative actor matrix and no cross-tenant disclosure |
| Bounded commands over collections | CoffeeMaker purchase/inventory and TPC-C transactions unbound | Complete contractual semantics first, then test existing atomic-command and priced-document bindings; isolate missing collection selection, same-table aliases or effects |
| Projections | TPC-C stock level/latest order not yet generated | Translate precise key selection, distinct counts, ordering and snapshot semantics; evaluate existing query/projection primitives |
| Format and delivery | iTrust2 patterns, Wolf import/export, RealWorld wire and UI gaps | Distinguish parsing, transport, semantic validation and UI; test exact source behavior before a general extension |

These are hypotheses for R1, not a ranking proven by measured coverage.
Separate translation incomplete, compiler unsupported, adapter unsupported,
infrastructure blocked, and acceptance failed. No count of unbound signatures
proves expressivity impossible.

## Sequenced implementation gates

1. Close the existing bounded composition candidate and record real CI
   evidence. Fix infrastructure separately from semantics.
2. Build a source-derived combination inventory and classify each guard,
   including which target enforces it and what test demonstrates it. Extract
   semantic IR ownership into a neutral module only with an unchanged IR/
   OpenAPI/generated-artifact differential and existing conformance.
3. Pick one missing reusable primitive or composition from independent
   requirement traces; freeze positives, negatives and unchanged old outputs.
   Prefer extending existing bounded semantic planners to a parallel DSL.
4. Verify compiler rejection and direct-IR adapter rejection, then build
   both generated targets and test real PostgreSQL with concurrent requests,
   rollback, authorization, restart and browser behavior where relevant.
   Add a semantically different contract using the same primitive unchanged.
5. Regenerate all five R0 contracts after completing their translations;
   preserve original source and independent acceptance. Replay the credit
   baseline to detect regressions. Separate API, UI, persistence, security
   and nonfunctional gates. Record untested clauses as open.
6. Freeze a candidate and choose an unseen sixth system without inspecting
   its requirements beforehand. Measure supported mandatory clauses and
   engine modifications per new system. Keep source, interpretation decisions,
   target and oracle identity, exact test denominator and manual effort.

No new CI workflow family. Inventory runs under the existing check:vnext
test glob. A green inventory only indicates static declaration alignment;
it does not approve any generated operation or application.
