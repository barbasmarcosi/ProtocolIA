# S33 — analysis of root causes and capability roadmap

Written after the results were frozen in commit `efcc8f4` (`results/RESULTS.md`). Nothing here changes a result, and no engine change was made after the evaluation. Operation and scenario counts come from `tools/root_causes.py` (output in `analysis/root-causes.txt` and `analysis/root-causes.json`), which maps each local operation to the general mechanisms it would need. That mapping is the analyst's judgement from the compiler diagnostics in `translation/TRANSLATION.md`; it is reviewed per operation in the script and can be disputed line by line.

## 1. What happened

On first contact with an unseen system, the frozen engine expressed 2 of 134 local operations and generated no application. The failure has three layers, and each one is general, not a Vikunja oddity:

1. **Transport conventions.** Vikunja creates with `PUT`, edits with `POST`, answers sign-up with 200, and puts optional fields in the login body. The compiler binds `create` to `POST` + 201 and edits to `PATCH` or full `PUT` only, so every create and edit is refused (`create-http`, `invalid-edit-fields`, `invalid-replacement`).
2. **Cascades that turn one refused operation into a lost entity or a lost application.**
   - An owner-scoped entity must have exactly one create, get and page, so when the create is refused the reads and deletes of the same entity are refused too (`owner-unsupported-behavior`, 15 operations whose only diagnostic is this cascade).
   - A generated-identity account must be "self-only", which needs a sign-up; the sign-up is refused for its 200 status; so the generator refuses the whole account, and with it the whole application (`Invalid self-only account profile Account`). The compiler had accepted that contract: the two stages disagree.
3. **Missing semantics.** Even with the transport fixed, Vikunja's core is shared work: projects reachable by other users and teams at read, write or admin level, inherited by sub-projects, tasks and comments under those projects, assignees and labels that link other people's records. The engine's privacy model is owner-only (plus role-based contextual access for managed identities), and its relations only link the signed-in owner to one row.

The diagnostic variant confirms the third layer from the other side: when every declaration is bent to the nearest accepted form, the domain core generates, starts and persists on both targets (23/26 probe checks), but the three integrity checks it fails (cross-project task creation, dangling project id, tasks surviving their project) come from having to drop the reference between task and project to get past the generator.

## 2. Mechanisms, with their weight

| Id | Mechanism | Local ops needing it (of 134) | Only gap for | Scenarios needing it (of 145) | Security scenarios (of 32) |
|---|---|---|---|---|---|
| R1 | HTTP binding: method and status per operation, optional body fields | 52 | 2 | 143 | 31 |
| R12 | Generator composition: compiler-accepted account profile refused by the generator | 3 | 0 | 142 | 31 |
| R2 | Shared authorization: grants to users, teams and links with levels, inheritance and revocation | 61 | 6 | 120 | 30 |
| R4 | Nested resources under a shared parent | 21 | 0 | 86 | 18 |
| R3 | Relations between arbitrary records (other accounts, teams, labels, tasks) with attributes | 21 | 6 | 66 | 20 |
| R9 | Ordered collections and per-viewer state (views, buckets, positions, read markers) | 13 | 2 | 31 | 7 |
| R5 | Query language: filter expressions, comparisons, relative dates, sort and paging names | 11 | 0 | 29 | 7 |
| R13 | Account security lifecycle: mailed tokens, TOTP, secondary credentials, token renewal, self-deletion, background export | 23 | 14 | 11 | 2 |
| R6 | Account profile with id and settings; consent-scoped user search | 6 | 0 | 10 | 3 |
| R10 | Events, notifications and background jobs (webhooks, inbox shape, job status) | 19 | 5 | 8 | 1 |
| R7 | Binary content (upload, download, multipart) | 14 | 0 | 8 | 2 |
| R11 | Composite atomic operations (bulk all-or-nothing update, deep copy) | 4 | 0 | 8 | 2 |
| R8 | Polymorphic and static routes (`/{kind}/{id}/…`, static reads) | 9 | 7 | 7 | 2 |
| T | Test-only seeding endpoint (not a capability) | 1 | 1 | 1 | 1 |

A scenario "needs" a mechanism when any operation its steps call needs it. Almost every scenario starts with sign-up and sign-in, so R1 and R12 gate nearly all of them; that is the cascade of layer 2, not a sign that transport is the hardest problem.

Cumulative view: R1 and R12 alone leave 6 of 145 scenarios with no known gap; adding R2, R4 and R3 brings it to 73, including 16 of 32 security scenarios. The greedy order in `analysis/root-causes.txt` (which also adds the static and polymorphic routes first) reaches 77, then 115 after the account lifecycle, events, binary, atomic and ordering mechanisms; the query language is needed for the last 29. "Free" means no known gap remains, not that the scenario would agree: the GEN-7 Blog replay showed that representation choices (audit columns, identity format, error bodies) still separate a correct target from the original.

