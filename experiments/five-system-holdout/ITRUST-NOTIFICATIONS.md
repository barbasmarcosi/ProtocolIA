# iTrust2 UC14 — email alerts as a notification outbox

Sixth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC14.md`, with UC6 S3, UC11 S1 and UC2 lockout). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC14 S1 (password change, UC11 S1 path), S2 (appointment request decision) and S3 (account lockout) are IMPLEMENTED and VERIFIED_NATIVE on NestJS and modular Spring for the composed candidate, as an outbox that records each message. Actual email delivery is NOT_RUN: the engine has no mail transport, and adding one would need an external service. The UC11 S2 (password reset) source of S1 is covered by the `passwordResetEmail` message (1405); see ITRUST-PASSWORD-RESET.md.

## What the candidate declares
`examples/vnext/itrust-composed` adds an optional `notifications` block to its transaction log descriptor:

- `mailbox`: the address is `Demographics.email` of the one `Demographics` record the account owns (`owner`).
- `passwordChangeEmail` → code 1401, raised by `credential.changed`, to the account that changed its password.
- `appointmentStatusEmail` → code 1402, raised by `approveRequest` and `rejectRequest`, to the secondary account of the entry (the patient).
- `lockoutEmail` → code 1403, raised by `account.locked` and `account.banned`, to the locked account.
- `passwordResetEmail` → code 1405, raised by `credential.reset`, to the account that asked for a reset (added with UC11 S2).

## Engine
Notifications are part of the transaction log (`managed-transaction-log.mjs`) because they are raised by logged events:

- **Binding:** the mailbox entity is not the identity; its owner field is a required, non-nullable, unique reference to the managed identity; its address is a bounded string (at most 254). A rule has a name, a distinct code, 1–4 source events, a recipient (`primary` or `secondary` of the source entry) and a fixed subject from a closed character set. A source must be a logged contextual operation or identity event of the same descriptor, used by one rule only, and must record the chosen recipient (origin-only events and entries without a counterparty are refused). Rule names cannot shadow a logged event; codes join the log's closed code mapping. At most eight rules.
- **SQL:** one append-only `protocolia_notification_outbox` table: source log event (unique, foreign key), message name, recipient, address, subject, status. Checks pin each message to its subject and tie `queued` to an address and `unaddressed` to none. An `AFTER INSERT` trigger on the log, filtered to the source events, looks up the recipient's address, writes the outbox row and writes the message's own log entry (primary = recipient, no counterparty, not shared), all in the source's transaction.
- **Runtimes:** no change. The schema carries the outbox on both targets; no endpoint reads it. The recipient sees the 140x entries in their own transaction log.
- **Passport:** `transaction-log.md` gains a Notifications table; `transaction-log.json` gains the rules with `delivery: "outbox-only"`.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
- `node --test tests/vnext/managed-transaction-log.test.mjs`: 7/7. The new test covers the bound rules, the outbox DDL and trigger, the model, 18 refused descriptors, and a log without notifications. Dropping the identity events while notifications name them is refused.
- The generated schema applies cleanly to PostgreSQL 16.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on fresh builds: `notification_sources=pass notification_addressed=pass notification_no_secret=pass notification_closed=pass notification_atomic=pass` together with every earlier check, EXIT 0 on both NestJS and modular Spring. It covers:
  - approvals and rejections queue a 1402 message for the patient, a lockout a 1403 message for the locked account, and password changes a 1401 message for the account; each outbox row points to its source entry and recipient
  - accounts without demographics get `unaddressed` messages; after the patient saved demographics, a rejection and their own password change are `queued` to the saved email
  - the patient sees 1401 and 1402 in their own log; the HCP who decided does not see the patient's message
  - no outbox row contains the old or the new password
  - a rolled-back source entry leaves no message; unknown messages, changed subjects, a `queued` row without address and a 1402 entry with a counterparty are refused
  - earlier expectations now include the 140x entries (exact sequences, pages and per-account views)
- Passport tests 23/23. Selector tests 67/67 (this change selects the existing `transaction-log` focus).

## Deviations from the source, recorded rather than hidden
- **Delivery:** iTrust2 sends email. Here the outbox is the record; nothing leaves the application.
- **Body:** the outbox keeps a fixed subject per message and the recipient's account id (the MID), never a credential. There is no rendered body.
- **Lockout** covers the account lock and ban rows the managed identity already audits; origin-only locks name no account and raise nothing.
- **Logging:** UC14 marks the entries patient-viewable; here the recipient reads them as their own entries.
- **Password reset** (UC11 S2) has its own message, `passwordResetEmail` (1405), raised by `credential.reset`; see ITRUST-PASSWORD-RESET.md.
