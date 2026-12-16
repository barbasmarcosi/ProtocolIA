# Verified workshop development guide

This guide describes the bounded developer workflow integrated through commit
03eb057196eeeb3f7c2790d7cd094715ec374ea9. It is a development baseline.
Daily workshop acceptance, comprehensive accessibility review and production
operation remain pending. The immutable v1.0.0 tag retains its historical scope.

## Generate and test

Use Node 24, npm and Docker Compose. Spring additionally requires Java 21 and
Maven. Install the repository dependencies from its lockfile.

Run from a ProtocolIA checkout. Before installing dependencies or generating an
application, diagnose the tools for the selected target:

```sh
npm run app:doctor -- --target nestjs
npm run app:doctor -- --target modular-spring
```

The command checks Node, npm, Docker Compose and daemon access; Spring also
checks Java 21 and Maven. It reports all failed checks with corrective commands
and exits nonzero if any fail. Each external probe has a ten-second timeout.
It does not install tools, start containers or change a database. A PASS covers
tool availability only, not dependencies, network access or application behavior.
Node 24 is the verified baseline; the existing builder allows newer Node majors.

Choose output directories that do not exist or are empty and are outside the
source project.

```sh
npm ci
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/workshop-nest --passport
npm run app:test -- /tmp/workshop-nest
npm run app:build -- examples/vnext/workshop-itemized-guard --target modular-spring --out /tmp/workshop-spring --passport
npm run app:test -- /tmp/workshop-spring
```

app:test creates its own disposable database and test credentials. It removes
that test stack when finished. The dedicated workshop CI adds mobile browser,
keyboard, accessibility, exact-money and evolution acceptance.

For interactive local use, configure a private .env from the generated
.env.example with fresh credentials and the explicit demo-auth opt-in, then
run app:run against the generated directory. Keep that local database separate
from automated acceptance. The generated compose.yaml defines its port.

## Continue with an agent

Open the generated root AGENTS.md and PROJECT_HANDOFF.md. Run the verification
commands printed in the handoff, including bundled requirements and decisions
when present. Read passport/PROJECT_PASSPORT.md for supported behavior.

Edit reviewed TypeSpec in a separate source workspace. The bundled
protocolia-contract-source contains the exact build inputs. IR, OpenAPI,
backend, UI and Passport are derived. Generated managed files are sealed.
Application extensions belong in extensions/ and local credentials in .env.
Evolution copies both into every regenerated app unchanged, and refuses to run
while a generated file is edited or a file sits outside extensions/. The
workshop checks its owned extension files byte for byte after all of its
evolution steps.

A model may propose a contract change. Business decisions and privileges need
the corresponding human authorization. Requirements declarations do not confer it.

## Evolve a populated local application

The example paths below must be replaced with actual paths and the existing
Compose project name. Keep the original application running for checkpoint
identity verification. Prevent concurrent business writes during the maintenance
procedure. Keep archives and reports outside both source and generated output.

```sh
npm run app:plan -- /path/reviewed-contract /path/generated-app
npm run app:db:checkpoint -- /path/generated-app --project existing-project --env-file /private/app.env --out /private/before.dump
npm run app:db:preflight -- /path/reviewed-contract /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json
```

Inspect the plan and require compatible=true. Preflight rehearses the exact
proposed SQL against a restored archive on isolated PostgreSQL. A passed report
binds the source, proposed contract, SQL and archive. Stop the app service using
the same Compose project and environment, retaining its database and volume.
Then run the guarded file evolution.

```sh
npm run app:evolve:verified -- /path/reviewed-contract /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json
```

This command replaces generated artifacts. The database migration runs at the
next application start. Rebuild and start the app service on the same Compose
project and volume, then verify existing data, permissions and new behavior.
Retain the original archive. Restoring data requires an explicit reviewed
recovery procedure. app:test exercises a separate database and cannot prove
preservation of the user's existing volume.

## Rehearse recovery before restarting

Run the recovery rehearsal after app:evolve:verified and before rebuilding the
app service. The rehearsal starts the old application image recorded with the
checkpoint, so that image must still exist. Rebuilding the service under the
same image tag can remove it.

