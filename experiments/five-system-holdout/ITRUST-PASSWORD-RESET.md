# iTrust2 UC11 S2 — password reset by email

Seventh increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC11.md` S2, E3–E5; transaction codes 1100, 1101 and 1102 in `TransactionType.java`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC11 S2 with E3, E4 and E5 is IMPLEMENTED and VERIFIED_NATIVE on NestJS and modular Spring for the composed candidate. Delivery of the temporary password by real email is NOT_RUN: like UC14, the engine queues the message in the outbox and has no mail transport. With this increment, UC11 (S1 and S2) and the password source of UC14 S1 are covered.

## What the candidate declares
`examples/vnext/itrust-composed` adds two public operations next to the own change of S1:

- `POST /api/password/reset` (`managedPasswordResetRequest`), body `{mid}`: 204, 400, 404 (E3, "No user found with provided username."), 409 (E4, "Unable to reset this account. Please contact an administrator").
- `POST /api/password/reset/complete` (`managedPasswordResetComplete`), body `{mid, currentPassword, newPassword, confirmPassword}`, where `currentPassword` is the temporary password: 204, 400, 401, 410 (E5, "Your temporary password has expired. Please request another one").
- Transaction log: identity event `credential.reset` → 1102, and a notification `passwordResetEmail` → 1405, raised by `credential.reset`, to the account, addressed from its demographics email.

## Engine
- **Plan (`managed-identity-plan.mjs`):** both halves or neither, at most one of each, both `public`, next to the own change and managed provisioning, on six distinct paths. Fixed policy `PASSWORD_RESET`: one hour, three wrong tries, 16 characters. The HTTP schema check closes both bodies (login field with its own bounds, the three password fields with the password bounds) and the status sets.
- **Delivery requirement:** a reset is refused unless the transaction log declares `credential.reset` and a notification on it, so the temporary password has a declared way to reach the account. The log binding and both generators enforce it.
- **SQL (`managed-identity-sql.mjs`):** one `protocolia_password_reset` row per account: the hash of the temporary password, the temporary password itself for the transport, its time, a pinned expiry and a try count below three. The request function locks the identity and credential rows, answers 404 for an unknown or disabled login and 409 when `pia_notification_address` finds no address, then writes or replaces the row and records `reset`. The completion function locks identity, credential and reset rows, refuses when the stored hash differs from the one the runtime verified (a newer request replaced it), drops an expired row (410), counts a wrong try and drops the row at the third (401, recorded as 1100), or writes the new hash, which revokes every session, drops the row and records `changed` (1101, which also queues the 1401 message).
- **Transaction log (`managed-transaction-log.mjs`):** `credential.reset` joins the credential events; `pia_notification_address(account)` returns the mailbox address or NULL.
- **Runtimes:** NestJS and modular Spring generate the temporary password from a cryptographic random source, hash it with the same PBKDF2 profile, and verify the temporary password before the SQL call. A new password equal to the temporary one, or a confirmation mismatch, is refused with 400 before anything is counted. Spring permits the two routes without a session; the compiler and the public-read profile treat them as their own public kind, not as reads.
- **Passport:** the two operations appear in the operations document; `transaction-log.md` lists 1102 and the 1405 notification.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
- `node --test tests/vnext/managed-identity-plan.test.mjs`: 7/7. The new test checks the bound plan, the reset table and both functions, the lock order, expiry and try handling, and 17 refused declarations.
- `node --test tests/vnext/managed-transaction-log.test.mjs`: 7/7, now including 1102, the 1405 rule, `pia_notification_address`, and the refusal of a reset without its logged and notified event.
- The generated schema applies cleanly to PostgreSQL 16.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on fresh builds: `reset_request=pass reset_complete=pass reset_tries_and_expiry=pass reset_closed=pass` together with every earlier check, EXIT 0 on both NestJS and modular Spring. It covers:
  - wire errors (400), an unknown login (404 with the E3 text) and an account without demographics (409 with the E4 text, nothing recorded)
  - a request queues `passwordResetEmail` to the saved email, logs 1102 and 1405 for the account, and ends no session; a second request replaces the temporary password
  - neither temporary password appears in the outbox or in the log
  - completion refusals: missing or extra fields, short passwords, mismatched confirmation, a new password equal to the temporary one (not counted), unknown login and an account without a pending reset (401)
  - the replaced temporary password fails and counts a try (1100); the current one sets the new password (1101, 1401), ends every session, and the old password no longer signs in
  - three wrong tries drop the temporary password; an expired one is answered 410 with the E5 text and dropped
  - the database refuses a changed expiry, a fourth try, a malformed temporary password or hash, and an unknown credential event kind
- Passport tests 23/23. Selector tests 67/67.

## Deviations from the source, recorded rather than hidden
- **Delivery:** iTrust2 emails a temporary password and a reset link. Here the outbox records the message, and the temporary password waits in `protocolia_password_reset.delivery_secret` until it is used, replaced, expired or exhausted. A real transport would have to read it with the outbox row, send it, and erase it. There is no reset link: the completion endpoint takes the login and the temporary password.
- **Codes:** iTrust2 logs 1102 ("Reset request email sent"). Here 1102 records the reset request and a separate notification code, 1405, records the queued email, as the other UC14 messages do. 1405 is not an iTrust2 code.
- **Account disclosure:** E3 requires telling an unknown login apart (404). This reveals which logins exist, as the source does. The completion answers 401 for an unknown login and for a wrong temporary password alike.
- **Abuse limits:** a request is not rate-limited, and each one queues a message. Each request replaces the previous temporary password and resets the try count.
- **Separate completion:** S2 says the temporary password is used "during a password change". Without a session, the completion is its own public operation with the same body as the change plus the login.
