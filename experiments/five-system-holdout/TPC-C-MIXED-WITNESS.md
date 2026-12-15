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

## Observed native acceptance — 2026-12-14
PR #364 merged as `e6d0145db128d0f99de0ca1f7b390ac57571a125` from candidate `c3d8e5a2980ce6ddd011e546e001a63554e8a0bc`. Quality [49397075395](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49397075395), Research [49397075210](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49397075210), Integration [49397075417](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49397075417) succeeded. Both jobs (NestJS 152036594348, Spring 152036594347) emitted `PARTITIONED_DELIVERY_HTTP_PASS` and `TPC_C_MIXED_HTTP_PASS ... five_operations=5 concurrent=5 exact_balance=pass stock_window=pass`. Four integration jobs executed, 25 skipped. This supersedes the earlier NOT RUN status for the exact candidate only. It does not certify official TPC-C scale, terminal mix, or performance, nor close S31 or change the system denominator.

## Consistency conditions (clause 3.3.2)
The Delivery probe now checks TPC-C 5.11 consistency conditions 1–10 and 12 with an independent read-only query on the disposable database, outside the engine. It checks them three times: after the fixture and before any transaction, after the Delivery acceptance, and after the mixed witness. Each condition counts the warehouses, districts, orders, order lines or customers that break it, and every count must be zero. A one-cent warehouse drift, made inside a witness transaction and rolled back, must break conditions 1 and 8 and nothing else, so the check is not vacuous.

Condition 11 is not applicable. It compares the order and new-order counts with the standard initial population (3000 and 900 per district), and this synthetic fixture starts empty. For conditions 2 and 3, a district with no pending new order checks only the order side, since the maximum and minimum of an empty set are undefined.

The pinned specification PDF could not be downloaded in the authoring environment (the network proxy refuses tpc.org), so the condition text was not compared with the pinned bytes during this increment. That comparison remains open.

Observed locally (2026-12-15, disposable PostgreSQL 16 via Compose), on fresh builds with `--passport` and `--mixed`: `TPC_C_CONSISTENCY_PASS <target> stage=initial|delivery|mixed conditions=1,2,3,4,5,6,7,8,9,10,12 not_applicable=11` on both NestJS and modular Spring, with EXIT 0, followed by the unchanged `PARTITIONED_DELIVERY_HTTP_PASS` and `TPC_C_MIXED_HTTP_PASS` lines. This is a consistency witness for a small synthetic run, not TPC-C scale, terminal mix, durability audit or certification.
