# Credit replay boundary

Extends the cumulative disbursement fixture with contract-declared historical payment and reversal commands. Same scoped resource graph and outcome storage; sequence and received are locked state, schedule is exact and declarative, posting differences are append-only. No separately seeded replay book. Both operations must agree on the shared history profile. Initial fixture data is operator-seeded; period close, full origination, read-side per-event allocation and unified ledger remain outside this slice. Candidate requires actual two-target runtime verification.
