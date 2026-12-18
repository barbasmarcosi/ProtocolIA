import { createTypeSpecLibrary, type Program, type Type, type DecoratorContext, type Model,
  type ModelProperty, type Operation, type Enum } from "@typespec/compiler";

export const $lib = createTypeSpecLibrary({
  name:"@protocolia/domain",
  diagnostics:{},
  state:{
    entity: {description:"ProtocolIA entity contract metadata"},
    publicIdentity: {description:"ProtocolIA publicIdentity contract metadata"},
    resourceAlias: {description:"Server-generated UUID and mutable public slug derived from a declared source"},
    resourceTags: {description:"Ordered unique text labels with normalized resource association"},
    resourceMembership: {description:"Local account membership and derived count on stable resource"},
    accessGrant: {description:"F2: rows granting a principal a level of access to a record"},
    writeLock: {description:"F2: a boolean that makes a shared record and the rows reached through it read-only while true"},
    callerLevel: {description:"F2: a response-only property with the caller's effective level on the record"},
    accessVia: {description:"F2: a row reached, and protected, through the record it references"},
    stampedWhen: {description:"F2: a moment the server records when a boolean of the same row turns true"},
    inverseLink: {description:"F2: a directed link between two rows of one kind, kept together with its declared inverse"},
    principalAccess: {description:"F2: every account named by a reference list holds a level on the row that owns the list"},
    batchOf: {description:"F2: one guarded single-row write applied to many rows atomically"},
    extension: {description:"F3: a pure typed calculation computed by an owner-provided implementation"},
    accessLevel: {description:"F4: the shared level an operation needs on its row"},
    readLevel: {description:"F4: a property answered only to callers holding a shared level"},
    derive: {description:"F4: stored values derived by the server from a closed typed expression"},
    require: {description:"F4: conditions a written row must meet"},
    unitScale: {description:"F4: units of measure grouped in families with their factors"},
    resourceChildren: {description:"Authored dependent text collection with independent server identity"},
    unique: {description:"ProtocolIA unique contract metadata"},
    uniqueTogether: {description:"Required fields unique as a compound business key"},
    patchTogether: {description:"Atomic 2–4-field business-key update on a declared uniqueTogether entity"},
    referenceTogether: {description:"Required identity-anchored tuple references one target row"},
    maxCardinality: {description:"Transactional maximum row count globally or per required scope reference"},
    versioned: {description:"Database-kept document revision checked by If-Match on every update and delete"},
    resetScope: {description:"Repeatable child scope removed by a document reset"},
    uiTask: {description:"Main task menu entry of the generated UI (presentation only)"},
    uiPublication: {description:"Opt-in public page composition with explicit route and projection bindings"},
    resetField: {description:"Repeatable constant assigned to the root by a document reset"},
    versionedBy: {description:"Child writes require and bump the If-Match revision of the referenced versioned document"},
    nonOverlapping: {description:"Partitioned non-overlap invariant over half-open integer intervals"},
    uniqueWhen: {description:"Partial unique business key limited to one declared finite state"},
    assignedReviewer: {description:"Designated subject for role-checked decisions"},
    ownerIdentity: {description:"Non-client-writable owner field bound to authenticated subject"},
    ownerOverride: {description:"GEN-5: actors besides the owner who may change or remove an owned row"},
    distinctItems: {description:"GEN-6: a list value refuses repeated items"},
    referenceList: {description:"GEN-6: list items name rows of another entity by a unique key (link table)"},
    account: {description:"Local account entity: login field, granted capabilities and token scheme (S26)"},
    managedIdentity: {description:"Candidate managed identity and role-specific session policy"},
    managedContextualRead: {description:"Explicit role and relationship scoped read"},
    managedContextualTransition: {description:"Explicit guarded contextual state transition"},
    managedContextualCreate: {description:"Explicit server-owned contextual resource creation"},
    managedContextualList: {description:"Bounded relationship-scoped resource discovery"},
    managedTransactionLog: {description:"Closed transaction code mapping and own-log read"},
    managedContextualEdit: {description:"Explicit relationship-scoped attribute edit"},
    managedContextualReassign: {description:"Relationship-scoped reassignment of one identity reference"},
    managedContextualProfile: {description:"Owner-selected read of a one-per-account profile"},
    managedContextualUpsert: {description:"Owner-selected create-or-update of a one-per-account profile"},
    managedCatalog: {description:"Administered catalog operation on records owned by no account"},
    managedRecord: {description:"Authored record operation on records one account writes about another"},
    password: {description:"Write-only account secret, stored only as a salted hash (S26)"},
    accountProjection: {description:"Public account projection and local-subject membership relationship"},
    issueToken: {description:"Response field carrying a newly issued account token (S26)"},
    loginBy: {description:"Explicit alternate unique account login fields"},
    accountRoles: {description:"Declared roles of a generated local account: role field, initial role, grants per role and optional operator bootstrap role"},
    assignRole: {description:"A role administration operation that assigns one fixed declared role"},
    serverIdentity: {description:"GEN-2: the public integer identity is assigned by the database, never by the client"},
    pageRole: {description:"GEN-3: role of a parameter or response property in a declared page/size transport"},
    respondWith: {description:"Answer with a named GET of the same key (S25/S26c)"},
    editFields: {description:"Atomic optional-subset edit of explicitly authorized resource fields"},
    deferred: {description:"Persisted asynchronous job entity (S28)"},
    textRecords: {description:"Delimited text record format for import (S27)"},
    textExport: {description:"Repeatable section of a delimited text export (S27)"},
    requestEnvelope: {description:"Request body wrapped in one named property"},
    errorMessage: {description:"Explicit wire message for a declared refusal or typed issue; repeatable"},
    refusal: {description:"GEN-7: the refusal cause answered by a declared error body"},
    errorField: {description:"GEN-7: role of a property in a declared error body"},
    normalizeEmptyToNull: {description:"Normalize explicitly selected nullable account edit fields from empty string to null"},
    responseEnvelope: {description:"Response body wrapped in one named property"},
    readCapability: {description:"Omit an optional sensitive response field without its independent read permission"},
    reference: {description:"ProtocolIA foreign-key reference to a public identity"},
    view: {description:"ProtocolIA view contract metadata"},
    uiLabel: {description:"User-visible human label on a field, independent of persistence name"},
    uiHelp: {description:"Contextual user guidance on a field"},
    uiControl: {description:"Display-only input control hint, no business semantic change"},
    uiSection: {description:"Declarative visual grouping for editable form fields"},
    uiPlaceholder: {description:"Presentation-only sample text, not a default or constraint"},
    initial: {description:"Initial immutable state for a finite-state field"},
    fixedInitial: {description:"Server-only immutable fixed string with database constraint"},
    serverTimestamp: {description:"Database-assigned UTC millisecond instant on create"},
    computedSum: {description:"Read-only bounded sum of required integer fields"},
    computedProduct: {description:"Read-only exact decimal product of two required nonnegative fields"},
    computedRoundedProduct: {description:"Read-only rounded positive decimal product, explicit half_up mode"},
    computedDiscountedTotal: {description:"Read-only discounted monetary total, typed half_up rounding"},
    requiredWhen: {description:"Require an optional field when a sibling enum matches its source-declared value"},
    forbidWhen: {description:"Forbid an optional field when a sibling enum matches a declared value"},
    afterField: {description:"A UTC date-time must be strictly after a required sibling UTC date-time"},
    greaterThanField: {description:"Strict comparison between typed int32 fields or exact decimal fields"},
    exactDecimal: {description:"Exact base10 precision, scale and string-encoded minimum/maximum bounds"},
    transition: {description:"Atomic business state transition with guarded source/target"},
    reserve: {description:"Atomic checked stock debit and referenced reservation insert"},
    moveUnits: {description:"Atomic two-record inventory transfer and durable movement creation"},
    moveBatch: {description:"Atomic 2–4-leg movement net settlement over shared parent balances and durable journal row"},
    groupedPlacement: {description:"Atomic local placement of immutable documents grouped by source relationship"},
    groupedStock: {description:"Scoped grouped stock report, exact totals before paging"},
    completedOrderDuration: {description:"Exact elapsed duration over immutable placement and unique receipt"},
    exactTable: {description:"Bounded exact integer table preview with explicit guard and output ranges"},
    relatedEffect: {description:"Bounded persisted detail selection with a guarded integer effect"},
    atomicCommand: {description:"Candidate guarded multi-resource command with explicit relationship bindings"},
    frozenReceipt: {description:"Bounded receipt of a frozen versioned document"},
    pricedDocument: {description:"Candidate bounded server-priced atomic document with catalog effects"},
    createDetails: {description:"Atomic parent and dynamic typed child collection insert (1–20 rows)"},
    versionedDetails: {description:"Opt-in document-wide optimistic version for bounded detail append and audited child patches"},
    replaceDetails: {description:"Atomically replace all child rows of a versioned bounded document"},
    detailSum: {description:"Authorized, snapshot-consistent full relational detail quantity sum"},
    reverseBatch: {description:"Exactly-once reversal of all bounded batch legs in one auditable transaction"},
    reverseUnits: {description:"Exactly-once guarded reversal of a journalled transfer"},
    debitExact: {description:"Atomic exact decimal debit and durable child posting"},
    reverseExact: {description:"Exactly-once guarded reversal and exact decimal credit"},
    reconcileExact: {description:"Authorized snapshot reconciliation with optional typed charge-source initialization guard"},
    release: {description:"Exactly-once guarded cancellation and transactional stock restoration"},
    relatedSum: {description:"Read-only MVCC snapshot of active quantities in a related entity"},
    audit: {description:"Auditable, explicitly allowlisted business fields; no request payload logging"},
    behavior: {description:"ProtocolIA behavior contract metadata"},
    capability: {description:"ProtocolIA capability contract metadata"},
    queryFilter: {description:"Explicit typed HTTP query filter on an entity or one FK hop"},
    querySort: {description:"F2: caller-chosen order among declared fields, with a unique tie-break"},
    parentPath: {description:"GEN-4: path parameter scoping an operation to a parent row through a reference"},
    linkFilter: {description:"GEN-4: queryPage filter through an intermediate link entity"},
    readPrincipalMembership: {description:"Verified JWT principal membership of an explicitly counted relation"},
    readCount: {description:"Explicit public count of protected junction membership"},
    readThrough: {description:"Explicit public junction projection with declared cardinality semantics"},
    readCollection: {description:"Explicit bounded reverse FK read collection"},
    rankedTransaction: {description:"Candidate independently selected relational command"},
    rankedCollectionTransaction: {description:"Bounded ordered authored collection transaction"},
    partitionedPendingJob: {description:"Durable partitioned pending lifecycle command"},
    windowedDistinctAggregate: {description:"Bounded distinct count across an anchored relational window"},
    selectOne: {description:"Single-row selection by query criteria, order and position (repeatable: alternatives)"},
    readRoot: {description:"Publishes a nested read as the response root (S27)"},
    readAggregate: {description:"Repeatable bounded child aggregate in a protected projection"},
    readNested: {description:"Repeatable nested child row chosen by order in a protected projection"},
    readRelated: {description:"Explicit public one-hop read projection"},
    readResponse: {description:"Explicit bounded HTTP read projection"},
    queryOrder: {description:"Deterministic declared query ordering"},
    recipientIdentity: {description:"Explicit trusted issuer/subject to recipient binding"},
    overdueAlert: {description:"Persistent overdue inbox rule; no external delivery implied"},
  },
});

