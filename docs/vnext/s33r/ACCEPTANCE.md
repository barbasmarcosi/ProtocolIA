# S33-R — bounded recovery acceptance (fixed before implementation)

Scope: roadmap §6.A (R01–R11). Derived collaborative application, not Vikunja
equivalence and not a new holdout. S33/GEN-9 results stay unchanged (FAIL,
branch `experiment/s33-vikunja-gen9`, commit `0a961a6`). Every case runs over
HTTP against the generated app with PostgreSQL, on NestJS and on Spring
modular, from one contract (`examples/vnext/team-projects`). A case passes
only with the stated status and the stated persisted state (checked by a
follow-up read, and by a restart for R11). Wire and field names are our own;
divergences from Vikunja are listed at the end.

Users: ana (owner of most projects), ben, cai, dee; team T1 founded by ana.

| Case | R | Request and expectation |
|---|---|---|
| 1 | R01 | register ana → 201 without password or hash in body; same username again → 409; same email → 409 |
| 2 | R01 | login right password → token; wrong password → 401; unknown user → 401 |
| 3 | R01 | `me` with token → own username and email, no secret; any secured route without token → 401 |
| 4 | R02 | ana creates T1 → she manages it; ben (not member) cannot read T1 (404) nor see it listed |
| 5 | R02 | ana adds ben as member, cai as admin; ben adding dee → 403; cai adding dee → 201 |
| 6 | R02 | cai changes ben member→admin → 200; ben (now admin) can remove dee → 204 |
| 7 | R02 | ben leaves T1 (removes his own membership) → 204; his access through T1 stops on the next request |
| 8 | R02 | the founder cannot be removed as a member row (founder is the owner, not a grant) so the team never loses its owner |
| 9 | R03 | ana shares P1 with ben read, with T1 write; ben reads P1 and its tasks, ben write → 403 |
| 10 | R03 | ben (read) sharing P1 to dee → 403; T1 admin cai (write through team) sharing → 403; ana admin → 201 |
| 11 | R03 | revoke ben's share → his next GET → 404; dee (no share) never reads/lists/counts P1 or its tasks |
| 12 | R04 | create P1 (title required → 400 when empty), read, rename (writer) → 200; reader rename → 403 |
| 13 | R04 | child P2 under P1 requires write on P1; moving P1 under P2 → 400 (cycle); moving under a project without write → 403 |
| 14 | R04 | archive P1 → 200; then editing P1, creating or changing its tasks → refused; unarchive → 200 and writes work again |
| 15 | R04 | list of projects returns only reachable ones, each with the caller's effective level (read/write/admin); archived filtered out unless asked |
| 16 | R04 | delete P1 → 204; its tasks, child projects, shares and links are gone; no orphan rows |
| 17 | R05 | create task in P1 (writer) → 201; title required; in a foreign project → 403/404; priority outside 1..5 or percent outside 0..100 → 400 |
| 18 | R05 | mark done → doneAt set by the server; undo → doneAt null; a client-sent doneAt is refused or ignored and never stored |
| 19 | R05 | move task to P3 with write → 200; to a project without write → 403; to a missing project → 400; FK stays valid |
| 20 | R06 | assign ben and cai (both reach P1) → set stored; assign dee (no access) → 400 with nothing changed |
| 21 | R06 | replace assignees {ben,cai} with {cai} in one request → exactly {cai}; a replacement naming dee changes nothing |
| 22 | R06 | comments: reader lists and reads, writer creates; only the author edits/deletes (another writer → 403) |
| 23 | R07 | relate t1 blocking t2 → inverse blocked-by on t2; related is symmetric; duplicate → 409; self → 400; unreadable/missing other → 400 without revealing it |
| 24 | R07 | removing the relation or deleting a task removes the inverse too |
| 25 | R08 | task query: text search, done/priority/due filters, OR group, assignee filter, sort by up to 3 keys, stable pages, totals only over readable projects; malformed input → 400 |
| 26 | R09 | batch change of tasks: all writable → 200 in order; one read-only row → 403 and no row changed; late unique/FK failure → rollback; two opposite batches race → one 409, no deadlock |
| 27 | R10 | browser: register, login, logout; create project and task, mark done; list and search; share with team; comment; a read-only sharee sees no edit controls and the API still refuses |
| 28 | R11 | regenerate both targets from the contract with no edited files, restart with persisted data and same state; repeat the negative cases above after restart |

Known divergences (declared, not failures): own route names and JSON field
names; numeric levels 0/1/2 become read/write/admin; teams are owned by their
founder; no index/identifier per project, no positions, colors, kanban, labels,
saved filters, date math, attachments, notifications, CalDAV, TOTP, mail.

## Results (filled after implementation; the cases above stay as fixed)

HTTP probe `scripts/vnext/probe-team-projects-http.mjs`, run on NestJS and on
Spring modular with PostgreSQL and OpenAPI 3.1 conformance (170 checked
responses per target): cases 1–26 and the HTTP part of case 28 pass on both
targets. Case 27 is walked on the generated screens by
`scripts/vnext/probe-team-projects-browser.mjs` and the regeneration part of
case 28 by `scripts/vnext/probe-regeneration-determinism.mjs` (a fresh build
of the same contract gives byte-identical managed files, 108 on NestJS and 167
on Spring locally, and both seals verify); their results on both targets are
recorded in the roadmap status from CI.

Case 26 as observed, with no change to the case: the batch here edits plain
fields, so two batches over the same tasks in opposite orders do not
conflict. Each runs in one transaction with rows locked in identity order:
no deadlock, each answers 200 (or 409), and every row ends with the values
of the same batch, never a mix. A batch that can conflict (a transition)
answers one 200 and one 409 in the same race; that is shown by the
errand-board witness of the same batch planner. Tasks carry no unique key in
this contract, so the late failures exercised here are a refused row (403,
404) after an earlier row was written and a missing named project; the late
unique failure is shown by errand-board. These two points are reported to
the owner as observed, not as a redefinition of case 26.

Declared limit: a person named in `assignees` must read the task when the
list is written; a later revocation leaves them in the list until the list
is written again.

