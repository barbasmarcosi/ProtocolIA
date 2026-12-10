# First matched smoke — observed evidence

Exact tested control f47d89ed4c93ced22f29736455fd7c45e4112be3. [Research run 47384152473](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47384152473), job 145219893258. Same runner, 4 logical CPUs, 16.76 GB memory; conventional first, generated second.

| Metric | Conventional | Generated NestJS |
|---|---:|---:|
| Workload duration ms | 1016 | 1271 |
| Loans / logical clients | 10 / 5 | 10 / 5 |
| Events | 30 | 30 |
| Counted persisted rows | 842 | 842 |
| Failures / deadlocks | 0 / 0 | 0 / 0 |
| Round 0 p95 ms | 23.97 | 88.49 |
| Round 1 p95 ms | 21.48 | 65.95 |
| Round 2 p95 ms | 21.48 | 76.21 |

Both independently reconciled and recovered after DB restart. One run, not an estimate of general performance. Different auth implementation, unverified transitive locks, fixed order, small workload and incomplete control feature parity. No human effort measurement. The initial smoke's generated duration is 25.1% greater; no optimization to the frozen candidate or inferred productivity multiplier. C15 remains PARTIAL.

The integration failure was unrelated Maven Central HTTP 429, not a comparison failure. Retried failed jobs only.

## Paired smoke with shared dependency lock

Exact tested head a6ee0d93a172e7884965a0620d441ac93719ed92; [research run 47387452148](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47387452148), job 145231511264. All four fresh runs passed the shared historical read, role, wire and deferred-commit rollback probe, independent reconciliation and DB recovery. Each counted 842 rows with zero failed requests or deadlocks. Both pairs use the same generated dependency lock.

| Pair (execution order) | Conventional ms | Generated ms | Generated/conventional |
|---|---:|---:|---:|
| 1 (conventional first) | 902 | 1143 | 1.2672 |
| 2 (generated first) | 905 | 1136 | 1.2552 |

Mean paired ratio 1.261216. Payment/reversal p95 ranges: conventional 17.29–21.41 ms, generated 51.56–92.20 ms; disbursement p95 ranges overlap (65.39–70.84 ms). Not a general performance estimate. Same runtime dependencies, different auth and storage implementation, two small pairs, no human effort conclusion. Main merged tree identical at 94c1bf5227935b6a8efba6b9fff8abe64cc0a723. Next registered test is the identical full workload (1000 loans, 100 logical clients, 10000 events), both orders, both independent reconciliations. C15 remains PARTIAL.

## First full attempt — incomplete, not a paired result

[Research run 47394322504](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47394322504), head 38c25d72cb42dd4edc96a91edf40f76cca651bc3, job 145255672277. Conventional load completed in 14827 ms: 1000 loans, 100 peak logical clients, 10000 financial events, 1000 exact retries, 60000 schedule rows, 42020 journal rows, 15032 outcomes, 118052 counted rows, zero failed workload requests/deadlocks. Shared negative and historical acceptance passed. Then the orchestration process encountered UND_ERR_SOCKET before the independent reconciliation marker. No generated candidate ran in this attempt. Do not use this number to compute a paired ratio or promote acceptance.

Recovery candidate: prevent idle socket reuse across blocking subprocesses in non-timed verification requests, consume health responses, label verification phases, emit bounded service state on failure, and allow the same bounded exact-replay recovery window after database restart as the generated runner. The measured load driver, domain logic, database schema and frozen sources are unchanged. Stale HTTP keep-alive is a hypothesis, not a demonstrated cause; rerun full paired workload to verify.
