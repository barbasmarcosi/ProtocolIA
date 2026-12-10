# Credit grand challenge — final bounded experimental disposition

2026-12-10. Frozen requirements: [README.md](README.md). Evidence index: [ACCEPTANCE_LEDGER.md](ACCEPTANCE_LEDGER.md). This report closes the observed experimental series, not the entire C15 claim or production readiness. 14/15 gates bounded PASS, C15 PARTIAL.

## Generated system

One contract, exact arithmetic, immutable journal, scoped maker/checker, transactional persistence, generated browser, two backends (NestJS and modular Spring), independent oracle and differential minimization, bounded full load, recovery, portable delivery and guarded compatible evolution. The last verified frozen candidate is 79a8b57cc5e48055368e5c0b0d0b45945cc7dd98; older two-target full workload and evolution evidence are at distinct revisions (see ledger). No production funds, production IdP, regulatory certification, universal correctness proof or Fineract compatibility.

## Matched conventional workload

[Full paired research 47399481154](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/47399481154), exact head be5c353569bac4ade6678ec8b48908b041259253, frozen generated candidate unchanged. Same runner, locked JS dependencies, fresh databases, reversed order, seed 923104.

| Pair | Conventional (ms) | Generated NestJS (ms) |
|---|---:|---:|
| 1 | 14759 | 42873 |
| 2 | 14091 | 42962 |
| Mean | 14425 | 42917.5 |

Mean paired ratio 2.976884. Four runs: 4000 loans, 40000 events, 472208 counted rows summed across independent databases. 100 logical clients per run, no workload failures/deadlocks; independent reconciliation before/after restart, negative authority and fault checks passed. Small smoke mean paired ratio 1.261216. First full attempt failed outside timed load and remains in FIRST_SMOKE.md. Payments/reversals dominate the observed difference; closure and retry p95 favor generated. Distinct auth and storage architecture, two pairs, no causal claim. Do not optimize the frozen evidence retrospectively.

## Conventional functional extensions

- [48564499517](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48564499517): portable source/dump restore, fixed reviewed nullable metadata migration on isolated clone, unchanged financial rows.
- [48580587352](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48580587352): same Playwright lifecycle as generated, actual b2 foreign record/role denial, restore including 11 files, fixed migration. Head 00ed3b6205e361fb3d276a053eb9641b4dba8128.
- [48581635443](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48581635443): registered API-only change, original repayment evidence retained after reversal, both candidates passed shared acceptance with exact eight entries and real foreign records. Each reconciled 3 pools, 11 loans, 43 journal commands and 146 journal rows before/after restart. Not complete conventional parity of every frozen boundary, concurrent race and oracle vector; the shared test scope is narrower than generated's entire suite.

## Prospective change-cost proxy (not productivity)

Registration 5e238dd54e3c8935c60c3289e581f8e2171556af; implementation commits generated 339e1a31175ac83fe777e6e6a0af82e8d6aee764 and conventional 3033bc67a87e7bc0b26459098953df2f56ba3e20. Git compare stats: generated 1 file, +4/-0; conventional 2 files, +5/-1. One candidate implementation commit each. Shared harness excluded for both. No observed failed prospective acceptance runs before the first passing run. Small differences in manual edit surface, not a meaningful speed multiplier. The task intentionally fits an existing generic history primitive; the conventional control also reuses existing scoped history infrastructure. The generated change does not modify engine, adapter, base schema or production reference contract; variant is built separately.

Measured CI wall times on that single run: generated build 15.52 s; generated acceptance/cleanup 55.28 s; conventional acceptance/cleanup 20.22 s (includes its image build; generated build separate). These are not equivalent implementation-time measurements or active engineering effort, and setup/build stages differ. No reliable human hours, agent token/cost ledger, or initial construction control. Same agent, nonblinded. C15 PARTIAL as originally defined. Evidence supports reusable abstraction for this compatible change, not a general human productivity claim.

## Integration and limitations

Cumulative #233 head 378bf4564651a9b843af15f5b82335f48dceef6e passed [quality](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48581630719), [all 44 integration jobs](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/48581635694) and research. Merged exact tree as 35136a57307add16b192e7364421bab7a5842cd9; #232 closed as ancestor/superseded (standalone Maven Central HTTP 429). Earlier scheduled regression 47754701884 on old main also failed dependency resolution; not rewritten as PASS.

## Decision

Retain this benchmark as a frozen reference. Do not spend further effort making an artificial conventional mirror merely to claim 15/15. Separate next engineering work: profile the actual generated replay at the database and request levels; find measurable hotspots and test hypotheses on a new candidate, then repeat the same independent acceptance and paired full load without changing benchmark rules. Only broaden a productivity claim via fresh, independently selected matched tasks with instrumented prospective effort, multiple agents/developers and explicit cost accounting.
