# S21 implementation candidate — not verified

The existing S20 diagnostic candidates and their runner remain frozen at commit 5e8c777026f5961243e02480513a2855bfa96413. To run that preflight use a separate checkout of that commit. The positive S21 candidates are examples/vnext/protected-collection-schedule-events and examples/vnext/protected-collection-order-lines.

The new optional readCollection arguments orderField and direction activate only the protected keyed profile. The IR contains a child GET grant derived from actual child GET/list operations, not supplied as an arbitrary string. The adapters reject mismatch, hidden fields, unbounded or ambiguous FK, unsupported scope, and unsupported composition before output. The SQL binds the root identity, aggregates all matching children in one statement, orders by the declared field and breaks ties by child identity. Both runtimes check the root and child grants before executing SQL. Existing public collection syntax is unchanged.

Scope is deliberately limited to ordinary CRUD, one required reverse FK, a declared maxCardinality of 1..50, required nonnullable string/int32 projected fields and separate root/child grants. The 50-row bound is a synthetic control, not a WolfScheduler or TPC-C requirement. queryPage combined with bounded protected collections, owner/tenant policies, unbounded collections, UI, aggregates and external transport formats are still open. The prior flat root-list operation remains independently protected. No new CI workflows.

## Reproduce

```sh
npm ci
npm run build:vnext
node --test tests/vnext/protected-collection.test.mjs tests/vnext/read-collection.test.mjs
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

No compile, full test suite or real runtime evidence is claimed here. Preserve baseline results, complete the actual runs, and record exact SHAs and remaining failures before merging. S21 and both original systems remain open.
