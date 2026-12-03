# CoCoME external benchmark — B0 / 2026-12-03

Baseline ProtocolIA: 7ef1b54a72f90eb544fc8be7424357b227d96ca0.
Source: Herold et al., CoCoME chapter, https://www.cocome.org/downloads/documentation/cocome.pdf (41 PDF pages), inspected 2026-12-03, sections 1.2, 1.3 and 1.6. Source inventory: https://www.cocome.org/downloads.html. Original Java tests: https://www.cocome.org/downloads/implementation/cocome-systests.zip; reference driver: https://www.cocome.org/downloads/implementation/cocome-testdriver.zip. PDF text and selected page images inspected. The original PDF and both ZIPs were retrieved in CI run 47028167973; pinned SHA-256 values below. License review and exact native test identifiers remain pending; do not copy implementation code into the compiler.

## Acceptance scope registered before the pilot
All cases initially NOT_RUN, even when analogous functionality exists. Page references are physical PDF pages (1-based). Original suite names below are identifiers, not copied tests.

| ID | Source | Observable acceptance | Existing candidate primitives / gaps (hypotheses) |
|---|---|---|---|
| C01 | UC1 pp4–5; ProcessSaleCash | scan known items, running amount, cash change, receipt, inventory update | exact money, details and transitions; server catalog pricing + atomic multi-item stock effects need proof |
| C02 | UC1; ProcessSaleConcurrent | simultaneous sales at different desks preserve both sale records and stock deltas | DB atomic operations; cross-resource transaction gap |
| C03 | UC1; ProcessSaleCreditCard | simulated bank acceptance, receipt, stock update | external-effect protocol not established |
| C04 | UC1; InvalidItemId | bad lookup is rejected; manual valid entry succeeds | get/query candidate |
| C05 | UC1; CreditCardFailed | rejected authorization may be retried or cash selected; no false paid state | external outcome and state semantics |
| C06 | UC1 alternative p5 | unavailable inventory does not lose a paid sale; later delivery converges | durable queue/replay needs proof |
| C07 | UC2 pp5–6; ManageExpressCheckout | triggering desk enters express when the historical criterion is reached; display state changes, cash only, max 8 units; cashier can disable | temporal aggregation and event trigger gap |
| C08 | UC3 p6; ShowProductsForOrdering | product list and low-stock list | query/filter candidate; threshold decision |
| C09 | UC3–4 pp6–7; OrderAndReceiveProducts | order per supplier, IDs; correct receipt updates stock; incorrect delivery is not booked | related records; atomic order receipt gap |
| C10 | UC5 p7; ShowStockReports | stock list for selected store; enterprise aggregate (table 2) | queryPage candidate; aggregate gap |
| C11 | UC6 p8; ShowDeliveryReports | mean supplier delivery times for selected enterprise | temporal aggregate gap |
| C12 | UC7 p8; ChangePrice | store-specific price update affects subsequent sale | audited patchFields candidate; sale snapshot unproved |
| C13 | UC8 pp8–10; ProductExchangeAmongStores | shortage triggers fresh nearby stock lookup and economic allocation; sending and receiving inventory reflect transfer | distributed coordination gap |
| C14 | UC8 exceptions p10 | enterprise unavailable queues; unavailable store excluded after 15 minutes | durable timers and retries gap |
| C15 | UC8 extension p10 | receive inbound stock; reject amount above outstanding inbound | guarded multi-resource update gap |

Original section 1.6 table 2 (pp39–40) is not exhaustive; keep native tests intact behind drivers. Extra cases C06/C14/C15 come from the use cases, not purported native test classes. Verify exact upstream Java class names after acquisition. Section 1.3 includes assumed and required QoS values; distinguish them and register a separate performance rubric before any throughput claim.

## Open decisions / explicit benchmark assumptions
- Scope of 60-minute denominator, boundary inclusion and 50% crossing interpretation: resolve using original tests/reference; do not silently choose per-desk or enterprise scope.
- Currency, scale, rounding, price limits, zero/negative price and insufficient cash handling; B0 uses integer minor units and a bounded positive price strictly as a pilot assumption.
- Global product identity, composite store/product uniqueness, inventory oversell, price snapshot timing and repeated sale delivery: unresolved; no policy approval.
- Low-stock threshold, supplier selection, transfer geography and optimization objective/tie-break; do not treat illustrative 300 km as mandatory.
- Bank/scanner/receipt/display are simulated ports in disposable testing; no real card data, PIN, provider or production grants.
- Architecture equivalence is behavioral, not identical legacy Java hardware/RMI topology. UC8 distribution cannot be claimed from a single DB simulation alone.

