# UX3 — Declarative presentation metadata in TypeSpec

ProtocolIA separates **authoritative domain behavior** from **how that behavior is presented**. A generated application must not require handwritten entity-specific React code for understandable labels, contextual guidance or input controls.

## Contract syntax

```typespec
import "@protocolia/domain";
using ProtocolIA.Domain;

@entity
@view("Monthly performance")
model MonthlyEvaluation {
  @publicIdentity @unique @minLength(1) @maxLength(40)
  @uiLabel("Evaluation number")
  number: string;

  @minLength(7) @maxLength(7)
  @uiLabel("Evaluation month")
  @uiHelp("Choose the month of the evaluation.")
  @uiControl("month")
  @pattern("^[0-9]{4}-(0[1-9]|1[0-2])$")
  period: string;
}
```

| Decorator | Allowed on | Intended effect |
| --- | --- | --- |
| `@uiLabel("...")` | Entity property | Overrides fallback camelCase name in generated forms, summary tables, details and relevant filters |
| `@uiHelp("...")` | Entity property | Describes purpose of a field; emitted as visible field guidance and linked with the input's accessible description |
| `@uiControl("month")` | Seven-character bounded string property | Uses browser month picker in generated create/forms and matching filters; **not** an authoritative date-format constraint |

These properties compile into optional `uiLabel`, `uiHelp` and `uiControl` fields on the canonical technology-neutral `IrField`. The NestJS and Spring generated React frontends use the **same** shared template; the server continues to enforce the independent domain constraints. Missing hints degrade to the previous generalized heuristics to preserve compatibility.

## Fail-closed compiler rules

- `uiLabel`: nonempty, trimmed, one line, maximum 90 characters, no angle brackets.
- `uiHelp`: nonempty, trimmed, one line, maximum 240 characters, no angle brackets.
- `uiControl`: currently only `month`, only on `string` with explicit `minLength(7)` and `maxLength(7)`. Unknown controls and mismatched types fail compilation.
- Decoration on an entity's persisted property is presentation-only; generated HTTP/API, SQL, permissions, migrations and business logic remain unchanged.
- Presentation labels never substitute for public identity values in foreign keys.

The independent volunteer-evaluations TypeSpec contract uses these annotations for sections, guards, volunteers, evaluations and leave records. Its source-frozen business requirements, persisted schema and frontend/browser tests remain separate. Mutation tests assert invalid display annotations fail at the compiler; the real browser asserts declared captions and descriptions on generated controls.

## Deliberate scope boundary

`@uiControl("month")` does not imply the backend verifies that a string matches `YYYY-MM`. For an **authoritative** year-month invariant, ProtocolIA must implement a domain-level format/regex constraint, validate it consistently in NestJS and Spring Boot, and cover migration/schema/API negative tests. UI-only validation is helpful feedback but never a security or correctness boundary.

Other pending requirements: named enum/choices from formal contracts, cross-page readable relation labels for all summary-table rows (the UX4 generated field picker now pages, searches and hydrates saved selections), field priorities/list representation, structured server-side validation mapping, deep-linkable task workflows and accessible visual regression testing on unrelated contract sets.

## Acceptance

The compiler shall reject invalid hints; both generator targets shall build and retain domain conformance; Chromium shall exercise the UI-generated form, read declared hints through accessible descriptions, create an allowed record and reject invalid numeric constraints without silently persisting it. Screenshots and manual critique remain necessary for visual quality.

## UX4 follow-through — Server-paged relationships

The shared TypeSpec-to-IR-to-React architecture now emits a server-paginated relationship picker when the authorized related dataset exceeds 50. It uses a permitted `listPage` for browsing, a separately declared `queryPage` with the `contains` operator for case-insensitive literal text search, and `get` for restoring existing off-page selections. Both NestJS and Spring Boot apply the same read permissions, SQL-parameter binding and literal wildcard escaping. Creation and compare-and-swap reassignment share the generic picker. Mobile rendering uses an adaptive bottom sheet after visual review.

Proof is maintained in [UX4_PAGED_RELATIONSHIPS_20261015.md](./evidence/UX4_PAGED_RELATIONSHIPS_20261015.md), with the independent two-backend PostgreSQL/Chromium run #38792714442 and its desktop/mobile screenshots. The current limits on table-label hydration, indexed substring search at extreme scale and server-authoritative `YYYY-MM` validation remain explicit rather than being declared solved.

## UX5 — Domain validation is separate from presentation

The standard TypeSpec `@pattern("^[0-9]{4}-(0[1-9]|1[0-2])$")` now compiles to the technology-neutral `IrField.pattern`. Both NestJS and Spring Boot reject invalid input and invalid typed period filters; PostgreSQL enforces matching `CHECK` constraints. The original `@uiControl("month")` remains only a hint and never creates a validation permission or invariant by itself.

