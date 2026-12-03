# Library circulation — third-domain boundary study (registered 2026-12-03)

Engine frozen at merged CoCoME baseline 59e5d59c38cf003a87d3432fed6f2789e8cfd296. Open311 experiments are separate. No compiler/adapter/template implementation review for this domain has been performed in this study before registering these cases. Domain selection is not blinded; the researcher knows previous results. This is a semantic benchmark derived from real public policies, not an official Toronto Public Library implementation or certification.

## Source snapshot (public HTML, inspected 2026-12-03)
- https://tpl.ca/help/borrowing-materials/ — standard books 21 days, up to three renewals; magazines 7 days, two renewals; reference not loanable; maximum 50 simultaneous checkouts.
- https://tpl.ca/help/renewing-materials/ — renewal date resets from actual renewal date, not former due date; maximum renewals, expired membership and unfillable waiting-list demand can prevent renewal; noneligible copies do not satisfy holds.
- https://tpl.ca/help/placing-holds/ — valid card, max 100 holds, books holdable but magazines/reference not; position on title waiting list, cancellation, pickup window of seven days.
- https://tpl.ca/policies-and-terms-of-use/circulation-and-collection-use/ — renewal depends on available copies and permitted count.

## Fixed scope and decisions
One branch, physical ordinary books, magazines and reference material; synthetic adult member cards only. Day arithmetic on integer local calendar days for deterministic tests; card valid through expiry day inclusive, pickup valid through deadline inclusive. These boundary rules and local ordering below are benchmark decisions, not claims about the institution's internals. Exclude money, messaging, holidays, interbranch transport, exceptional patron classes and loss. Server clock or injected test clock must determine dates; normal clients cannot forge dates/counters/availability/state. Holds FIFO by server-issued sequence (ties not possible), on title, no jumping the queue. Pending and ready holds count toward 100. Returned eligible copies satisfy oldest pending hold atomically; ready copy reserved to that member until pickup, cancellation or expiry. Only eligible available unreserved copies satisfy pending holds; reference copies cannot. No renewal after return. Loan issuance, return, renewal, allocation and quota checks must be atomic, including races. Define normalized error reasons independently of HTTP. No partial effects on rejected commands.

## Fixed acceptance matrix (all NOT_RUN)
| ID | Observable outcome | Provenance |
|---|---|---|
| L01 | Register titles, physical copies, members; reject dangling references and duplicate identities | inferred prerequisite |
| L02 | Active member borrows available book, due day today+21; magazine today+7; reference and expired card denied | borrowing/renewing pages; checkout card decision |
| L03 | At 49 active loans two concurrent checkouts by same member result in one success and 50 loans; same-copy race also only one | 50 limit + consistency test |
| L04 | Renew book three times, magazine twice; due = renewal day + original period, never old due + period; fourth/third rejected; expired card rejected | borrowing/renewing pages |
| L05 | Waiting hold with no eligible available copy blocks renewal; another eligible free copy allows it; reference/ready copy cannot satisfy outstanding demand | renewing page |
| L06 | Hold on book succeeds, magazine/reference rejected; duplicate member/title hold or already borrowed title rejected; expired card rejected | placing holds page |
| L07 | At 99 counted holds two concurrent holds result in one success; total <=100 | placing holds page + race test |
| L08 | Return releases copy, allocates oldest eligible pending hold; non-owner checkout rejected; pickup consumes hold and creates loan in one transaction | local FIFO/atomic interpretation |
| L09 | Ready hold pickup at deadline allowed, day after deadline not; cancellation/expiry releases copy to next eligible member; repeat release cannot allocate twice | seven-day window + local allocation decisions |
| L10 | Concurrent renew versus hold allocation or return cannot create an invalid final state; rejected actions leave loan/hold/copy counters unchanged | consistency test |
| L11 | Authorized clerk browser workflow: checkout → hold → return → pickup; reader cannot mutate; persisted outcome and actor audit verified | experiment-specific UI and access |
| L12 | Same reviewed contract generates both targets, frozen core unchanged, all unsupported requirements explicitly reported | research gate |

Report per-case PASS/FAIL/UNSUPPORTED/NOT_RUN, never a pass for mere schema generation. Preserve first-attempt failures and all registered cases, including hard ones. If a full frozen-core build is impossible, prove the gap via minimal compiler/adapter probes before proposing generic capability changes. A partial app must not expose unsafe checkout or hold actions; no replacement by hand-written domain runtime inside the experiment. No coverage percentage until each case's constituent assertions is defined and executed. Separate any subsequent engine implementation into a new phase. Measure authoring/verification effort separately from CLI time; no savings claim without matched conventional control.