function entity(context: DecoratorContext, target: Model): void {
  context.program.stateMap($lib.stateKeys.entity).set(target, {});
}

function publicIdentity(context: DecoratorContext, target: ModelProperty): void {
  context.program.stateMap($lib.stateKeys.publicIdentity).set(target, {});
}

function resourceAlias(context: DecoratorContext,target: Model,field:string,source:string,mode?:string,ownerDenial?:string):void {
  context.program.stateMap($lib.stateKeys.resourceAlias).set(target,{field,source,...(mode!==undefined?{mode}:{}),...(ownerDenial!==undefined?{ownerDenial}:{})});
}

function resourceMembership(context:DecoratorContext,target:Model,relation:string,member:string,count:string):void {
  context.program.stateMap($lib.stateKeys.resourceMembership).set(target,{relation,member,count});
}
// F2: a grant row gives `principal` (an account, or the holders of a group
// record) the `level` (read, write, admin) on the `resource` record.
function accessGrant(context:DecoratorContext,target:Model,resource:string,principal:string,level:string,options?:string):void {
  context.program.stateMap($lib.stateKeys.accessGrant).set(target,{resource,principal,level,...(options!==undefined?{options}:{})});
}
// F2: a row with no access of its own: who may read or change it is decided
// by the record its `field` references.
function writeLock(context:DecoratorContext,target:ModelProperty):void {
  context.program.stateMap($lib.stateKeys.writeLock).set(target,{});
}

