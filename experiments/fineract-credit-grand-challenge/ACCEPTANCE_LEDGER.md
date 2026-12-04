# Frozen credit challenge — acceptance ledger (2026-12-04)

No changes to the frozen README or criteria. This is an evidence inventory, not a production readiness claim.

## Observed results and exact revisions

- Main a4e22781c40ae09bca0e07db3da2ccf8d4d42550 contains the verified #220/#221 cumulative tree; [quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263866866), [full integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263867164), and [two-target evolution rehearsal](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47263866330) passed at 2f3cd177674f566125ea0aa518d0ed5d45e2732e.
- [Full load](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47262522495) passed on both targets at 9bc953439e8a0859cd5b0becf3aa9245290e389f. See LOAD_EVIDENCE.json/md. No claim that the exact current candidate ran full load.
- #222 at fae3a7c2a9ba8bbe9ddab88aeccd53c05499d159: [integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47264154135) both credit runtime jobs passed, including CREDIT_BROWSER_HISTORICAL_READ_PASS. Global integration retry and quality succeeded; merged as 267049cbe342a35a4bf6f87dce369d875f15b1c0, whose tree equals the tested head.
- #223 at 7458ac1c85cfea50d2ef2b54c59db8eac3d01167: [quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47367686552) and [focused integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47367686524) succeeded; both credit replay jobs emitted CREDIT_DISBURSEMENT_CASH_CONTENTION_PASS, CREDIT_ALLOCATION_AND_DEFERRED_COMMIT_ROLLBACK_PASS, CREDIT_BROWSER_HISTORICAL_READ_PASS and CREDIT_DATABASE_RESTART_REPLAY_PASS. Independent reconciliation checked 8 pools, 21 loans, 75 journal commands, 248 journal rows and 7 closing snapshots per target. Merged as b67bd62b0b1f5e80f431e09d4b1497eaff9959ed.

- #224 at 252d85d6ffc0d21c8b1c24c3911ba412a0dd4e0b: [quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47371962827) and [integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47371962456) passed. Both runtime logs contain CREDIT_HTTP_SCHEDULE_BOUNDARY_PASS vectors=7, CREDIT_HTTP_WIRE_AUTHORITY_BOUNDARY_PASS, and independent reconciliation of 15 pools, 28 loans, 88 journal commands, 274 journal rows and 7 closing snapshots. Merged as 290f17860a915dd7f118779cca2e91228e20616c with identical tree.

| Gate | Observed state | Evidence / remaining gap |
|---|---|---|
| C01 | PARTIAL | HTTP customer/product/application, immutable versions, duplicate and cross-branch rejection. Pool provisioning verified on both backends in #226. Institution/branch/currency/chart and role installation candidate pending; demo identities only. |
| C02 | PASS (bounded profile) | Independent submit/approve/reject actors, same actor denial, duplicate and premature disbursement denial. |
| C03 | PASS (bounded profile) | Independent schedules and boundary vectors: minimum/maximum principal, rates/fees, half-up ties, 60 rows, dependent date overflow, exact wire and protected persisted pagination. Not exhaustive proof over all inputs. |
| C04 | PASS (bounded profile) | Two independently approved loans raced for funds sufficient for one; one 200, one 409, one set of postings/installments, zero cash and exact retry on both targets. |
| C05 | PASS (bounded profile) | Both priorities, exact payoff, partial, early/late and overpay rejection in repayment/replay witnesses. |
| C06 | PASS (bounded profile) | 1,308 differential SQL cases, actual backdating, ties, reclassification and reopen, sealed-period reversal rejection. Bounded history only. |
| C07 | PASS (bounded profile) | Opening, normalized append-only journal, independent schedule and balance reconciliation, detected one-unit drift. |
| C08 | PASS (bounded demo-auth profile) | Exact retries/divergence, scoped and role denial, unauthenticated requests, forged server-owned fields and malformed wire inputs leave all checked tables unchanged. No production identity-provider qualification. |
| C09 | PASS (bounded profile) | Immutable close reports and independent historical oracle, close/payment race, stale and sealed date rejection. |
| C10 | PASS (bounded profile) | Posting, installment insertion and deferred commit faults; unchanged persisted snapshot, same-command recovery and DB restart replay on both targets. |
| C11 | PASS (bounded profile) | Browser lifecycle and independent reader queries schedule/journal/closures on both targets; #222 and #223 merged. |
| C12 | PASS (bounded profile) | 1,308 cases cross-checked against independent sequential reference and Python oracle; real SQL mutation reduced 5 events to 1 in 6 attempts, one-deletion minimal, original SQL passes. |
| C13 | PASS on measured revision | 118,042 counted rows, 100 simultaneous logical clients, 10,000 financial events, 1,000 retries, zero failures/deadlocks; full independent reconciliation. |
| C14 | PASS (bounded profile) | Both targets checkpoint/evolution/unsafe-policy denial and portable archive recompile, restore into separate database, boot and compare 13 financial tables/views, exact retry, reader denial and independent reconciliation. |
| C15 | NOT_RUN | No matched conventional implementation or prospective effort measurement. |