Only the exact, portable, anchored year-month pattern is supported in this increment. Arbitrary regular expressions are rejected until a safe cross-language compiler subset exists. Existing schemas are tightened with a versioned, transactional and data-preserving `addPattern` migration; the generator preserves the immutable old baseline and rejects older rows that violate the new constraint without rewriting them. Full tests and release evidence: [UX5_YEAR_MONTH_20261015.md](./evidence/UX5_YEAR_MONTH_20261015.md).


## B1.1 — Native TypeSpec enum fields (domain rules, not UI hints)

TypeSpec string enums on persisted entity properties now compile to `IrField.choices` and remain authoritative from API to PostgreSQL. The shared React generator derives an accessible finite-choice selector and human-readable member labels without application-specific patches. The API and database reject values outside the enum, and the compiler refuses an incompatible plain-string request DTO. Numeric/mixed enums, arbitrary member labels/localizations, automatic enum changes on populated production tables, and full domain-level decimal/conditional expressions remain **unsupported** until explicitly implemented.

This capability is not equivalent to `@uiControl`, whose hints are presentation-only. An enum is a **server-authoritative domain constraint**; changing its members requires an explicit schema-evolution review for existing data.

Concrete validation: [B1.1 TypeSpec enums evidence](./evidence/B1_1_TYPESPEC_ENUMS_20261015.md), generated Nest/Spring/PostgreSQL HTTP and direct SQL checks, plus mobile Chromium.


## B1.2 — Conditionally required string fields from a TypeSpec enum

A field such as `maintenanceReason?: string` may use `@requiredWhen("quality","needs_service")` when `quality` is a declared sibling string enum containing `needs_service`. This is a **domain constraint**: the compiler carries it in the neutral IR, both generated backends validate it on create, PostgreSQL enforces a conditional CHECK against direct writes, and the shared React form indicates and validates the requirement dynamically. The enum trigger may be omitted when optional; the conditional target must be optional and nonnullable in TypeSpec.

Only an equality condition against a **single enum value** and an optional string target is currently supported. Unsafe/unknown rules are rejected by the compiler. Existing-record single-field PATCH of a conditional source/target is explicitly blocked until a transactional rule-aware mutation model exists. No ad hoc SQL or UI-only interpretation is permitted. This does not yet support arbitrary conditions, decimals or automatic database migrations.

Evidence and independent acceptance: [B1.2 conditional required fields](./evidence/B1_2_CONDITIONAL_REQUIRED_20261015.md).

## B1.4 — Agrupación y controles desde contratos

`@uiSection("Identificación")` agrupa campos editables en secciones legibles y accesibles. `@uiPlaceholder("Ej.: Aspirante")` aporta ejemplos, nunca valores predeterminados. `@uiControl("textarea")` transforma cadenas simples con `@maxLength(1..2000)` en áreas de texto redimensionables.

Secciones y placeholders son textos de una sola línea, sin etiquetas, con límites 64 y 90 caracteres; TypeSpec rechaza metadatos inseguros. La agrupación conserva el orden de la primera aparición de cada sección y de sus campos. Cuando ninguna sección está declarada, no agrega encabezados. Si hay mezcla de campos con/sin sección, los no clasificados van a «Datos generales».

Los hints solo afectan presentación; NestJS, Spring Boot, PostgreSQL, OpenAPI, reglas de negocio y autorizaciones permanecen independientes. Chromium verifica edición, accesibilidad y capturas mobile/desktop sobre la aplicación generada. No implica soporte para formularios condicionales complejos, rich text o autorización de producción.

**Control visual adicional:** en formularios largos de móvil, la región interna de campos se desplaza independientemente y los botones «Cancelar»/«Crear» permanecen visibles sin solaparse con campos. Un oráculo de geometría en Chromium verifica que el último input quede completamente por encima de la barra de acciones.


## B1.3d — Combinaciones prohibidas mediante enums TypeSpec

`@forbidWhen("quality", "ready")` en un campo de texto opcional indica que **debe omitirse** cuando un enum hermano tenga el valor indicado. La restricción es de dominio, no una pista de presentación. El compilador verifica enums y valores declarados, tipo de destino, optionalidad, referencias inseguras y contradicciones con `@requiredWhen`; el IR conserva `forbidWhen: {field,equals}`. NestJS y Spring Boot rechazan un `POST` incompatible con HTTP 400 e `issues: [{field,code:"invalid_combination"}]`; PostgreSQL genera un `CHECK` y React señala el campo antes del envío.

