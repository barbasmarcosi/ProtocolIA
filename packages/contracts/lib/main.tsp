import "../dist/index.js";
using TypeSpec.Reflection;
namespace ProtocolIA.Domain {
  extern dec recipientIdentity(target: Model);
  extern dec entity(target: Model);
  extern dec publicIdentity(target: ModelProperty);
  /** GEN-2: the @publicIdentity int32 is assigned by the database; clients never send it. */
  extern dec serverIdentity(target: ModelProperty);
  /** GEN-3: role of a property in a declared page/size transport: on query
   * parameters "index" (with its first page number, 0 or 1) and "size"; on the
   * success body "items", "index", "size", "total", "pages", "first", "last". */
  extern dec pageRole(target: ModelProperty, role: valueof string, base?: valueof int32);
  extern dec resourceAlias(target: Model, field: valueof string, source: valueof string, mode?: valueof string, ownerDenial?: valueof string);
  extern dec resourceTags(target: Model, name: valueof string, maximum: valueof int32, maxLength: valueof int32);
  extern dec resourceMembership(target: Model, relation: valueof string, member: valueof string, count: valueof string);
  // F2: a grant row gives a principal (an account, or the holders of a group record) a level (read, write, admin) on a record.
  /** F2: options "leave" lets an account principal remove its own grant row. */
  extern dec accessGrant(target: Model, resource: valueof string, principal: valueof string, level: valueof string, options?: valueof string);
  /** F2: while this boolean of a shared record is true, the record and every row reached through it are read-only (except clearing it). */
  extern dec writeLock(target: ModelProperty);
  /** F2: a response-only property with the caller's effective level (read, write, admin) on the record; never stored. */
  extern dec callerLevel(target: ModelProperty);
  // F2: a row reached, and protected, through the record its field references.
  extern dec accessVia(target: Model, field: valueof string);
  // F2: a directed link between two rows of one kind (source and target
  // reference the same record kind), stored together with its inverse: kind
  // pairs "a:b,c:c" name each kind's inverse (a kind paired with itself is
  // symmetric). Adding or removing one row adds or removes the other in the
  // same statement; a row never links to itself and each link is unique.
  extern dec inverseLink(target: Model, source: valueof string, targetField: valueof string, kind: valueof string, pairs: valueof string);
  // F2: the same guarded single-row write (an edit, a transition or a delete
  // of this record kind) applied to many rows in one transaction. The body
  // holds the bounded list of identities and, for an edit, the very change
  // model of that operation. Every row is checked as the single write checks
  // it; the first refusal or failure leaves every row unchanged.
  extern dec batchOf(target: Operation, operation: valueof string);
  // F3: a pure typed calculation the language does not offer, computed by an
  // owner-provided implementation registered for each target under the name
  // and major.minor version declared here. The generated layer validates the
  // declared input before the call and the declared output after it; the
  // implementation sees only that input and never the database. A missing or
  // incompatible implementation stops the build.
  extern dec extension(target: Operation, name: valueof string, version: valueof string);
  // F4: the shared level (read, write or admin) an operation needs on the row
  // it reads or writes; to add a row, on the record the row is reached through.
  // It only raises what the operation needs: a reader below it does not see
  // the row (missing, outside lists and totals), a writer below it is refused.
  extern dec accessLevel(target: Operation, level: valueof string);
  // F4: a property of a shared record (or of a row reached through one) that a
  // caller below this level never receives; filters and orders on it need it too.
  extern dec readLevel(target: ModelProperty, level: valueof string);
  // F4: a stored value the server derives when the operation runs (a create of
  // a row under shared access, with its lines, or a recomputation), from a
  // closed typed expression over the row, the records it references, sums over
  // the rows that name it and quantities converted between units of one family
  // (packages/adapters/derivation.mjs). "lines.field" derives each line,
  // "reference.field" the referenced record. Repeatable; applied in order.
  extern dec derive(target: Operation, field: valueof string, expression: valueof string);
  // F4: a condition the written row (or, with scope "lines", each line) must
  // meet; otherwise nothing is written and the answer is 422 with the message.
  extern dec require(target: Operation, expression: valueof string, message: valueof string, scope?: valueof string);
  // F4: units of measure: families separated by "|", each unit with its factor
  // to the family's base ("g=1,kg=1000|ml=1,l=1000|unit=1").
  extern dec unitScale(target: Enum, spec: valueof string);
  /** F2: every account a reference list names must hold at least this level (read, write, admin) on the row that owns the list. */
  extern dec principalAccess(target: ModelProperty, level: valueof string);
  extern dec resourceChildren(target: Model, relation: valueof string, single: valueof string, many: valueof string, identity: valueof string, body: valueof string, maxLength: valueof int32, created: valueof string, updated: valueof string, author: valueof string);
  // Server-derived authenticated owner of an isolated entity (S1a).
  // Owner of the row, set from the signed-in subject. By default the row is
  // private to its owner; with scope "writes" (S26) anyone holding the read
  // grant may read it, and only the owner may change or delete it.
  extern dec ownerIdentity(target: ModelProperty, scope?: valueof string);
  /** GEN-5: on a "writes" owner field, a holder of `capability` may also change or
   * remove rows of other owners; with parentOwner "delete", the owner of the
   * row's parent (through its parent path reference) may remove it too. */
  extern dec ownerOverride(target: ModelProperty, capability: valueof string, parentOwner?: valueof string);
  /** GEN-6: a list value refuses a repeated item (400) instead of storing it twice. */
  extern dec distinctItems(target: ModelProperty);
  /** GEN-6: the items of a string or int32 list name rows of `entity` by its unique
   * field `key`, in order. They are kept as relations (a link table), not copied
   * values: mode "existing" refuses a name that has no row; "create" also inserts
   * the missing rows in the same transaction as the write. */
  extern dec referenceList(target: ModelProperty, entity: valueof string, key: valueof string, mode: valueof string);
  // S26: the entity is a local account. `login` is a unique string field used
  // to sign in; every authenticated account holds `capabilities` (comma list);
  // requests carry the issued token with the `scheme` ("Bearer" or "Token").
  extern dec account(target: Model, login: valueof string, capabilities: valueof string, scheme?: valueof string, identityMode?: valueof string);
  extern dec managedIdentity(target: Model, spec: valueof string);
  extern dec managedContextualRead(target: Operation, spec: valueof string);
  extern dec managedContextualTransition(target: Operation, spec: valueof string);
  extern dec managedContextualCreate(target: Operation, spec: valueof string);
  extern dec managedContextualList(target: Operation, spec: valueof string);
  extern dec managedTransactionLog(target: Operation, spec: valueof string);
  extern dec managedContextualEdit(target: Operation, spec: valueof string);
  extern dec managedContextualReassign(target: Operation, spec: valueof string);
  extern dec managedContextualProfile(target: Operation, spec: valueof string);
  extern dec managedContextualUpsert(target: Operation, spec: valueof string);
  extern dec managedCatalog(target: Operation, spec: valueof string);
  extern dec managedRecord(target: Operation, spec: valueof string);
  // S26: a write-only secret of an account's registration or login body. It is
  // never stored in the entity: the runtime keeps only a salted PBKDF2 hash.
  extern dec password(target: ModelProperty);
  // Public projection by a unique account alias, with membership of a declared
  // directional relationship relative to the verified local account.
  extern dec accountProjection(target: Operation, relation: valueof string, lookup: valueof string, fields: valueof string, membership: valueof string, envelope: valueof string);
  // S26: the operation's response carries a newly issued account token in `field`.
  extern dec issueToken(target: Operation, field: valueof string, schemeField?: valueof string);
  extern dec loginBy(target: Operation, input: valueof string, fields: valueof string);
  /** GEN-1: roles of a generated local account ("role=grant,grant;role=..."); the bootstrap role is applied by the operator at startup. */
  extern dec accountRoles(target: Model, field: valueof string, initial: valueof string, grants: valueof string, bootstrap?: valueof string);
  /** GEN-1: an account role operation that assigns this declared role. */
  extern dec assignRole(target: Operation, value: valueof string);
  // S25: after the operation, answer with the named GET of the same key
  // (for relate/unrelate: the related row as the signed-in subject sees it).
  extern dec respondWith(target: Operation, operation: valueof string);
  extern dec editFields(target: Operation, fields: valueof string);
  // S28: rows of this entity are persisted requests to run `operation` (a
  // reset) for the row named by `key`, processed asynchronously with up to
  // `maxAttempts` attempts (default 3). `state` (queued/done/failed, initially
  // queued), `attempts` and `outcome` are written by the processor only.
  extern dec deferred(target: Model, operation: valueof string, key: valueof string, state: valueof string, attempts: valueof string, outcome: valueof string, maxAttempts?: valueof int32);
  // S27: delimited text records. `fields` lists entity fields in line order;
  // "field:hhmm" reads/writes minutes as a 4-digit 24-hour time. With
  // `tailWhen` ("field=value"), the trailing optional fields are absent
  // exactly when that field has that value. For importRecords the identity is
  // `identityFrom` fields joined by "-".
  // hhmmInclusiveEnd converts a source inclusive minute to its internal
  // exclusive bound (+1 on import, -1 on export); hhmm is unchanged.
  extern dec textRecords(target: Operation, fields: valueof string, tailWhen?: valueof string, identityFrom?: valueof string);
  // S27: one section of a text export: rows of `child` whose `reference` is
  // the exported row, written as `fields` (paths may read "ref.field").
  extern dec textExport(target: Operation, child: valueof string, reference: valueof string, fields: valueof string);
  // S26/S27: request or response body wrapped in one named property ({"user":{...}}).
  extern dec requestEnvelope(target: Operation, name: valueof string);
  extern dec errorMessage(target: Operation, status: valueof int32, key: valueof string, message: valueof string, code?: valueof string);
  // GEN-7: a declared error body answers one refusal cause (unauthenticated,
  // forbidden, owner, missing, validation, conflict) with an explicit shape:
  // role fields, literal constants, or no body at all.
  extern dec refusal(target: Model, cause: valueof string);
  extern dec errorField(target: ModelProperty, role: valueof string);
  extern dec normalizeEmptyToNull(target: Operation, fields: valueof string);
  extern dec responseEnvelope(target: Operation, name: valueof string);
  // Required immutable subject selected at creation. Decision also needs a separate role.
  extern dec assignedReviewer(target: ModelProperty);
  // S1c: optional output field omitted unless actor has an independent read capability.
  extern dec readCapability(target: ModelProperty, capability: valueof string);
  extern dec unique(target: ModelProperty);
  // Portable compound uniqueness (2..4 distinct required columns), one rule per entity.
  extern dec uniqueTogether(target: Model, fields: valueof string);
  // One atomic UPDATE of all 2–4 editable string members of a compound key.
  extern dec patchTogether(target: Operation, fields: valueof string);
  // At most one record in a declared active state per non-null compound key.
  extern dec uniqueWhen(target: Model, fields: valueof string,
    stateField: valueof string, activeState: valueof string);
  // Maximum number of persisted rows globally or per required scope reference.
  extern dec maxCardinality(target: Model, maximum: valueof int32, scope?: valueof string);
  // Document reset (behavior "reset"): remove every child row of a scope...
  extern dec resetScope(target: Operation, child: valueof string, reference: valueof string);
  // ...and assign a declared constant to a root field, in one transaction.
  extern dec resetField(target: Operation, field: valueof string, value: valueof string);
  // Task-oriented UI: list the operation in the application's main task menu
  // under a label, sorted by order. Presentation only; never changes authority.
  // Optional mode: startupWhenEmpty for an import, saveFile for a text export.
  extern dec uiTask(target: Operation, label: valueof string, order?: valueof int32, mode?: valueof string);
  extern dec uiPublication(target: Operation, brand: valueof string, routes: valueof string, fields: valueof string, profileFields: valueof string, tokenStorage: valueof string, debug: valueof string, pageSize: valueof int32);
  // Optimistic concurrency: PostgreSQL keeps a document revision; every update
  // or delete of the row requires a strong If-Match equal to it, then bumps it.
  extern dec versioned(target: Model);
  // Child rows belong to the versioned document named by this required
  // reference; every child write requires the document's If-Match and bumps it.
  extern dec versionedBy(target: Model, reference: valueof string);
  // Partitioned, nonempty half-open int32 intervals; no overlapping rows.
  extern dec nonOverlapping(target: Model, partition: valueof string,
    start: valueof string, endExclusive: valueof string,
    group?: valueof string, members?: valueof string, absentMember?: valueof string);
  // Required tuple refers to the same target row as its identity reference.
  extern dec referenceTogether(target: Model, local: valueof string,
    entity: valueof string, remote: valueof string, mode?: valueof string);
  // F2: authority "write" means a writer may name only a row it may itself
  // write (the target's owner or a holder of its override), checked by the
  // server on create and edit; without it, the target's read grant suffices.
  extern dec reference(target: ModelProperty, entity: valueof string, onDelete?: valueof string, authority?: valueof string);
  extern dec view(target: Model, label: valueof string);
  // Presentation metadata only: never changes business validation or authorization.
  extern dec uiLabel(target: ModelProperty, label: valueof string);
  extern dec uiHelp(target: ModelProperty, help: valueof string);
  // clockMinute and clockInclusiveEnd display a bounded int32 as a time of day;
  // the latter displays the previous minute while preserving the exclusive wire bound.
  extern dec uiControl(target: ModelProperty, control: valueof string);
  extern dec uiSection(target: ModelProperty, section: valueof string);
  extern dec uiPlaceholder(target: ModelProperty, placeholder: valueof string);
  extern dec initial(target: ModelProperty, value: valueof string);
  // Server-assigned constant: no client input, transitions or mutable HTTP path.
  extern dec fixedInitial(target: ModelProperty, value: valueof string);
  // Server clock on successful ordinary create; no client input.
  extern dec serverTimestamp(target: ModelProperty, mode?: valueof string);
  /** F2: the server records when the named boolean of the same row turns true and clears it when false. */
  extern dec stampedWhen(target: ModelProperty, field: valueof string);
  extern dec computedSum(target: ModelProperty, fields: valueof string);
  // Read-only base-10 multiplication, materialized exactly in PostgreSQL.
  extern dec computedProduct(target: ModelProperty, left: valueof string, right: valueof string);
  // Output scale is @exactDecimal(...). PostgreSQL half-up is defined for nonnegative products.
  extern dec computedRoundedProduct(target: ModelProperty, left: valueof string,
    right: valueof string, mode: valueof string);
  // Compound SQL expression over editable sources; not generated-column chaining.
  extern dec computedDiscountedTotal(target: ModelProperty, price: valueof string,
    quantity: valueof string, discount: valueof string, mode: valueof string);
  // A string field is mandatory when an enum-valued sibling equals a declared value.
  extern dec requiredWhen(target: ModelProperty, field: valueof string, equals: valueof string);
  // A field is forbidden when a sibling TypeSpec enum equals the declared value.
  extern dec forbidWhen(target: ModelProperty, field: valueof string, equals: valueof string);
  // Strict temporal order against another UTC date-time in the same entity.
  extern dec afterField(target: ModelProperty, field: valueof string);
  // Strict exact decimal or int32 comparison against a required sibling of the same scalar family.
  extern dec greaterThanField(target: ModelProperty, field: valueof string);
  // Exact decimal, encoded as JSON string; bounds are strings to avoid JS rounding.
  extern dec exactDecimal(target: ModelProperty, precision: valueof int32, scale: valueof int32,
    min?: valueof string, max?: valueof string);
  extern dec transition(target: Operation, from: valueof string, to: valueof string);
  // Exact-decimal balance decrement and ledger row insert in one local transaction.
  // Guarded, exactly-once cancellation of a debitExact posting with atomic credit.
  // Consistent ledger snapshot: opening - posted debits vs persisted available.
  extern dec reconcileExact(target: Operation, openingField: valueof string, availableField: valueof string,
    childEntity: valueof string, referenceField: valueof string, amountField: valueof string,
    stateField: valueof string, postedState: valueof string, reversedState: valueof string,
    chargeSource?: valueof string, serverOnly?: valueof boolean,
    lifecycle?: valueof boolean, adjustmentPreview?: valueof boolean,
    adjustmentJournal?: valueof boolean, unverifiedProofField?: valueof string);
  extern dec reverseExact(target: Operation, balanceEntity: valueof string,
    availableField: valueof string, referenceField: valueof string, amountField: valueof string);
  extern dec debitExact(target: Operation, balanceEntity: valueof string,
    availableField: valueof string, referenceField: valueof string, amountField: valueof string);
  // Move checked positive int32 units between two distinct records and insert a journal row.
  // Read an exact full-document positive int32 sum in one PostgreSQL MVCC snapshot.
  // Requires a matching @createDetails, mandatory FK and both reader capabilities.
  extern dec detailSum(target: Operation, childEntity: valueof string,
    parentField: valueof string, quantityField: valueof string);
  // Dynamic 1..20 child rows in the CREATE request, committed with the parent.
  // Child's declared FK back to parent is assigned by the server.
  // Opt-in: exact money on child rows is the sole authority for one parent
  // source field. Both optional parameters MUST be supplied together.
  extern dec createDetails(target: Operation, childEntity: valueof string,
    parentField: valueof string, rowsField: valueof string,
    chargeAmountField?: valueof string, chargeTotalField?: valueof string);
  // Two to four flat movement legs: "fromA,toA,unitsA;fromB,toB,unitsB".
  // All participating balances settle once, in a single database transaction.
  extern dec moveBatch(target: Operation, stockEntity: valueof string,
    availableField: valueof string, legs: valueof string);
  // Exactly-once reversal of the entire immutable batch, with state audit.
  extern dec reverseBatch(target: Operation, stockEntity: valueof string,
    availableField: valueof string, legs: valueof string);
  extern dec moveUnits(target: Operation, stockEntity: valueof string, availableField: valueof string,
    sourceField: valueof string, targetField: valueof string, quantityField: valueof string);
  // Atomic reversal of a journalled movement, guarded by its state.
  extern dec reverseUnits(target: Operation, stockEntity: valueof string, availableField: valueof string,
    sourceField: valueof string, targetField: valueof string, quantityField: valueof string);
  extern dec reserve(target: Operation, stockEntity: valueof string,
    availableField: valueof string, referenceField: valueof string, quantityField: valueof string);
  extern dec release(target: Operation, stockEntity: valueof string,
    availableField: valueof string, referenceField: valueof string, quantityField: valueof string);
  // Single-statement SUM over active child rows; requires both parent/child read authority.
  extern dec relatedSum(target: Operation, childEntity: valueof string, referenceField: valueof string,
    quantityField: valueof string, stateField: valueof string, activeState: valueof string);
  // Candidate typed local priced-document semantics; runtime support is gated separately.
  extern dec pricedDocument(target: Operation, catalogEntity: valueof string, childEntity: valueof string,
    bindings: valueof string);
  extern dec groupedPlacement(target: Operation, bindings: valueof string);
  extern dec groupedStock(target: Operation, bindings: valueof string);
  // Read-only duration from a declared immutable placement and receipt pair.
  extern dec completedOrderDuration(target: Operation, placement: valueof string, receipt: valueof string);
  // Bounded exact-integer table preview: closed expression plan, no persistence effects.
  extern dec exactTable(target: Operation, plan: valueof string);
  // Candidate guarded command with logical IR resource bindings.
  extern dec atomicCommand(target: Operation, plan: valueof string);
  extern dec relatedEffect(target: Operation, targetRef: valueof string, amountField: valueof string, targetField: valueof string,
    compareField?: valueof string, suppliedField?: valueof string, resultField?: valueof string);
  extern dec frozenReceipt(target: Operation, bindings: valueof string);
  extern dec audit(target: Operation, fields: valueof string);
  extern dec behavior(target: Operation, kind: valueof string,
    entity: valueof string, field?: valueof string, input?: valueof string);
  // Explicit same-row projection; list mappings require a count key.
  extern dec readPrincipalMembership(target: Operation, name: valueof string, issuer: valueof string);
  extern dec readCount(target: Operation, name: valueof string, link: valueof string, sourceReference: valueof string, targetReference: valueof string);
  // Omitted mode and scalar require a bounded junction. scalarAll explicitly
  // publishes all linked scalar values with no cardinality limit or truncation.
  extern dec readThrough(target: Operation, name: valueof string, link: valueof string, sourceReference: valueof string, targetReference: valueof string, fields: valueof string, mode?: valueof string);
  // Selects one row of the behavior entity by required query criteria (equality
  // on same-named fields), an order with identity tie-break and a position:
  // first, last, lowerMedian (ceil(n/2)-th) or only (exactly one, else 409).
  extern dec selectOne(target: Operation, criteria: valueof string, orderField: valueof string, direction: valueof string, position: valueof string);
  // Explicit bounded relational count; the JSON contains identifiers and bounds, never SQL.
  extern dec windowedDistinctAggregate(target: Operation, spec: valueof string);
  // Candidate ranked transaction: closed roles, effects and source wire paths.
  extern dec rankedTransaction(target: Operation, spec: valueof string);
  extern dec rankedCollectionTransaction(target: Operation, spec: valueof string);
  extern dec partitionedPendingJob(target: Operation, spec: valueof string);
  // S27: publish the nested read `name` as the response root: its leaves under
  // `name`, its collections and aggregates as siblings; 404 when it is absent.
  extern dec readRoot(target: Operation, name: valueof string);
  // Repeatable aggregate of a bounded child scope of the projected row:
  // count, countDistinct(field) or exact sum(field). A field may read through
  // one forward reference of the child ("ref.field").
  extern dec readAggregate(target: Operation, name: valueof string, function: valueof string, child: valueof string, reference: valueof string, field?: valueof string);
  // Repeatable: one child row chosen by order (first or last, identity tie-break)
  // as a nested object, or null. Collections named "<name>.<collection>" nest in it.
  extern dec readNested(target: Operation, name: valueof string, child: valueof string, reference: valueof string, fields: valueof string, orderField: valueof string, direction: valueof string, position: valueof string);
  // Repeatable on protected projections. mode "all" explicitly publishes every
  // child row of a scope that declares no maximum (never truncated).
  extern dec readCollection(target: Operation, name: valueof string, child: valueof string, reference: valueof string, fields: valueof string, orderField?: valueof string, direction?: valueof string, mode?: valueof string);
  extern dec readRelated(target: Operation, name: valueof string, reference: valueof string, fields: valueof string, principalField?: valueof string);
  extern dec readResponse(target: Operation, envelope: valueof string, fields: valueof string, count?: valueof string);
  // F2: operator is eq, ne, gte, lte, contains, in (a comma-separated list of
  // values of a string or int32 field) or isNull (a boolean: unset or set, on an
  // optional field). Filters naming the same group match when any of them does
  // (OR); groups and ungrouped filters must all match (AND).
  extern dec queryFilter(target: ModelProperty, path: valueof string, operator: valueof string, group?: valueof string);
  // F2: an optional string query parameter choosing the order: up to three of
  // the listed fields, each optionally prefixed by "-" for descending, separated
  // by commas. The entity identity always breaks ties. Absent: the declared order.
  extern dec querySort(target: ModelProperty, fields: valueof string);
  // GEN-4: a path parameter that names the parent row through a required restrict
  // reference of the operation's entity, by the parent's identity or by another
  // unique field of the parent ("key"). Lists are scoped to that parent; keyed
  // reads and writes answer 404 for a row of another parent; a create takes the
  // reference from the path. A missing parent answers 404.
  extern dec parentPath(target: ModelProperty, field: valueof string, key?: valueof string);
  // GEN-4: a queryPage filter through an intermediate (link) entity whose
  // required restrict references "source" (to the listed entity) and "target"
  // (to another entity) relate both; the value names the target row by its
  // identity or by another unique field ("key"). On a path parameter the target
  // must exist (404).
  extern dec linkFilter(target: ModelProperty, link: valueof string, source: valueof string, targetReference: valueof string, key?: valueof string);
  extern dec queryOrder(target: Operation, field: valueof string, direction: valueof string);
  extern dec overdueAlert(target: Model, dueField: valueof string, stateField: valueof string,
    terminalState: valueof string, recipientField: valueof string, channel: valueof string);
  extern dec capability(target: Operation, name: valueof string);
}
