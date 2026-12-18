/**
 * Adapter projection from the technology-neutral ProtocolIA IR.
 * A JDL entity is ONLY a persistence/CRUD scaffold, not a faithful HTTP/domain app.
 */
import type { IrDocument, IrEntity, IrField, IrOperation } from "@protocolia/domain/ir";
export type { IrDocument, IrEntity, IrField, IrOperation } from "@protocolia/domain/ir";

export interface AdapterDecision {
  adapter: "jhipster-spring";
  generatorVersion: "9.4.0";
  canEmitJdl: boolean;
  fullContractSupported: boolean;
  blockers: Array<{ code: string; operation?: string; detail: string }>;
}

function identifier(value: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) {
    throw new Error("Unsafe JDL identifier: " + JSON.stringify(value));
  }
  return value;
}
function fieldToJdl(field: IrField): string {
  if(field.serverTimestamp)throw new Error("JDL cannot express a server clock field: "+field.name);
  if(field.default!==undefined)throw new Error("JDL cannot express a declared default: "+field.name);
  if (field.nullable && field.required) {
    throw new Error("JDL cannot express a required-but-nullable field: " + field.name);
  }
  const kind: Partial<Record<IrField["type"], string>> = {
    string: "String", int32: "Integer", utcDateTime: "Instant", decimal: "BigDecimal", boolean: "Boolean",
  };
  const type = kind[field.type];
  if (type === undefined) throw new Error("JDL cannot express a structured value: " + field.name);
  const parts = [identifier(field.name), type];
  if (field.required) parts.push("required");
  if (field.unique) parts.push("unique");
  if (field.minLength !== undefined) parts.push("minlength(" + field.minLength + ")");
  if (field.maxLength !== undefined) parts.push("maxlength(" + field.maxLength + ")");
  if (field.min !== undefined) parts.push("min(" + field.min + ")");
  if (field.max !== undefined) parts.push("max(" + field.max + ")");
  return "  " + parts.join(" ");
}
export function emitJdl(ir: IrDocument): string {
  if (ir.irVersion !== "vnext-a0.1") throw new Error("Unsupported IR version");
  // JDL cannot express the external identity; it is retained in the IR.
  return ir.entities.map((entity) => {
    const key = entity.fields.find((x) => x.name === entity.publicIdentity);
    if (!key || !key.required || key.nullable || !key.unique) {
      throw new Error("Invalid public identity: " + entity.name + "." + entity.publicIdentity);
    }
    return "entity " + identifier(entity.name) + " {\n" +
      entity.fields.map(fieldToJdl).join("\n") + "\n}\n\npaginate " +
      identifier(entity.name) + " with pagination\n";
  }).join("\n");
}
/**
 * Explicit capability negotiation. JHipster stock controllers operate on numeric
 * internal ids, default endpoints and pagination; JDL cannot describe behavior,
 * business capabilities or the contract-facing public identity.
 *
 * Do not pass this plan to an application generator while blockers exist.
 */