function callerLevel(context:DecoratorContext,target:ModelProperty):void {
  context.program.stateMap($lib.stateKeys.callerLevel).set(target,{});
}

function accessVia(context:DecoratorContext,target:Model,field:string):void {
  context.program.stateMap($lib.stateKeys.accessVia).set(target,{field});
}
function inverseLink(context:DecoratorContext,target:Model,source:string,targetField:string,kind:string,pairs:string):void {
  context.program.stateMap($lib.stateKeys.inverseLink).set(target,{source,target:targetField,kind,pairs});
}
function principalAccess(context:DecoratorContext,target:ModelProperty,level:string):void {
  context.program.stateMap($lib.stateKeys.principalAccess).set(target,{level});
}

function extension(context:DecoratorContext,target:Operation,name:string,version:string):void {
  context.program.stateMap($lib.stateKeys.extension).set(target,{name,version});
}
function accessLevel(context:DecoratorContext,target:Operation,level:string):void {
  context.program.stateMap($lib.stateKeys.accessLevel).set(target,{level});
}
function readLevel(context:DecoratorContext,target:ModelProperty,level:string):void {
  context.program.stateMap($lib.stateKeys.readLevel).set(target,{level});
}
// Repeatable: each application is kept, in declaration order.
function derive(context:DecoratorContext,target:Operation,field:string,expression:string):void {
  const map=context.program.stateMap($lib.stateKeys.derive),list=(map.get(target)?.list??[]) as unknown[];
  map.set(target,{list:[{field,expression},...list]});
}
function require(context:DecoratorContext,target:Operation,expression:string,message:string,scope?:string):void {
  const map=context.program.stateMap($lib.stateKeys.require),list=(map.get(target)?.list??[]) as unknown[];
  map.set(target,{list:[{expression,message,...(scope!==undefined?{scope}:{})},...list]});
}
function unitScale(context:DecoratorContext,target:Enum,spec:string):void {
  context.program.stateMap($lib.stateKeys.unitScale).set(target,{spec});
}
function batchOf(context:DecoratorContext,target:Operation,operation:string):void {
  context.program.stateMap($lib.stateKeys.batchOf).set(target,{operation});
}
function resourceChildren(context:DecoratorContext,target:Model,relation:string,single:string,many:string,identity:string,body:string,maxLength:number,created:string,updated:string,author:string):void {
  context.program.stateMap($lib.stateKeys.resourceChildren).set(target,{relation,single,many,identity,body,maxLength,created,updated,author});
}
function resourceTags(context:DecoratorContext,target:Model,name:string,maximum:number,maxLength:number):void {
  context.program.stateMap($lib.stateKeys.resourceTags).set(target,{name,maximum,maxLength});
}
function unique(context: DecoratorContext, target: ModelProperty): void {
  context.program.stateMap($lib.stateKeys.unique).set(target, {});
}

function referenceTogether(context: DecoratorContext, target: Model,
  local: string, entity: string, remote: string, mode?: string): void {
  context.program.stateMap($lib.stateKeys.referenceTogether).set(target,{local,entity,remote,...(mode===undefined?{}:{mode})});
}

function uiPublication(context: DecoratorContext,target: Operation,brand:string,routes:string,fields:string,profileFields:string,tokenStorage:string,debug:string,pageSize:number):void {
  context.program.stateMap($lib.stateKeys.uiPublication).set(target,{brand,routes,fields,profileFields,tokenStorage,debug,pageSize});
}
function uiTask(context: DecoratorContext, target: Operation, label: string, order?: number, mode?: string): void {
  context.program.stateMap($lib.stateKeys.uiTask).set(target,{label,...(order===undefined?{}:{order}),...(mode===undefined?{}:{mode})});
}

