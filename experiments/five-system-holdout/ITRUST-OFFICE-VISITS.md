# iTrust2 UC7 — office visits as authored records

Tenth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC7.md`, `docs/UC8.md` logging table, `OfficeVisit.java`, `APIOfficeVisitController.java`, `TransactionType.java` codes 800–899). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC7 S1 (the patient views a documented visit, read only), S2 (an HCP documents a visit) and E1 (format errors), together with the HCP view, edit and lists that the source controller exposes, are MERGED (PR #384, merge 7369bf2) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. UC7 S3 is covered for UC8 basic health metrics (see ITRUST-HEALTH-METRICS.md); the UC21/UC22 ophthalmology details are outside the frozen UC1–14 scope and are not declared. Visit diagnoses (UC10, see ITRUST-VISIT-DIAGNOSES.md) are child records of this visit; visit prescriptions (UC9) build on it the same way. The UI page is NOT_RUN.

## New engine family: authored records
`packages/adapters/managed-record.mjs` adds a generic family, declared with `@managedRecord` on an operation. Nothing in it names visits, patients or HCPs. A record entity has:

- a public uuid identity;
- an **author**, always the signed-in account, taken from the session and never from the request;
- a **subject**, an account whose role is in a declared set (`subjectRoles`), checked enabled at create and at edit;
- other fields: either references to non-identity entities (checked by foreign key, a missing target is a 409) or bounded scalar values. Strings with a date or date-time pattern are also checked as real calendar moments (`2027-02-30` is a 400).

Four kinds:

| Kind | Scope | Rule |
| --- | --- | --- |
| `record_create` | — | the author is the caller; the subject must be an enabled account with a subject role and not the caller |
| `record_view` | `subject`, `author` or `any` | `subject` is held only by subject roles; `any` never by subject roles |
| `record_list` | the same scopes | bounded page, newest first |
| `record_edit` | `author` or `any` | optimistic: the caller sends the expected values, a stale expectation is a 409; the author never changes |

Every accepted call is audited in its own family table, and the transaction log resolves the counterparty from the record (the subject for an author, the author for a subject). Refused calls log nothing.

## Mapping to the source
| Source | Here |
| --- | --- |
| `POST /api/v1/officevisits` (HCP) logs 800 | `createOfficeVisit`, `visits.document` (HCP), code 800, secondary the patient |
| `GET /api/v1/officevisits/{id}` (HCP) logs 801 | `viewOfficeVisit`, `visits.read` (HCP), scope `any`, code 801, secondary the patient |
| `PUT /api/v1/officevisits/{id}` (HCP) logs 802 | `editOfficeVisit`, `visits.document`, scope `any`, code 802, secondary the patient |
| `TransactionType` 810 and the UC8 logging table (patient views a visit, secondary the HCP) | `viewOwnOfficeVisit`, `visits.own` (patient), scope `subject`, code 810 |
| `GET /api/v1/patient/officevisits` logs 898 | `listOwnOfficeVisits`, scope `subject`, code 898 |
| `GET /api/v1/officevisits` and the HCP's own list log 898 | `listDocumentedOfficeVisits`, scope `author`, code 897 (a ProtocolIA code) |
| Notes up to 500 characters | `notes` 0–500 |
| Date `MM/DD/YYYY` and time `hh:mm am/pm` | one field `YYYY-MM-DDTHH:MM`, checked as a real moment |
| Prescheduled yes/no, patient, appointment type, hospital | `prescheduled` 0–1, `patient`, `type` (the UC6 appointment types), `hospital` (the UC5 catalog, delete refused while referenced) |

## Deviations
- The source has no endpoint for a patient to read one visit; 810 is defined in `TransactionType` and in the UC8 table, so `viewOwnOfficeVisit` is declared for UC7 S1.
- The source logs 898 both for a patient's list and for HCP lists. Here the HCP list of documented visits logs 897 so the two scopes stay distinct in the log; 897 is a ProtocolIA code, not a source code.
- No delete is declared: the source controller exposes none (811 and 899 are defined but unused).
- The source HCP list returns every visit; here an HCP lists the visits they documented and reads any visit by its code. Any HCP may edit a visit, as in the source; the original author is kept.
- The date and time are one ISO field instead of two localized ones.
- Create is 201, a missing visit is 404, a stale edit, a non-patient subject or a missing hospital is 409. Every operation runs over HTTP `POST` with a JSON body.

## Evidence (local, 2026-12-15)
- `npm run check:vnext`: 716/716. `node --test tests/vnext/managed-*.test.mjs tests/vnext/semantic-surface.test.mjs`: 76/76, including `tests/vnext/managed-record.test.mjs` (binding, SQL, OpenAPI schema and refusals). Passport tests 23/23.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on a real disposable PostgreSQL, NestJS and modular Spring: `visit_create`, `visit_view`, `visit_list`, `visit_edit`, `visit_log` pass, together with every earlier check. The log sequence is exactly 800, 800, 801, 801, 810, 898, 897, 897, 802 with the expected counterparties, and the patient sees the HCP's 800–802 entries in their own log. A patient or administrator gets 403, an unknown field, a bad date or 501-character notes get 400, and the database refuses a visit inserted with a missing hospital.
