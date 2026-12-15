# iTrust2 UC9 — visit prescriptions as child records

Thirteenth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC9.md`, `Prescription.java`, `PrescriptionForm.java`, `APIPrescriptionController.java`, `TransactionType` 910–914). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC9 S1–S5 (an HCP prescribes a catalog drug to the visit's patient with a dose, a start and an end date and a number of renewals), S6 (the patient lists their current and past prescriptions, read only) and the logged codes 910–914 are MERGED (PR #387, merge 4bd3fda) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. S7/S8 (the drug catalog) were done earlier (see ITRUST-CATALOGS.md). The UI page is NOT_RUN.

## Engine: generic additions
Nothing here names prescriptions or drugs; the contract declares them.

- **Ordered moments.** The record create descriptor may name `order`: up to four pairs of distinct moment fields of one form (two dates, or two minute-precise times). After each moment is checked to be a real calendar time, a pair whose first falls after its second is a 400, on create and on edit. The table keeps the same rule as a check constraint; a moment is written at fixed width, so its text order is its time order.
- **Reserved field names.** The compiler refuses a field whose column name is a PostgreSQL reserved word (for example `end` or `currentUser`), instead of emitting a schema that fails when the generated app starts.
- **Nine resources.** A managed-identity contract whose every other resource is a checked contextual slice (at most eight) is admitted by both generators beyond eight resources; each slice is still bound and checked on its own.
- **Transaction log size.** The closed code mapping takes up to 64 entries (it was 40).

## Mapping to the source
| Source | Here |
| --- | --- |
| `Prescription` {drug, dosage, startDate, endDate, renewals, patient}, recorded with an office visit | `Prescription` {visit, drug, dose, startDate, endDate, renewals}, a child record of `OfficeVisit`; `patient` copied from the visit; `hcp` from the session |
| dosage `@Min(1)`, renewals `@Min(0)` | dose 1–100000 mg, renewals 0–99 |
| start and end dates | real `YYYY-MM-DD` dates; the end never before the start |
| 910 create, 911 edit, 912 delete (HCP → patient) | `createPrescription`, `editPrescription`, `deletePrescription` (`visits.document`), patient as viewable secondary |
| 913 view (HCP views one prescription, or every prescription) | `viewPrescription`, any scope, `visits.read`, patient as viewable secondary |
| 914 patient views their prescriptions | `listOwnPrescriptions`, subject scope, `visits.own` |
| (HCP list of all prescriptions, also 913) | `listVisitPrescriptions`, filtered by `visit`, `visits.read`, code 915 (a ProtocolIA code) |
| A drug in use | kept: deleting it is a 409 (restrictive reference) |

## Deviations
- The source's HCP list returns every prescription in the system; here an HCP lists the prescriptions of one visit, logged as 915 because each logged operation here has its own code.
- The source does not check that the end follows the start, nor bound dose and renewals from above; here it does.
- `E2` (an error when the patient has none) is an empty page here; the UI may show it as a message.
- A prescription cannot be moved to another visit; deleting and recording it again does that.

## Evidence (local, 2026-12-15)
- `npm run check:vnext`: 723/723. `tests/vnext/managed-record.test.mjs` 12/12: the prescription bindings, the order on create and edit in SQL and as a table check, the order refusals (empty, single, same field twice, repeated pair, more than four, a non-moment, a missing field, moments of two forms), and reserved field names refused at compile time.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on a real disposable PostgreSQL, NestJS and modular Spring: `prescription_create`, `prescription_view_list`, `prescription_edit`, `prescription_delete`, `prescription_log` pass, together with every earlier check. A dose of 0 or a string, renewals out of bounds, an impossible or misformatted date, and a start after the end are 400; a body that names the patient is 400; a missing visit or deleted drug is 409; a one-day prescription with no renewals is kept; the patient lists only their own prescriptions and cannot view or change one; an edit naming another visit is 409 and one ending before its start is 400; a drug in use cannot be deleted; the log holds exactly 910, 913, 915, 914, 911 and 912 with the patient as viewable secondary where the source has one; the database refuses a direct change of the patient, a dose of 0 and an end before the start.
