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

## Bounded card deck
After the mixed witness, the probe draws four shuffled decks of 23 cards: 10 New-Order, 10 Payment, and one each of Order-Status, Delivery and Stock-Level. That is 92 transactions, drawn by six concurrent clients with fixed seeded inputs:
- **New-Order:** 5–15 lines of the two items, quantity 1–10, about one line in ten from the remote warehouse.
- **Payment:** 1.00–5000.00, paid in the other home district about 15% of the time.
- **Delivery:** a random carrier, and every queued job is awaited.
- **Order-Status and Stock-Level:** a random home district, and a threshold of 10–20 for Stock-Level.

The oracle is independent of the engine. The new order count, the history row count and the warehouse's district year-to-date total must move by exactly what the drawn cards imply, and conditions 1–10 and 12 must hold afterwards (`stage=deck`).

A 409 is the generated app's refusal after its own three serializable attempts. NestJS returns "Transaction contention" in the body; Spring's default error body hides the reason. Every drawn input is valid, so the client resubmits the same card, up to twenty times with a growing pause, and the oracle counts each card once. The consistency conditions then show that no refused attempt left a trace. The probe reports the resubmission count.

Observed locally (2026-12-15), same builds as above:
- NestJS: `TPC_C_DECK_HTTP_PASS nestjs cards=92 clients=6 contention_retries=55 new_order=40 payment=40 order_status=4 delivery=4 stock_level=4`, and 60 resubmissions on a second run.
- modular Spring: `contention_retries=6` with an earlier eight-resubmission budget, and `contention_retries=4` with the final twenty-resubmission budget.

With the final probe (the deck as a function, followed by the population stage), the W1 deck showed `contention_retries=66` on NestJS and `contention_retries=2` on Spring. NestJS refused about ten times as often under the same load. That is recorded as an observation, not explained or tuned here. The deck has no keying or think time, no response-time limits, no scale factor and no throughput figure. It is not the TPC-C workload, and no tpmC or certification claim follows from it.

## One-warehouse initial population
After the W1 deck, the probe loads the clause 4.3.3 initial population for a third warehouse, W3, by SQL into the disposable database. The load is deterministic (`setseed`):
- 100000 items and 100000 stock rows;
- 10 districts with 3000 customers each;
- one history row per customer;
- 3000 orders per district in a random customer permutation, 5–15 lines each;
- orders 2101–3000 pending as new orders;
- last names from the clause 4.3.2.3 syllables, customers above 1000 with NURand(255,0,999) and C=157;
- 10% BC credit and the initial balance, payment and year-to-date values.

Checks:
- Before any transaction, the row counts must be exactly 100000, 100000, 30000, 30000 and 9000.
- Condition 11 (orders minus new orders equal 2100 in each W3 district) must hold, and conditions 1–10 and 12 must hold (`stage=population`).
- The same 92-card deck then runs against W3 with all ten districts, customers 1–3000 and random items (`stage=population-deck`). Condition 11 is checked on the untouched population only, because Delivery changes that difference.

Recorded deviations:
- Undelivered order-line amounts are drawn within the contract's 1000.00 bound instead of the population's 9999.99.
- The model's denormalized line fields (brand, remaining stock) are filled with fixed values.
- Dates are the load time.
- Fields the model does not have (addresses, phone, since, credit limit and others) are not loaded.

The load blocks the probe's event loop while the app closes idle keep-alive sockets, so the probe pauses briefly before reusing its client. The first attempt without that pause failed with a closed socket on the client side. A separate run of 200 concurrent mixed requests against the same population showed no socket failure.

Observed locally (2026-12-15), same builds as above, on both targets with EXIT 0:
- NestJS: `TPC_C_POPULATION_PASS nestjs warehouse=W3 items=100000 stock=100000 customers=30000 orders=30000 new_orders=9000 condition_11=pass load_ms=40340`, then `TPC_C_DECK_HTTP_PASS nestjs stage=population-deck warehouse=W3 cards=92 clients=6 contention_retries=41`.
- modular Spring: `load_ms=43389`, then `stage=population-deck ... contention_retries=6`.

One warehouse with a 92-card deck is still not a measured TPC-C run. There is no ramp-up, steady state or measurement interval, and no terminals, keying or think times, response-time limits, checkpoints or durability tests.

