# Verified workshop development guide

This guide describes the bounded developer workflow integrated through commit
03eb057196eeeb3f7c2790d7cd094715ec374ea9. It is a development baseline.
Daily workshop acceptance, comprehensive accessibility review and production
operation remain pending. The immutable v1.0.0 tag retains its historical scope.

## Generate and test

Use Node 24, npm and Docker Compose. Spring additionally requires Java 21 and
Maven. Install the repository dependencies from its lockfile.

Run from a ProtocolIA checkout. Choose output directories that do not exist or
are empty and are outside the source project.

```sh
npm ci
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/workshop-nest --passport
npm run app:test -- /tmp/workshop-nest
npm run app:build -- examples/vnext/workshop-itemized-guard --target modular-spring --out /tmp/workshop-spring --passport
npm run app:test -- /tmp/workshop-spring
```

app:test creates its own disposable database and test credentials. It removes
that test stack when finished. The dedicated workshop CI adds mobile browser,
keyboard, accessibility, exact-money and evolution acceptance.

For interactive local use, configure a private .env from the generated
.env.example with fresh credentials and the explicit demo-auth opt-in, then
run app:run against the generated directory. Keep that local database separate
from automated acceptance. The generated compose.yaml defines its port.

## Continue with an agent

Open the generated root AGENTS.md and PROJECT_HANDOFF.md. Run the verification
commands printed in the handoff, including bundled requirements and decisions
when present. Read passport/PROJECT_PASSPORT.md for supported behavior.

Edit reviewed TypeSpec in a separate source workspace. The bundled
protocolia-contract-source contains the exact build inputs. IR, OpenAPI,
backend, UI and Passport are derived. Generated managed files are sealed.
Application extensions belong in extensions/ and local credentials in .env.

A model may propose a contract change. Business decisions and privileges need
the corresponding human authorization. Requirements declarations do not confer it.

## Evolve a populated local application

The example paths below must be replaced with actual paths and the existing
Compose project name. Keep the original application running for checkpoint
identity verification. Prevent concurrent business writes during the maintenance
procedure. Keep archives and reports outside both source and generated output.

```sh
npm run app:plan -- /path/reviewed-contract /path/generated-app
npm run app:db:checkpoint -- /path/generated-app --project existing-project --env-file /private/app.env --out /private/before.dump
npm run app:db:preflight -- /path/reviewed-contract /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json
```

Inspect the plan and require compatible=true. Preflight rehearses the exact
proposed SQL against a restored archive on isolated PostgreSQL. A passed report
binds the source, proposed contract, SQL and archive. Stop the app service using
the same Compose project and environment, retaining its database and volume.
Then run the guarded file evolution.

```sh
npm run app:evolve:verified -- /path/reviewed-contract /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json
```

This command replaces generated artifacts. The database migration runs at the
next application start. Rebuild and start the app service on the same Compose
project and volume, then verify existing data, permissions and new behavior.
Retain the original archive. Restoring data requires an explicit reviewed
recovery procedure. app:test exercises a separate database and cannot prove
preservation of the user's existing volume.

## Older outputs with incomplete seals

The workshop previously emitted operational SQL files that were absent from the
ownership inventory. Builds from the current baseline include them in the seal.
An older output may therefore fail verification with those filenames listed.

Preserve the original output and database. Rebuild its authoritative source into
a new empty directory with the current compiler, compare the regenerated
artifacts and review the migration/recovery path before any data cutover.
Rewriting the old seal would accept previously unchecked files and is not an
integrity verification. Automatic upgrade of these legacy seals remains pending.

## Evidence and remaining scope

- Dual-target workshop handoff and mobile acceptance passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46464998053.
- Keyboard and focus acceptance passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46470393001.
- Automated contrast and table keyboard checks passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46529121745.
- Accessible row groups passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46531626276.
- Checkpoint, isolated preflight, nullable customer-field evolution, business-row
  and audit preservation, reader denial and restart persistence passed on both
  targets in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46570128240.

The additive evolution proof covers the exercised optional field. Other changes
must pass their own compatibility and preservation checks. Accessibility tools
still report cases involving gradients, clipping and modal focus guards for
review. Screen-reader testing and owner acceptance for daily work remain open.
See PRODUCT_COMPLETION.md for the tracked completion criteria.
