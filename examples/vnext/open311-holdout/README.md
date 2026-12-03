# Open311 frozen-toolchain holdout — registered before contract implementation

Baseline: 59e5d59c38cf003a87d3432fed6f2789e8cfd296 (merged CoCoME).
Source: Open311 GeoReport v2, https://wiki.open311.org/GeoReport_v2/ (sections GET Service List, POST Service Request, GET Service Requests, GET Service Request; inspected 2026-12-03).
Hypothesis: existing reviewed generic capabilities generate a distinct administrative domain without any changes to packages/, templates, CLI or build configuration. No copied source implementation.

## Acceptance cases (all initially NOT_RUN)
- G01: register a service type and list/retrieve it.
- G02: submit a request for a registered service and textual address; starts open, unique tracking identity.
- G03: reject unknown service, missing address, duplicate tracking identity and client-forged state; no partial record.
- G04: list and filter requests by service and open/closed status, deterministic pagination.
- G05: internal operator resolves a request; status becomes closed, duplicate resolution conflicts; concurrent resolutions produce exactly one successful transition and one audit record.
- G06: reader cannot create or close; anonymous access denied in local demo.
- G07: generated UI creates a request and closes it, independently observed through HTTP.
- G08: generated output, same contract and both target builds; report source bytes/lines and owned generated files; count custom runtime source modifications (must be zero).

G01–G04 draw from GeoReport; G05 internal close action and audit, G06 authorization, G07 UI, G08 generation measurement are experiment-specific. GeoReport v2 exposes status but does not specify the local internal closing endpoint. This is a bounded semantic adaptation, NOT GeoReport wire compatibility.

Local decisions: address-only, one jurisdiction, service types without dynamic metadata, caller-provided request ID for this profile, authenticated local operators and readers, no real personal data, no reopen, required description, bounded fields, JSON page format. Actual server-issued ID, timestamp semantics, public read policy, geo coordinates, date filters, discovery, XML/JSON wire, attribute schemas, external notifications and full spec compatibility are untested or excluded. No full product claim.

## Frozen conditions and measurement
Allowed changes: fixture, test harness, documentation, experiment CI only. Verify `git diff --exit-code BASE HEAD -- packages package.json package-lock.json`. Record failed runs and unsupported requirements rather than weakening tests or modifying core. Report elapsed build time and managed file counts by category; generated/contract line ratios are descriptive, NOT effort savings. Human engineering time and conventional baseline need controlled matched implementations and independently timed work; no savings percentage from this pilot alone. Test cases are authored locally, not an official conformance suite.
