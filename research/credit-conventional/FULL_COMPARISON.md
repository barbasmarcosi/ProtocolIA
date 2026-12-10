# Full matched workload — observed result

Frozen ProtocolIA candidate 79a8b57cc5e48055368e5c0b0d0b45945cc7dd98. Tested comparison head be5c353569bac4ade6678ec8b48908b041259253, [research run 47399481154](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47399481154), job 145273717260. Quality 47399465335 and integration 47399481488 passed; merged 985a2e7c3fc5f0454c0fcdc0221137f25a8667d1 with identical tree.

| Pair | Order | Conventional ms | Generated ms | Ratio |
|---|---|---:|---:|---:|
| 1 | conventional, generated | 14759 | 42873 | 2.904872 |
| 2 | generated, conventional | 14091 | 42962 | 3.048896 |

Mean of paired ratios 2.97688403125; means 14425 and 42917.5 ms. Each of four fresh runs: 1000 loans, 100 simultaneous logical clients, 10 pools, 10000 events, 1000 exact retries, 60000 schedules, 42020 journal rows, 15032 outcomes, 118052 counted rows. Zero failed workload requests or deadlocks. Independent reconciliations before and after restart, shared read/wire/role/fault checks and app process continuity all passed. Total across runs 472208 counted rows; not one database.

| p95 mean across the two runs (ms) | Conventional | Generated |
|---|---:|---:|
| Disbursement | 275.95 | 254.83 |
| First event round | 110.66 | 400.90 |
| Reversal round | 95.45 | 440.20 |
| Last event round | 95.61 | 533.70 |
| Close | 133.91 | 40.99 |
| Exact retries | 47.02 | 37.96 |

The frozen generated implementation is slower on this workload, particularly replay. Both use the same locked runtime dependencies, but different auth, data model and transaction implementation; two pairs are not a universal performance estimate. Do not infer causality from latency alone. The first full attempt failed outside timed load and is retained in FIRST_SMOKE.md. No frozen engine optimization. No measured human productivity comparison; same-agent non-blinded design. C15 matched-workload subset PASS, overall PARTIAL. Conventional portability/evolution candidate is separate and not yet verified.

## Conventional delivery evidence

[Research 48564499517](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48564499517), job 149215462645, head 038ae98a25d6e457a36ce392e986b289f37b70e8. Portable source archive (8 files, SHA-256 c5eebee4beb91e7cb82ef69ff42ec79c7d96a2233e4683d2fc8c2c7f1d211169) and DB dump (67e21f8e3fbfa9402b7cd78b85310ea6ff920ee37fbf854c2a9e3922737ca539) restored to an isolated database. Nine data relations compared, exact retry and reader denial, independent reconciliation. A manually reviewed fixed nullable branch memo migration applied on restored clone, unchanged baseline schema/source and financial rows. Merged 0e0273622f16f71fc48e14cea16eff8e344c99b1, identical tree. This does not establish a generic evolution planner or human productivity parity. Browser and genuine foreign-scope control candidate added separately; not verified yet.

## Browser and prospective compatible change

[Browser research 48580587352](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48580587352), job 149272911990, exact #232 head 00ed3b6205e361fb3d276a053eb9641b4dba8128: shared browser lifecycle and historical read passed, genuine b2 scope denial, portable archive including 11 files, nine data relations restored and fixed migration. [Prospective research 48581635443](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48581635443), job 149276669529, exact #233 head 378bf4564651a9b843af15f5b82335f48dceef6e: both isolated candidates pass the registered repayment-evidence probe (eight immutable original postings), actual foreign-scope fixture, shared checks, reconciliation and restart. Cumulative integration 48581635694: all 44 jobs success. Merged 35136a57307add16b192e7364421bab7a5842cd9 (identical tree). See final report for scope and limitations.
