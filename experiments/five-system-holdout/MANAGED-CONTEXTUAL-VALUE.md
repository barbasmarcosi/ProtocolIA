# Managed contextual values — typed create inputs and edit fields

First increment of Phase E (iTrust2 UC1–14). iTrust2's appointment request (UC6) asks the patient for a date, a time, a type from a closed list and a short comment. Before this increment a contextual creation accepted only bounded text, while a contextual edit already accepted bounded text, bounded int32 and enums but not patterned text. The two families now share one reviewed grammar for the values a contextual command accepts.

## What changed
- **`packages/adapters/managed-contextual-value.mjs`** defines a contextual value: a plain, required, non-unique, non-reference field that is bounded text (max 500, optionally with a pattern from the portable grammar in `domain-pattern.mjs`), a bounded int32, or a declared enum. It lowers each value to SQL on the JSON input: type first, then bounds, membership and pattern (`COLLATE "C"`), then how it is stored and compared.
- **Create:** inputs may now be any contextual value. Type checks run in their own `IF` before any bound is evaluated, because PostgreSQL does not guarantee the evaluation order of `AND`/`OR` and casting a JSON string to a number would raise an error instead of answering 400. The complete closed field mapping rule is unchanged.
- **Edit:** uses the same helpers; patterned text fields are now editable. Its generated SQL for existing candidates is byte-identical.
- **Passport bundle:** the create and edit modules import the value module, which imports the domain-pattern grammar.

## Evidence (2026-12-15)
- **Generated code:** for the six contextual candidates on both targets, the only difference from before is the input check of the contextual create function (four candidates contain a create); edit, list, read, transition and reassign SQL and all runtime code are byte-identical.
- **Unit tests:** `tests/vnext/managed-contextual-create.test.mjs` covers int32, enum and patterned inputs, the check order and refusals (missing bound, unportable pattern, nullable); `tests/vnext/managed-contextual-edit.test.mjs` covers a patterned edit field and refuses a backtracking pattern. Managed, Passport bundle and CI selection tests: 116/116.
- **PostgreSQL predicates (local, PostgreSQL 16):** the generated type and bound predicates evaluated on 21 JSON inputs (in range, out of range, fractional, `5.0`, exponent, quoted number, null, array, enum case, apostrophe, pattern miss, trailing newline, non-ASCII digits) all gave the expected accept or reject.
- **Native (local, both targets):** the reassignment candidate, which composes create, list, edit and reassign, built from this branch with `--passport` and probed on disposable PostgreSQL 16: EXIT 0 on NestJS and modular Spring with the identity, administration, read, transition, create, list, edit and reassign markers. It is the CI witness for this focus.

## Limits
- No checked-in candidate yet creates a record with an int32, enum or patterned input over HTTP; that arrives with the iTrust2 UC6 candidate. Until then those input kinds are verified by unit tests and the PostgreSQL predicate check, not by a native HTTP probe.
- The portable pattern grammar has no `:` or `/`, so iTrust2's `hh:mm am` and `MM/DD/YYYY` formats need either a grammar extension or ISO date/time types. That decision belongs to the UC6 increment.
