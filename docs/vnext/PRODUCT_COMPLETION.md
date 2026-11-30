# Product completion

The reference application is examples/vnext/workshop-itemized-guard.
Its bounded scope is immutable itemized workshop charges with exact payment
guards. This choice reuses an existing contract and acceptance suite.
Owner acceptance for daily workshop use remains pending.

## Acceptance criteria

| Area | Completion evidence | Current status |
| --- | --- | --- |
| Generate and verify | Both targets build from TypeSpec, pass HTTP and PostgreSQL acceptance | Existing CI coverage, repeat with Passport in this increment |
| Agent handoff | Root AGENTS.md, authoritative sources, runnable verification commands, drift rejection | Implemented, local tests pass, CI pending |
| Safe evolution | Checkpoint, preflight, verified evolution and isolated recovery preserve rows and audit | Versioned-document profile verified in PR 183, workshop-specific evolution pending |
| Useful application | Owner validates daily tasks against a bounded requirement list | Pending owner use and acceptance |
| UI | Mobile flows pass, keyboard and accessibility review covers supported interactions | Existing mobile acceptance, accessibility review pending |
| Release | Pinned toolchain, scope, reproducible install and complete evidence | Pending consolidated release after remaining criteria |

## Reproduce the reference application

From a ProtocolIA checkout with Node 24, npm and Docker, plus Java 21 and
Maven for modular-spring, run these commands with a new output directory.

```sh
npm ci
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/workshop-nest --passport
npm run app:test -- /tmp/workshop-nest
```

Use --target modular-spring and a separate output directory for Spring.
Read the generated AGENTS.md and PROJECT_HANDOFF.md before editing.
The workflow v12h-s2b-immutable-exact-lines verifies both targets, portable
sources and documentation, PostgreSQL behavior and mobile UI.

Requirements and decision declarations can be passed with --passport-requirements
and --passport-decisions. Unsupported requirements remain explicit open decisions.
Local hashes prove consistency of bundled files. They do not establish business approval.

## Remaining decisions

Daily workshop acceptance must establish which existing operations are sufficient
and which additional workflows are necessary. Refunds, repricing, external
settlement, invoices and backups require their own explicit scope and evidence.
A consolidated release can describe only the supported and verified scope.

The immutable v1.0.0 tag and historical evidence remain the baseline for their
original claims. Current acceptance should link the exact tested commit and run.