## 3. Classification by kind of limitation

| Kind (mandate §11) | Mechanisms | Evidence |
|---|---|---|
| Missing semantic capability | R2, R3, R5, R7, R9, R10, R11, R13 | `NOT_EXPRESSIBLE` (70) and `invalid-relation`, `invalid-resource-children`, `query-shape`, `recipient-inbox-shape` |
| Composition | R4, and the owner-only cascade | `invalid-parent-path`, `owner-cross-entity`, `owner-field-dto`, `owner-unsupported-behavior` |
| Compiler limitation | R1, R8 | `create-http`, `invalid-edit-fields`, `invalid-replacement`, `invalid-account-operation`, `unserved-route` |
| Generator limitation | R12 | attempts 7 and 8 on both targets; diagnostic attempts d02–d04 |
| Runtime restriction | none observed | the diagnostic app started and persisted on both targets |
| HTTP incompatibility | R1, plus error and page bodies | swagger shapes and the oracle transcripts |
| Security deficiency | none in a generated app (none was generated); the diagnostic variant lost three integrity guarantees by dropping a reference | `translation/diagnostic/runtime/probe-*.json` |
| Interface limitation | not reached | M8 0/9 per target; the oracle passed 9/9 |

## 4. Contrast with the six earlier systems

| Mechanism | Earlier evidence | What Vikunja adds |
|---|---|---|
| R1 transport | S32 run 2 (Blog): sign-up, sign-in, error and page bodies blocked 40 of 85 scenarios. GEN-3 added declared pages, delete acknowledgements, PUT/PATCH transitions, envelopes and free path names, and GEN-7 Blog rose to 41/85. S31 systems create with `POST` + 201. | GEN-3 widened a list of accepted conventions instead of letting a contract bind any method and status to a behaviour. Vikunja's `PUT` create and `POST` edit are outside that list, so none of its creates or edits fall inside it. |
| R12 compile/generate parity | GEN-0 found routes the compiler accepted and the runtimes did not serve, and GEN-3 made that fail at compile time. | The same class of defect remains for account profiles and owner composition: five contracts (official attempts 7 and 8, diagnostic attempts d02 to d04) compile and are refused only by the generator. |
| R2 shared authorization | Blog todos are private (owner-only fits). iTrust2's managed contextual policy grants roles access through a direct FK to the account. GEN-5 adds owner-or-admin. RealWorld articles are public reads. | None of the six systems has per-record grants, groups as principals, link principals, permission levels or inheritance down a hierarchy. This is the largest semantic gap found so far, and it is the centre of a collaborative product. |
| R3 relations | RealWorld follow and favorite link the signed-in user to one row. GEN-4 added related reads; Blog `OWN-REF` (a photo added to another user's album) is still open from GEN-7. | Linking *other* accounts, teams and tasks (assignees, members, task relations with inverse kinds) is a superset of the RealWorld shape and of Blog's open item. |
| R4 nested resources | Blog `CHILD-PUBLIC` and `ROUTE` (reads by parent key) are still open after GEN-7. | Same class, now under parents that other users can reach. |
| R5 queries | GEN-4 related queries with typed equality filters; Wolf and TPC-C use fixed predicates. | First system whose users write filter expressions (AND/OR, comparisons, relative dates). |
| R6, R13 accounts | GEN-1 account lifecycle (acknowledged sign-up, current account, roles, admin delete); iTrust2 password change and reset for managed identities; Blog `ADMIN` 7 scenarios open after GEN-7. | Mailed tokens, TOTP and secondary credentials for local self-registered accounts; none of the six systems had them. |
| R10 events | iTrust2 notifications produced the recipient inbox with a fixed path. | Webhooks, background export and job status; the inbox path is fixed, which is again a transport issue. |
| R7, R8, R9, R11 | TPC-C new-order and the batch-increment probes give atomic multi-row writes of fixed shapes; S13 ordered reads. No binary, no polymorphic route in any earlier system. | All new except the atomic writes, which exist only for fixed shapes. |

The pattern across the three holdout runs is consistent: Blog run 2 (5/54 operations, 0/85 scenarios) and Vikunja (2/145, 0/135) both fail first on transport and account wiring, then on authorization semantics. The gains of GEN-0 to GEN-8 are real for the systems they were measured on (S31 witnesses and Blog 41/85), but on a new system they transfer only where the new system shares those conventions. S33 is evidence that the engine does not yet generalize to an independently built collaborative product; it is not evidence that it cannot.

## 5. Risks

- **Workarounds weaken integrity silently.** The only way to reach a running app was to drop a reference, which let a user write into another user's project (diagnostic variant). Any future contract that bends declarations to get past the generator can do the same, and nothing warns.
- **All-or-nothing cascades hide which operations are fine.** With one refused create, the reads and deletes of the entity disappear too, and with one refused sign-up, the whole application disappears. That makes M1 and M2 coarse and makes partial value impossible to deliver.
- **Fitting risk for the next run.** Any engine change made after reading this analysis is fitted to Vikunja. A rerun of S33 after such changes measures recovery, like GEN-7, not transfer; a new unseen system is needed to measure transfer again.
- **Oracle limits.** The original's own reproducibility ceiling is 127/135, and it has 3 security and 2 integrity defects of its own; a future target result must be read against that ceiling, and the original's defects are not requirements.
- **Swagger weakness.** The original validates only 962 of 1550 responses against its own swagger, so M4 says little about functional agreement.

## 6. Capability roadmap (proposed, not started)

Ordered by the scenarios and security checks they would free, with each capability stated without reference to Vikunja. No item is implemented in GEN-9.

| Priority | Capability | Mechanisms | Why now | Acceptance before claiming it |
|---|---|---|---|---|
| P0 | **Declared HTTP binding per operation:** any behaviour may declare its method and success status (for example create by `PUT` with 200 or 201, edit by `POST`), and account operations may accept declared optional body fields that are ignored or rejected explicitly. The behaviour's guarantees do not change with the verb. | R1 | Gates 143 of 145 scenarios; generalizes GEN-3 from a list of conventions to a binding table. | Compiler diagnostics for conflicting bindings; the same IR and SQL whatever the verb; witnesses in two domains other than Vikunja. |
| P0 | **Compile/generate parity and per-operation isolation:** a contract the compiler accepts must generate, or the compiler rejects it with the generator's reason; one refused operation removes that operation only, not its entity or the application, and is reported as such. | R12, the owner-only cascade | Turned a compiling contract into 0 applications on both targets; 15 operations refused only by cascade. | A test that compiles and generates every contract in `examples/vnext` and every negative variant; partial apps report the refused operations in the Passport. |
| P1 | **Resource-level sharing:** principals (account, group, link token), ordered levels (read, write, admin), grants on a record inherited by its children and sub-records, effective permission computed per request, immediate revocation, totals and lists scoped without leaks. Published in the Passport like the managed contextual policy. | R2 | 120 scenarios, 30 security scenarios; the core of any collaborative product. | Adversarial witnesses: access to unshared records, privilege escalation, revocation during an operation, totals without leaks, in two domains. |
| P1 | **General relations:** junction records between any two declared entities, including accounts and groups, with attributes (level, kind), inverse kinds, child lists and deletion rules; authorized by the sharing rules of both ends. | R3 | 66 scenarios; also closes Blog `OWN-REF`. | Referential and authorization invariants under concurrency; Blog `OWN-REF` passes. |
| P1 | **Nested resources under shared parents:** `parentPath` whose scope comes from the parent's sharing, with declared delete behaviour (restrict or cascade). | R4 | 86 scenarios; also Blog `CHILD-PUBLIC` and `ROUTE`. | Cross-parent references refused; deletes keep integrity. |
| P2 | **Declared query language:** a filter grammar over declared fields (AND/OR, comparisons, null handling, relative dates), a sort whitelist and paging parameter names, compiled to parameterized SQL and scoped by sharing. | R5 | 29 scenarios; filters are a common product need. | Grammar fuzzing, no injection, totals match lists. |
| P2 | **Account security lifecycle:** outbound mail adapter for confirmation, reset and deletion tokens; TOTP; scoped secondary credentials; token renewal; profile projection with the account id. | R13, R6 | 14 operations have no other gap; mail must run on a local sink in tests. | Token expiry and single use, TOTP drift window, credential scopes enforced. |
| P3 | **Domain events:** notifications with a declared path and page shape, signed webhooks, background jobs with status. | R10 | 19 operations. | Delivery at least once with a local sink; no event for a rolled-back write. |
| P3 | **Binary content:** file fields with size and type limits, multipart upload, download with authorization. | R7 | 14 operations; absent in all seven systems. | Limits enforced; downloads respect sharing. |
| P3 | **Ordered collections and per-viewer state; atomic bulk and copy; polymorphic routes.** | R9, R11, R8 | 26 operations together. | Position consistency under concurrency; all-or-nothing bulk; a polymorphic route resolves to declared entities only. |

**Suggested validation sequence for the next stage:** implement P0 and check that the S31 witnesses, the Blog replay and the negative contracts are unchanged; implement P1 with witnesses in two domains other than Vikunja; then rerun S33 with the frozen suite as a recovery run (labelled as such, like GEN-7), and select an eighth unseen system for a new transfer measurement.
