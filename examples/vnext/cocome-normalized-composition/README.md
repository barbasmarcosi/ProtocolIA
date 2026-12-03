# CoCoME — bounded local composition / evidence and closure

**Research objective:** demonstrate repeatable generation of a nontrivial external business system from authoritative TypeSpec contracts, including independently validated effects over a shared PostgreSQL inventory, with two backend targets. This is not a full CoCoME implementation, upstream conformance certification, product release or production authorization.

## Proven baseline

- Benchmark registration and case IDs: [cocome-pilot](../cocome-pilot/README.md). Source: Herold et al., [CoCoME chapter](https://www.cocome.org/downloads/documentation/cocome.pdf). Original Java acceptance suite and license review are not completed.
- ProtocolIA base: `7ef1b54a72f90eb544fc8be7424357b227d96ca0`.
- Last validated composition: `8233e765aef0cbfa963048c6e5295d55a1b5a3cd`.
- [Normalized preflight](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47147997173): 11 resources, real compiler/IR/OpenAPI, 18 rejected mutations, matching stock effects and lock order.
- [Both generated HTTP/PostgreSQL/Chromium targets](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47147997412): NestJS job 144401264995; modular-Spring job 144401264341. Both emitted COCOME_NORMALIZED_COMPOSITION_HTTP_PASS, COCOME_PLACED_RECEIPT_BROWSER_PASS and COCOME_COMPLETED_ORDER_DURATION_BROWSER_PASS.
- [Quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47147997172) passed. Earlier full regression at `c353ddd`: all 16 workflows passed. Exact final-head regression is a separate requirement.

## Case accounting (not a coverage percentage)

| Registered case | Evidence and limitations |
|---|---|
| C01 cash sale | Local cash/catalog commit, exact integer prices, change and immutable line snapshots; cash UI previously exercised in earlier fixture. Normalized composition HTTP proven; not hardware or fiscal receipt certification. |
| C02 concurrent sale | Last-unit conflict, paired receipt/sale rounds, conserved stock and persisted line totals. No distributed desk or enterprise throughput certification. |
| C03 credit card | Not tested; no bank simulation or settlement claim. |
| C04 invalid item | Prior local catalog lookup/cash probes; scoped invalid inputs rejected. No scanner integration. |
| C05 failed credit card | Not tested. |
| C06 unavailable inventory | Not tested; local profile rejects insufficient stock rather than queuing a paid sale. |
| C07 express checkout | Not tested. |
| C08 products/ordering | Earlier replenishment SQL candidate and scoped search proven; new generated placement catalog indicates below-minimum stock on each page (full browser acceptance pending). A dedicated global low-stock report is not claimed. |
| C09 order and receive | Local normalized supplier routing and grouping, immutable order, unique complete receipt, atomic update and authenticated receipt audit. New generated placement UI and complete browser workflow pending acceptance. No supplier dispatch/acknowledgement or partial-delivery policy. |
| C10 inventory reports | Store search and enterprise aggregate verified on earlier integrated fixture. Aggregate UI not asserted on the normalized fixture. |
| C11 delivery duration | Exact local placement-to-receipt times, grouping by supplier, selected enterprise, browser and negative chronology rejection. No transport/ack timing claim. |
| C12 change price | Earlier cash price patch and snapshot tests; normalized stale quote rejection. Bounded integer minor units, no legal currency/rounding policy. |
| C13 distributed exchange | Not tested. |
| C14 unavailable enterprise/store | Not tested; no durable delivery or 15-minute exclusion timer. |
| C15 inbound transfers | Not tested. |

No case is labeled fully upstream conformant. These are locally authored executable probes against source-derived acceptance hypotheses, not the original Java suite. No performance, native hardware or general composability proof follows.

## Reproduction

Use Node 24, Java 21/Maven (Spring), Docker Compose and the repository lockfile. From the repository root:

```sh
npm ci
npm run build:vnext
node_modules/.bin/tsp compile examples/vnext/cocome-normalized-composition
node scripts/vnext/probe-cocome-normalized-composition.mjs examples/vnext/cocome-normalized-composition/tsp-output
node_modules/.bin/tsp compile examples/vnext/cocome-placed-receipt
npm run app:build -- examples/vnext/cocome-normalized-composition --target nestjs --out /tmp/cocome-nest --passport
node scripts/vnext/probe-cocome-reproducibility.mjs /tmp/cocome-nest nestjs /tmp/cocome-nest-reproducibility.json
npm install --no-save --ignore-scripts playwright@1.56.1
npx playwright install --with-deps chromium
node scripts/vnext/run-cocome-disposable.mjs /tmp/cocome-nest normalized-composition
```

Repeat with target `modular-spring`, different empty output and evidence paths. The runner uses a unique disposable Compose project and loopback; never point it at an existing deployment. Cold rebuild copies the frozen TypeSpec handoff to a temporary source project, builds afresh, verifies source/Passport/ownership, compares all sealed file hashes and rejects tampering. It does not promise reproducible container images/binaries across machines or a safe database migration.

## Closure gates

1. **Passed:** bounded composition, two executable targets, independently checked negative cases and HTTP concurrency at the validated baseline.
2. **Pending:** full browser workflow (placement, receipt, cash sale, report and persisted stock) and cold rebuild from frozen handoff on both targets, complete seal equality and published per-target SHA-256 evidence.
3. **Pending:** final-head recurring acceptance and full workflow regression, no unreviewed semantic failures. External infrastructure failures must be disclosed and rerun; no bypassing checks.
4. **Pending:** final PR review, merge only exact validated head into main and retain evidence links. This document is an evidence draft, not an approval of a future commit.

## Boundary / follow-on work (deliberately outside this closure)

Complete UC1–UC8, native upstream acceptance and licensing, dedicated global low-stock report, offline outbox, bank/express/hardware effects, distributed transfers, load tests, production store/tenant-bound authority, and safe evolution of the composed behaviors are separate projects. Local operation-level capabilities are not a tenant-isolation guarantee. Fresh generation and seal verification are not state-preserving regeneration. The compiler/adapter profile is intentionally bounded; adding unrelated entities or effects requires further proof. Decisions remain assumptions, not customer approval.
