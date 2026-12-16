# Product completion

The reference application is examples/vnext/workshop-itemized-guard.
Its bounded scope is immutable itemized workshop charges with exact payment
guards. This choice reuses an existing contract and acceptance suite.
Owner acceptance for daily workshop use remains pending.

The owner's journey through the product, stage by stage, with the automated
check for each and the stages that need a person, is in PRODUCT_JOURNEY.md.
Capabilities left for a later stage are in BACKLOG.md.

## Acceptance criteria

| Area | Completion evidence | Current status |
| --- | --- | --- |
| Generate and verify | Both targets build from TypeSpec, pass HTTP and PostgreSQL acceptance | PASS on both targets with Passport, CI 46464998053 |
| Agent handoff | Root AGENTS.md, authoritative sources, runnable verification commands, drift rejection | PASS local and CI 46464998077 |
| Safe evolution | Checkpoint, preflight, verified evolution and isolated recovery preserve rows and audit | PASS for bounded nullable customer-field evolution on both workshop targets, CI 46570128240; new related entity, CI 49557490066; new optional choice and decimal fields, CI 49563120160; operations moved to a new capability, CI 49569175435; text maximum length widened and narrowed, CI 49575478074; integer bounds added and widened, CI 49580598231; a field made optional and then required again, CI 49592283467; decimal bounds narrowed and widened, CI 49601638576. Each on both targets with evolved-schema equal to a fresh build; narrowing that stored rows break, or a required field that a stored row lacks, is refused on the checkpoint |
| Useful application | Owner validates daily tasks against a bounded requirement list | Requirement list available in examples/vnext/workshop-context/requirements.json, all entries pending owner confirmation; owner use and acceptance pending |
| UI | Mobile flows pass, keyboard and accessibility review covers supported interactions | Mobile, keyboard, contrast, accessible row groups and stable validation labels verified through PR #193, CI 46641447968; manual screen-reader review pending |
| Release | Pinned toolchain, scope, reproducible install and complete evidence | Consolidated release of 2026-12-16 at commit 0a8045e: clean install and identical generated sources on both targets, scope, evidence and limits in docs/releases/consolidated-2026-12-16.md; a new tag is the owner's decision |

## Reproduce the reference application

From a ProtocolIA checkout with Node 24, npm and Docker, plus Java 21 and
Maven for modular-spring, run these commands with a new output directory.

```sh
npm run app:doctor -- --target nestjs
npm ci
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/workshop-nest --passport
npm run app:test -- /tmp/workshop-nest
```

Use --target modular-spring and a separate output directory for Spring.
Read the generated AGENTS.md and PROJECT_HANDOFF.md before editing.
The Integration job workshop-lines-generated-itemized-acceptance verifies both
targets, portable sources and documentation, PostgreSQL behavior, mobile UI and
evolution.

Requirements and decision declarations can be passed with --passport-requirements
and --passport-decisions. Unsupported requirements remain explicit open decisions.
Local hashes prove consistency of bundled files. They do not establish business approval.

## Remaining decisions

Daily workshop acceptance must establish which existing operations are sufficient
and which additional workflows are necessary. External refunds, general repricing, provider settlement, invoices and operational
backups require their own explicit scope and evidence. The existing bounded exact
adjustment flow is covered by the workshop suite.
A consolidated release can describe only the supported and verified scope.

The immutable v1.0.0 tag and historical evidence remain the baseline for their
original claims. Current acceptance should link the exact tested commit and run.

## Verified handoff increment

Commit 8adb00380578caa5bc265980ca541d6b868b8d31 passed all nine PR
workflows. Workshop generation with Passport, HTTP/PostgreSQL behavior and mobile
acceptance passed on both targets in
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46464998053.
Source-handoff evolution and isolated recovery also passed their existing
fixtures in runs 46464998083 and 46464998110. Those fixtures do not substitute
for workshop-specific evolution acceptance.

