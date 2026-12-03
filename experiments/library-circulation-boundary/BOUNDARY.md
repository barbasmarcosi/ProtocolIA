# Frozen-core capability audit — first pass

Preregistration commit: 1be262c45e312fcba6fceb57e53e7d0501d63a73. Engine: 59e5d59c38cf003a87d3432fed6f2789e8cfd296.

Code inspected after registration: packages/contracts/lib/main.tsp, packages/compiler/src/index.ts and both generator entrypoints.

| Registered case | Candidate capability | Gap requiring independent proof |
|---|---|---|
| L01 | entity, reference, unique, create/get/listPage | registry likely supported; still NOT_RUN |
| L02 | reserve, initial state, afterField | no demonstrated checked expiry, type eligibility and server-derived due date in same write |
| L03 | reserve/release, uniqueWhen | reserve binds one FK and nonnegative quantity; single-copy active uniqueness and quota must be enforced together |
| L04 | atomicIncrement, patchTogether, transition | no demonstrated atomic server-clock-derived renewal + capped counter + external membership/hold predicates |
| L05 | grouped/related queries and reports | read-only aggregate is not a write-time predicate; must lock eligibility and outstanding demand |
| L06 | FK, uniqueWhen | type eligibility, valid card and existing loan/hold checks not established |
| L07 | reserve/release | bounded quota candidate; actual hold states and release paths need proof |
| L08/L09 | transition, moveBatch | cannot infer oldest eligible hold selection, assignment, expiry and pickup transaction from existing profiles |
| L10 | existing concurrency primitives | no evidence for combined library predicates |
| L11 | generated forms/transitions | cannot safely expose unproven checkout/hold actions |
| L12 | frozen build | must not represent unsafe schema as full application |

No full case is marked PASS from source inspection. No assertion of mathematical impossibility: alternative encodings may exist. A candidate must enforce policies at the server, not via caller-calculated dates, fake foreign keys, client-side prechecks or a separately executed read. The exact gap is tested before introducing new capabilities. Existing conditional uniqueness requires 2–4 distinct columns, an initial state different from the active state, and one entering/exiting transition; the proposed natural invariant “one active loan per physical copy” is not directly expressible as a one-column @uniqueWhen under that profile. The existing reserve metadata binds exactly one stock entity, one available field, one reference field and one quantity field. Neither finding establishes that a more elaborate valid encoding is impossible.

Next experiment: verify exact compiler diagnostics against a positive control, then evaluate an atomic generic composition model instead of adding library-specific hard-coded behavior. All original acceptance cases remain fixed.