```sh
npm run app:db:stage -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --out /private/stage.json
npm run app:db:stage:verify -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --out /private/stage.json
npm run app:deploy:candidate -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --receipt /private/stage.json --image <stagedImageId from stage.json> --out /private/candidate.json
npm run app:deploy:candidate:verify -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --receipt /private/stage.json --image <stagedImageId from stage.json> --out /private/candidate.json
npm run app:deploy:recovery:drill -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --receipt /private/stage.json --candidate /private/candidate.json --out /private/recovery.json
npm run app:deploy:recovery:verify -- /path/generated-app --checkpoint /private/before.dump --report /private/preflight.json --receipt /private/stage.json --candidate /private/candidate.json --out /private/recovery.json
```

The rehearsal restores the checkpoint into new disposable Compose projects. One
runs the evolved app. The other runs the old image and must recover from an
injected outage with the same rows. The live database is not touched. There is
no command that restores a checkpoint over the live database or switches
production traffic; that remains outside the supported profile.

## Requirement list for owner acceptance

examples/vnext/workshop-context/requirements.json lists nine requirements that
cover every client operation of the workshop contract, and two open questions
for the owner (a daily close, and settlement with a card or bank). Each entry is
taken from the existing contract and is marked as pending owner confirmation.
Pass it to the build so the Passport traces operations to it.

```sh
npm run app:build -- examples/vnext/workshop-itemized-guard --target nestjs --out /tmp/workshop-nest --passport --passport-requirements examples/vnext/workshop-context/requirements.json
```

The list is what the owner checks daily work against. It is not an acceptance:
every requirement stays NOT_RUN in the Passport until the owner uses the
application and confirms it.

## Older outputs with incomplete seals

The workshop previously emitted operational SQL files that were absent from the
ownership inventory. Builds from the current baseline include them in the seal.
An older output may therefore fail verification with those filenames listed.

Preserve the original output and database. Rebuild its authoritative source into
a new empty directory with the current compiler, compare the regenerated
artifacts and review the migration/recovery path before any data cutover.
Rewriting the old seal would accept previously unchecked files and is not an
integrity verification. Automatic upgrade of these legacy seals remains pending.

## Evidence and remaining scope

- Dual-target workshop handoff and mobile acceptance passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46464998053.
- Keyboard and focus acceptance passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46470393001.
- Automated contrast and table keyboard checks passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46529121745.
- Accessible row groups passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46531626276.
- Checkpoint, isolated preflight, nullable customer-field evolution, business-row
  and audit preservation, reader denial and restart persistence passed on both
  targets in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/46570128240.

- On the same populated workshop, a new related entity (a service reminder that
  references a vehicle) was added as its own verified step, and the evolved
  database schema was compared with a fresh build of the new contract. Both
  targets passed in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49557490066.
- New optional fields of other kinds (a choice list and an exact decimal) were then
  added to the populated vehicle table, with their constraints derived from the
  generator. Existing rows, invalid values, restart and the fresh-schema comparison
  passed on both targets in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49563120160.
- The vehicle create and delete operations were moved to a capability the old
  contract never named. No SQL ran and no row changed. The reader was still
  denied, the manager kept access, and the schema matched a fresh build on both
  targets in https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49569175435.
- The vehicle model name's maximum length was raised from 80 to 120, and a
  100-character value was stored. Shortening it to 99 failed the rehearsal on the
  checkpoint, with the live data unchanged. Shortening it to 100 was applied with
  every row unchanged. Both targets passed in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49575478074.
- With a stored mileage of 600000, a 500000 maximum failed the rehearsal. A
  1000000 maximum was then added, and later widened to 2000000. Rows were
  unchanged and the schema matched a fresh build at each step, on both targets, in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49580598231.
- The vehicle model name was made optional, and a vehicle was stored without one.
  Making the field required again failed the rehearsal while that vehicle existed,
  and no value was filled in. Once that vehicle was removed through the API, the
  field was made required with every other row unchanged, on both targets, in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49592283467.
- A vehicle was stored with an estimate of 1234.50. Lowering the estimate's
  maximum to 1000.00 failed the rehearsal, and no estimate was changed. A 5000.00
  maximum was then applied, and a request with 5000.01 was refused. The maximum
  was widened back afterwards. Rows were unchanged and the schema matched a fresh
  build at each step, on both targets, in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49601638576.
