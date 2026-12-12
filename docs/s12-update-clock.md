# S12.4 candidate — transactional update clock
`@serverTimestamp` or `@serverTimestamp("create")` retains its insert-only semantics; `@serverTimestamp("update")` initializes on insert and maintains an update clock. Initial bounded profile: exactly one create and one update clock, an explicit public mapped read pair, protected ordinary create and one protected identity-keyed patchFields over a required nonunique nonreference string published by both reads, exact one-field HTTP DTO and full-row protected response. Existing write capability is reused. Both adapters emit the same BEFORE UPDATE trigger. Changed content and timestamp commit atomically; no-op and failed writes preserve the prior timestamp; clock is nondecreasing via greatest(old, truncated database clock), not a unique version or optimistic lock. Created time stays unchanged on update. API rejects attempts to supply clock fields. No support for arbitrary multi-field writes, nullable patch targets, alternate mutation families, or direct privileged insert control. Existing creation-only contracts retain the original IR. New functional witness and fast selection; external RealWorld acceptance not claimed.
## S12.5 — Clearing a published text field

A protected clocked PATCH may also bind one required, unconstrained
`string | null` property. The DTO must preserve nullability. Sending
`{"description":null}` clears it, omitting it is invalid, and repeating
the clear preserves the update clock. This exception requires the same
paired publication and write authority as S12.4. It does not enable
unaudited nullable PATCH on ordinary entities.

The existing S12 clock scenario exercises both profiles in one app per
target. Concurrent PATCH responses must each describe their own write.
Nest uses UPDATE RETURNING for clocked changes and Spring reads inside
the dispatch transaction. Concurrent changes still use last-writer-wins.