function resetScope(context: DecoratorContext, target: Operation, child: string, reference: string): void {
  const map=context.program.stateMap($lib.stateKeys.resetScope);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{child,reference}]);
}

function resetField(context: DecoratorContext, target: Operation, field: string, value: string): void {
  const map=context.program.stateMap($lib.stateKeys.resetField);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{field,value}]);
}

function versioned(context: DecoratorContext, target: Model): void {
  context.program.stateMap($lib.stateKeys.versioned).set(target,{});
}

function versionedBy(context: DecoratorContext, target: Model, reference: string): void {
  context.program.stateMap($lib.stateKeys.versionedBy).set(target,{reference});
}

function maxCardinality(context: DecoratorContext, target: Model, maximum: number, scope?: string): void {
  context.program.stateMap($lib.stateKeys.maxCardinality).set(target,{maximum,...(scope===undefined?{}:{scope})});
}

function nonOverlapping(context: DecoratorContext, target: Model,
  partition: string, start: string, endExclusive: string, group?: string, members?: string, absentMember?: string): void {
  context.program.stateMap($lib.stateKeys.nonOverlapping).set(target,{partition,start,endExclusive,...(group===undefined?{}:{group}),...(members===undefined?{}:{members}),...(absentMember===undefined?{}:{absentMember})});
}

function uniqueWhen(context: DecoratorContext, target: Model,
  fields: string, stateField: string, activeState: string): void {
  context.program.stateMap($lib.stateKeys.uniqueWhen).set(target,{fields,stateField,activeState});
}
function patchTogether(context: DecoratorContext, target: Operation, fields: string): void {
  context.program.stateMap($lib.stateKeys.patchTogether).set(target,{fields});
}

function uniqueTogether(context: DecoratorContext, target: Model, fields: string): void {
  context.program.stateMap($lib.stateKeys.uniqueTogether).set(target,{fields});
}

function reference(context: DecoratorContext, target: ModelProperty, entity: string, onDelete?: string, authority?: string): void {
  context.program.stateMap($lib.stateKeys.reference).set(target, {entity, onDelete: onDelete ?? "restrict", ...(authority===undefined?{}:{authority})});
}

function view(context: DecoratorContext, target: Model, label: string): void {
  context.program.stateMap($lib.stateKeys.view).set(target, { label });
}

function uiLabel(context: DecoratorContext, target: ModelProperty, label: string): void {
  context.program.stateMap($lib.stateKeys.uiLabel).set(target,{label});
}
function uiHelp(context: DecoratorContext, target: ModelProperty, help: string): void {
  context.program.stateMap($lib.stateKeys.uiHelp).set(target,{help});
}
function uiControl(context: DecoratorContext, target: ModelProperty, control: string): void {
  context.program.stateMap($lib.stateKeys.uiControl).set(target,{control});
}
function uiSection(context: DecoratorContext, target: ModelProperty, section: string): void {
  context.program.stateMap($lib.stateKeys.uiSection).set(target,{section});
}
function uiPlaceholder(context: DecoratorContext, target: ModelProperty, placeholder: string): void {
  context.program.stateMap($lib.stateKeys.uiPlaceholder).set(target,{placeholder});
}

function initial(context: DecoratorContext, target: ModelProperty, value: string): void {
  context.program.stateMap($lib.stateKeys.initial).set(target, {value});
}

function fixedInitial(context: DecoratorContext, target: ModelProperty, value: string): void {
  context.program.stateMap($lib.stateKeys.fixedInitial).set(target,{value});
}

function stampedWhen(context: DecoratorContext, target: ModelProperty, field: string): void {
  context.program.stateMap($lib.stateKeys.stampedWhen).set(target,{field});
}

function serverTimestamp(context: DecoratorContext, target: ModelProperty, mode?: string): void {
  context.program.stateMap($lib.stateKeys.serverTimestamp).set(target, {mode:mode??"create"});
}

function computedSum(context: DecoratorContext, target: ModelProperty, fields: string): void {
  context.program.stateMap($lib.stateKeys.computedSum).set(target,{fields});
}

function computedProduct(context: DecoratorContext, target: ModelProperty, left: string, right: string): void {
  context.program.stateMap($lib.stateKeys.computedProduct).set(target,{left,right});
}
function computedRoundedProduct(context: DecoratorContext, target: ModelProperty, left: string, right: string, mode: string): void {
  context.program.stateMap($lib.stateKeys.computedRoundedProduct).set(target,{left,right,mode});
}
function computedDiscountedTotal(context: DecoratorContext, target: ModelProperty,
    price: string, quantity: string, discount: string, mode: string): void {
  context.program.stateMap($lib.stateKeys.computedDiscountedTotal).set(target,{price,quantity,discount,mode});
}
function exactDecimal(context: DecoratorContext, target: ModelProperty, precision: number, scale: number, min?: string, max?: string): void {
  context.program.stateMap($lib.stateKeys.exactDecimal).set(target,{precision,scale,min,max});
}

function afterField(context: DecoratorContext, target: ModelProperty, field: string): void {
  context.program.stateMap($lib.stateKeys.afterField).set(target,{field});
}
function greaterThanField(context: DecoratorContext, target: ModelProperty, field: string): void {
  context.program.stateMap($lib.stateKeys.greaterThanField).set(target,{field});
}

function requiredWhen(context: DecoratorContext, target: ModelProperty, field: string, equals: string): void {
  context.program.stateMap($lib.stateKeys.requiredWhen).set(target,{field,equals});
}
function forbidWhen(context: DecoratorContext, target: ModelProperty, field: string, equals: string): void {
  context.program.stateMap($lib.stateKeys.forbidWhen).set(target,{field,equals});
}

