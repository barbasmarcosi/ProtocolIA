# Neutral semantic IR — increment 1

The IR interfaces are now owned by the existing domain/contracts workspace
(packages/contracts/src/ir.ts), with no runtime TypeSpec or adapter imports
in the IR module. The historical JHipster adapter re-exports the same types
for compatibility; the compiler imports the semantic types from the domain
package and still uses JHipster only to project its legacy artifacts. This is
a type ownership change, not a new semantic representation or feature.

Baseline: de527bc842d37d77da1873c0e555613d959ea8f3 (includes #244). All four interface declarations were
copied verbatim. No JSON wire version, behavioral compiler implementation,
contract, SQL generator, authorization or acceptance assertion changed.
The existing workspace receives one explicit local dependency from JHipster
to domain, reflected in the lockfile; no third-party dependency change.

Verification: existing quality and integration workflows, source inventory
and ownership assertions, and opt-in semantic-ir-differential (existing
research workflow). The differential compares exact compiler artifacts on
gauge, dynamic-order-versioned, coffee-holdout-partial and credit-atomic-boundary;
then compares generated server src trees on both targets for CoffeeMaker.
It does not compare Passport seals, which can legitimately bind different
generator source identities, nor prove byte equality of every possible app.
Do not claim passing results until CI finishes. The next step is extracting
an explicit composition/guard inventory and evaluating a reusable predicate
or command primitive; do not relax safety guards to simplify the architecture.

Initial candidate failed TypeScript build (quality 48692047080, research
48692056540): importing the domain root from JHipster pulled TypeSpec's
language-server declarations into a previously independent typecheck.
Use an explicit dependency-free @protocolia/domain/ir subpath instead of
weakening strict typechecking or introducing new dependencies. CI pending.
