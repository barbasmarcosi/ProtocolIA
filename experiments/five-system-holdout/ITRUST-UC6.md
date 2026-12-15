# iTrust2 UC6 — appointment request as a generated contextual application

Second increment of Phase E (iTrust2 UC1–14). Source: ncsu-csc326/iTrust2 at e8b26efce9bfc08c65150640f08fdeddcc08a96f (`UC6.md`, `AppointmentRequest`, `AppointmentRequestForm`, `APIAppointmentRequestController`). Synthetic data only. No clinical, HIPAA or regulatory claim. This is not iTrust2 acceptance and no original Cucumber scenario runs here.

## What the candidate declares
`examples/vnext/itrust-uc6-appointment-request` is ordinary TypeSpec. The engine has no iTrust2-specific code.
- **Accounts:** administrator, patient and HCP roles. These are the managed identity, provisioning and logout surfaces already reviewed; the administrator provisions every account.
- **Request:** a patient submits a request for an eligible HCP with a type from a closed list (`general-checkup`, `general-ophthalmology`, `ophthalmology-surgery`), a date and time `YYYY-MM-DDThh:mm` and a comment. It starts `pending`, with the patient bound from the session (contextual create with typed inputs).
- **Read:** the patient reads their own requests and the HCP reads requests assigned to them (contextual read with two scope rules).
- **Decisions:** the assigned HCP approves or declines a pending request. The patient withdraws their own pending request (contextual transitions, audited).
- **Lists:** pending requests and upcoming (approved) appointments. Each is scoped to the caller and filtered by status (two contextual lists sharing one audit table).

## Engine changes
- **State-filtered contextual lists:** a list may declare `when: {field, values}` on a required, non-nullable, non-key, non-reference enum field. Values must be 1–8 unique members of the enum. The filter is part of the SQL predicate. A contract may declare up to four lists. They share one audit table, whose `operation` check lists every declared list, and its `returned_count` bound is the largest list maximum.
- **Portable pattern grammar:** `:` is now a literal outside character classes. It means the same in PostgreSQL, Java, JavaScript and HTML `pattern` (v flag), and is refused inside a class, where `[:` would start a POSIX class name. `/` is still unsupported.

Generated code for the six existing contextual candidates on both targets is byte-identical to before this increment. No existing contract had a list filter or a pattern containing `:`.

## Evidence (local, 2026-12-15, disposable PostgreSQL 16 via Compose)
`scripts/vnext/probe-itrust-uc6-http.mjs` on a fresh build of the candidate with `--passport`, on each target:

`ITRUST_UC6_HTTP_PASS <target> typed_inputs=pass eligible_hcp=pass request=pass scoped_read=pass filtered_lists=pass decisions=pass withdrawal=pass concurrent_decision=pass list_audit=pass revocation=pass restart=pass`

This was observed with EXIT 0 on both NestJS and modular Spring. The checks cover:
- **Typed inputs:** 15 malformed bodies answer 400 and store nothing. They cover server-owned fields sent by the client (status, patient, code), four wrong date shapes, an unknown, numeric or null type, an empty, too long or numeric comment, a malformed HCP id and a missing comment.
- **Eligible HCP:** a request naming a patient or an unknown account as the HCP answers 409. Calls without a session, or from an administrator or HCP, answer 401 or 403.
- **Stored values:** exact stored rows and one creation event per request.
- **Scoped read:** a patient cannot read another patient's request, and an HCP cannot read requests assigned to another HCP.
- **Lists:** each list returns exactly the caller's records in the declared status.
- **Decisions and withdrawal:** decisions, withdrawal and the exact transition audit sequence.
- **Concurrent decisions:** three competing decisions on one request give exactly one 204 and two 409. The stored state is the winner's.
- **List audit:** one event per list call, with the returned count.
- **Revocation and restart:** disabling an HCP revokes their live session, and state survives an application restart.

## Deviations from the source, recorded rather than hidden
- **Delete:** iTrust2 deletes a pending request. Here the patient withdraws it to a terminal `withdrawn` state, so the decision trail keeps its audit.
- **Comment:** optional in iTrust2, required (1–50 characters) here.
- **Date:** shape only. A calendar-valid date and "in the future" are not enforced. iTrust2's form uses `MM/DD/YYYY` and `hh:mm am`, which need `/`, so the candidate uses ISO-like `YYYY-MM-DDThh:mm`.
- **Roles:** three roles, not iTrust2's seven.
- **Not built:** UC6's notifications (UC14) and source log codes (UC3).
- **UI:** the React UI exposure of contextual operations is Phase J.