## Verified contention and fault probes

The existing two-target HTTP runner now races two separately approved loans for a fund with enough cash for only one; requires one 200, one 409, zero remaining cash, exactly one set of installments/postings and exact retry. Also injects a failed installment write and a deferred constraint trigger at transaction commit; verifies the persisted snapshot is unchanged and the identical command can succeed after removal. These are disposable-only interventions, not generated production code. Final independent reconciliation includes the new loans and pools.

## Verified schedule extrema and hostile wire admission

C03/C08 passed the bounded frozen criteria on #224 on both targets. New real HTTP witnesses use the independent Python oracle for minimum and maximum principal, 60 installments, zero and maximum rates/fees, below/at/above half-up ties, principal smaller than installment count, last permissible due date and dependent date overflow with unchanged persisted snapshot. They also read every persisted schedule row across the 50-row page boundary, retry exact disbursement, and test unauthenticated/forbidden requests, forged server-owned fields, malformed monetary strings and divergent replay. No new workflow; existing credit replay runtime jobs execute the witnesses. C08 production identity qualification is still separate. No production qualification or unbounded mathematical proof is implied.

## Next candidate — portable archive and isolated recovery (C14)

Verified by #225: package the sealed generated app and runnable binary without local credentials/caches, recompile extracted TypeSpec and compare canonical IR/OpenAPI, verify source and Passport, detect seal tampering, restore a verified database checkpoint into a fresh Compose project, boot from relocated files, repeat exact historical command and reader denial, compare 13 tables/views before and after restore and reconcile independently. Reuse existing credit replay runtime jobs. This verifies relocatable delivery, not signed provenance or bit-reproducible compilation of binaries. C14 passed on both targets at 5b65a0611d5b3254938f6a57036bdb4a5a16ab6a (quality [47377937317](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47377937317), integration [47377937463](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47377937463)), merged as 88f9499da2c70753b260b260548c96bcad04449d with identical tree. Native minimizer control and all 1,308 differential vectors passed in the same integration run.

## Next candidate — scoped zero-balance pool provisioning (C01)

Verified #226: generate createCashPool using existing closed creation grammar with a composition guard tied to opening and period profiles. Only an empty pool, independent authority, immutable identity and unsealed period; no cash until opening posts the journal. Reject forged balance/date, unauthorized actor, duplicate and divergent retries. Browser and load create pools through generated commands. Institution/branch and identity provider provisioning remain operator-managed; currency and chart fixed for this profile. Both targets emitted CREDIT_SCOPED_POOL_PROVISIONING_PASS at fd81d678bec1e26d0e5e6c38e6c3fdc17e3f6abf ([quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47379788634), [integration](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47379788838)); merged as 6f6f92ea0cc15b9f69683fdee2a1845caf2c0639 with identical tree.

## Installation profile candidate (C01)

NOT_RUN: explicit synthetic institution, fixed XTS currency/two minor digits, normalized chart, branch roots and role/scope declarations. Validate against sealed compiled IR, reject unsafe or mismatched profiles, install exact branch roots transactionally, require idempotent replay and all seven restrictive FKs, verify actor-specific scope over HTTP. Initial replay registry data now uses generated HTTP; historical approved loan vectors remain seeded, with full origination separately exercised through browser and load. Deployment profile is operator-managed, not a general production institution/identity administration UI. C01 stays PARTIAL until exact candidate passes and the bounded interpretation is reviewed.

## Comparison protocol (C15, registered before measurement)

Do not compare generated LOC or use earlier retrospective work as a timed conventional control. Freeze the public contract and independent tests, same PostgreSQL and target/runtime versions, same auth profile, equal resource limits, same deterministic workload and required security/rollback checks. Implement a handwritten conventional reference without importing ProtocolIA compiler/planner, generated SQL or the independent oracle into runtime. Use the oracle only from the external acceptance driver. Prefer one matched target first; if only one is executed, report one target, not two. Record prospectively active engineering effort, test/debug/review effort, tool costs, failed attempts, elapsed CI time, and runtime metrics separately. Include all essential acceptance tests; compare only after correctness on the matched scope, reporting any uncovered criteria. Repeat performance measurements on equivalent hosts and distinguish auth overhead from transaction performance. If the reference is built by the same agent with knowledge of prior solution, label the comparison non-blinded and do not generalize to human productivity. No result is claimed until the control and measurements exist.