## B0 first implementation probe
TypeSpec only: store + per-store stock listings, audited price editing. This is a bounded exploration of C10/C12, **not** full UC5 or UC7. Stock identity is a synthetic entry code; logical store/product uniqueness is deliberately not yet guaranteed. Catalog setup is a demo operation, not a source requirement. Existing read/write capability guards and generated UI are expected, not certified.
Run from clean checkout (Node 24, npm, Docker, Java21/Maven for Spring):
```sh
npm ci
npm run app:build -- examples/vnext/cocome-pilot --target nestjs --out /tmp/cocome-nest --passport
npm run app:test -- /tmp/cocome-nest
npm run app:build -- examples/vnext/cocome-pilot --target modular-spring --out /tmp/cocome-spring --passport
npm run app:test -- /tmp/cocome-spring
```
Preferred: the isolated runner creates and removes its own random Compose project and volumes, with generated demo credentials. Run `node scripts/vnext/run-cocome-disposable.mjs /tmp/cocome-nest` (repeat for Spring). For a manually started disposable database only, run `node scripts/vnext/probe-cocome.mjs` with COCOME_DISPOSABLE=yes, COCOME_URL (localhost only) and COCOME_AUTH and COCOME_READER_AUTH (complete Authorization headers for demo writer and reader). No credentials logged. Probe is new project-authored black-box supplemental acceptance; not the original Java suite. It must fail if unsupported; success would establish only this pilot subset, not native test compatibility.
Record baseline compilation/generation failures unchanged before touching compiler. Next implement UC1 cash end-to-end, then original test adapter; reuse generic primitives; no domain-name branches, arbitrary SQL injected through contracts, fake success handlers, or manual edits to generated files. Count new generic features and handwritten code separately. Require real PostgreSQL HTTP/browser on both backends and preserved regressions. No production deployment. No modifications to main or PackScheduler.

## B0 CI (historical configuration)
The `CoCoME external acceptance` workflow builds and tests both targets with unchanged generators, then runs the disposable probe. The supplemental probe now asserts reader denial, two conflicting price changes (exactly one 200 and one 409), and unaffected stock quantity and other-store price. A separate source-inventory job attempts HTTPS download of the original PDF and two ZIPs, validates file types and publishes only SHA-256 and archive inventory, never executes upstream code. The workflow now checks pinned SHA-256 values; confirm license and native test IDs before B1. No UI or native-suite PASS is claimed by this workflow.

## B0 observed evidence — 2026-12-03
At `3b4ca179342435d20e7a03dc4bdcbb256705d5c0`, [CI 47028167973](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167973) retrieved and validated all three upstream files. SHA-256:

```text
80ed06c57db5f547213ade7d3608cc3a319aaf12e2f4e0feb1e6b61bfac72aeb  cocome.pdf
7ee1be9d801aaaa49b7197fe6b3e7fecd853f58731293f18b1affa54470c172e  cocome-systests.zip
eafebb1218fdcb242c62d74041e7284a08e078a6ee9eac02c1a2b910d7c58330  cocome-testdriver.zip
```

The [archive inventory artifact](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167973/artifacts/15682321540) is temporary; hashes are permanently recorded here. Both generated-project steps reported success (Nest 25 files, Spring 31 files; same source hash 54afcd72cb34a3024b87e22205cdb84e90a118e209bcb672ea390bc7ffe0b438), but both full app:build commands failed at `Unreviewed TypeSpec project entry`. HTTP/DB acceptance did not run. The separate [quality run](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167976) passed its five historical compiler/conformance jobs; it does not prove vNext CoCoME acceptance. The candidate correction moves executable probes outside the TypeSpec source directory into scripts/vnext, retaining the Passport guard. Correction verification pending. All C01–C15 remain NOT_RUN for full requirements.

## B0 verified — 2026-12-03

Exact source `48ea42b7ade0155fbcd378773c8a2f216148fb60`, [CI 47028664817](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028664817). All three jobs completed successfully. Both adapters emitted PROTOCOLIA_APP_BUILD_SUCCESS, PROTOCOLIA_MULTIRESOURCE_CONFORMANCE_PASS and COCOME_B0_STOCK_PRICE_HTTP_PASS. Same contract hash e86f14b8fa91def1bdac52709e24d1f311ccda4705cabfe52e8383df2cd8cec7, IR hash 6dac10fb1b54fc74b54b6dd38cf56d3b3f1622cb9a7a786f52aff7b29f775afa, OpenAPI hash a174719478ca3262ba523eb072a0e23710d52af0a6d17a72c8901c884d70509b. Both passed actual HTTP/PostgreSQL stock listing, independent pricing, stale-write rejection, invalid price, unauthorized/reader denial, two concurrent price edits (one success), and unchanged stock. Passport generation is source-only (requirementsProvided=false, decisionsProvided=false), not full context acceptance. All three source hash checks passed again. [General quality 47028664784](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028664784) passed. No complete UC5/UC7, browser acceptance or native CoCoME test execution claimed.

