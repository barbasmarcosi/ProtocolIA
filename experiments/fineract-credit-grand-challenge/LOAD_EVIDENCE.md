# Full generated credit load evidence

Exact tested candidate: `9bc953439e8a0859cd5b0becf3aa9245290e389f`. [GitHub Actions run #47262522495](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47262522495), both target jobs concluded success. This is evidence for C13 on that candidate only, not a claim that all acceptance criteria or a later commit passed.

| Measure | NestJS | modular-spring |
|---|---:|---:|
| Logical HTTP clients | 100 | 100 |
| Loans | 1,000 | 1,000 |
| Payment/reversal commands | 10,000 | 10,000 |
| Persisted rows (counted tables) | 118,042 | 118,042 |
| Installment rows | 60,000 | 60,000 |
| Journal rows | 42,020 | 42,020 |
| Committed outcomes | 15,022 | 15,022 |
| Exact retries | 1,000 | 1,000 |
| Failed requests | 0 | 0 |
| Deadlocks | 0 | 0 |
| Workload duration | 58.451 s | 314.020 s |
| Disbursement p95 | 424.62 ms | 2499.75 ms |
| First payment round p95 | 798.15 ms | 2456.42 ms |
| Reversal round p95 | 841.79 ms | 2509.90 ms |
| Independent journal + close reconciliation before/after DB restart | pass | pass |
| Exact historical retry and unchanged app container identity | pass | pass |

Raw phase metrics and verified log markers are captured in LOAD_EVIDENCE.json. The metrics line precedes reconciliation; its pending status is preserved rather than overwritten. The subsequent markers and successful job conclusions establish the final verification. Both hosts reported four logical CPUs, but memory and kernel/host differed. Basic demo authentication and runtime overhead are included; no controlled framework ranking or productivity multiplier is warranted. No production service or funds. The run contains a structural institution seed and bounded histories (ten events per loan); it does not establish unbounded event histories or 100 distinct authenticated users.

C14 remains pending until verified checkpoint, isolated rehearsal, deployment on existing volume and old-row equality pass on both targets. C15 remains pending: perform matched conventional implementation only after correctness, with the frozen contract, same independent tests, hardware, workload and accounting rules. Separate authoring, review/debugging, generation, test and runtime costs; include failures and rejected attempts. Do not use generated LOC as productivity.
