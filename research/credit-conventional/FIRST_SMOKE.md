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
