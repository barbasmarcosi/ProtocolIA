# iTrust2 UC3 and UC13 — declarative transaction log on a generated contextual application

Third increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC3.md`, `docs/UC13.md`, and the logging tables of `docs/UC1.md`, `docs/UC2.md` and `docs/UC6.md`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

## What the candidate declares
`examples/vnext/itrust-composed` is the UC6 contract plus one operation on the managed identity:

- `@behavior("managedTransactionLog","Identity")` on `POST /api/access-log`, gated by `identity.session`, the grant every role holds.
- `@managedTransactionLog(spec)` with the view's own code (1301), a page maximum (50) and a closed mapping from every contextual operation of the contract to a transaction code. An entry may name the reference field (or up to three, first non-caller wins) whose account is the secondary party, and whether that party may see the entry.

| Operation | Code | Secondary | Secondary sees it |
|---|---|---|---|
| submitRequest | 640 | hcp | yes |
| listPendingRequests | 641 | none | no |
| withdrawRequest | 642 | hcp | yes |
| readRequest | 643 | the other of patient and hcp | yes |
| approveRequest | 650 | patient | yes |
| rejectRequest | 651 | patient | yes |
| listUpcomingAppointments | 611 | none | no |
| viewAccessLog (the log read itself) | 1301 | none | no |

The same descriptor maps identity events (optional `identity` list) to the source codes of UC1 and UC2:

| Event | Code | Entry belongs to | Secondary |
|---|---|---|---|
| authentication.failure | 1 | the attempted account, or only the origin digest when the login is unknown | none |
| authentication.success | 2 | the account | none |
| session.logout | 3 | the account | none |
| account.locked / account.banned | 4 / 6 | the account | none |
| origin.locked / origin.banned | 5 / 7 | only the origin digest | none |
| identity.created / viewed / deleted / updated | 100 / 101 / 103 / 104 | the administrator | the touched account, not visible to it |
| identity.listed | 102 | the administrator | none |
| credential.rejected / credential.changed | 1100 / 1101 | the account changing its own password (UC11, see ITRUST-PASSWORD-CHANGE.md) | none |

The engine has no iTrust2-specific code. Codes, counterparties and visibility come only from the contract.

## Engine changes
- **New decorator and IR field:** `@managedTransactionLog` and behavior kind `managedTransactionLog`. It is a managed identity operation, so it may only sit on the identity entity. JHipster refuses it explicitly.
- **Binding (`packages/adapters/managed-transaction-log.mjs`):** the log read is refused unless it is the only one, `POST` with statuses exactly 200/400/401/403, gated by a grant common to every role that is neither public nor administration, and the mapping covers every contextual operation exactly once with distinct codes. A secondary must be a required, non-nullable reference to the identity entity, and list operations cannot name one. Visibility without a secondary is refused.
- **SQL:** one append-only table `protocolia_transaction_log`. Its CHECK enumerates the exact (code, operation, secondary present, visibility) tuples. An `AFTER INSERT` trigger on each contextual audit table writes the entry in the same transaction as the audited call, so a refused call (400/403/404/409) writes nothing and a rolled-back call takes its entry with it. An operation that is audited but not mapped raises instead of being skipped.
- **Identity events:** a closed vocabulary of the rows the managed identity already writes (`protocolia_auth_event`: authentication success/failure/blocked, account and origin locked/banned/released, session endings; `protocolia_identity_event`: created/viewed/listed/updated/deleted). Mapping them is optional, and unmapped kinds stay in the internal audit only. An administrative event is refused unless the contract declares its operation. Triggers on both tables write the log in the same transaction. Origin-only rows keep the keyed origin digest (never a raw address) and no primary account, so no account reads them.
- **Log read (`pia_transaction_log_view`):** returns the caller's own entries plus entries that name the caller as a visible secondary, newest first, with keyset paging (`limit` ≤ maximum, `before`), an optional inclusive UTC day range (`from`, `to`, `YYYY-MM-DD`, calendar-checked). A reversed or invalid range answers 400. The read then logs itself under its own code. Each record carries the event number, code, UTC time, acting account, its current role and the secondary account when there is one.
- **Runtimes:** both targets reuse the body-command handler of the contextual families. Generated code for the six existing contextual candidates differs only in the added handler entry and an empty manifest map. Every other generated file, SQL included, is byte-identical.
- **Passport:** `docs/security/transaction-log.json` and `.md` describe the mapping, only for contracts that declare a log.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
`node --test tests/vnext/managed-transaction-log.test.mjs`: 6/6. It covers the bound mapping, the SQL shape, 23 refused contextual descriptors, 11 refused identity-event descriptors, 4 refused HTTP schemas and a contract compile refused for an unmapped operation.

`scripts/vnext/probe-itrust-transaction-log-http.mjs` on a fresh build of the candidate with `--passport`, on each target:

`ITRUST_TRANSACTION_LOG_HTTP_PASS <target> identity_codes=pass first_view=pass codes=pass refusals_unlogged=pass own_scope=pass counterparty_scope=pass pagination=pass date_window=pass invalid_windows=pass unauthenticated=pass closed_mapping=pass failed_login=pass lockout=pass administration=pass logout=pass password_change=pass password_refusals=pass password_revocation=pass revocation=pass restart=pass`

This was observed with EXIT 0 on both NestJS and modular Spring. The checks cover:
- **Identity codes:** the administrator's sign-in, four provisions and a directory listing, then four sign-ins, in order with their accounts. A failed sign-in with a known login belongs to that account and is visible to it; an unknown login leaves an origin-only entry nobody reads. Three failures then lock the account (1,1,1,4), and origin lock and ban rows produce origin-only entries 5 and 7. Administrator view and delete are logged with the touched account, which does not see them. Logout is logged.
- **Codes:** the exact stored sequence of codes for 12 audited contextual calls, and a one-to-one match between the log and the four audit tables. Refused calls add nothing.
- **Scope:** a patient sees their own entries and the HCP's decisions and reads on their requests. The HCP sees their own entries and the patient's actions that name them. Another patient–HCP pair sees only its own. The administrator sees only their own sign-in and administrative entries.
- **Paging and order:** strictly decreasing event numbers, `next` chaining across three pages, and the first view appearing in later reads.
- **Range:** today's range returns everything, future and past ranges return nothing, and 14 malformed windows (missing or out-of-range limit, unknown key, bad `before`, 2027-02-30, wrong shapes, reversed range) answer 400 without logging. No session answers 401.
- **Same transaction:** an audit row inserted and rolled back takes its log entry with it, and the table refuses tuples outside the declared mapping.
- **Revocation and restart:** a disabled HCP loses the log with the same token, and the log survives an application restart.

## Deviations from the source, recorded rather than hidden
- **Code 10** (home page viewed) is not logged: there is no home page operation.
- **Failed login primary:** iTrust2 records the IP address. Here the entry belongs to the attempted account when the login exists, so that account sees the attempt; otherwise only a keyed origin digest is stored. Origin lockouts and bans (5, 7) are checked by inserting their audit rows inside a rolled-back transaction, not by real repeated logins, which would lock the probe's own loopback origin.
- **Session expiry** (idle, absolute, credential change, role change) has no source code and is not mapped in the candidate. The password change itself is mapped (1100/1101); the revocation of the account's sessions that follows it is not.
- **Code 643** (single request read) is local to this candidate. iTrust2 has 641 for viewing requests and no separate code for opening one. The mapping requires distinct codes per operation, so the list keeps 641.
- **List entries have no secondary party.** iTrust2 records an HCP or patient for 611 and 641, but a list call can return many records with different counterparts.
- **652 (request updated)** is not built: the UC6 candidate has no edit of a request.
- **Visibility:** an account always sees entries where it acted. "Patient viewable" is read as whether the secondary party sees the entry. All mapped UC6 codes are viewable in the source and here.
- **UC13 display:** the record carries the acting account's id and current role, not a display name or a role relative to the patient. The landing page's "ten most recent" is `limit: 10` from the client. An invalid or reversed range answers 400 rather than showing an empty list.
- **Range** is in UTC days.
- **UI:** a page for the log is Phase J.
