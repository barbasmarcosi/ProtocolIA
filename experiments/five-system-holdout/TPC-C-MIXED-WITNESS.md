# TPC-C — joint five-transaction witness (candidate)

Base: main 975044146f4e654609718870b8582f1cf0f04890; native Delivery evidence is recorded separately in DELIVERY-COMPOSITION.md. This is an opt-in extension of that proven probe, not a replacement of the original acceptance or an official workload.

## Acceptance
- One generated application and disposable PostgreSQL database per target.
- After the existing Delivery acceptance, issue New-Order, Payment, Delivery enqueue, Order-Status and Stock-Level concurrently against the same district/customer.
- Permit either serial ordering of the new order and Delivery, and either consistent read snapshot; drain the pending new order if the first job preceded creation.
- Check exact cents, stock threshold and counters, next order number, history, latest-order lines, delivery count, pending set, and unchanged unrelated customer/stock.
- Use the prior source-derived stock adjustment and independent arithmetic. No changes to generated business code, permissions, fixture behavior or frozen source assertions.

## Execution (local environment with Node 24, dependencies, Docker, and Java 21/Maven for Spring)
```sh
npm ci
npm run build:vnext
npm run app:build -- examples/vnext/tpcc-delivery-composed --target nestjs --out ./tmp-tpcc-mixed-nest --passport
node scripts/vnext/probe-partitioned-pending-http.mjs ./tmp-tpcc-mixed-nest nestjs --mixed
npm run app:build -- examples/vnext/tpcc-delivery-composed --target modular-spring --out ./tmp-tpcc-mixed-spring --passport
node scripts/vnext/probe-partitioned-pending-http.mjs ./tmp-tpcc-mixed-spring modular-spring --mixed
```
Use fresh output directories. The ordinary probe without --mixed retains its original scope. Each run removes its random disposable Compose project.

## Status
Candidate source parsed in an isolated JavaScript evaluator (imports omitted only for syntax parsing). Native compiler, HTTP, PostgreSQL and the mixed acceptance are NOT RUN in this session: local DNS cannot resolve github.com, Node is 22 rather than the required 24, and Docker/psql are absent. No new workflow or full CI dispatch. No change to the 3/5 system count or S31. A five-request mixed witness is not TPC-C scale, terminal mix, latency, durability audit or official certification; those obligations remain separate. Do not merge as verified until both actual runtime witnesses succeed.

## Focused native campaign routing
The existing Integration job now appends `--mixed` to its existing Delivery probe. A probe-only diff plus its three exact routing files selects the same two-target witness, without another build, credit, or broad regression dispatch. The previous standalone Delivery assertions still run before the new assertions; full mode retains every existing group. Focused selector assertions passed in an isolated JavaScript evaluation (15 assertions, real registry); this does not establish a native HTTP pass. No application code or contract is changed.
