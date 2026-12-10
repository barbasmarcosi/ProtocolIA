# History index evidence and generic candidate

PR #235 exact head 100bb0aef941266b00f0a225b9fc980410d6e914; [research 48593113437](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48593113437), job 149318225452. Quality 48593106919 and integration 48593113749 passed; merged 69b4d7e7a35b9d7906901d92f2beaabbd7f65210 with identical tree.

| Pair | Baseline ms | Disposable index ms | Ratio | Baseline event ms | Index event ms |
|---|---:|---:|---:|---:|---:|
| 1 | 41965 | 36974 | .881068 | 36702 | 32160 |
| 2 | 41929 | 35833 | .854611 | 36714 | 31028 |

Mean paired ratio .86783946 (13.216% lower duration). All four full loads and independent pre/post-restart reconciliations passed, same rows, zero workload failures/deadlocks. Post-load history aggregation median 4.187/4.331 ms baseline vs .175/.175 indexed, 1129/1128 vs 17 shared hit blocks, sequential scan discards 15022 records vs index scan discards zero, 392–416 KiB index. Sample first-round p95 worsened in pair 1; last round improved in both. Plans and raw metrics stored in run artifact. Isolated lookup speedup is not whole-system speedup.

Promote a single expression index per validated replay anchor parameter, sorted and deduplicated; deterministic safe bounded name derived injectively from the validated ASCII parameter. No domain names in generator. Non-replay graphs unchanged. Fresh generated NestJS and Spring schema only; existing sealed deployments do not automatically receive it. No claim of approved in-place migration. Existing metadata-only evolution within the same new generator revision must still pass; explicit upgrade path for previously built artifacts is separate. Historical frozen research jobs intentionally refuse source drift; rerun at historical revisions or use new candidate benchmark which builds a detached frozen worktree. No alteration of earlier reference.

New candidate benchmark verifies exact schema delta, dependency lock and same full workload on same runner, two alternating pairs. Candidate not yet measured. No new workflow; opt-in job in research.

First generated candidate a3b099fa5c2819182237271c18c789859f8ddd38 failed before workload: Passport's reviewed import allowlist rejected the new node:crypto edge (quality 48594928963, integration 48594936981, research 48594936702). The protection worked as intended. Replace the unnecessary hash with a validated ASCII parameter plus fixed prefix (at most 38 bytes, no truncation or collision between keys), leaving the allowlist unchanged. No measured result from the failed attempt.

Generated index candidate 15aaaa40b5b2e8c141c0496903af9af3cf9e5b4f passed [quality 48596410125](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48596410125), [all 44 integration jobs 48596416753](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48596416753), and [paired full research 48596416485](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48596416485), job 149330193516. Exact schema delta verified. Pair 1 baseline 80536 ms vs indexed 70170 ms; pair 2 81600 vs 70590 ms; mean ratio .868180452 (13.182% improvement). Event duration 70283 vs 60629 and 71059 vs 60959 ms. All reconciliation/restart checks passed. Different absolute runner times than #235, compare within paired run only. Merged 8ab15287d59dbbeffea31c1ce8fbb353d74b7298 identical tree.
