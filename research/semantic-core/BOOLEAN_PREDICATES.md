# Bounded Boolean command predicates

First semantic increment after the frozen five-system baseline: enable explicit
AND, OR and NOT over existing typed comparisons in ordinary atomic-command/v1
only. Existing top-level guards remain conjunctive, including compiler-injected
mandatory relationship checks. No new SQL escape hatch, no changed wire or
authorization model, no changes to specialized replay/period/decision profiles.
Expressions for effects still cannot contain predicates. Depth 8, fanout 2–8,
96 predicate nodes per command, existing expression and SQL size bounds remain.

Example logical shape:
```json
{"op":"or","args":[{"op":"eq","a":{"op":"field","row":"r","field":"state"},"b":{"op":"text","value":"ready"}},{"op":"not","arg":{"op":"eq","a":{"op":"field","row":"r","field":"state"},"b":{"op":"text","value":"closed"}}}]}
```

Implementation validates the logical binding and the lowered SQL grammar
separately; leaves emit the same SQL as before, existing guards are evaluated
against locked, validated original rows before effects. The opt-in new syntax
does not imply general set predicates (overlap), new resource selection,
collection transactions or contextual authorization.

The existing credit-composed-native integration job now also compiles a
separate mutated test contract, emits both targets, rejects malformed guards
at TypeSpec and direct IR boundaries, and tests the actual generated PostgreSQL
function for both OR branches, failed nested guards, wrong linked row,
foreign scope, no mutation and idempotency. Original test contracts and
historical assertions unchanged. The candidate does not constitute a complete
new external system or HTTP/browser acceptance for the new syntax.

Baseline: de527bc842d37d77da1873c0e555613d959ea8f3. Pending actual CI; do not infer runtime approval.