function readCapability(context: DecoratorContext, target: ModelProperty, capability: string): void {
  context.program.stateMap($lib.stateKeys.readCapability).set(target,{capability});
}
function assignedReviewer(context: DecoratorContext, target: ModelProperty): void {
  context.program.stateMap($lib.stateKeys.assignedReviewer).set(target,{enabled:true});
}
function account(context: DecoratorContext, target: Model, login: string, capabilities: string, scheme?: string, identityMode?: string): void {
  context.program.stateMap($lib.stateKeys.account).set(target,{login,capabilities,...(scheme!==undefined?{scheme}:{}),...(identityMode!==undefined?{identityMode}:{})});
}
function managedIdentity(context: DecoratorContext,target: Model,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedIdentity);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualRead(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualRead);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualTransition(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualTransition);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualCreate(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualCreate);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualList(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualList);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedTransactionLog(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedTransactionLog);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualEdit(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualEdit);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualProfile(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualProfile);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedCatalog(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedCatalog);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedRecord(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedRecord);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualUpsert(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualUpsert);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function managedContextualReassign(context: DecoratorContext,target: Operation,spec: string):void {
  const map=context.program.stateMap($lib.stateKeys.managedContextualReassign);
  map.set(target,{specs:[...((map.get(target) as {specs:string[]}|undefined)?.specs??[]),spec]});
}
function accountProjection(context: DecoratorContext,target: Operation,relation:string,lookup:string,fields:string,membership:string,envelope:string):void {
  context.program.stateMap($lib.stateKeys.accountProjection).set(target,{relation,lookup,fields,membership,envelope});
}
function password(context: DecoratorContext, target: ModelProperty): void {
  context.program.stateMap($lib.stateKeys.password).set(target,{enabled:true});
}
function issueToken(context: DecoratorContext, target: Operation, field: string, schemeField?: string): void {
  context.program.stateMap($lib.stateKeys.issueToken).set(target,{field,...(schemeField!==undefined?{schemeField}:{})});
}
function accountRoles(context: DecoratorContext,target: Model,field:string,initial:string,grants:string,bootstrap?:string):void {
  context.program.stateMap($lib.stateKeys.accountRoles).set(target,{field,initial,grants,...(bootstrap!==undefined?{bootstrap}:{})});
}
function serverIdentity(context: DecoratorContext,target: ModelProperty):void {
  context.program.stateMap($lib.stateKeys.serverIdentity).set(target,{});
}
function pageRole(context: DecoratorContext,target: ModelProperty,role:string,base?:number):void {
  context.program.stateMap($lib.stateKeys.pageRole).set(target,{role,...(base!==undefined?{base}:{})});
}
function assignRole(context: DecoratorContext,target: Operation,value:string):void {
  context.program.stateMap($lib.stateKeys.assignRole).set(target,{value});
}
function loginBy(context: DecoratorContext,target: Operation,input:string,fields:string):void {
  context.program.stateMap($lib.stateKeys.loginBy).set(target,{input,fields});
}
function textRecords(context: DecoratorContext, target: Operation, fields: string, tailWhen?: string, identityFrom?: string): void {
  context.program.stateMap($lib.stateKeys.textRecords).set(target,{fields,...(tailWhen!==undefined?{tailWhen}:{}),...(identityFrom!==undefined?{identityFrom}:{})});
}
function textExport(context: DecoratorContext, target: Operation, child: string, reference: string, fields: string): void {
  const map=context.program.stateMap($lib.stateKeys.textExport);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{child,reference,fields}]);
}
function deferred(context: DecoratorContext, target: Model, operation: string, key: string, state: string, attempts: string, outcome: string, maxAttempts?: number): void {
  context.program.stateMap($lib.stateKeys.deferred).set(target,{operation,key,state,attempts,outcome,...(maxAttempts!==undefined?{maxAttempts}:{})});
}
function respondWith(context: DecoratorContext, target: Operation, operation: string): void {
  context.program.stateMap($lib.stateKeys.respondWith).set(target,{operation});
}
function editFields(context: DecoratorContext,target: Operation,fields:string):void {
  context.program.stateMap($lib.stateKeys.editFields).set(target,{fields});
}
function requestEnvelope(context: DecoratorContext, target: Operation, name: string): void {
  context.program.stateMap($lib.stateKeys.requestEnvelope).set(target,{name});
}
function errorMessage(context: DecoratorContext,target: Operation,status:number,key:string,message:string,code?:string):void {
  const map=context.program.stateMap($lib.stateKeys.errorMessage);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{status,key,message,...(code!==undefined?{code}:{})}]);
}
function refusal(context: DecoratorContext,target: Model,cause:string):void {
  context.program.stateMap($lib.stateKeys.refusal).set(target,{cause});
}
function errorField(context: DecoratorContext,target: ModelProperty,role:string):void {
  context.program.stateMap($lib.stateKeys.errorField).set(target,{role});
}
function normalizeEmptyToNull(context:DecoratorContext,target:Operation,fields:string):void {
  context.program.stateMap($lib.stateKeys.normalizeEmptyToNull).set(target,{fields});
}
function responseEnvelope(context: DecoratorContext, target: Operation, name: string): void {
  context.program.stateMap($lib.stateKeys.responseEnvelope).set(target,{name});
}
function ownerIdentity(context: DecoratorContext, target: ModelProperty, scope?: string): void {
  context.program.stateMap($lib.stateKeys.ownerIdentity).set(target,{enabled:true,...(scope!==undefined?{scope}:{})});
}
function transition(context: DecoratorContext, target: Operation, from: string, to: string): void {
  context.program.stateMap($lib.stateKeys.transition).set(target, {from, to});
}

