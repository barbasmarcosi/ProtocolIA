# Ordered replay candidate — C06 preparation

A generic interval-allocation SQL projection, not a loan-specific runtime.
Given ordered obligation slots and append-only pay/reverse events, it derives
current allocations by effective day and committed sequence. An event's range
intersects the ordered slot ranges; exact numeric lengths give allocations.
Original event identities are unchanged, and the result can be re-derived.

The binder enforces closed shapes, bounded rows, canonical integer strings,
unique IDs and sequences. SQL rejects future/pre-start events, missing or later
reversal targets, duplicate reversal, sealed reversal, and historical overpay.
The test-only Python oracle remains independent. Differential probes cover both
priority policies, effective-date reordering, reversal and a nonfinancial
allocation witness. No mutation, authentication, event admission, period-close,
journal persistence, automatic closure or backend integration is claimed.
The bound is 180 slots/256 events for the witness; larger histories require a
separately validated strategy. C06 remains partial until both generated runtimes
persist events atomically and append compensating accounting entries.
