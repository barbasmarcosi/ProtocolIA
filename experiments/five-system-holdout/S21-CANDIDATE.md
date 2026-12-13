# S21 implementation candidate — superseded

The candidate below was later executed and generalized; see [S21.md](S21.md) for the verified profile and its evidence. This note is kept as written.

## Original note (not verified at the time)

The existing S20 diagnostic candidates and their runner remain frozen at commit 5e8c777026f5961243e02480513a2855bfa96413. To run that preflight use a separate checkout of that commit. The positive S21 candidates are examples/vnext/protected-collection-schedule-events and examples/vnext/protected-collection-order-lines.

The new optional readCollection arguments orderField and direction activate only the protected keyed profile. The IR contains a child GET grant derived from actual child GET/list operations, not supplied as an arbitrary string. The adapters reject mismatch, hidden fields, unbounded or ambiguous FK, unsupported scope, and unsupported composition before output. The SQL binds the root identity, aggregates all matching children in one statement, orders by the declared field and breaks ties by child identity. Both runtimes check the root and child grants before executing SQL. Existing public collection syntax is unchanged.

Scope is deliberately limited to ordinary CRUD, one required reverse FK, a declared maxCardinality of 1..50, required nonnullable string/int32 projected fields and separate root/child grants. The 50-row bound is a synthetic control, not a WolfScheduler or TPC-C requirement. queryPage combined with bounded protected collections, owner/tenant policies, unbounded collections, UI, aggregates and external transport formats are still open. The prior flat root-list operation remains independently protected. No new CI workflows.

## Reproduce

```sh
npm ci
npm run build:vnext
node --test tests/vnext/protected-collection.test.mjs tests/vnext/protected-collection-source.test.mjs tests/vnext/read-collection.test.mjs
work=$(mktemp -d)
for target in nestjs modular-spring; do
  for domain in schedule-events order-lines; do
    out="$work/$target-$domain"
    npm run app:build -- "examples/vnext/protected-collection-$domain" --target "$target" --out "$out" --passport
    node scripts/vnext/probe-protected-collection-http.mjs "$out" "$target"
  done
done
```

The probe uses generated apps only, a random isolated Compose project and database, fresh demo credentials, and cleans up volumes. It checks exact JSON, empty collection, cross-parent exclusion, missing root, both partial grants, absent session, stable order, DB bound, sampled concurrent reads, and restart. The SQL statement itself supplies snapshot consistency; sampled races do not prove all possible interleavings.

## Observed limited verification

On commit 26b264e921189771cb23c08f8e89155f71a9d38d, the connector-fetched protected collection, read-response and cardinality code was executed in an isolated JavaScript V8 environment (static imports linked in memory, no Node filesystem, no database). The three new focused tests and two existing public-collection tests passed, including 17 IR mutations and four OpenAPI mutations. The Passport assertion was omitted from that run; full Node tests are not claimed. On f815ee19a9a5d7d87c19b356dfad4a6ae0b45cbb, the two new portable dependency entries passed their exact import/edge allowlist checks; no complete Passport bundle was executed.

This environment has Node 22, cannot resolve github.com for Git checkout, and lacks the installed TypeSpec dependencies and Docker/PostgreSQL. No compile, full test suite or real runtime evidence is claimed here. Preserve baseline results, complete the actual runs, and record exact SHAs and remaining failures before merging. S21 and both original systems remain open.