function reconcileExact(context: DecoratorContext, target: Operation, openingField: string,
  availableField: string, childEntity: string, referenceField: string, amountField: string,
  stateField: string, postedState: string, reversedState: string, chargeSource?: string,
  serverOnly?: boolean, lifecycle?: boolean, adjustmentPreview?: boolean,
  adjustmentJournal?: boolean, unverifiedProofField?: string): void {
  context.program.stateMap($lib.stateKeys.reconcileExact).set(target,
    {openingField,availableField,childEntity,referenceField,amountField,stateField,postedState,reversedState,
     ...(chargeSource!==undefined?{chargeSource}:{}),
     ...(serverOnly!==undefined?{serverOnly}:{}),
     ...(lifecycle!==undefined?{lifecycle}:{}),
     ...(adjustmentPreview!==undefined?{adjustmentPreview}:{}),
     ...(adjustmentJournal!==undefined?{adjustmentJournal}:{}),
     ...(unverifiedProofField!==undefined?{unverifiedProofField}:{})});
}
function reverseExact(context: DecoratorContext, target: Operation, balanceEntity: string,
  availableField: string, referenceField: string, amountField: string): void {
  context.program.stateMap($lib.stateKeys.reverseExact).set(target,
    {stockEntity:balanceEntity,availableField,referenceField,quantityField:amountField});
}
function debitExact(context: DecoratorContext, target: Operation, balanceEntity: string,
  availableField: string, referenceField: string, amountField: string): void {
  context.program.stateMap($lib.stateKeys.debitExact).set(target,
    {stockEntity:balanceEntity,availableField,referenceField,quantityField:amountField});
}
function reverseBatch(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, legs: string): void {
  context.program.stateMap($lib.stateKeys.reverseBatch).set(target,{stockEntity,availableField,legs});
}
function detailSum(context: DecoratorContext, target: Operation, childEntity: string,
    parentField: string, quantityField: string): void {
  context.program.stateMap($lib.stateKeys.detailSum).set(target,
    {childEntity,parentField,quantityField});
}
function groupedPlacement(context: DecoratorContext,target: Operation,bindings:string):void {
  context.program.stateMap($lib.stateKeys.groupedPlacement).set(target,{bindings});
}
function relatedEffect(context: DecoratorContext,target: Operation,targetRef:string,amountField:string,targetField:string,compareField?:string,suppliedField?:string,resultField?:string):void {
  context.program.stateMap($lib.stateKeys.relatedEffect).set(target,{targetRef,amountField,targetField,...([compareField,suppliedField,resultField].some(x=>x!==undefined)?{difference:{compareField,suppliedField,resultField}}:{})});
}
function atomicCommand(context: DecoratorContext,target: Operation,plan:string):void {
  context.program.stateMap($lib.stateKeys.atomicCommand).set(target,{plan});
}
function exactTable(context: DecoratorContext,target: Operation,plan:string):void {
  context.program.stateMap($lib.stateKeys.exactTable).set(target,{plan});
}
function completedOrderDuration(context: DecoratorContext,target: Operation,placement:string,receipt:string):void {
  context.program.stateMap($lib.stateKeys.completedOrderDuration).set(target,{placement,receipt});
}
function groupedStock(context: DecoratorContext,target: Operation,bindings:string):void {
  context.program.stateMap($lib.stateKeys.groupedStock).set(target,{bindings});
}
function frozenReceipt(context: DecoratorContext,target: Operation,bindings:string):void {
  context.program.stateMap($lib.stateKeys.frozenReceipt).set(target,{bindings});
}
function pricedDocument(context: DecoratorContext, target: Operation, catalogEntity: string,
    childEntity: string, bindings: string): void {
  context.program.stateMap($lib.stateKeys.pricedDocument).set(target,{catalogEntity,childEntity,bindings});
}
function createDetails(context: DecoratorContext, target: Operation, childEntity: string,
    parentField: string, rowsField: string, chargeAmountField?: string,
    chargeTotalField?: string): void {
  context.program.stateMap($lib.stateKeys.createDetails).set(target,
    {childEntity,parentField,rowsField,
      ...(chargeAmountField===undefined?{}:{chargeAmountField}),
      ...(chargeTotalField===undefined?{}:{chargeTotalField})});
}
function versionedDetails(context: DecoratorContext, target: Operation,
  closeField?: string, closeState?: string): void {
  // TypeSpec may provide optional decorator arguments as typed string literals.
  // Preserve their declared values rather than object-coercing to "[object Object]".
  const stringArg=(arg:unknown)=>typeof arg==="string"?arg:
    arg&&typeof arg==="object"&&"value" in arg&&typeof arg.value==="string"?
      arg.value:undefined;
  context.program.stateMap($lib.stateKeys.versionedDetails).set(target,
    {enabled:true,...(closeField===undefined?{}:{closeField:stringArg(closeField)}),
      ...(closeState===undefined?{}:{closeState:stringArg(closeState)})});
}
function replaceDetails(context: DecoratorContext, target: Operation): void {
  context.program.stateMap($lib.stateKeys.replaceDetails).set(target,{enabled:true});
}
function moveBatch(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, legs: string): void {
  context.program.stateMap($lib.stateKeys.moveBatch).set(target,
    {stockEntity,availableField,legs});
}
function moveUnits(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, sourceField: string, targetField: string, quantityField: string): void {
  context.program.stateMap($lib.stateKeys.moveUnits).set(target,
    {stockEntity,availableField,sourceField,targetField,quantityField});
}
function reverseUnits(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, sourceField: string, targetField: string, quantityField: string): void {
  context.program.stateMap($lib.stateKeys.reverseUnits).set(target,
    {stockEntity,availableField,sourceField,targetField,quantityField});
}
function reserve(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, referenceField: string, quantityField: string): void {
  context.program.stateMap($lib.stateKeys.reserve).set(target,
    {stockEntity,availableField,referenceField,quantityField});
}

