# iTrust2 next composition — source review and authentication policy

Pinned source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f. Reviewed Requirements.md and UC1–UC14. All statuses below are gaps or partial evidence, never full acceptance. Existing registry/appointment witnesses stay unchanged; original Cucumber scenarios not run here.

| Source | Required capability / remaining gap |
| --- | --- |
| UC1 | Administrator-controlled seven roles, active flag, credential confirmation and lifecycle; no public self-signup substitution. |
| UC2 | Separate account and origin failure streaks, 3/6 thresholds, 60-minute lockout, 3 lockouts in 24 hours leading to administrator release; ten-minute idle expiry and logout. |
| UC3 | Audit create/read/edit/delete plus authentication and home access; primary/secondary identities, timestamps, patient visibility and source event codes. |
| UC4 | Role-specific own/patient demographics with exact formats and optional existing parent relationships. |
| UC5 | Hospital registry has partial witness; administrator scope and source audit/validation remain. |
| UC6 | Patient request/delete, assigned HCP approve/decline and upcoming list; original witness lacks full lifecycle and source audit. |
| UC7 | Visit aggregate owned by patient/provider, type-dependent details, read-only patient access. Source cross-links UC21/22 outside the frozen numbered scope; record rather than silently assert coverage. |
| UC8 | Calendar-age conditional field sets (<3, 3–11, >=12), exact numeric bounds and read/edit restrictions. |
| UC9 | Registry witness partial; visit prescriptions, positive dose/renewals, dated fields, past/current patient read, registry modification and auditing. |
| UC10 | ICD catalog and visit diagnoses, source data formats, patient read-only access and audit. |
| UC11 | Password change with existing-secret verification, confirmation, different password; temporary expiring recovery and notification. |
| UC12 | Authorized demographic edit, dirty form warning, source validation/audit. |
| UC13 | Own access log, most recent ten, date-range filter, relative role, invalid range handling. |
| UC14 | Durable tracked notifications for password change, appointment decisions, account lockout; synthetic destination only. |

Global: NFR1 HIPAA is not established by synthetic tests; NFR2 independent concurrent sessions, NFR3 simultaneous form errors, NFR4 privacy policy link, NFR5 MID privacy (no MID URLs). Constraints C1–C8 tracked separately: Java/Hibernate and AngularJS/Thymeleaf are not equivalent to current Spring JDBC/React output, Maven exists for Spring, source testing/coverage/deployment/connection/CheckStyle gates still unverified. No clinical or legal certification claim.

## Increment: generic bounded attempt policy

The new pure policy binds account/origin thresholds, lock duration, rolling ban window and lockout count. It computes both axes from trusted transaction time and already verified credential result, including unknown-account failures on origin only. Successful admitted authentication resets failure streaks but preserves recent lockout history; blocked requests do not extend penalties. A ban survives the time window until authorized administrative release. Boundary decisions: integer UTC seconds, half-open rolling window (oldest event at exactly 24 hours is excluded), locked requests not counted, valid login resets the origin consecutive streak. These are explicit interpretations to check against original scenarios; no raw names, IPs or secrets passed to reducer. Production still needs durable rows, trusted normalized origin, locking, clock/credential/session/audit/outbox integration, safe external error behavior, privacy and original acceptance. No CI launched on this draft branch.

## Durable PostgreSQL candidate

Added generic SQL lowering for the same policy parameters. A keyed state table stores bounded consecutive failure count, recent lockout epochs, current lock and permanent ban. Internal SECURITY INVOKER functions lock account before origin, sample server time after both locks, handle unknown identity on origin only, settle both axes and return internal events. Explicit release locks the target and resets its state; no implicit authority is granted. PUBLIC table/function grants are revoked. Opaque account UUID and trusted keyed normalized-origin digest only; the HTTP client must never supply the credential-verification boolean. Still open: native parity, credential/session integration, audit/outbox settlement, trusted origin normalization, retention and denial-of-service controls. No generated endpoint or database execution claimed.

## Persistent session and authentication settlement candidate

Added a shared SQL lowering on the existing credential table: credential epoch advanced on password changes, digest-only sessions with configurable idle and absolute expiry, logout/revocation, and internal append-only authentication events. Login settlement locks the credential, rejects stale credential verification, applies both attempt axes, writes internal events and inserts the session only for an admitted decision. Denials return normally for commit-before-401. Session access locks credential before session and rechecks epoch; credential change invalidates prior tokens; expiry/logout settles once. Release and its internal event are atomic. The ten-minute idle setting is source-derived; exact-boundary expiry (>=) and configurable 24-hour absolute cap are explicit design choices, not source mandates. Browser-close detection, administrator lifecycle, role/active state, raw source event code and relative-role mapping, read-access audit, durable mail outbox, trusted origin, privacy/retention and generated runtime integration remain open. No native SQL execution or full UC acceptance claimed.

Standalone native witness prepared: `node scripts/vnext/probe-authentication-session-sql.mjs` runs a random isolated disposable PostgreSQL 16 Docker container, no exposed port, synthetic credentials only. Covers both lock axes, deny-before-session, authorized-release SQL, idle expiry, single revocation audit, stale credential epoch, logout and rollback of attempt/event/session on settlement collision. The ten source checks at f27f48f passed in isolated JS; the native witness has not been run (Docker/PostgreSQL unavailable in this environment). No CI or external deployment added.

## Managed identity authority candidate

A closed managed-account binder now checks the generated UUID identity, distinct private login, finite role field and active flag; all role grants must be explicit subsets whose union matches the declared account capabilities, with exactly one administrator role. The current bounded surface permits only login/health on that entity: no public signup, directory, generic patch, or legacy currentAccount token issuance. Login request is closed and response only contains a 43-character opaque token, not MID or internal ID. The account capability union is not an authorization grant. This intentionally remains candidate-only until admin provisioning, live role/active verification, runtime routing and native acceptance are implemented. No claim of UC1 or UC2 acceptance.

The candidate descriptor is now registered as `@managedIdentity` on a local account entity, with TypeSpec-to-IR and independent Passport binding, exact private login/opaque token response schema and a seven-role source-shaped example. The placeholder role grants in the example are deliberately not the final UC1–14 grant matrix. Both application generators explicitly refuse this candidate rather than fall back to uniform legacy grants or public signup. JHipster records a blocker. Native contract compile remains unverified; runtime and admin operations still open.

Managed identity SQL now composes the persistent session layer with live role and active-state checks (identity row locked before credential/session); role/active changes revoke existing tokens and do not revive them on re-enable. Provisioning requires an admitted live session with the separately bound administrator grant, a bounded login, declared role, enabled flag and already hashed password; generated UUID, credential and internal creation event are atomic. No anonymous bootstrap or public admin route. The portability grammar now admits literal ASCII underscore to represent the source MID format; no additional regex syntax. Native database validation, HTTP provisioning/confirmation, delete/disable and bootstrap policy remain open.

At 582fc80, 14/14 authentication/managed-role source test functions passed under an isolated JavaScript loader. A dependency graph check identified the portable pattern module missing from Passport's explicit bundle list; this commit adds that reviewed dependency and an underscore regression case. No native TypeSpec/SQL/HTTP test was run. The app generators still intentionally reject managed identity until the issuer, trusted origin, administration and authorization dispatch are integrated.
