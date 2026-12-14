# New-Order: bounded collection transaction composition

Source: pinned TPC-C 5.11, clauses 2.4.1–2.4.3 (pp. 28–32), especially 2.4.2.2–2.4.2.3. See sources.json. Base engine 2a185f1f3dc676668ed5dfda05831fc51433308c. Original tpcc-holdout contract remains unchanged.

## Gap inventory (static review, no frozen build attempted here)

- The existing ranked command supports a fixed graph of selected roles, one authored row and scalar effect parameters. New-Order requires 5–15 ordered input lines, per-line item and stock lookup, district counter allocation, two header rows plus dependent lines and a derived response.
- Stock quantity uses an exact threshold-dependent decrement. Reuse integer-expression's closed conditional and checked assignment instead of embedding a domain-specific SQL snippet.
- The source requires all valid items to be processed before a deliberately invalid last item triggers rollback. Prevalidating every item before starting writes is not equivalent to that scenario. Structural request validation is distinct from database existence checks.
- Existing candidate lacks district tax, customer discount, stock counters and district-specific distribution text, item/stock brand data, order local/count fields and NewOrder pending row. Source response contains more than the initial logical OrderResult. Preserve the historical candidate and report divergences; do not weaken it to match the engine.
- Same-stock repeated inputs, if admitted, require ordered cumulative effects, not independent updates computed from a shared initial quantity. Remote stock must be keyed by the supplying warehouse, not the home warehouse.

## Implemented bounded primitive

The ranked planner now optionally accepts an int32 subtraction effect with `whenBelow: {minimum, add}`. Let r be the current value minus the bound amount; select r if r >= minimum, otherwise r + add. Both branches reuse compileIntegerConditional and conservative exact BigInt ranges. The resulting expression remains subject to the destination invariant in the UPDATE predicate; zero updated rows still rejects the entire transaction. Unknown properties, non-int32 destinations, wrong scales and unsafe literals fail closed. Existing non-opt-in effects retain their SQL shape. This is a scalar building block; no collection or TypeSpec/native runtime acceptance is asserted.

Independent transfer examples: a cyclic inventory reserve and a replenished bounded token pool. These are design examples, not executed witnesses. Do not add benchmark names to the engine.

## Next implementation gates

1. Bind a closed, bounded ordered array of scalar request objects with the existing wire and authority mechanisms. Keep request structural validation separate from transactional existence checks.
2. Bind root and per-element selection with proven composite uniqueness and required grants. Establish lock order and retry semantics with repeated resource identities; do not skip prior valid item effects for the prescribed late rollback.
3. Allocate sequence from the locked root, insert server-owned parent and pending row, author each detail from resolved roles and current state. Derive count and locality; no supplied IDs, totals or timestamps.
4. Reuse integer adjustment for stock quantity, add YTD/order/remote counters, exact line amount and tax/discount arithmetic; distinguish rounding and source constraints.
5. Run both generated HTTP targets with an independent oracle: 5/15 lines, branch boundary, remote stock, mixed/repeated keys, unauthorized command, last item missing with unchanged committed state and an execution witness of prior effects, overflow, concurrent orders with unique sequence and rollback. Verify prior Payment/Order-Status/Stock-Level.
6. Only then record bounded 2.4 acceptance; terminal/workload/ACID and full common SHA remain separate.

No new workflow, no CI dispatched, no live database proof. Full generation, compiler contract and runtime integration still pending.

## Ordered per-element candidate

Added an internal rankedCollectionPlan. It binds a closed 1–100 row array, bounded scalar parameters, local unique or composite criteria through the existing ranked identity selector and direct read grants, and a single guarded int32 subtraction per physical destination entity. Conditional subtraction shares the existing exact expression helper. It emits separate structural-validation, ordered per-row lookup and effect fragments, with no database lookups in structural validation. Repeated keys are preserved and effects evaluated sequentially. Missing/ambiguous rows and failed writes raise conflict; the final command must guarantee whole-transaction rollback. The plan requires ordinary writer grants and refuses unsafe contextual or integrity-dependent writes. It is not an executable operation: actual command authorization, OpenAPI binding, root sequencing, multiple server-authored rows, exact line amounts, and native integration remain pending. Input order may deadlock under contention; the eventual serializable transaction must retry only known rollback-safe failures. No new workflow or CI dispatched.

## Root sequence composition candidate

Added a checked root sequence allocator, returning the old value from the same bounded UPDATE that increments it. The ordered collection and root allocator now compose under one declared serializable rollback policy, with merged read/write grants, structurally checked full input, root selection/sequence allocation before per-line effects, and an independent complete OpenAPI request shape check. Counter exhaustion conflicts instead of wrapping. Only disjoint root and per-element resource graphs are admitted in this bounded profile. The existing public New-Order signature still lacks explicit bounds in some fields; it has not been silently changed or certified. Header/detail and pending-record creation, exact prices/counters, result projection and runtime exposure still require implementation. No standalone function executes these fragments. No CI dispatched.