function release(context: DecoratorContext, target: Operation, stockEntity: string,
    availableField: string, referenceField: string, quantityField: string): void {
  context.program.stateMap($lib.stateKeys.release).set(target,
    {stockEntity,availableField,referenceField,quantityField});
}

function relatedSum(context: DecoratorContext, target: Operation, childEntity: string,
    referenceField: string, quantityField: string, stateField: string, activeState: string): void {
  context.program.stateMap($lib.stateKeys.relatedSum).set(target,
    {childEntity,referenceField,quantityField,stateField,activeState});
}
function audit(context: DecoratorContext, target: Operation, fields: string): void {
  context.program.stateMap($lib.stateKeys.audit).set(target, {fields});
}

function behavior(context: DecoratorContext, target: Operation, kind: string, entity: string, field?: string, input?: string): void {
  context.program.stateMap($lib.stateKeys.behavior).set(target, { kind, entity, field, input });
}

function capability(context: DecoratorContext, target: Operation, name: string): void {
  context.program.stateMap($lib.stateKeys.capability).set(target, { name });
}

function queryFilter(context: DecoratorContext, target: ModelProperty, path: string, operator: string, group?: string): void {
  context.program.stateMap($lib.stateKeys.queryFilter).set(target,{path,operator,...(group!==undefined?{group}:{})});
}
function querySort(context: DecoratorContext, target: ModelProperty, fields: string): void {
  context.program.stateMap($lib.stateKeys.querySort).set(target,{fields});
}
function ownerOverride(context: DecoratorContext, target: ModelProperty, capability: string, parentOwner?: string): void {
  context.program.stateMap($lib.stateKeys.ownerOverride).set(target,{capability,...(parentOwner!==undefined?{parentOwner}:{})});
}
function distinctItems(context: DecoratorContext, target: ModelProperty): void {
  context.program.stateMap($lib.stateKeys.distinctItems).set(target,{});
}
function referenceList(context: DecoratorContext, target: ModelProperty, entity: string, key: string, mode: string): void {
  context.program.stateMap($lib.stateKeys.referenceList).set(target,{entity,key,mode});
}
function parentPath(context: DecoratorContext, target: ModelProperty, field: string, key?: string): void {
  context.program.stateMap($lib.stateKeys.parentPath).set(target,{field,...(key!==undefined?{key}:{})});
}
function linkFilter(context: DecoratorContext, target: ModelProperty, link: string, source: string, targetReference: string, key?: string): void {
  context.program.stateMap($lib.stateKeys.linkFilter).set(target,{link,source,target:targetReference,...(key!==undefined?{key}:{})});
}
function readPrincipalMembership(context: DecoratorContext, target: Operation, name: string, issuer: string): void {
  context.program.stateMap($lib.stateKeys.readPrincipalMembership).set(target,{name,issuer});
}

function readCount(context: DecoratorContext, target: Operation, name: string, link: string, sourceReference: string, targetReference: string): void {
  context.program.stateMap($lib.stateKeys.readCount).set(target,{name,link,sourceReference,targetReference});
}

function readThrough(context: DecoratorContext, target: Operation, name: string, link: string, sourceReference: string, targetReference: string, fields: string, mode?: string): void {
  context.program.stateMap($lib.stateKeys.readThrough).set(target,{name,link,sourceReference,targetReference,fields,...(mode!==undefined?{mode}:{})});
}

function readNested(context: DecoratorContext, target: Operation, name: string, child: string, reference: string, fields: string, orderField: string, direction: string, position: string): void {
  const map=context.program.stateMap($lib.stateKeys.readNested);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{name,child,reference,fields,orderField,direction,position}]);
}

function readAggregate(context: DecoratorContext, target: Operation, name: string, fn: string, child: string, reference: string, field?: string): void {
  const map=context.program.stateMap($lib.stateKeys.readAggregate);
  const list=(map.get(target) as unknown[]|undefined)??[];
  map.set(target,[...list,{name,function:fn,child,reference,...(field!==undefined?{field}:{})}]);
}

// Repeatable: each application is one alternative set of criteria (S27).
function selectOne(context: DecoratorContext, target: Operation, criteria: string, orderField: string, direction: string, position: string): void {
  const map=context.program.stateMap($lib.stateKeys.selectOne);
  map.set(target,[...((map.get(target) as unknown[]|undefined)??[]),{criteria,orderField,direction,position}]);
}

function partitionedPendingJob(context: DecoratorContext,target: Operation,spec: string): void {
  const map=context.program.stateMap($lib.stateKeys.partitionedPendingJob);
  map.set(target,[...((map.get(target) as string[]|undefined)??[]),spec]);
}

function rankedCollectionTransaction(context: DecoratorContext,target: Operation,spec: string): void {
  const map=context.program.stateMap($lib.stateKeys.rankedCollectionTransaction);
  map.set(target,[...((map.get(target) as string[]|undefined)??[]),spec]);
}

