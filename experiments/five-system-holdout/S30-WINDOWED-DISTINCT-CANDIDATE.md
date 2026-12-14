# S30 candidate — windowed distinct aggregate (TPC-C 2.8)

Branch off main 6574d94d78c1829eed6a6609b5745365f86cc446. RealWorld #356 acceptance runs independently. This is a planner implementation, not a complete compiler binding or a generated application.

TPC-C Stock-Level requires distinct item identities in order-number range [nextOrder-20, nextOrder), for one district, compared with the stock of that district's warehouse (not the supplying warehouse). The threshold is strict less-than. Existing protected collection aggregates cover one reverse edge but not a second detail edge, an anchored numerical range, and a unique lookup scoped by root and item. The original source lock, contract attempt and independent Python oracle remain unchanged.

The candidate `packages/adapters/windowed-distinct-aggregate.mjs` builds one parameterized PostgreSQL statement for both adapters. It checks required restrictive references, composite uniqueness of root/sequence/lookup, int32 fields, bounded window, safe names and explicit criteria; derives the authorization grants from actual read operations and reuses protected-collection neutral scope. It deduplicates before joining stock, uses a bigint range calculation, and makes a missing stock row visible rather than silently undercounting. No caller-supplied SQL, TPC-C names or route appear in the planner.

Next: declare the generic operation in TypeSpec/IR; bind and validate request/response shapes against OpenAPI; wire both runtimes (including 404 for no root, 409 for missing lookup, required reads, input bounds, no success on null); add Passport/manifest classification and indexes; compose with Order-Status and original Stock-Level route. Reuse the existing Python oracle, with cases for repeated items, both boundaries, gaps, other districts, remote supplying warehouses, threshold equality, missing stock, concurrent changes and a semantically different domain. Existing neutral-scope guard currently refuses atomic command profiles; do not remove that restriction without proving compositional authorization. No claim of TPC-C acceptance, database execution, or integration into main. No new workflow.

Focused command once dependencies are available: `node --test tests/vnext/windowed-distinct-aggregate.test.mjs`. Candidate not yet run against PostgreSQL.

## Candidate IR binding

Added `@windowedDistinctAggregate` and matching read-only POST behavior with a closed descriptor, checked criteria types, threshold bounds, response shape, and final whole-graph planning. `tpcc-stock-level` composes the existing Order-Status candidate with the original Stock-Level input/result and a local Stock entity; the extra errors represent fail-closed authority and inconsistent lookup data. Existing adapters intentionally reject the new operation kind until runtime and OpenAPI binding are implemented. No original translation modified. TypeSpec/compiler execution has not yet been verified; the focused contract test is committed for that purpose.

## Runtime candidate

Both generators now bind the protected window plan through the existing selected-read transport: exact body keys, typed parameters, real related read grants, parameterized SQL and cache-control. A distinct runtime discriminator refuses cross-profile drift; zero root rows yield 404, missing scoped lookup or unexpected cardinality yields 409, and a valid empty window yields zero. OpenAPI request/response shapes and threshold bounds are checked before generation, Passport revalidates the graph. The earlier refusal description is historical. Still pending: actual generated builds, real PostgreSQL probe, second domain, indexes/performance and integration into main. No runtime acceptance claimed.

## Composed HTTP witness prepared

The existing protocol-selection probe additionally recognizes `TpccStockLevel`; previous Order-Status checks remain intact. The new branch of the probe uses the original independent Python `low_stock_count` oracle and real generated CRUD/API routes. It covers distinct keys, inclusive/exclusive numeric boundaries, gaps, local vs supplying warehouse, threshold equality, other district, zero, invalid/missing input, grant denial, inconsistent lookup and recovery. It has not been executed on either target yet. Planner and runtime descriptor checks ran in an isolated JS environment (19 assertions, including wrong OpenAPI threshold rejection); no generated application or PostgreSQL execution is claimed. No new CI workflow.

## Preflight and CI integration

Passport's standalone verifier now includes the new planner and its reviewed local dependency; JHipster explicitly blocks this operation instead of silently claiming support. Existing protocol-selection acceptance uses the composed Stock-Level + Order-Status candidate (same Order-Status assertions) and the separate help desk selection witness. The exact new diff selects protected collections, selected reads, protocol selection and RealWorld HTTP regressions on the existing matrix. Unrelated changes or full requests keep the conservative fallback. No additional workflow or credit check. Full compilation and SQL acceptance pending.

## Evidencia real (PR #358)

Integration 49348535741 PASS en ambos destinos, merge de prueba `f53e52f`, `WINDOWED_DISTINCT_HTTP_PASS` y `PROTOCOL_SELECTION_PASS` para el candidato compuesto. Se ejecutaron las comprobaciones HTTP/PostgreSQL contra el oráculo Python, además del witness de tickets y RealWorld HTTP. Research 49348535509 PASS. Quality 49348535563: un fallo en inventario de operaciones; la nueva capacidad pertenece a `projection`, sin cambiar las aserciones del inventario. El nuevo commit solo modifica clasificación, alcance exacto de CI y documentación. Faltan fusión, rendimiento, segundo dominio de ventana y las tres transacciones restantes.