- After the widened decimal maximum was applied, the recovery rehearsal above ran
  on that populated workshop before the app was rebuilt. The old image recovered
  from the injected outage on a restored copy, and the live database container and
  rows were unchanged, on both targets, in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49610633431.
- A computed field took a new rule of the same column type, and every stored row
  was recomputed by it. The maximum of a payment's amount was lowered below a
  stored payment and refused, lowered to a value every row met and applied, with
  a larger payment then refused, and widened back. Files under extensions/ stayed
  byte-identical through every step, an edited generated file and a stray file
  were refused, and the handoff's checks passed after the last step, on both
  targets, in
  https://github.com/barbasmarcosi/ProtocolIA/actions/runs/49721846335.

These proofs cover the exercised changes:
- a new optional, nullable field of any supported kind on an existing entity;
- a new entity with its operations;
- moving operations to a new capability;
- the maximum length of a text field;
- the bounds of an integer field;
- the bounds of an exact decimal field, with the same precision and scale;
- the maximum of the amount that a money rule moves;
- a new computed field, and a new rule for an existing computed field;
- making a field optional, or required when every stored row has a value;
- renaming a field in place, declared in the contract (see below);
- a new required text, whole-number or exact decimal field, when the contract
  declares the value that every stored row gets (see below).

To rename a field, change its name in the contract and add this comment line in
the contract source, for example above the field:

```
// @protocolia-evolution rename Vehicle.modelName to modelLabel
```

The plan then shows one `ALTER TABLE ... RENAME COLUMN` statement and tells you
what clients must change. Stored values stay in the renamed column. Without the
line, the rename counts as a removed field and is refused. Any other line that
names `@protocolia-evolution` is refused. The rename must be
its own step, and the field must keep its type and constraints. Identity,
unique and reference fields, and fields that a rule or operation names, keep
their names. The line can stay in the contract after the step; a rename that is
already applied changes nothing. `db:preflight` reads the renamed column under
its old name, so its row digests still prove that every stored value is
unchanged. The staged runtime rehearsal (`db:stage`) reads the renames and
rewrites from the approved migration itself, so the staged app must hold every
stored value under its new column name and nothing else may differ.

To add a required field to an entity that already has rows, declare the value
that every stored row gets, with a comment line in the contract:

```
// @protocolia-evolution backfill Vehicle.fuelType with "not recorded"
// @protocolia-evolution backfill Vehicle.doors with 4
```

Text values are quoted and may use letters, digits, spaces and `_ . , : -`;
numbers are plain base-10. The value must meet the field's length, bounds,
precision and choices. The plan adds the column, sets every stored row to the
value and then makes the column required, in one transaction that the
checkpoint rehearsal runs first; any other stored value stays as it was. The
field must be its own step, not unique, not a reference and carry no rule that
gives rows a meaning (owners, reviewers, states, computed values). Without the
line, a required new field is refused. The workshop runs `db:stage` on the
rename, backfill and choice rewrite steps.

A new required reference on an existing entity is declared the same way, with
the public identity of one row that already exists in the target entity:

```
// @protocolia-evolution backfill Vehicle.billingCustomerCode with "EVOLUTION-CUSTOMER"
@reference("Customer","restrict") @minLength(1) @maxLength(32)
billingCustomerCode: string;
```

The target must be another entity that the old contract already has, and the
reference must restrict deletion. The plan fills every stored row first and
adds the foreign key last, so a value that names no stored row fails the
checkpoint rehearsal and the live database is not touched.

The values of a choice field can change too. A new value leaves stored rows as
they are. A removed value is checked against every stored row: the step fails
while any row still holds it, unless the contract declares the remaining value
those rows get:

```
// @protocolia-evolution rewrite Vehicle.serviceTier "fleet" to "plus"
```

Only rows that hold the removed value change, and the checkpoint rehearsal
proves it: it hashes every stored row with the declared rewrite already applied
and requires the rows after the step to match exactly. The field must be its own
step, not an identity, unique or reference field, not used by a rule or
operation, and its values may not be shared with another field. A change to
labels alone needs a fresh build.