## Emulated terminals
With `--audit`, after the W3 population deck, the probe runs ten emulated terminals against W3, one per district, each drawing its own 23-card decks (two decks per terminal, 460 cards, seed 7). The card mix, the NURand constants and the time limits are the clause 5.2 and 2.x values as recalled; they were not checked against the pinned specification PDF, which this environment cannot download.
- **Selection:** 60% of Payment and Order-Status customers are chosen by last name, with the run-time constant C=223 (load constant 157, so the delta is 66). Customer numbers use NURand(1023) with C=259 and items NURand(8191) with C=7911.
- **Payment:** the paying district is random; the customer's district equals it 85% of the time and is otherwise another W3 district.
- **New-Order:** 1% of orders carry an unused item and must be refused with a rollback; those cards are not resubmitted.
- **Timing:** keying times 18/3/2/2/2 s and mean think times 12/12/10/5/5 s (negative exponential, truncated at ten times the mean), all compressed by a factor of 0.01.
- **Oracle:** the order count and the next order numbers move by exactly the acknowledged New-Orders, the history count by the acknowledged Payments and the year-to-date total by their summed amounts. Conditions 1–10 and 12 must hold afterwards (`stage=terminals`).
- **Limits:** the 90th percentile response time of each transaction type must stay within 5 s (20 s for Stock-Level), and 90% of deferred Delivery jobs must complete within 80 s of their acknowledgement.

Recorded deviations: one warehouse instead of a scaled set, so every supply warehouse is local and Payment customers stay within W3; the 0.01 time compression; no ramp-up, steady state or measurement interval; and no throughput figure. No tpmC, price-performance or certification claim follows from this stage.

## Durability
The durability stage (`stage=durability`, one deck per terminal, seed 11) runs the same terminals while two failures are injected:
- **database_kill:** after 60 cards the database container receives SIGKILL and is started again.
- **app_kill:** after 150 cards the application container receives SIGKILL and is started again.

While a failure is in effect the terminals count unacknowledged attempts and wait for health before continuing. Afterwards, every acknowledged order and history row must be present, every Delivery job must be done or failed, the order and history totals must lie between the acknowledged count and the acknowledged plus unacknowledged count, and conditions 1–10 and 12 must hold.

The first local run on modular Spring failed: while the database was down, a Delivery request returned HTTP 200 with an empty body, which a client would take as an acknowledgement. The cause was in the engine. When the PostgreSQL connection breaks during a request, the driver's `EOFException` sits in the exception's cause chain. Spring's `DisconnectedClientHelper` reads that as a client disconnect, so the rethrown exception produced an empty response. The modular runtime now answers 503 "Database unavailable" with `Cache-Control: no-store` when the cause chain shows a lost or refused connection (SQLState class 08, `DataAccessResourceFailureException`, `CannotCreateTransactionException`, `SQLTransientConnectionException`). The NestJS runtime answers the same 503 for SQLState class 08, 57P01–57P03 and socket-level connection errors.

These are fault-injection checks in one disposable environment. They are not the clause 3.5 durability tests: there is no checkpoint interval, no loss of storage media and no power failure.

Observed locally (2026-12-15), with the engine fix, on both targets with EXIT 0:
- NestJS: `TPC_C_TERMINALS_PASS nestjs warehouse=W3 terminals=10 cards=460 compression=0.01 contention_retries=68 rollbacks=1 by_last_name=125 p90_new_order_ms=116 p90_payment_ms=136 p90_order_status_ms=13 p90_delivery_ms=6 p90_stock_level_ms=9 p90_delivery_completion_ms=14956`, then `TPC_C_DURABILITY_PASS nestjs ... acknowledged_new_order=92 acknowledged_payment=90 acknowledged_delivery=8 lost=0 unacknowledged=20 recovery_ms_database_kill=42 recovery_ms_app_kill=87`.
- modular Spring: `TPC_C_TERMINALS_PASS modular-spring ... contention_retries=21 rollbacks=1 by_last_name=125 p90_new_order_ms=627 p90_payment_ms=570 p90_order_status_ms=336 p90_delivery_ms=331 p90_stock_level_ms=460 p90_delivery_completion_ms=11571`, then `TPC_C_DURABILITY_PASS modular-spring ... acknowledged_new_order=91 acknowledged_payment=93 acknowledged_delivery=10 lost=0 unacknowledged=16 recovery_ms_database_kill=193 recovery_ms_app_kill=718`.

The response times come from one shared machine with both runs in parallel. They show that the limits hold at this compressed load and say nothing about capacity.

The CI step runs the audit only on full coverage or when TPC-C (`partitioned-pending`) is the only focused check, so other focused campaigns keep their shorter path.
