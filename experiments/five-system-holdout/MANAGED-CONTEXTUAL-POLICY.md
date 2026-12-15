# Managed contextual policy — consolidation of the contextual families

Phase D of the roadmap. Phases A–C left six contextual families (read, transition, create, list, edit, reassign) composed as a chain of binders, and every consumer (both generators, the compiler and the Passport verifier) walked that chain by hand to find each layer and the contract it was bound against. Phase D replaces those walks with one declarative table and one entry point, and publishes a declarative model of the resulting authority.

## What changed
- **`packages/adapters/managed-contextual-policy.mjs`** declares `MANAGED_CONTEXTUAL_FAMILIES`: per family its behavior kind, IR descriptor key, effect, wire contract (statuses, success status, whether it returns a body), maximum count, where its bound layer lives and its SQL and schema-assertion functions. The order is the composition order, innermost first.
- **One generic exclusivity rule** for every family: an operation carries at most one contextual descriptor, it matches the family of its behavior and names the operation, and the operation is `POST` on a parameterless path with exactly the family's status set. Each family module keeps its own reviewed semantic checks.
- **`bindManagedContextualPolicy(ir)`** returns every contextual operation once, in family order, with the plan and the contract it was bound against. A layer's contract holds its own family and the families inside it, never an outer one (unit-tested).
- **`managedContextualPolicySql(ir, openapi)`** asserts each operation's OpenAPI shape and emits its SQL; the first edit and first reassignment create the shared audit tables.
- **Consumers:** the NestJS and modular Spring generators, the compiler's OpenAPI assertions and the Passport verifier now go through the policy. The compiler builds each family's responses from the table (`managedContextualWireResponses`) instead of six hand-written blocks.
- **Declarative model:** `managedContextualPolicyModel(ir)` (`managed-contextual-policy/v1`) states, for each operation, the gate, read gate, relational scope, roles that can satisfy it, state precondition, concurrency rule, effect and answers. It holds no SQL. The Passport publishes it as `docs/security/contextual-policy.json` and a readable table `docs/security/contextual-policy.md`, only for contracts that declare contextual operations.

## Evidence (2026-12-15)
- **Generated code unchanged:** all six contextual candidates generated on both targets before and after the switch are byte-identical (local `diff -r`, 12 applications). The compiler's IR, OpenAPI and JHipster outputs for the six candidates are byte-identical too.
- **Tests:** `npm run check:vnext` 683/683 including `tests/vnext/managed-contextual-policy.test.mjs`; Passport bundle and project Passport tests pass; focused CI selection tests pass.
- **Build:** `npm run app:build -- examples/vnext/managed-contextual-reassign-candidate --target {nestjs,modular-spring} --passport` succeeds; Passport verify `PASS_PORTABLE_INTEGRITY_ONLY` with 11 files (9 before, plus the two policy documents). Contracts without contextual operations keep 9 files.
- **Native (local, both targets):** the reassignment candidate, which binds all six families, built from this branch with `--passport` and probed on disposable PostgreSQL 16: EXIT 0 on NestJS and modular Spring with the identity, administration, read, transition, create, list, edit and reassign markers. It is also the CI witness for this focus.

## Limits
- The family modules still compose by layering internally; the policy table is the single place that names the layers and the only API consumers use, but the per-family validation is still per module.
- The model describes what the generated SQL enforces; it is not observed production behavior or an authorization proof.
- The generated React UI does not expose contextual operations yet (Phase J).