A new computed field reads stored fields that the old contract already has:

```
@encode(string) @exactDecimal(16,4,"0") @computedProduct("hourlyRate","serviceHours")
laborValue: decimal;
```

The plan adds it as a stored generated column, so the database computes the
value for every stored row and for every later write; no other stored value
changes. Responses carry the field and requests do not send it. The field must
be its own step, required, not unique, carry exactly one computed rule
(`computedSum`, `computedProduct`, `computedRoundedProduct` or
`computedDiscountedTotal`), and read only fields that no rule gives a meaning.

The rule of an existing computed field can change, for example from
`@computedProduct("hourlyRate","serviceHours")` to
`@computedProduct("hourlyRate","billedHours")`. The value is derived, not
stored information, so the plan drops the generated column and adds it again
with the new rule; the database computes it for every stored row from fields the
row already has. The checkpoint rehearsal and `db:stage` check that every other
stored value is unchanged and that the column holds the new rule computed over
the old rows. The column must keep its name, type and checks, the step must be
its own, the rule may only read fields that both contracts have unchanged, and
nothing else (an operation, a rule or another field) may read the computed
value. A rule whose result needs another type, such as a rounded product in
place of an exact one, needs a fresh build.

The maximum of the amount that a money rule moves can change too, for example
the payment amount from 999999999999.99 to 50000.00 and back. The amount is the
value that a debit, its reversal or a reconciliation moves, or that a charge
line adds to its total; its minimum stays as it is. A lower maximum is checked
against every stored row, so the checkpoint rehearsal fails while any payment
exceeds it and the live database is not touched. The generated database
functions that check provider receipts carry the maximum, so the plan replaces
them as generated, and nothing else in them may differ. Balances and totals
that a rule keeps, such as a work order's available balance, keep their bounds.

An existing text field can gain or lose its reference to another entity. Adding
`@reference("Customer","restrict")` adds the foreign key, which checks every
stored row: the checkpoint rehearsal fails while any row names a customer that
does not exist, and the live database is not touched. Removing the decorator
drops the foreign key and keeps every stored value; from then on the field is
not checked and a customer that rows name can be deleted. The change must be
its own step, toward another entity that both contracts have, and the field may
not be an identity, unique, choice field or one that a rule or operation uses.
Pointing a reference at a different entity needs a fresh build.

The following are still refused:
- unique new fields, and required new fields without a declared backfill;
- fields that give existing rows a rule-based value other than a new computed
  field, and computed rule changes that need another column type or a value
  that something else reads;
- new references on existing entities without a declared backfill target, or
  that cascade deletion, and references that change their target entity;
- length, bound or required changes on identity, unique or reference fields;
- bound changes on a decimal that an operation or another field uses, other
  than the maximum of a money rule's amount (money totals, balances and
  minimums keep their bounds), and any change to a decimal's precision or scale;
- any change that would rewrite stored values, apart from a declared rewrite of
  a removed choice value.
Other changes must pass their own compatibility and preservation checks. Accessibility tools
still report cases involving gradients, clipping and modal focus guards for
review. Screen-reader testing and owner acceptance for daily work remain open.
See PRODUCT_COMPLETION.md for the tracked completion criteria.

## Source candidate access

The workshop workflow packages its exact tested commit only after both targets
pass. Its Actions artifact contains a source archive, `candidate.json` and
`SHA256SUMS`; it expires after 30 days. Actions downloads require GitHub access
to the repository and an authenticated session. They are not a public installer.
If a download link is unavailable, continue from a repository checkout; the
artifact is not required for the development workflow above.

After downloading and unzipping the artifact, run `sha256sum --check SHA256SUMS`
before extracting `protocolia-source.tar.gz`. Read the manifest's commit, CI run
and limitations. For PR runs the commit is the tested merge ref, which may differ
from the final main merge commit. Dependencies and the toolchain are still needed.

## Accessible validation

Generated text inputs and textareas keep their visible field label as their
accessible name. Help and validation errors are separate descriptions, so a
failed submission does not rename the control. The workshop browser acceptance
checks the stable name, focus on the first invalid field, associated error text
and removal of that error after editing. These checks do not replace manual
screen-reader acceptance.