## Server-authored row graph candidate

The root sequence + collection plan now composes checked header and detail inserts. It reuses the existing row-effect and dependency-order planners; every authored identity is generated in PostgreSQL, restrictive FK targets are checked, forward references and header-to-detail dependencies fail closed, and details use original ordinality and validated row integers. All required columns must be bound; optional columns are omitted. The graph admits the same bounded neutral operation vocabulary and rejects direct writes to authored entities, unknown indirect write families, unsupported field types, invalid ranges and overlapping grants. The pure plan emits header SQL before the row loop and detail SQL after the per-element effects. It cannot be deployed or invoked independently. Remaining source requirements include independent customer root selection, exact line amounts, tax and discount, stock counters and district distribution text, locality/brand derivation, full response and operation authority, generated runtime wiring and native rollback/concurrency evidence. The candidate is intentionally not advertised as completed New-Order. No CI dispatched.

## Observed focused source execution

Exact implementation commit df2e5598fea8e3de8fdbb93e763bef4db476027d: the sources of ranked-transaction-plan.test.mjs and ranked-collection-plan.test.mjs plus their eight transitive modules were evaluated in an isolated JavaScript runtime with static named-import resolution and a minimal assertion/test shim. All nine registered test functions passed, including the original ranked scalar and text effects, conditional integer subtraction, ordered per-element selection, rejection cases, root allocation, request schema drift, authored dependency graph and bypass negatives. This is source-level evidence only, not Node's native test runner, TypeSpec compilation, generated applications or PostgreSQL execution. Local git ls-remote failed with DNS resolution for github.com. No GitHub Actions runs were dispatched. Next implement additional root selection and typed exact derived values, then bind a complete operation and verify both native runtimes; keep all five-system approval counts unchanged.

## Additional root selection and exact line derivation

The bounded composition now resolves additional roots by unique criteria using a proven parent identity or a checked input scalar, or through a restrictive FK from an earlier root. It locks selected root rows for share in the serializable transaction, unions read grants, rejects cross-parent bindings and checks the expanded complete request. Authored rows may reference these roots. Detail amounts can be derived from a stored bounded exact decimal multiplied by an integral row parameter of the same scale, with conservative minor-unit range proof and an explicit SQL bound guard. No client price or arbitrary expression is accepted. Remaining: additional stock counters, locality, distribution/brand data, exact aggregated adjusted total, full response, public operation/TypeSpec/runtime binding and live verification. No CI dispatched.

## Composed counters and locality

A row role can now bind several distinct integer fields with checked addition/subtraction, a constant one or a validated row amount, and an opt-in addition conditioned on unequal checked string row/root parameters. The original conditional decrement is unchanged. Repeated physical destination fields and different aliases writing the same entity fail closed. Each write retains its range guard and belongs to the same eventual transaction. A header integer flag may be derived from whether all row parameter values equal a root parameter (0/1, never caller-provided). These cover the structural form of stock year-to-date units, order count, remote count and all-local marker; no native application binding or source certification yet. Next: aggregate exact line totals, adjusted result and remaining source fields, then operation/runtime binding. No CI dispatched.

## Exact result candidate

The authored graph can opt into a header/ordered-detail/result total projection. It checks the exact restrictive parent edge and unique parent+ordinal pair, counts the actual authored rows, sums their stored exact amounts, and optionally derives a nonnegative adjusted total with fractional discount and tax rates from the selected root rows. The bound proof uses exact minor-unit BigInts; the SQL uses PostgreSQL numeric and explicit half-up rounding (nonnegative only). Response totals are decimal strings. No client price, rate or total is accepted. The candidate still requires complete OpenAPI response binding and actual command/runtime execution; source distribution/brand data and full terminal semantics remain open. No CI dispatched.

## Checked command SQL lowering candidate

The new rankedAuthoredCollectionSql binder checks a declared command, independent capability, anchor, request/response schema and the entire authored graph before emitting one SECURITY INVOKER PL/pgSQL function. It enforces serializable isolation, runs the guarded sequence, authored header, ordered effects and detail inserts, and exact result projection inside that function; the caller must authorize all required grants and commit/rollback/retry the surrounding transaction. The returned adapter descriptors use bound JSON and explicit retry/error policy. This is not registered in TypeSpec or dispatched by either generated HTTP runtime yet. No PostgreSQL compilation or execution is claimed. The remaining domain fields and physical/terminal conformance are still open. No CI dispatched.

## Observed source-level checks — continuation

Exact code SHA 9e78e068f5e6490fe180421d1f326c0c301b616f: evaluated 12 source modules (including both focused test files) with static named imports and minimal test/assert shims in isolated JavaScript. All 17 registered test functions passed. Coverage includes prior scalar/collection effects, root role bindings, exact line products, stock counters and locality, adjusted result bounds and schema, command authority and SQL statement ordering. This is not Node's native test runner, compiler execution or PostgreSQL execution. Local environment check: Node v22 executable present, psql/postgres/docker absent from PATH, git ls-remote returned Could not resolve host: github.com. No CI dispatched. The next implementation gate is registration and generated runtime dispatch; the new SQL lowering must then be compiled and exercised against both generated backends with a real database. Existing source distribution/brand fields and full TPC-C acceptance remain open.

