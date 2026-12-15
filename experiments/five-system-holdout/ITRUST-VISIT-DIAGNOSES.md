# iTrust2 UC10 — visit diagnoses as child records

Twelfth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC10.md`, `Diagnosis.java`, `DiagnosisForm.java`, `APIDiagnosisController.java`, `TransactionType` 1006–1011). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC10 S1 (an HCP records a diagnosis of the visit's patient with a catalog ICD-10 code and a note), S2 (the patient lists their own diagnoses, read only) and the logged codes 1006–1011 are MERGED (PR #386, merge 9c1b1de) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. S3/S4 (the ICD-10 catalog) were done earlier (see ITRUST-CATALOGS.md). The UI page is NOT_RUN.

## Engine: three generic additions to authored records
Nothing here names diagnoses or visits; the contract declares them.

- **Child records.** The create descriptor may name a `parent`: one restrictive reference of the record to a record of another record resource, and that parent's subject field. The child's subject is then not a value: the create function reads it from the parent row (held `FOR SHARE`; a missing parent is a 409), checks it like any subject (an enabled account of the subject roles, never the caller) and stores it. A composite key `(parent, subject)` references the parent's `(key, subject)` with `ON UPDATE CASCADE`, so the copied subject always equals the parent's, even when the parent's subject is edited; a direct change is refused by the database. A child stays under its parent: an edit naming another parent is a 409. Across the whole contract, the parent must be a record resource created by exactly one operation, not itself a child, with the same subject field and subject roles. The child's resource reads the parent table; the parent's operations and grants stay in their own slice. Age bands are refused on a child.
- **Filtered lists.** A list descriptor may name a `filter`: one reference field of the record. The list then takes that field as a required opaque input and returns only the records naming it, with its own index. Two lists of one resource differ in scope or filter.
- **Delete.** A fifth family, `record_delete` (`{target, expected}` → 204; 404 outside the scope; 409 on a stale expectation or a record still referenced), with author or any scope as for edit. Its audit row is written before the row is removed, inside the same block, so the transaction log still resolves the record's other account and a refused delete leaves no audit row.

## Mapping to the source
| Source | Here |
| --- | --- |
| `Diagnosis` {visit, code (ICD-10), note}, owned by an office visit | `Diagnosis` {visit, icd, note}, a child record of `OfficeVisit`; `patient` copied from the visit; `hcp` from the session |
| Diagnoses are created, edited and removed with the office visit form | separate create, edit and delete operations on the diagnosis (`visits.document`) |
| 1006 diagnosis retrieved by id (HCP → patient) | `viewDiagnosis`, any scope, `visits.read` |
| 1007 diagnoses retrieved by office visit (HCP → patient) | `listVisitDiagnoses`, filtered by `visit`, `visits.read` |
| 1008 patient views diagnoses (no secondary) | `listOwnDiagnoses`, subject scope, `visits.own` |
| 1009 create, 1010 edit, 1011 delete (HCP → patient) | `createDiagnosis`, `editDiagnosis`, `deleteDiagnosis`, patient as viewable secondary |
| An ICD-10 code in use | kept: deleting it is a 409 (restrictive reference) |

## Deviations
- The source edits a visit's diagnoses through the office visit form; here each diagnosis has its own create, edit and delete, which is what the logged codes 1009–1011 describe.
- 1007 is logged without a secondary account: a list entry names no single record, as for every list here.
- The note is bounded to 500 characters (the source does not bound it).
- A diagnosis cannot be moved to another visit; deleting and recording it again does that.

## Evidence (local, 2026-12-15)
- `npm run check:vnext`: 721/721. `tests/vnext/managed-record.test.mjs` 9/9: the diagnosis bindings, the copied subject, the composite key, the fixed parent on edit, the filtered list, the delete's audit order, the slice reading the visit table without its operations, refusals of open or crossed parent, filter and delete shapes, and the delete and list schemas against the emitted OpenAPI. Passport and selector tests 93/93.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on a real disposable PostgreSQL, NestJS and modular Spring: `diagnosis_create`, `diagnosis_view_list`, `diagnosis_edit`, `diagnosis_delete`, `diagnosis_log` pass, together with every earlier check. A body that names the patient is 400; a missing visit or deleted code is 409; the patient lists only their own diagnoses and cannot view or change one; an edit naming another visit is 409; a stale delete is 409 and a second delete 404; an ICD-10 code in use cannot be deleted; the log holds exactly 1009, 1006, 1007, 1008, 1010 and 1011 with the patient as viewable secondary where the source has one; a direct change of a diagnosis's patient and the removal of a visit with diagnoses are refused by the database, and a change of the visit's patient carries to its diagnoses.
