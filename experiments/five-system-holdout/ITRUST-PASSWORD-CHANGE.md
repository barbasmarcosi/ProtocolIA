# iTrust2 UC11 S1 — own password change on the managed identity

Fourth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC11.md`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC11 S1 (change) is IMPLEMENTED and VERIFIED_NATIVE on NestJS and modular Spring for the composed candidate. UC11 S2 (reset by email with a temporary password) is PENDING; see below.

## What the candidate declares
`examples/vnext/itrust-composed` adds one managed identity operation and two log codes:

- `@behavior("managedPasswordChange","Identity")` on `POST /api/password`, gated by `identity.session`, the grant every role holds. The body is exactly `currentPassword`, `newPassword` and `confirmPassword`, each with the sign-in password's bounds (6 to 20 in this contract). The answers are exactly 204, 400, 401 and 403.
- In the transaction log descriptor, `credential.rejected` → 1100 and `credential.changed` → 1101.

## Engine
- **Binding (`managed-identity-plan.mjs`):** at most one change operation, only next to managed provisioning, on its own path, `POST` with statuses exactly 204/400/401/403, gated by a grant that every role holds and that is neither public nor administration. The wire body must be the closed three-field object with the exact password bounds. JHipster refuses the kind explicitly.
- **SQL (`managed-identity-sql.mjs`, only when the operation is declared):** an append-only `protocolia_credential_event` (changed | rejected) and `pia_managed_password_change(digest, epoch, accepted, hash)`. It locks the identity row, then the credential row for update, then checks the session and the gate through the shared access function, and refuses if the credential epoch changed since the runtime verified the current password. On acceptance it writes the new hash. The existing epoch trigger then revokes every session of the account (`revoke_reason='credential'`) on their next use. A rejection is recorded and returned normally, so it commits before the 400.
- **Runtimes:** both targets check the body shape and bounds and the confirmation (400 before any write), verify the current password against the stored PBKDF2 hash, and call the function. A wrong current password answers "Current password is not valid", an unchanged one "New password must be different" (E1), and a different confirmation "Confirm new password by repeating it in the input field" (E2). Spring returns the logged 400 rather than throwing, so the audit row commits.
- **Transaction log:** `credential.changed` and `credential.rejected` are part of the closed identity-event vocabulary. They are refused unless the contract declares the change operation. A trigger on `protocolia_credential_event` writes the entry in the same transaction.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
- `node --test tests/vnext/managed-identity-plan.test.mjs`: 6/6. It checks the SQL lock order and epoch re-check, and 11 refused descriptors: public, administrator or partial gate, a second operation, a shared path, wrong statuses, no provisioning, a missing or extra field, looser bounds, and a response body.
- `node --test tests/vnext/managed-transaction-log.test.mjs`: 6/6, including the credential trigger and a credential event refused without its operation.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on fresh builds: `password_change=pass password_refusals=pass password_revocation=pass` together with every earlier check, EXIT 0 on both NestJS and modular Spring. It covers:
  - seven malformed bodies, including a mismatched confirmation, answer 400 without logging, and no session answers 401
  - an unchanged password and a wrong current password each log 1100 and leave both sessions usable
  - a change logs 1101, both earlier sessions answer 401, the old password is refused (logged 1 for that account), and the new one signs in
  - the account then reads its own entries in order (2, 1, 1101, 1301, 1100, 1100, 2, 2)
  - the administrator changes their own password, and the old token is refused

## Deviations from the source, recorded rather than hidden
- **Sessions after a change:** every session of the account, including the one that made the change, stops working; the user signs in again with the new password. iTrust2 does not state what happens to the current session.
- **Wrong current password** answers 400 and logs 1100. It does not count toward the sign-in lockout; a valid session and a PBKDF2 verification per attempt are required.
- **Malformed input and a mismatched confirmation (E2)** answer 400 without a log entry; iTrust2 logs every failed update as 1100.
- **Messages** are the runtime's own English texts, not iTrust2's UI.
- **S2 reset by email, E3–E5 and code 1102** are PENDING. They need an email address (kept in iTrust2's UC4/UC12 demographics, not on the user), a temporary password with expiry, and the UC14 email outbox.
- **UI:** a page for the change is Phase J.