## B1a catalog identity and lookup (verification pending)

Reuse existing compiler-supported @uniqueTogether("storeCode,productCode") and queryPage filters. A synthetic public ID remains for HTTP; the pair is now also declared unique. Two stores may stock the same product, but one store cannot create a second row with a different entry ID for that product. Add store+product lookup to distinguish unknown product codes from products sold at another branch. This is a pilot modeling decision required for unambiguous lookup, not an independently approved production policy. The extended probe checks duplicate rejection, orphan rejection, precise lookup, unknown lookup and the B0 regressions. C04 remains partial until actual scanner/manual recovery is tested.

## B1b cash acceptance vectors (registered, no implementation yet)

Use fixed test minor units, not an asserted upstream currency policy. Baseline A: product P at store A has 10 units and price 125; product Q has 8 units and price 230; P at store B has 10 units and price 150. For C01 scan P twice and Q once, verify displayed subtotals 125, 250, 480; tender 500, expect change 20, receipt with two P and one Q, inventory A/P=8, A/Q=7, B/P=10. Capture the committed sale and receipt before asserting success. For C04 unknown barcode must not change the running total; manual valid entry must recover. For C12 change A/P to 175 after sale, check the next sale uses 175 and old receipt remains 125 per unit (pilot snapshot assumption). For C02 two different desks sell one A/P each with sufficient stock, both distinct receipts survive and A/P=8 from a freshly seeded 10. Reject client-provided authoritative totals/prices in the API design; verify no partial effects for invalid requests. C06 unavailable inventory requires paid sale retention and subsequent synchronization, so the local atomic slice must not claim full C01/C06 distributed semantics. No rejection of overselling assumed; reconcile with UC8 before specifying insufficient stock policy. No duplicate sale replay behavior claimed until identity and recovery semantics are pinned.

Existing primitives observed in packages/contracts/lib/main.tsp: createDetails, computedProduct, computedSum, reserve/release, moveBatch, exactDecimal, uniqueTogether, queryPage. These do not by themselves establish server-sourced pricing combined with multi-line stock effects and receipt creation. Before extending the compiler, inspect validated combinations and existing cross-resource transactional code. Prefer a typed composable transaction over a CoCoME-specific handler. Keep a separate independent oracle and use the same contract and cases for both adapters. Native test identifiers/license still require review. All B1b vectors NOT_RUN.

## B1a verified — 2026-12-03

Exact source 7fdbdb5f167142fa46e71a6da62d6ffc7bb2ac3e, [CI 47029761849](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47029761849). Both targets emitted COCOME_B1_CATALOG_LOOKUP_HTTP_PASS and COCOME_B0_STOCK_PRICE_HTTP_PASS. Composite uniqueness, unknown lookup, reference rejection and prior cases passed. Quality 47029761759 passed. All pinned upstream hashes revalidated.

Upstream archive inventory confirms these scenario class filenames: ManageExpressCheckoutTest.java, OrderAndReceiveProductsTest.java, ProcessSaleCashTest.java, ProcessSaleConcurrentTest.java, ProcessSaleCreditCardFailTest.java, ProcessSaleCreditCardTest.java, ProcessSaleInvalidItemIdTest.java, ProductExchangeAmongStoresTest.java. Other report/price/order scenarios in the source matrix are requirements or document references, not confirmed standalone Java classes. No license filename was reported by the inventory filter; licensing is still unconfirmed. Do not redistribute the original test code. No native tests executed.

## B1b experimental transaction candidate (verification pending)

Compiler review: createDetails explicitly rejects child references except the parent, and rejects combining reserve/moveUnits/moveBatch/debitExact/reverseExact/reverseBatch. Itemized exact amounts also require the existing reconciliation lifecycle. Therefore removing a guard or composing independent HTTP calls is not a valid implementation of a multi-line paid document.

The neutral PostgreSQL experiment in experiments/cocome-priced-document uses catalog scope, document ID, tender and bounded typed lines. It derives prices from locked catalog rows, aggregates duplicate entries, locks in deterministic order, records immutable-by-operation price snapshots, calculates total/change in integer minor units, and decrements stock plus persists document/lines within one transaction. It rejects duplicate ID rather than claiming successful replay. This fixture assumes sufficient stock and local availability; it is not a complete CoCoME sale, offline recovery, role authorization, generic compiler support or generated application. The SQL is handwritten reference code; track it as such, not as TypeSpec output. No production data or external effects. A separate CI job runs the exact fixture on a disposable network-isolated PostgreSQL 16 container.

