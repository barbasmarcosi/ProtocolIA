# iTrust2 UC9 and UC10 — drugs and ICD-10 codes as administered catalogs

Ninth increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`Drug.java`, `APIDrugController.java`, `ICDCode.java`, `APIICDCodeController.java`, `TransactionType.java` codes 900–903 and 1001–1005). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: the drug catalog (add, list, edit, delete) and the ICD-10 code catalog (add, view, list, edit, delete) are MERGED (PR #383, merge 186e929) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. Their UI pages are NOT_RUN. Prescriptions and visit diagnoses, the other half of UC9 and UC10, build on office visits (see ITRUST-OFFICE-VISITS.md) and remain PENDING.

## No new engine family
Both catalogs reuse the generic administered catalog added for UC5 (see ITRUST-HOSPITALS.md). The contract declares two more resources and their operations; nothing in the engine names drugs or ICD codes. Two bounded engine changes were needed to fit them:

- **Catalog text bound:** catalog values may hold text up to 1024 characters, because an iTrust2 drug description allows 1024. Contextual records keep their 500-character bound; `contextualValue` takes the bound as an optional argument and the catalog passes its own.
- **Resources per identity:** one managed identity may now govern up to eight contextual resources (was four). The composed contract has five. Each resource is still bound as its own slice.

## Mapping to the source
| Source | Here |
| --- | --- |
| `Drug.code` `^\d{4}-\d{4}-\d{2}$`, unique (the controller refuses a second drug with the same code) | `code` with `^[0-9]{4}-[0-9]{4}-[0-9]{2}$`, the unique natural key |
| `Drug.name` not empty, at most 64; `description` not null, at most 1024 | the same bounds; names may repeat |
| `POST/PUT/DELETE /api/v1/drugs` admin only; `GET /api/v1/drugs` any signed-in user | create, edit, delete need `drugs.manage` (admin); list needs `drugs.read` (every role) |
| Codes 900 create, 901 edit, 902 delete, 903 list | the same codes; iTrust2 has no single-drug read, so none is declared |
| `ICDCode.code`: letter, digit, alphanumeric, then optionally `.` and up to four alphanumerics, at most 8 | `^[A-Za-z][0-9][A-Za-z0-9]([.]\|[.][A-Za-z0-9]{1,4})?$`, 3–8 characters |
| `ICDCode.description` at most 250 | the same bound |
| ICD create, edit, delete admin only; view and list any signed-in user | `diagnoses.manage` (admin) and `diagnoses.read` (every role) |
| Codes 1001 create, 1002 delete, 1003 edit, 1004 view, 1005 list | the same codes |

## Deviations
- The ICD code is unique here. The source does not refuse a duplicate on create, but it looks codes up by code (`findByCode` returns one), so a duplicate would break that lookup. A duplicate is a 409 here.
- `Character.isLetter` and `isDigit` accept non-ASCII letters and digits; the portable pattern accepts ASCII only.
- The source's error answers are 400 for every failure and 200 for success. Here a create is 201, a delete is 204, a clash or a stale expectation is 409 and a missing record is 404, as for the hospital catalog.
- Edit and delete carry the expected current values (optimistic concurrency), as for the hospital catalog; the source overwrites without checking.
- Every operation runs over HTTP `POST` with a JSON body, like the other managed resources.

## Evidence (local, 2026-12-15)
- `node --test tests/vnext/managed-*.test.mjs tests/vnext/semantic-surface.test.mjs`: 72/72. `tests/vnext/managed-catalog.test.mjs` binds the three catalogs, checks each family's audit table and index once per resource, the 1024 text bound for catalogs only and the 500 bound for contextual records.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on a real disposable PostgreSQL, NestJS and modular Spring: `drug_create`, `drug_list`, `drug_edit_delete`, `drug_log`, `icd_create`, `icd_view_list`, `icd_edit_delete`, `icd_log` pass, together with every earlier check. The log sequences are exactly 900, 900, 903, 901, 902 and 1001 ×3, 1004, 1005, 1003, 1002; refused calls log nothing; the database refuses a duplicate or malformed code inserted directly.