export function planJhipster(ir: IrDocument): AdapterDecision {
  const blockers: AdapterDecision["blockers"] = [];
  if(ir.entities.some(e=>e.managedIdentity!==undefined))blockers.push({code:"MANAGED_IDENTITY_UNSUPPORTED",detail:"Managed identity requires the checked persistent session and role runtime"});
  for (const entity of ir.entities) {
    for(const field of entity.fields.filter(f=>f.serverTimestamp))blockers.push({code:"SERVER_TIMESTAMP_UNSUPPORTED",detail:entity.name+"."+field.name+" requires database clock assignment"});
    for(const field of entity.fields.filter(f=>f.default!==undefined))blockers.push({code:"DECLARED_DEFAULT_UNSUPPORTED",detail:entity.name+"."+field.name+" requires a stored default for an omitted property"});
    for(const field of entity.fields.filter(f=>f.serverIdentity))blockers.push({code:"SERVER_IDENTITY_UNSUPPORTED",detail:entity.name+"."+field.name+" requires a database-assigned public integer identity"});
    for(const field of entity.fields.filter(f=>f.required&&f.nullable))blockers.push({code:"REQUIRED_NULLABLE_FIELD_UNSUPPORTED",detail:entity.name+"."+field.name+" cannot be represented faithfully in JDL"});
    for(const field of entity.fields.filter(f=>f.type==="object"||f.type==="list"))blockers.push({code:"STRUCTURED_VALUE_UNSUPPORTED",detail:entity.name+"."+field.name+" requires an embedded value, ordered list or reference list runtime"});
    if(entity.referenceTogether) blockers.push({code:"COMPOUND_REFERENCE_UNSUPPORTED",detail:entity.name+" requires a compound referential invariant"});
    if(entity.maxCardinality!==undefined) blockers.push({code:"CARDINALITY_UNSUPPORTED",detail:entity.name+" requires a transactional cardinality invariant"});
    if(entity.nonOverlapping) blockers.push({code:"INTERVAL_INVARIANT_UNSUPPORTED",detail:entity.name+" requires a transactional interval exclusion constraint"});
    blockers.push({
      code: "PUBLIC_IDENTITY_ADAPTER_UNVERIFIED",
      detail: entity.name + "." + entity.publicIdentity +
        " must replace JHipster's numeric-id HTTP/React surface through reusable extension",
    });
  }
  for (const op of ir.operations) {
    const detail: Record<IrOperation["behavior"]["kind"], string> = {
      reset: "Atomic document reset requires ProtocolIA transaction runtime",
      view: "Keyed protected projection requires ProtocolIA read runtime",
      selectOne: "Snapshot-consistent selected read requires ProtocolIA read runtime",
      windowedDistinctAggregate: "Protected relational window count requires ProtocolIA read runtime",
      rankedTransaction: "Ranked multi-resource transaction requires checked ProtocolIA transaction runtime",
      rankedCollectionTransaction: "Ordered authored collection requires checked ProtocolIA transaction runtime",
      partitionedPendingJob: "Durable partitioned lifecycle requires checked ProtocolIA worker runtime",
      importRecords: "Text record import requires the ProtocolIA text runtime",
      exportRecords: "Text record export requires the ProtocolIA text runtime",
      relate: "Subject relation requires the ProtocolIA relation runtime",
      unrelate: "Subject relation requires the ProtocolIA relation runtime",
      login: "Local account sign-in requires the ProtocolIA account runtime",
      managedProvision: "Managed identity provisioning requires checked administrator session",
      managedLogout: "Managed session revocation requires the persistent runtime",
      managedPasswordChange: "Managed password change requires the persistent runtime",
      managedPasswordResetRequest: "Managed password reset requires the persistent runtime and a notification outbox",
      managedPasswordResetComplete: "Managed password reset requires the persistent runtime and a notification outbox",
      managedContextRead: "Managed relationship authorization requires checked live SQL runtime",
      managedContextTransition: "Managed relationship state mutation requires checked transactional runtime",
      managedContextCreate: "Managed contextual creation requires checked transactional runtime",
      managedContextList: "Managed contextual discovery requires checked transactional runtime",
      managedTransactionLog: "Managed transaction log requires checked transactional runtime",
      managedContextEdit: "Managed contextual edit requires checked transactional runtime",
      managedContextReassign: "Managed contextual reassignment requires checked transactional runtime",
      managedContextProfile: "Managed account profiles require checked transactional runtime",
      managedContextUpsert: "Managed account profiles require checked transactional runtime",
      managedCatalogCreate: "Managed catalogs require checked transactional runtime",
      managedCatalogView: "Managed catalogs require checked transactional runtime",
      managedCatalogList: "Managed catalogs require checked transactional runtime",
      managedCatalogEdit: "Managed catalogs require checked transactional runtime",
      managedCatalogDelete: "Managed catalogs require checked transactional runtime",
      managedRecordCreate: "Managed authored records require checked transactional runtime",
      managedRecordView: "Managed authored records require checked transactional runtime",
      managedRecordList: "Managed authored records require checked transactional runtime",
      managedRecordEdit: "Managed authored records require checked transactional runtime",
      managedRecordDelete: "Managed authored records require checked transactional runtime",
      managedAdminView: "Managed identity administration requires the checked role and audit runtime",
      managedAdminList: "Managed identity administration requires the checked role and audit runtime",
      managedAdminUpdate: "Managed identity administration requires the checked role and audit runtime",
      managedAdminDelete: "Managed identity administration requires the checked role and audit runtime",
      currentAccount: "Local account session requires the ProtocolIA account runtime",
      updateAccount: "Atomic self-profile and credential update requires the ProtocolIA account runtime",
      accountProfile: "Contextual account projection requires verified local subject",
      accountRelate: "Directional subject relationship requires ProtocolIA account runtime",
      accountUnrelate: "Directional subject relationship requires ProtocolIA account runtime",
      resourceRelate: "Stable resource membership requires the checked ProtocolIA local-account runtime",
      resourceUnrelate: "Stable resource membership requires the checked ProtocolIA local-account runtime",
      resourceChildCreate: "Authored dependent resource requires checked ProtocolIA child runtime",
      resourceChildList: "Authored dependent resource requires checked ProtocolIA child runtime",
      resourceTagList: "Active tag vocabulary requires checked ProtocolIA tag runtime",
      keyAvailable: "Granted unique-key availability (including declared login fields) requires ProtocolIA account runtime",
      accountRole: "Declared account role administration requires ProtocolIA account runtime",
      accountDelete: "Administrative account removal with owned-record guard requires ProtocolIA account runtime",
      resourceFeed: "Contextual resource feed requires checked ProtocolIA relation runtime",
      resourceChildDelete: "Authored dependent resource requires checked ProtocolIA child runtime",
      placeGroupedDocument: "Grouped placement requires checked ProtocolIA transaction runtime",
      groupedStockPage: "Scoped grouped stock reports require ProtocolIA read runtime",
      atomicCommand: "Guarded multi-resource command requires independently verified transaction runtime",
      atomicHistory: "Protected immutable command history requires checked read runtime",
      exactTablePreview: "Exact integer projection requires checked ProtocolIA runtime",
      completedOrderDurationPage: "Completed-order duration requires ProtocolIA checked report runtime",
      receiveFrozenOrder: "Frozen order receipt requires ProtocolIA generated transaction runtime",
      commitPricedDocument: "Bounded priced-document operation is not generated by stock JHipster",
      lookupExactAdjustment: "Capability-protected exact correction outcome lookup is not generated by stock JHipster",
      adjustExact: "Authenticated atomic signed journal corrections and exact ledger preconditions are not generated by stock JHipster",
      create: "Contractual POST body/201/409/capability not proven on generated endpoint, including transactional reserve+insert where declared",
      get: "Contractual GET by public identity/404/capability not proven",
      listPage: "Contract uses limit/offset and a page object, not JHipster default pageable response",
      queryPage: "Typed relationship-aware filtered pagination is not generated by stock JHipster",
      sumRelated: "Authorized aggregate of active child records requires a generic extension",
      sumDetails: "Authorized full header-detail SQL aggregation requires a generic extension",
      replaceDetails: "Atomic bounded document collection replacement, CAS and full audit require the ProtocolIA runtime",
      reconcileExact: "Snapshot-based cross-entity exact ledger reconciliation and authorization are not generated by stock JHipster",
      reassignReference: "Audited compare-and-swap FK reassignment is not generated by stock JHipster",
      inboxPage: "Recipient identity scoped inbox is not generated by stock JHipster",
      ackNotification: "Recipient scoped acknowledgement is not generated by stock JHipster",
      auditPage: "Separately authorized audit event paging and identity-filtered journal are not generated by stock JHipster",
      patchFields: "Field-restricted PATCH with exact path and behavior needs a generic extension",
      patchTogether: "Atomic two-column business-key updates and conflict semantics are not generated by stock JDL",
      ownedCollectionDelete: "Bounded parent-detail multi-delete requires ProtocolIA runtime",
      ownedCollectionReplace: "Bounded parent-detail replacement requires ProtocolIA runtime",
      atomicRelatedDecrement: "Canonical related collection effects require the ProtocolIA runtime",
      atomicBatchIncrement: "Bounded atomic collection updates require the ProtocolIA runtime",
      batch: "Atomic guarded batch writes require the ProtocolIA transaction runtime",
      compute: "Owner-provided extensions require the ProtocolIA runtime",
      recompute: "Recomputed derivations require the ProtocolIA runtime",
      atomicIncrement: "SQL-atomic addition with overflow protection is not generated by JDL",
      transition: "Atomic, source-guarded business state transitions are not generated by JDL",
      delete: "External-key DELETE, authorization and 204/404 status fidelity are not generated by JDL",
      health: "JHipster actuator health does not prove the /health response contract",
    };
    blockers.push({code:"BEHAVIOR_UNVERIFIED",operation:op.name,detail:detail[op.behavior.kind]});
  }
  return {
    adapter:"jhipster-spring",generatorVersion:"9.4.0",
    canEmitJdl:!blockers.some(b=>["REQUIRED_NULLABLE_FIELD_UNSUPPORTED","SERVER_TIMESTAMP_UNSUPPORTED","DECLARED_DEFAULT_UNSUPPORTED","SERVER_IDENTITY_UNSUPPORTED"].includes(b.code)),fullContractSupported:blockers.length===0,blockers,
  };
}

export function emitJhipsterApplicationJdl(ir: IrDocument): string {
  // Only infrastructure configuration is selected here; domain is read solely from IR.
  const application = [
    "application {",
    "  config {",
    "    baseName protocoliaTaller",
    "    applicationType monolith",
    "    authenticationType jwt",
    "    packageName dev.protocolia.generated",
    "    clientFramework react",
    "    buildTool maven",
    "    databaseType sql",
    "    devDatabaseType postgresql",
    "    prodDatabaseType postgresql",
    "    cacheProvider no",
    "    enableTranslation false",
    "  }",
    "  entities " + ir.entities.map((e) => identifier(e.name)).join(", "),
    "}",
  ];
  return application.join("\n") + "\n\n" + emitJdl(ir);
}