Local verification passed 20 Passport tests and 8 regeneration tests.
The documented verification command was executed with bundled requirements
and decisions. Existing root guidance is preserved by refusing replacement,
and subsequent manual modification is rejected by the ownership seal.

## Workshop evolution

Commit 81a9e626b6256adff24a6be724eb0c1b02f0b612 passed checkpoint,
isolated preflight and evolve:verified against the populated workshop application
on NestJS and modular Spring in
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46570128240.
The exercise adds a synthetic nullable customer field, compares existing business
rows, adjustment journal and audit, checks reader denial, and verifies persistence
after restart. This evidence covers that bounded additive change.

Later steps on the same populated application (PR #400 and #401) add a related
entity with its operations, then an optional choice field and an optional exact
decimal field on an existing table. The SQL for both comes from the generator,
and each step compares the evolved database schema with a fresh build of the new
contract. Both targets passed in
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49557490066 and
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49563120160.
Later steps (PR #403, #404 and #405) move the vehicle writes to a new
capability, change the model name's maximum length and change the mileage bounds.
No step rewrites a stored value. A narrower limit that a stored row breaks fails
the isolated rehearsal on the checkpoint, and nothing is applied. Both targets
passed in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49569175435,
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49575478074 and
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49580598231.
PR #407 makes the model name optional, then required again. A vehicle stored
without a model makes the rehearsal for the required step fail, and no value is
filled in for it. After that vehicle is removed through the API, the step is
applied. Both targets passed in
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49592283467.
That run also covers PR #408, which lets a generated NestJS app start with ten or
more migrations; before it, the tenth migration stopped the app at startup.
PR #411 changes the maximum of the vehicle estimate, an exact decimal. A maximum
below a stored estimate fails the rehearsal, a lower one that every row meets is
applied, and the original is then restored. Decimals that money rules or other
fields use keep their bounds. OpenAPI does not show decimal bounds, so the plan
states what clients will see. Both targets passed in
https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49601638576.
These runs do not cover the following:
- changes that replace stored values, beyond a declared rewrite of a removed
  choice value;
- computed rule changes that need another column type or a value that something
  else reads, and changes to the target entity of an existing reference.

The exercise exposed generated operational SQL files omitted from the ownership
seal. New builds seal those files and reject subsequent edits. Existing outputs
whose seal omitted them require a separately reviewed rebuild or migration path.
Their old seals must not be silently rewritten to accept unchecked files.

## Evolution audit (2026-12-15)

This table maps each part of verified evolution to its current evidence.
"Verified on both targets" means NestJS and modular Spring passed in CI.
Rows marked pending have no verified support yet.

| Part | Evidence | Status |
| --- | --- | --- |
| New entities | Related entity with operations, CI 49557490066 | Verified on both targets |
| New attributes | Nullable, choice and decimal fields, CI 46570128240 and 49563120160 | Verified on both targets |
| Compatible changes | Capability move, wider length, added or wider integer bounds, optional field, declared field rename (CI 49629324006), required field with a declared backfill (CI 49636442607), added choice value (CI 49676726069), new computed field (CI 49683763701) | Verified on both targets |
| Incompatible changes | Narrowing that stored rows break and a required field that a row lacks are refused on the checkpoint, CI 49575478074, 49580598231, 49592283467 and 49601638576; other kinds are refused by the planner | Verified refusal on both targets |
| Relations | A new related entity, CI 49557490066; a new required reference on an existing entity with a declared backfill target, CI 49665237910; a reference added to or removed from an existing field, CI 49701950702 | Verified on both targets; changing a reference's target entity is refused |
| Permissions | Writes moved to a new capability, CI 49569175435 | Verified on both targets |
| Invariants | Text length, integer and decimal bounds, and required fields; CI 49601638576 for decimals | Verified on both targets; a new computed field read from stored fields and a new rule for an existing computed field, recomputed for every stored row, are verified (CI 49721846335); so is the maximum of a money rule's amount, with the generated provider receipt functions replaced (CI 49721846335); money totals, balances and minimums keep their bounds |
| Data migration | A declared backfill fills a new required field on every stored row, CI 49636442607; a declared rewrite moves stored rows off a removed choice value, CI 49676726069; other steps that replace stored values are refused. The staged runtime rehearsal (db:stage) runs on the rename, backfill, rewrite, computed rule and money maximum steps (CI 49721846335) and checks the rows against the moves the approved migration declares | Verified on both targets; other value rewrites are refused |
| Information preservation | Row, journal and audit digests are compared after every step | Verified on both targets |
| Human extensions | Owned extensions and ownership seals survive app:evolve, acceptance rows E9-03 and H12-04; on the workshop, owned files under extensions/ stay byte-identical through every evolution step, and evolution refuses an edited generated file or a stray file outside extensions/, CI 49721846335 | Verified on both targets |
| Contract compatibility | The planner checks OpenAPI changes and states the client impact of each step | Verified by unit tests and every workshop step |
| Migration planning and checkpoints | app:plan, db:checkpoint and an isolated rehearsal before every step | Verified on both targets |
| Rollback and recovery | A failed rehearsal applies nothing. Checkpoint restore, crash recovery and source upgrade with isolation passed on the taller fixture in research run 49595617208 at commit 51cd6ca | Verified on the taller fixture; on the populated workshop the old image recovered from an injected outage on a restored copy, live database unchanged, both targets, CI 49610633431 |
| Production rollback | There is no production cutover or rollback command; acceptance row E9-09 | Not run, outside the supported profile |
| Unsafe change rejection | Refusals for mixed steps, identity, unique and reference fields, and data the change would break | Verified on both targets |

In research run 49595617208 one Spring job first failed because Maven Central
returned HTTP 429 while downloading a plugin. The job passed when run again.
The run also repeated the original Qwen artifact restore and the portable
package scoring, both passing. They are earlier research fixtures, not workshop
acceptance.

A field rename is supported only when the contract declares it with a
`// @protocolia-evolution rename Entity.from to to` comment line. It must be its own step, keep the field's type and
constraints, and not touch identity, unique or reference fields or fields that
rules and operations name. The column is renamed in place and stored values are
kept. Without the declaration, a rename is planned as a removal and an addition,
which the planner refuses.

A required field can be added to an entity with stored rows only when the
contract declares, with a `// @protocolia-evolution backfill Entity.field with
<value>` comment line, the value that every stored row gets. The value must
meet the field's constraints, and no other stored value changes.
A new required reference is added the same way: the declared value names a row
that already exists in another entity of the old contract, the reference
restricts deletion, and the foreign key is added after every row is filled.
A choice field may gain values. It may lose a value when no stored row holds it,
or when a `// @protocolia-evolution rewrite Entity.field "old" to "new"` line
names the remaining value those rows get; the rehearsal proves that only those
rows changed.

## Latest bounded workshop verification (2026-12-01)

PR #193 tested code `be478658fcba2153690b0bb1841b40ab112a2966` passed
both targets in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46641447968.
The run includes generation, portable Passport verification, HTTP/PostgreSQL,
mobile/keyboard/automated accessibility, exact-money and additive evolution.
Both browser jobs explicitly passed stable accessible field naming, invalid-field
focus, linked error text and error removal after correction. This extends the
previous evidence; it does not replace manual screen-reader or owner acceptance.

PR #192 added read-only toolchain diagnosis and removed a test's concurrent
rebuild of the shared emitter. Local `check:vnext` passed 402 tests plus example
compilation; CI evidence is recorded in that PR. This is prior observed evidence,
not a claim that the suite was rerun for documentation-only updates.

The source archive is a developer candidate, not an installer or a tagged release.
GitHub Actions access and artifact retention apply; repository checkout remains
the normal development route. See WORKSHOP_GUIDE.md for access and verification.
