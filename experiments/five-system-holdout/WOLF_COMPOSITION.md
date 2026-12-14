# Shared intervals: composed candidate (implementation, validation pending)

This change adds an optional sixth argument to the existing grouped
`@nonOverlapping` declaration: a single explicit absent-member symbol outside
the occupancy alphabet. It is allowed only for a one-hop immutable source
whose integer endpoints are both optional. The SQL CHECK requires both
endpoints to be absent exactly for that symbol, otherwise both must exist and
be ordered. Absent entries generate no occupancy rows. Deletion checks the
source rather than accepting arbitrary missing projections. Timed entries keep
the existing GiST exclusion and immutable-source trigger protections.

The grouped-interval and compound-reference profiles can now compose with
the existing protected view, text import/export and document reset primitives.
Import must share ordinary-create authority and must not target a projected
participant or a compound-reference child. Reset may delete through normal
triggers but cannot assign protected fields. Compound tuple patterns must
agree on both sides; the existing FK and read/write constraints remain.
The composed WolfScheduler contract combines menu, files, derived course
reference, grouped occupancy, final view and reset without generated source
edits. This candidate deliberately uses common read/write grants for occupancy
participants as in the original grouped witness.

## Remaining work

- Compile the candidate and run on both actual backends before merging.
- Check real PostgreSQL races, deletion/reset of absent and timed participants,
  file import failures, grant denials and view projection.
- Existing `hhmm` codec represents the numeric minute without conversion.
  Source CSV end times are inclusive; the internal interval is half-open.
  Explicit inclusive-end conversion is not yet implemented, so original file
  and boundary semantics are not fully bound.
- Replay the unchanged original acceptance criteria and browser/file flows.
  The candidate is not approved. No original rubric or historical result
  has been modified; this branch has not launched full regression.
