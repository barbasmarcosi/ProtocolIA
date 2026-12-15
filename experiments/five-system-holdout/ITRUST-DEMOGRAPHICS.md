# iTrust2 UC4 and UC12 — demographics as an account profile

Fifth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC4.md`, `docs/UC12.md`, `models/enums/State.java`, `Ethnicity.java`, `Gender.java`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC4 S1/S3 and UC12 S1 (with E1) are IMPLEMENTED and VERIFIED_NATIVE on NestJS and modular Spring for the composed candidate, with the deviations listed below. UC4 S4/S5 (an emergency responder and a lab tech keep their own demographics) are IMPLEMENTED and VERIFIED_NATIVE on both targets with the seven UC1 roles (see ITRUST-COMPOSITION.md, UC1). UC12 E2 (a UI warning) is PENDING. This is also the first native witness of one managed identity governing two contextual resources.

## What the candidate declares
`examples/vnext/itrust-composed` adds one resource and four operations next to the appointment requests. The same managed identity now governs two contextual resources: `AppointmentRequest` and `Demographics`.

- `Demographics`: an opaque `code`, a unique restrictive `owner` reference to the identity, and the fifteen UC4 §4.6 fields.
- `readOwnDemographics` (`demographics.read`, scope `self`) → code 400, no counterparty.
- `saveOwnDemographics` (`demographics.write`, scope `self`) → code 410, no counterparty.
- `readPatientDemographics` (`patients.read`, scope `{roles:["patient"]}`) → code 1200, counterparty the patient, visible to them.
- `savePatientDemographics` (`patients.write`, scope `{roles:["patient"]}`) → code 1210, counterparty the patient, visible to them.
- Patients hold `demographics.read/write`. HCPs hold those and `patients.read/write`. Administrators hold none.

## Engine
Two new families in the contextual policy, `profile` and `upsert` (`managed-contextual-profile.mjs`). They bind on their own resource, outside the record layers, because a profile is selected by its owner, not by a record key.

- **Binding:** the resource has one uuid public identity, one unique restrictive owner reference to the managed identity, and only typed scalar fields (the shared contextual value grammar). It carries only profile operations, and at most one operation per family and scope kind. The scope is either `self` or a list of owner roles; a role that holds administration is refused. An upsert writes every field and declares `concurrency:"compareEdited"`. The gate must be held by some role and cannot be public or administration. Wire statuses are exactly 200/400/401/403/404 (read) and 200/400/401/403/404/409 (upsert), `POST` with a closed body.
- **SQL:** one function per operation. It checks the session and the gate through the shared access function, then validates the closed body (no extra keys, typed and bounded values). For a role scope it locks the named identity `FOR SHARE` only if its role is listed, otherwise 404. A read locks the profile `FOR SHARE` and returns the projection, or 404 when absent. An upsert locks the profile `FOR UPDATE`:
  - absent and no `expected`: insert with `ON CONFLICT (owner) DO NOTHING`; a concurrent loser answers 409
  - absent with `expected`, or present without it: 409
  - present and `expected` equal to the stored values: update, otherwise 409
- **Audit:** `protocolia_context_profile_event` and `protocolia_context_upsert_event` (created flag and changed field names, never values). Refusals write nothing.
- **Transaction log:** both audit tables are audited families, so each call writes its code in the same transaction. The counterparty is the profile's owner when declared.
- **Runtimes:** the shared body-command dispatch on both targets, two more entries each. JHipster refuses both kinds.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
- `node --test tests/vnext/managed-contextual-profile.test.mjs`: 6/6. It covers binding, 16 refused descriptors, SQL lock order and the closed empty body, upsert create/update/conflict, closed OpenAPI, and the policy model.
- `tests/vnext/managed-contextual-policy.test.mjs` and `managed-transaction-log.test.mjs` updated for the two families and the four codes.
- The generated schema applies cleanly to PostgreSQL 16.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on fresh builds: `demographics_own=pass demographics_patient=pass demographics_refusals=pass demographics_concurrency=pass demographics_log=pass` together with every earlier check, EXIT 0 on both NestJS and modular Spring. It covers:
  - thirteen malformed bodies (bad zip, state, name, email, date, phone, bounds, enum case, extra or missing field, a selector on a self call, a number for a string, an empty body) answer 400 without logging
  - the first own save creates the profile (410); a second save without expectation and one with a stale expectation answer 409; a save against the values just read updates (410); the read returns them (400)
  - the HCP reads (1200) and updates (1210) a patient's profile; another HCP, the administrator and an unknown account are not found (404); a patient and the administrator lack the authority (403); an HCP creates a profile for a patient who had none
  - two concurrent first saves of one profile answer 200 and 409, and one record exists
  - the log shows own calls without a counterparty and HCP calls naming the patient, who sees them in their own log; the upsert audit keeps only the created flag and changed field names
- `npm run check:vnext`: 703/703. Passport tests 23/23. Selector tests 67/67. The six contextual record candidates generate the same schema as before; only the runtime dispatch tables gain the two entries.

## Deviations from the source, recorded rather than hidden
- **Optional fields** (preferred name, mother, father, address 2) are strings of length 0 up to the bound, without a character pattern: the portable pattern grammar does not admit an empty value. The alphabet rule on preferred name is therefore not enforced.
- **Mother and father** are not checked as existing users.
- **Email** uses the engine's reviewed mailbox syntax (up to 30 characters), which also admits `%`, `+` and `-` and requires a dotted domain; UC4 lists only letters, digits, `.`, `_` and `@`.
- **Date of birth** is `YYYY-MM-DD` on the wire, not `MM/DD/YYYY`.
- **State** is the 51 codes of iTrust2's `State` enum as an exact pattern. **Ethnicity and gender** use lower-case wire values (`african-american`, `not-specified`, …).
- **UC12 patient list:** the HCP names the patient by account id; no patient directory for HCPs exists yet.
- **UC12 E2** (unsaved-changes warning) is UI, Phase J. The 409 on a stale expectation is the server-side guard.
- **UC4 S4/S5** need ER and lab-tech roles, which the candidate does not declare yet.
- **Messages** are the runtime's own texts, not iTrust2's UI.
