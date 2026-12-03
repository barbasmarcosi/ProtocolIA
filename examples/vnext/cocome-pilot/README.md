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

## B0 CI (execution pending)
The `CoCoME external acceptance` workflow builds and tests both targets with unchanged generators, then runs the disposable probe. The supplemental probe now asserts reader denial, two conflicting price changes (exactly one 200 and one 409), and unaffected stock quantity and other-store price. A separate source-inventory job attempts HTTPS download of the original PDF and two ZIPs, validates file types and publishes only SHA-256 and archive inventory, never executes upstream code. The workflow now checks pinned SHA-256 values; confirm license and native test IDs before B1. No UI or native-suite PASS is claimed by this workflow.

## B0 observed evidence — 2026-12-03
At `3b4ca179342435d20e7a03dc4bdcbb256705d5c0`, [CI 47028167973](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167973) retrieved and validated all three upstream files. SHA-256:

```text
80ed06c57db5f547213ade7d3608cc3a319aaf12e2f4e0feb1e6b61bfac72aeb  cocome.pdf
7ee1be9d801aaaa49b7197fe6b3e7fecd853f58731293f18b1affa54470c172e  cocome-systests.zip
eafebb1218fdcb242c62d74041e7284a08e078a6ee9eac02c1a2b910d7c58330  cocome-testdriver.zip
```

The [archive inventory artifact](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167973/artifacts/15682321540) is temporary; hashes are permanently recorded here. Both generated-project steps reported success (Nest 25 files, Spring 31 files; same source hash 54afcd72cb34a3024b87e22205cdb84e90a118e209bcb672ea390bc7ffe0b438), but both full app:build commands failed at `Unreviewed TypeSpec project entry`. HTTP/DB acceptance did not run. The separate [quality run](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47028167976) passed its five historical compiler/conformance jobs; it does not prove vNext CoCoME acceptance. The candidate correction moves executable probes outside the TypeSpec source directory into scripts/vnext, retaining the Passport guard. Correction verification pending. All C01–C15 remain NOT_RUN for full requirements.