function rankedTransaction(context: DecoratorContext,target: Operation,spec: string): void {
  const map=context.program.stateMap($lib.stateKeys.rankedTransaction);
  map.set(target,[...((map.get(target) as string[]|undefined)??[]),spec]);
}
function windowedDistinctAggregate(context: DecoratorContext, target: Operation, spec: string): void {
  const map=context.program.stateMap($lib.stateKeys.windowedDistinctAggregate);
  map.set(target,[...((map.get(target) as string[]|undefined)??[]),spec]);
}

function readRoot(context: DecoratorContext, target: Operation, name: string): void {
  context.program.stateMap($lib.stateKeys.readRoot).set(target,{name});
}

function readCollection(context: DecoratorContext, target: Operation, name: string, child: string, reference: string, fields: string, orderField?: string, direction?: string, mode?: string): void {
  const map=context.program.stateMap($lib.stateKeys.readCollection);
  const list=(map.get(target) as unknown[]|undefined)??[];
  map.set(target,[...list,{name,child,reference,fields,orderField,direction,...(mode!==undefined?{mode}:{})}]);
}

function readRelated(context: DecoratorContext, target: Operation, name: string, reference: string, fields: string, principalField?: string): void {
  context.program.stateMap($lib.stateKeys.readRelated).set(target,{name,reference,fields,...(principalField!==undefined?{principalField}:{})});
}

function readResponse(context: DecoratorContext, target: Operation, envelope: string, fields: string, count?: string): void {
  context.program.stateMap($lib.stateKeys.readResponse).set(target,{envelope,fields,...(count===undefined?{}:{count})});
}

function queryOrder(context: DecoratorContext, target: Operation, field: string, direction: string): void {
  context.program.stateMap($lib.stateKeys.queryOrder).set(target,{field,direction});
}

function recipientIdentity(context: DecoratorContext, target: Model): void {
  context.program.stateMap($lib.stateKeys.recipientIdentity).set(target, {});
}

function overdueAlert(context: DecoratorContext, target: Model, dueField: string,
  stateField: string, terminalState: string, recipientField: string, channel: string): void {
  context.program.stateMap($lib.stateKeys.overdueAlert).set(target,
    {dueField,stateField,terminalState,recipientField,channel});
}

export const $decorators = {
  "ProtocolIA.Domain": {
    entity,
    publicIdentity,
    resourceAlias,
    resourceTags,
    resourceMembership,
    accessGrant,
    accessVia,
    writeLock,
    callerLevel,
    inverseLink,
    stampedWhen,
    batchOf,
    extension,
    accessLevel,
    readLevel,
    derive,
    require,
    unitScale,
    principalAccess,
    resourceChildren,
    assignedReviewer,
    ownerIdentity,
    readCapability,
    unique,
    uniqueTogether,
    patchTogether,
    uniqueWhen,
    nonOverlapping,
    maxCardinality,
    versioned,
    resetScope,
    uiTask,
    uiPublication,
    resetField,
    versionedBy,
    referenceTogether,
    reference,
    view,
    uiLabel,
    uiHelp,
    uiControl,
    uiSection,
    uiPlaceholder,
    initial,
    fixedInitial,
    serverTimestamp,
    computedSum,
    computedProduct,
    computedRoundedProduct,
    computedDiscountedTotal,
    requiredWhen,
    forbidWhen,
    afterField,
    greaterThanField,
    exactDecimal,
    transition,
    reserve,
    moveUnits,
    moveBatch,
    createDetails,
    groupedPlacement,
    groupedStock,
    completedOrderDuration,
    exactTable,
    atomicCommand,
    relatedEffect,
    frozenReceipt,
    pricedDocument,
    versionedDetails,
    replaceDetails,
    detailSum,
    reverseBatch,
    reverseUnits,
    debitExact,
    reverseExact,
    reconcileExact,
    release,
    relatedSum,
    audit,
    behavior,
    capability,
    queryFilter,
    querySort,
    parentPath,
    ownerOverride,
    distinctItems,
    referenceList,
    linkFilter,
    readPrincipalMembership,
    readCount,
    readThrough,
    readCollection,
    account,
    managedIdentity,
    managedContextualRead,
    managedContextualTransition,
    managedContextualCreate,
    managedContextualList,
    managedTransactionLog,
    managedContextualEdit,
    managedContextualReassign,
    managedContextualProfile,
    managedContextualUpsert,
    managedCatalog,
    managedRecord,
    password,
    accountProjection,
    issueToken,
    loginBy,
    accountRoles,
    assignRole,
    serverIdentity,
    pageRole,
    respondWith,
    editFields,
    deferred,
    textRecords,
    textExport,
    requestEnvelope,
    errorMessage,
    refusal,
    errorField,
    normalizeEmptyToNull,
    responseEnvelope,
    selectOne,
    windowedDistinctAggregate,
    rankedTransaction,
    rankedCollectionTransaction,
    partitionedPendingJob,
    readRoot,
    readAggregate,
    readNested,
    readRelated,
    readResponse,
    queryOrder,
    overdueAlert,
    recipientIdentity,
  },
};

export function readDomainDecorator(program: Program, name: string, target: Type): Record<string, unknown> | undefined {
  const key = $lib.stateKeys[name as keyof typeof $lib.stateKeys];
  if (!key) throw new Error("Unknown ProtocolIA decorator: " + name);
  return program.stateMap(key).get(target) as Record<string, unknown> | undefined;
}

// Technology-neutral semantic IR; type-only public API.
export type { IrDocument, IrEntity, IrField, IrOperation } from "./ir.js";
