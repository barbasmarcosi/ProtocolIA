# Conventional credit control — preregistration

Frozen ProtocolIA candidate: 79a8b57cc5e48055368e5c0b0d0b45945cc7dd98 (tested tree 5a1da18a0538b412a5d113841830da58612bcb8c). Frozen requirements: experiments/fineract-credit-grand-challenge/README.md. Acceptance: 14/15 bounded gates, with C13 historical full load, C14 historical evolution plus current restore, C15 unmeasured. No change to frozen requirements.

Primary control: handwritten NestJS 11.1.6, Node 24, pg 8.16.3, PostgreSQL 16.15-alpine, same HTTP wire, same synthetic scope and actor credentials. Runtime may not import generated code, compiler/planner, or test oracle. Separate schema and hand-coded transaction/service logic; observation views may use the frozen acceptance driver's column names. Use independent Python reconciliation only outside runtime.

Stage A: identical lifecycle/load sequence (pool, opening, products, customers, application, submit/approve, draw, pay, reverse, retry, close), real PostgreSQL, same seed 923104, same 10/5/3 smoke and 1000/100/10 full workload. Require shared driver + independent reconciliation. Negative authority, input, retry and fault probes required before any performance claim. Stage B: matched historical reads, browser, restart/portable/evolution and remaining C01–C14 criteria. Stage A is not C15 PASS.

Run each candidate on the same runner sequentially, fresh isolated volumes, equal container/DB resource policy, same pinned dependencies; alternate order over repeats and report all runs. Separate setup/build/CI wall time from workload latency. Record agent implementation/review/debugging sessions prospectively; elapsed commit/CI timestamps are not active human hours. No retrospective effort estimate, generated LOC ratio, or extrapolation to human productivity. Same agent knows original solution: non-blinded. Any unmatched tests or unavailable measurements must be reported.

No new workflow. Use opt-in research suite; do not run full performance comparison on every push. Initial reference implementation begins after this registration commit.