Los PATCH del campo protegido o de su disparador se rechazan en compilación mientras no exista una mutación transaccional que revalide el registro completo. La regla soportada es una comparación de igualdad contra un solo valor de un enum de texto, con destino `string` opcional no nullable; no soporta predicados anidados, condiciones entre entidades ni migraciones automáticas a esquemas ya poblados. OpenAPI conserva el tipo y la estructura del DTO, pero la restricción condicional vive en el IR y la implementación; no se finge que un esquema OpenAPI de propiedades independientes la expresa. [Evidencia empírica](./evidence/B1_3D_FORBIDDEN_COMBINATIONS_20261016.md).

## S29 — Main task menu (`@uiTask`)

`@uiTask(label, order?)` on an operation lists it in the generated UI's main
menu ("Inicio"). It is presentation only: it adds no operation, route or
capability, and removing it leaves the IR operations and the OpenAPI paths
unchanged.

```typespec
@route("/api/schedules/{code}/reset") @post @behavior("reset","Schedule")
@resetScope("ScheduledCourse","scheduleCode") @resetField("title","My Schedule")
@capability("schedules.write")
@uiTask("Reiniciar horario", 70) op reset(@path code:string):Schedule|Missing|Conflict|Unauthenticated|Forbidden;
```

The compiler refuses (`invalid-ui-task`) a label that is empty, longer than 80
characters, contains control characters or `<`/`>`, or repeats another task's
label ignoring case; an order outside 0–999 (default 100); a `public`
operation; and kinds that are not user actions on their own (`get`, `health`,
internal reads). Accepted kinds: `create`, `listPage`, `patchFields`,
`patchTogether`, `transition`, `delete`, `reset`, `view`, `selectOne`,
`ownedCollectionDelete`, `ownedCollectionReplace`, `atomicBatchIncrement`,
`atomicRelatedDecrement`, and (S29b) `relate`, `unrelate`, `importRecords`,
`exportRecords`.

Both generators publish the tasks in `protocolia-ui.json` (`tasks`, sorted by
order then label) with the operation's entity, kind, method, path and
capability. The UI then:

- shows the menu as the home screen only to users holding each task's
  capability; the server still authorizes every request (a hidden task is
  refused with 403);
- opens the generated screen for the kind (create form, collection dialog, or
  the list with a banner asking to pick a record for record actions) after
  reloading the section's data;
- runs kinds without a screen (`view`, `reset`, `selectOne`, and path-only
  `delete`/`transition` tasks whose resource has no matching screen) in a
  generic runner: inputs come from the path parameters (with the entity's
  records as suggestions) and the declared selection criteria; writes are
  reviewed before they are sent; the JSON response is rendered as fields and
  tables;
- returns to the menu after the task's own operation succeeds, with
  "label: listo." and the result (for example a purchase's change), and moves
  focus to the menu heading; cancelling also returns to the menu; a stale
  selection or an error keeps the user where the problem can be fixed.

Entities whose only reshaped responses are `view` or `selectOne` operations
keep their ordinary screens; entities with mapped `get` reads remain API-only.

Not covered: nested menus or groups, per-task icons, default filters, a task
that chains several operations, calendar views.

## S29b — Account entry screen and runner file/relation tasks

A contract that declares `@account` also publishes an `account` block in
`protocolia-ui.json`, derived from the IR only:

```json
{
  "entity": "Member", "loginField": "email", "scheme": "Token",
  "capabilities": ["notes.read", "notes.write"],
  "fields": [{"name": "username", "type": "string", "required": true, "...": "..."}],
  "login": {"name": "signIn", "method": "POST", "path": "/api/users/login",
            "requestEnvelope": "user", "responseEnvelope": "user",
            "password": "password", "token": "token"},
  "signUp": {"name": "register", "method": "POST", "path": "/api/users",
             "requestEnvelope": "user", "responseEnvelope": "user",
             "password": "password", "token": "token"},
  "current": {"name": "currentUser", "method": "GET", "path": "/api/user",
              "responseEnvelope": "user", "token": "token"}
}
```

The generated UI then replaces the demo Basic form with "Ingresar" and
"Crear cuenta" screens. The sign-up form is built from the account entity's
writable fields plus the operation's declared password property; the token
property, envelopes and scheme come from the contract. After sign-up or
sign-in the UI asks `/api/_protocolia/me` with `<scheme> <token>` and uses the
server's grants, so a presentation file never decides authority. The public
sign-up create is not offered again as a generic entity screen. Without
`@account` the Basic/JWT/BFF forms are unchanged.

The generic runner adds three forms: related toggles (`relate`/`unrelate`)
name the related row in the path and review before acting; `importRecords`
shows a text area plus a plain-text file picker and reports the created rows
and skipped lines from the declared response properties; `exportRecords`
downloads the `text/plain` response as a file. None of these builds SQL,
invents fields or retries a write.

Not covered: password recovery, email verification, account administration
screens, native file dialogs (the browser download is used), and import row
preview before confirmation.
