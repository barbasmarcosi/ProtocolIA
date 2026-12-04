# Frozen credit challenge — acceptance ledger (2026-12-04)

No changes to the frozen README or criteria. This is an evidence inventory, not a production readiness claim.

## Observed results and exact revisions

- Main a4e22781c40ae09bca0e07db3da2ccf8d4d42550 contains the verified #220/#221 cumulative tree; [quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263866866), [full integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263867164), and [two-target evolution rehearsal](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263866330) passed at 2f3cd177674f566125ea0aa518d0ed5d45e2732e.
- [Full load](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47262522495) passed on both targets at 9bc953439e8a0859cd5b0becf3aa9245290e389f. See LOAD_EVIDENCE.json/md. No claim that the exact current candidate ran full load.
- #222 at fae3a7c2a9ba8bbe9ddab88aeccd53c05499d159: [integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47264154135) both credit runtime jobs passed, including CREDIT_BROWSER_HISTORICAL_READ_PASS. Global gate initially failed on unrelated Chromium installation timeout; retry requested. Do not conflate credit success with global success.
- The new contention/fault probes below are proposed, NOT_RUN until their own exact candidate succeeds.

| Gate | Observed state | Evidence / remaining gap |
|---|---|---|
| C01 | PARTIAL | HTTP customer/product/application, immutable versions, duplicate and cross-branch rejection. Structural branch/pool setup and demo credentials remain provisioned; no complete institution/role/currency administration. |
| C02 | PASS (bounded profile) | Independent submit/approve/reject actors, same actor denial, duplicate and premature disbursement denial. |
| C03 | PARTIAL | Exact independent schedules, rounding, dates and typed contract checks on both runtimes; no exhaustive proof over every allowed amount/rate/count/date. |
| C04 | PARTIAL | Exact disbursement, duplicate and cash guard previously tested; new real competing loans sharing insufficient cash probe NOT_RUN. |
| C05 | PASS (bounded profile) | Both priorities, exact payoff, partial, early/late and overpay rejection in repayment/replay witnesses. |
| C06 | PASS (bounded profile) | 1,308 differential SQL cases, actual backdating, ties, reclassification and reopen, sealed-period reversal rejection. Bounded history only. |
| C07 | PASS (bounded profile) | Opening, normalized append-only journal, independent schedule and balance reconciliation, detected one-unit drift. |
| C08 | PARTIAL | Exact retries and divergence, scoped/role denial, typed binding; load uses synthetic demo identities, not a production identity-provider qualification. |
| C09 | PASS (bounded profile) | Immutable close reports and independent historical oracle, close/payment race, stale and sealed date rejection. |
| C10 | PARTIAL | Posting injection rollback and recovery before/after restart proven; new allocation and deferred commit failure probes NOT_RUN. |
| C11 | PASS on #222 candidate | Browser lifecycle and independent reader queries schedule/journal/closures on both targets. Global merge pending at observation. |
| C12 | PARTIAL | Independent deterministic oracle, 1,308 differential cases plus actual persisted reconciliation. Automated minimization of failing traces not established. |
| C13 | PASS on measured revision | 118,042 counted rows, 100 simultaneous logical clients, 10,000 financial events, 1,000 retries, zero failures/deadlocks; full independent reconciliation. |
| C14 | PARTIAL | Both targets checkpoint, verified rehearsal, unsafe policy denial, unchanged old financial rows, V1 baseline and portable Passport. Separate distributable archive handoff/restore acceptance not established for this exact fixture. |
| C15 | NOT_RUN | No matched conventional implementation or prospective effort measurement. |

## Next acceptance probes

The existing two-target HTTP runner now races two separately approved loans for a fund with enough cash for only one; requires one 200, one 409, zero remaining cash, exactly one set of installments/postings and exact retry. Also injects a failed installment write and a deferred constraint trigger at transaction commit; verifies the persisted snapshot is unchanged and the identical command can succeed after removal. These are disposable-only interventions, not generated production code. Final independent reconciliation includes the new loans and pools.

## Comparison protocol (C15, registered before measurement)

Do not compare generated LOC or use earlier retrospective work as a timed conventional control. Freeze the public contract and independent tests, same PostgreSQL and target/runtime versions, same auth profile, equal resource limits, same deterministic workload and required security/rollback checks. Implement a handwritten conventional reference without importing ProtocolIA compiler/planner, generated SQL or the independent oracle into runtime. Use the oracle only from the external acceptance driver. Prefer one matched target first; if only one is executed, report one target, not two. Record prospectively active engineering effort, test/debug/review effort, tool costs, failed attempts, elapsed CI time, and runtime metrics separately. Include all essential acceptance tests; compare only after correctness on the matched scope, reporting any uncovered criteria. Repeat performance measurements on equivalent hosts and distinguish auth overhead from transaction performance. If the reference is built by the same agent with knowledge of prior solution, label the comparison non-blinded and do not generalize to human productivity. No result is claimed until the control and measurements exist.