## Recorrido de aceptación de uso real

Estado inicial: **NO EJECUTADO**. Este recorrido no es una aprobación comercial,
una certificación de accesibilidad ni autorización de despliegue. Complementa la
suite automatizada; no reemplaza sus pruebas de concurrencia o recuperación.

Preparación: usar una aplicación local generada con el contrato de referencia,
datos ficticios y credenciales nuevas, siguiendo las instrucciones anteriores.
Registrar commit de ProtocolIA, target, hash del contrato, navegador y fecha.
Separar esta base de la usada por app:test. Nunca reutilizar datos de clientes.

| Paso | Acción | Resultado esperado / evidencia a registrar |
| --- | --- | --- |
| 1 | Crear un cliente ficticio y un vehículo relacionado | Se identifican correctamente en sus listados y se pueden seleccionar al crear una orden. Anotar campos o términos confusos. |
| 2 | Crear una orden con dos conceptos de 10.00 y 5.00 | Total derivado 15.00; no se cargan saldos manuales. Verificar que los conceptos registrados sean los elegidos. |
| 3 | Registrar un cobro de 5.00 y consultar conciliación | Cobrado registrado 5.00, restante 10.00. Esto no prueba acreditación bancaria. |
| 4 | Intentar registrar 11.00 adicionales | Rechazo sin cobro parcial ni cambio del saldo anterior. Registrar el mensaje y si explica cómo continuar. |
| 5 | Registrar los 10.00 restantes | Restante 0.00; cobertura interna completa. No equivale a factura ni liquidación de proveedor. |
| 6 | Ingresar con el rol lector ya definido por el contrato | Puede consultar lo autorizado; no puede realizar escrituras. No crear permisos nuevos para completar el recorrido. |
| 7 | Navegar con teclado y enviar un formulario vacío | Foco visible, diálogo sin escape accidental del foco, error asociado al campo y nombre accesible estable al corregirlo. |
| 8 | Repetir navegación y validación con lector de pantalla | Registrar herramienta/versión, nombre/rol/estado anunciados, errores, cambio de foco, cierre y retorno al disparador. No inferir PASS de axe. |
| 9 | Revisar en una pantalla móvil y con zoom de navegador al 200% | Controles y mensajes alcanzables, sin pérdida de acciones o texto; registrar recortes, solapamientos y dificultad de desplazamiento. |
| 10 | Recargar e ingresar nuevamente | Los registros y sus relaciones siguen disponibles; no confundir esta comprobación con un ensayo de restauración. |

Si un paso falla, conservar evidencia sin secretos y detener solo las acciones
que dependan de él. No editar directamente la base para convertir un fallo en
PASS. Un rechazo correcto también puede revelar un mensaje poco comprensible.

Copiar esta ficha en un registro nuevo por cada sesión; no modificar evidencia
histórica ni marcar automáticamente los pasos por un resultado de CI:

```text
Fecha / evaluador:
Commit ProtocolIA / target / hash del contrato:
Navegador / dispositivo / lector de pantalla:
Paso:
Estado: NO EJECUTADO | PASS | FAIL | BLOQUEADO
Acción y datos ficticios:
Resultado observado / evidencia:
Impacto en el trabajo diario:
Función faltante o mejora de usabilidad:
Decisión pendiente y responsable:
```

Al finalizar, el evaluador debe declarar qué tareas diarias cubre este perfil y
cuáles no. Necesidades nuevas (facturación, impuestos, devoluciones externas,
liquidaciones o backups operativos) requieren requisitos explícitos y su propia
evidencia. Los fallos reproducibles se convierten en incrementos de producto;
las decisiones comerciales permanecen abiertas hasta revisión humana.
La publicación de una versión debe describir ese alcance y sus límites, incluso
si se publica solo como candidata developer-grade sin aceptación cotidiana.

## Managed path integrity

Ownership sealing and verification reject symbolic links at managed file roots,
intermediate directories, and the ownership record itself, including dangling
links. Keep generated trees as regular files/directories. This prevents a static
link from redirecting inspection or seal writes outside the generated tree; it
does not provide locking against concurrent filesystem replacement. Quiesce
writers during verification and evolution. Legacy seal migration remains pending.