## Compiler, Passport, generated runtimes and composed source candidate

Registered rankedCollectionTransaction in TypeSpec, the compiler and IR surface, and Passport. Both generators emit the checked SQL function and use the existing ranked serializable dispatch; server-owned entities are recognized individually. The Passport import graph was updated for the shared exact arithmetic and the new binders. Added a separate tpcc-order-composed contract preserving Payment and both read transactions; direct order/pending/line creates are absent. The native compiler and two-target generator test is committed but not run. Source distribution/brand data, physical table/terminal conformance, and Delivery remain open.

Added an independent Python integer-cents New-Order state oracle and disposable Compose HTTP witness for 5/15 lines, remote and repeated stock, authorization, invalid final item rollback snapshot, exact result, three concurrent orders and coexistence with Payment/Order-Status/Stock-Level. The rollback snapshot does not establish that the valid prefix was executed before the failure; that needs a native execution witness. No HTTP execution or CI dispatch yet.

At implementation SHA 29699669796e06374aeb7766fbc8b41fcab184e3, 17/17 existing focused source functions passed in the isolated JS harness; the six affected Passport dependencies matched the reviewed exact edge checks. A diagnostic literal extraction (not compiler output) bound both New-Order and Payment to the same nine-entity graph after representing the declared POST read alternative. Local Node v22.16.0 is present, GitHub DNS fails and psql/postgres/docker are absent. No native TypeSpec or app build claimed.

The existing Integration matrix now has a focused New-Order step on both targets. Exact reviewed path selection preserves Payment/read/RealWorld regression witnesses and atomic smoke, excludes unrelated credit families, and fails back to ordinary coverage for unknown paths. The legacy JHipster adapter explicitly refuses the new kind instead of claiming native support. No workflow created and no run triggered by this work; the focused route remains pending native validation.

## Stored display and district-indexed data

The graph now binds checked stored scalar values, a bounded integer selector over a finite list of text columns, and an all-sources marker classification. The composed contract carries the district distribution, item name/price, post-update stock, B/G classification and customer/warehouse/district display snapshots. These are explicitly declared logical snapshots, not a claim of the source physical TPC-C layout. Order-Status retains its prior projected wire via separate DTOs. The independent oracle now observes per-line remaining stock. Native verification still pending.

## Late rollback execution witness

The disposable Compose probe now installs an AFTER INSERT trigger on order_line that increments a separate PostgreSQL sequence. In the invalid-final-item case, four detail inserts must have actually executed (nontransactional sequence last_value=4), while the complete HTTP snapshot must be unchanged. The trigger, function and sequence are removed immediately after the assertion; no test instrumentation enters generated production schemas. This is prepared, not yet observed. The Python oracle asserts the intermediate remaining stock per line as well as the final state.

The new oracle and its unit test are now separate extension files; both original oracle files are restored byte-for-byte to main. The Integration step explicitly executes the extension unit test before building the candidate. This preserves the frozen baseline gate and avoids starting unrelated legacy Python jobs solely for the new isolated witness.

## First native CI feedback

PR #361 at 782edee5cdc7d46038b39204e0026921c838a977 failed before runtime in all three workflows. Quality job 151980730362 and Integration job 151980838273 report TS2451 (duplicate collectionMeta) and TS7053 (wrong inferred metadata union). Renamed only the new decorator metadata binding to rankedCollectionMeta; existing collection handling unchanged. Native validation still required. Credit jobs were skipped.

Second native Quality run 49381851587 (job 151982339279) compiled successfully and reported 622/623 passing tests. Its sole failure was the legacy nine-resource generator gate in the new composed contract. Both generators now admit exactly nine resources only when a checked authored collection graph and checked companion command-owned rows cover them all. The existing >9 guard and unrelated hierarchical composition cases are unchanged. The TypeSpec/IR/Passport and SQL binding assertions preceding generation passed on the previous SHA. Full generated HTTP acceptance remains pending.

## Native bounded New-Order acceptance — 2026-12-14

Candidate `8d29869585a4d876bd0a2680856ff90c23510bea` merged as `2cf188cfd9509be4681181087589367c024cb389` (PR #361). Quality 49382639729, Integration 49382639923, Research 49382639825 all succeeded. Both generated NestJS (job 151985552438) and modular Spring (job 151985552383) logged RANKED_NEW_ORDER_HTTP_PASS, committed_orders=5 concurrent_commits=3 rollback_snapshot=pass observed_rolled_back_details=4. Independent integer-cents oracle passed in both targets; Payment history and concurrency witnesses also passed. Credit jobs skipped. This closes bounded logical New-Order on this candidate, not complete TPC-C physical/workload conformance or joint S31. Delivery and iTrust2 remain open.
