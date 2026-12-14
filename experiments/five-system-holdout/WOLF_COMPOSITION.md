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
- Implemented `hhmmInclusiveEnd`, an explicit codec on ordered bounded integer endpoints, with +1 at import and -1 at export (including 2359 ↔ 1440). The original `hhmm` codec is unchanged. Runtime validation remains pending.
- Replay the unchanged original acceptance criteria and browser/file flows.
  The candidate is not approved. No original rubric or historical result
  has been modified; this branch has not launched full regression.

## Focused validation

`run-wolf-composed.mjs` rebinds the historical 17 API scenarios byte-for-byte
except for the target, canonical reference input and final response envelope
at the transport boundary. Adds the previously unexecuted UC10 exact export
assertion and a separate PostgreSQL composition witness: empty occupancy after
reset, absence and deletion, inclusive midnight edge, invalid import, concurrent
cross-entity conflict, reader denial and reuse. Ten original browser groups remain
NOT_RUN. The existing dual-target semantic integration job runs the candidate
only when relevant or in full regression. Shared kernel changes retain existing
technical baseline; no new workflow or credit family dispatch. Do not claim
approval until the original browser groups are verified as well.

## Actual first run (2026-12-14)

[Integration 49204967884](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49204967884), merge SHA `f26c566c79e2e3ab69982d618667f367014697d4`: both targets generated successfully, 17 API criteria passed, one failed, ten browser criteria not run. Supplemental PostgreSQL composition passed in both targets. The Nest report in artifact 16713389122 identifies UC1.import: two skipped rows rather than one. The original valid input contains `910`, which the previous four-digit-only codec rejects. Numeric HHMM input now accepts one to four digits (bounds for hours and minutes unchanged); export remains canonical four digits. The frozen scenario is untouched. Revalidation is required.

## Browser presentation increment (unverified)

The declarative `clockMinute` and `clockInclusiveEnd` controls retain minute integers on the wire while displaying 12-hour clock text and editing with native time inputs. Projection formatting resolves declared field paths through the IR, not key-name conventions. The composed candidate declares a catalog browsing task. Its existing task-menu browser probe now covers file input, metadata details, timed event creation, final view, missing-record export retry and download on the same generated application. The existing historical Coffee/Wolf probes remain compatible with their prior wire values. This is supplemental browser evidence, not approval of the ten frozen browser groups: startup/file cancellation and save-dialog behavior, exact conflict messages, arranged display and other original interaction details still need review. No extra workflow added.

## Validated API, remaining browser work

[Integration 49205814404](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49205814404), actual merge SHA `f3c10c19490ba545b8e1354b64fbfd1aa161fa6e`: 18/18 API on both targets, zero failures, PostgreSQL composition PASS. This is focused evidence, not full regression; broad persistence changes are held until a single final full run under docs/CI.md. The presentation stack is based on the validated kernel branch so its PR diff is only the reviewed UI increment. It selects the existing CoffeeMaker and composed Wolf witnesses plus quality; unknown or mixed kernel paths fall back and explicit full still wins. File loading clears previous text and guards against stale callbacks and premature confirmation. Eight browser groups have explicit per-criterion markers gated by the complete real browser run; UC1.file and UC10.file stay NOT_RUN until startup/retry/exit and actual save failure/cancellation parity are verified. No approval is inferred from code alone.

## File lifecycle increment

[Integration 49207619430](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49207619430), SHA `074be2ae0474674c467120810e56097733e13d2a`, verified CoffeeMaker 30/30 and WolfScheduler 26/28 on both targets. This follow-up adds explicitly declared startupWhenEmpty and saveFile modes. The startup task checks authorized listPage data, opens only when empty, allows logout on exit and rejects an entirely invalid import. Export prepares bytes before opening the native picker; failure/cancel leaves the bytes available to retry and never performs a write to the domain. Browsers without the native API use ordinary downloads with truthful feedback. The new controlled browser witness injects host errors and picker return values, exercises actual file reading, OPFS file writing, and real download fallback, and verifies identical persisted schedule state. It does not exercise the actual OS file dialog; a native manual review remains distinct from controlled headless browser acceptance. Existing API scenarios remain frozen. This branch still requires actual CI results and full regression before merging the broad kernel to main.

## Result of file lifecycle acceptance and combined integration

[Run 49208666097](https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49208666097), merge SHA `f765497d993ac176de6741c817d041070892d4d8`: NestJS 28/28, Spring 28/28, no failures, composition PASS on both. Quality, Research and focused Integration all green. File errors were injected at host boundaries; actual successful FileReader, OPFS and download behavior were exercised. Manual OS-dialog review remains outstanding. Coffee also reported 30/30, but the stack branched before #336's strengthened UC4; retain main's stronger Coffee browser block and runner marker before combined integration. Do not equate those older 30/30 counts with the strengthened Coffee witness. The combined PR targets main with ci:full to run a single broad regression.

## Correction to integration policy

The explicit full run 49209737453 selected unrelated credit families and failed at a Spring JWT application Maven dependency resolution (job 151386440136). Do not record it as a passed regression. The reviewed bounded combined candidate now uses the two strengthened system witnesses and native atomic plus generated dependent-write evidence; quality remains required. Full release/scheduled regression and direct security/finance coverage remain intact. No test deletion or branch-protection change.
