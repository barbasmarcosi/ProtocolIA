# Credit replay boundary

Extends the cumulative disbursement fixture with contract-declared historical payment and reversal commands. Same scoped resource graph and outcome storage; sequence and received are locked state, schedule is exact and declarative, posting differences are append-only. No separately seeded replay book. Both operations must agree on the shared history profile. Initial fixture data is operator-seeded; period close, full origination, read-side per-event allocation and unified ledger remain outside this slice. Candidate requires actual two-target runtime verification.

## Period close candidate

The contract now declares a separate period command on the same scoped cash pool. It seals the current business day, advances exactly one day, uses the existing immutable command outcome for idempotency, and shares the pool lock with repayments and reversals. The generated tests cover unauthorized close, stale/future date, sealed payment and reversal, close/payment concurrency, and the mobile form. This is a day-boundary primitive, not yet the required delinquency snapshot or unified accounting report. All results remain pending until both generated targets pass.
