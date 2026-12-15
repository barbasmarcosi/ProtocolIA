# iTrust2 UC8 — basic health metrics by calendar age

Eleventh increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`docs/UC8.md`, `BasicHealthMetrics.java`, `OfficeVisit.validateUnder3/validateUnder12/validate12AndOver`, `OfficeVisitService.build`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

Status: UC8 S1–S5 (metrics by age band, the two smoking scales), E1 (format errors), editing and the patient's read of the metrics are MERGED (PR #385, merge eb22c69) after VERIFIED_NATIVE probes on NestJS and modular Spring for the composed candidate. The UI page is NOT_RUN.

## Engine: three generic additions to authored records
Nothing here names health metrics; the office visit contract declares them.

- **Nullable values.** A record value may be `T | null`. Its key is still required (the body stays a closed object) and JSON `null` means not taken. The edit expectation compares a null as a null.
- **Exact decimals.** A record value may be an `@exactDecimal` with a non-negative range, at most 18 digits. It travels as a JSON string of digits with at most its scale of fraction digits (no sign, exponent or leading zero), is stored as `NUMERIC(p,s)`, comes back at its scale (`"22"` comes back as `"22.0"`) and is compared by value in an edit expectation.
- **Age bands.** The create descriptor may name `bands`: a record moment, a birth date kept on another resource of the subject (one per account), ascending bounds in years and, for each band, the nullable values a record must carry. The subject's age is the whole calendar years from the birth date to the record's moment (PostgreSQL `age`). A missing or unreadable birth date requires nothing, as in the source. The same rule holds on create and on edit, inside the database function. The record's resource reads the birth date table; the birth date resource's operations and grants stay in their own slice.

## Mapping to the source
| Source | Here |
| --- | --- |
| Under 3: length, weight, head circumference, household smoking | `height`, `weight`, `headCircumference`, `householdSmoking` required when age < 3 |
| 3 to under 12: height, weight, blood pressure, household smoking | `height`, `weight`, `systolic`, `diastolic`, `householdSmoking` |
| 12 and over: the above plus patient smoking, HDL, LDL, triglycerides | adds `patientSmoking`, `hdl`, `ldl`, `tri` |
| Age as calendar years from the birth date to the visit date | the same, from `Demographics.dateOfBirth` (UC4) to the visit's date |
| Height/length and head circumference: up to 3 digits and 1 decimal, > 0 | exact decimal (4,1), 0.1–999.9 |
| Weight: up to 4 digits and 1 decimal, > 0 | exact decimal (5,1), 0.1–9999.9 |
| Systolic and diastolic: positive, at most three digits | int32 1–999 |
| HDL 0–90, LDL 0–600, triglycerides 100–600 | the same bounds |
| Household smoking 1–3, patient smoking 1–5 and 9 | named choices (`non-smoking`, `outdoor-smokers`, `indoor-smokers`; `never`, `former`, `current-some-days`, `current-every-day`, `smoker-status-unknown`, `unknown-if-ever`) |
| Logging 800, 801, 802, 810 | the office visit codes; the metrics are part of the visit (see ITRUST-OFFICE-VISITS.md) |

## Deviations
- The smoking statuses are named choices, not the source's numeric codes; the mapping is one to one.
- As in the source code, the band applies to every visit type; the UC8 document ties the metrics to a general checkup. Values beyond the band are accepted and kept, as in the source.
- A missing required metric is a 400, like any other format error (E1).

## Evidence (local, 2026-12-15)
- `npm run check:vnext`: 719/719. `tests/vnext/managed-record.test.mjs` 7/7: bands and decimals lowered to the create and edit functions, the record slice reading the birth date resource without its operations, nullable and decimal schemas matched against the emitted OpenAPI, and refusals of open band and value shapes. Passport tests 23/23; CI selector tests 70/70.
- `scripts/vnext/probe-itrust-transaction-log-http.mjs` on a real disposable PostgreSQL, NestJS and modular Spring: `metrics_bands`, `metrics_formats`, `metrics_edit`, `metrics_log` pass, together with every earlier check. A patient born 2025-05-01 needs the infant metrics on 2028-04-30, the child metrics on 2028-05-01 and the adult metrics on 2037-05-01; an adult visit without the adult metrics is refused; out-of-range, malformed or over-scale values are 400; an edit that drops a required metric is 400; a refused call logs nothing; the database refuses an out-of-range metric written directly.