Acceptance: known 480 total/20 change, preserved other branch, 11 invalid or duplicate requests with no mutation, price snapshot preservation after catalog update, injected late INSERT failure rolling back earlier row writes, overlapping multi-line documents in reverse input order, last-unit race and duplicate-ID race. All pending until CI logs confirm. This validates transactional semantics only; scan-time display, payment authorization, online/offline policy, HTTP and browser flows still require explicit contracts and adapter implementation. Next investigate an opt-in generic typed priced-document operation with validated field references and capability checks, not a supermarket-specific code path.

## B1b verified experimental kernel — 2026-12-03

First run [47030706719](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47030706719) failed loading SQL: a string replacement in the line-quantity regex introduced an unterminated quoted string and duplicated the function suffix. No transaction claim was made. Restored the original body, corrected regex and grouped lock ordering, and extended state checks to full JSON snapshots of catalog/document/line tables. The fixed experiment at d2e33b812228fc00d7f5c0b1208272b33ba0d143 passed its PostgreSQL job [143996094422](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47031167320/job/143996094422): exact cash, 16 negative cases, historical price snapshot, injected late rollback and three concurrent races.

A bounded experimental emitter now generates the same SQL semantics from a strict identifier binding, using a reviewed static template, quoted identifiers and no caller-provided SQL. A second independent fixture uses industrial component consumption, with different tables and fields; it checks 931 consumed value, 69 remaining budget, inventory changes, line cost snapshots, duplicate ID and scope rejection, deterministic emission and eight invalid binding inputs. At 50a6c02b510a47f16aee4e142ed25ad83b002af4 the kernel job [143996620531](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47031329862/job/143996620531) passed both the original and renamed-domain probes. This is proof of a bounded parameterized SQL experiment, not of general TypeSpec or generated HTTP support. The SQL template and handwritten reference are distinct; all generator/runtime modifications remain zero.

Integration gate: packages/contracts/lib/main.tsp and packages/contracts/src/index.ts must declare/read an explicit opt-in; packages/compiler/src/index.ts must validate typed entity/field references, request/response, bounds, immutable derived fields and supported capability, with IR in packages/adapters/jhipster/src/index.ts. Both actual generators (packages/adapters/nest/generate.mjs and packages/adapters/modular/generate.mjs) and independent runtime conformance must support the same operation before advertising it. Do not implement a bypass around createDetails or a second authoritative schema outside TypeSpec. Existing IR supports int32 and exact decimal (no unrestricted bigint wire type), so design exact money representation and limits before porting the kernel. Existing authorization, audit, OpenAPI/IR checks, safe evolution and Passport cannot be silently weakened. Scan-time price policy, durable offline inventory delivery, replay outcome recovery and native acceptance remain pending. No complete CoCoME UC is claimed.

## B1c candidate contract / IR — verification pending

New explicit @behavior("commitPricedDocument", entity) plus @pricedDocument(catalogEntity, childEntity, bindings) metadata is recognized by the main TypeSpec compiler. A separate priced-document-candidate fixture keeps the proven B0/B1a CoCoME contract intact. Profile local-int32-v0 deliberately narrows the earlier bigint SQL experiment: one to twenty lines, quantity 1..1000 per line, price 1..100000 minor units, total and tender up to 2000000000 (20*1000*100000), restricted FKs, compound document/catalog uniqueness, server-owned total/change/price/subtotal and line identity. This is an experimental representational choice, not an approved currency/rounding policy. The contract includes no client-derived prices or totals; server-generated line identity, scope authorization, duplicate line aggregation bound, audit and persistence semantics need implementation and verification.

The compiler validates typed fields, DTO bounds, references, capability, statuses, immutable document/line operations and exact binding arity. IR carries an explicit candidate profile. Both production application generators reject this kind (or its metadata) before writing output; no generic CRUD fallback. A CI job compiles the positive fixture and twelve negative mutations, and checks both adapters refuse the candidate even with direct IR input. These tests are NOT_RUN until exact CI evidence arrives. Neither the handwritten PostgreSQL experiment nor this metadata is a completed sale implementation. The integration will require runtime mapping from the declared field identities, shared SQL generation consistent with the existing schema, exact HTTP responses, authorization, audit, safe schema evolution and dual-target HTTP tests. No compiler feature has been integrated in main.
