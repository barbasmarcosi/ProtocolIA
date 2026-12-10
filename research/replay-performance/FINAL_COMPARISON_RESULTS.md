# Direct benchmark results

Verified head 3b925af1b7164322a88d99d4797e4160ae3eba99: [research 48612704211](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48612704211), job 149389225370, quality 48612695655, integration 48612704469. Merged 3b8f0f116d116385702d3e18ba0536709a2093bb identical tree. Earlier run cancelled before measurement after correcting sealed contract paths.

| Block | Conventional ms | Original ms | Optimized ms |
|---|---:|---:|---:|
| 1 | 15044 | 44789 | 27371 |
| 2 | 14266 | 46452 | 27261 |
| 3 | 14331 | 45375 | 27752 |
| Mean | 14547 | 45538.667 | 27461.333 |

Mean within-block ratios: optimized/original .6031960184 (39.6804% reduction), optimized/conventional 1.888934927, original/conventional 3.133182260. Reduction of excess time ratio (3.133182260-1.888934927)/(3.133182260-1) = 58.33%. Nine fresh full runs, 9000 loans, 90000 events, 1062468 counted rows across independent databases, 18 independent pre/post-restart reconciliations, zero workload failures/deadlocks. Raw phase metrics retained in run artifact. Same locked dependencies and contracts; one runner, three balanced blocks, NestJS only. Not a general speed or human productivity claim. Still 88.9% higher time than conventional. Historical evidence unchanged. Freeze this result and move to a distinct holdout rather than tune indefinitely.
