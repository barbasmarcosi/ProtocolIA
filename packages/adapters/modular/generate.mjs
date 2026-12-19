import {serverAnswered} from "../ui-create.mjs";
import {assertComputeOperation,computeOperations,pascal} from "../extension.mjs";
import {accountUiManifest,uiTaskManifest} from "../account-ui.mjs";
import {publicationUiManifest,publicationPagePaths} from "../publication-ui.mjs";
import {selfOnlyAccount,accountSignUpShape,assertAccountResponse} from "../account-profile.mjs";
import {accountLoginWire,accountLoginKeySql} from "../account-login-wire.mjs";
import {keyAvailabilityPlans} from "../key-availability.mjs";
import {accountRolePlan,accountAdminPlans,accountRoleSql,accountAdminSql} from "../account-roles.mjs";
import {assertTypedStorage,supportedPublicIdentity,typedColumnSql,defaultSql,integerPathParameters} from "../typed-storage.mjs";
import {assertStructuredValues,isStructured,isReferenceList,storedValue,structuredColumnSql,structuredValueSpec,referenceListReadSql,referenceListTableSql,principalAccessSchema} from "../structured-values.mjs";
import {assertTransportWire,transportMethod,transportStatus,pageBounds,bodyEnvelopes,pathIdentity,wireMethod,uiMethod} from "../transport-wire.mjs";
import {managedIdentitySql} from "../managed-identity-sql.mjs";
import {managedAdministrationSql} from "../managed-administration-sql.mjs";
import {managedContextualPolicySql} from "../managed-contextual-policy.mjs";
import {managedTransactionLogSql} from "../managed-transaction-log.mjs";
import {accountRelationshipPlans} from "../account-relationships.mjs";
import {deferredPlans} from "../deferred-jobs.mjs";
import {partitionedPendingJobSql} from "../partitioned-pending-job.mjs";
import {selectedReadPlans,selectedReadIndexes} from "../selected-read.mjs";
import {protectedWindowRuntimePlans} from "../windowed-distinct-aggregate.mjs";
import {versioningSql,assertVersionedWire} from "../versioning.mjs";
import {collectionIndexes} from "../protected-collection.mjs";
import {resetPlans,resetSql} from "../document-reset.mjs";
import {createIntegerBounds} from "../create-integer-bounds.mjs";
import {compileExactTableOperations} from "../exact-table.mjs";
import {atomicCommandComposition} from "../atomic-command.mjs";
import {rankedCommandSql} from "../ranked-command-sql.mjs";
import {rankedAuthoredCollectionSql} from "../ranked-collection-command.mjs";
import {runtimeGroupedPlacement} from "../grouped-placement.mjs";
import {compileCompletedOrderDuration} from "../completed-order-duration.mjs";
import {compileGroupedStock} from "../grouped-stock.mjs";
import {runtimePricedDocument} from "../priced-document-candidate.mjs";
import {orderRoutes} from "../route-order.mjs";
import {auditedTransitionAuthority} from "../transition-authority.mjs";
import {auditedTenantStatePolicy,tenantStateSchemaDdl} from "../tenant-state-policy.mjs";
import {tenantRlsRoleCandidateSql} from "../tenant-rls-role-candidate.mjs";
import {subjectRoleGuardCandidateSql} from "../subject-role-guard-candidate.mjs";
import {checkedMakerGuardDdl} from "../maker-checker-db-guard.mjs";
import {providerEnvelopeInboxSql} from "../provider-envelope-inbox.mjs";
import {providerInternalStatementExportSql} from "../provider-statement-export.mjs";
import {providerJournalTruncateUpgradeSql} from "../provider-journal-upgrade.mjs";
import {providerJournalRuntimeIsolationSql} from "../provider-journal-runtime-isolation.mjs";
import {compileRecipientInboxes,recipientInboxSql,assertInboxOpenApi} from "../recipient-inbox.mjs";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { createHash } from "node:crypto";
import {buildQueryPlan,assertQueryOpenApi} from "../query-plan.mjs";
import {parentScope,scopedQuery,uiParent,uiScopedQueries} from "../parent-path.mjs";
import {assertGuardedWrites,transitionStates as booleanStates} from "../guarded-write.mjs";
// GEN-5 states set by transitions, and (F4) the fields an operation derives:
// both the server's, refused in a create that would choose them.
let SPEC=null;
const transitionStates=(ir,e)=>[...new Set([...booleanStates(ir,e),...derivedFields(ir,e.name,SPEC)])];
import {SHARED_RESOURCE_MAXIMUM,accessLevels,cascadeReferences,hierarchyReferences,levelFunction,optionalReferences,sharedAccessPlan,sharedAccessPlans,sharedAccessSchema,sharedCoverage} from "../shared-access.mjs";
import {derivationPlans,documentOperation,derivedFields} from "../derivation.mjs";
import {inverseLinkSchema} from "../inverse-link.mjs";
import {stampedFieldSchema} from "../stamped-field.mjs";
import {compileOverduePolicies,overdueSchemaSql} from "../overdue-policy.mjs";
import {assertDecimalField,assertComputedProduct,assertComputedRoundedProduct,assertComputedDiscountedTotal,decimalSql,assertDecimalWireSchema} from "../exact-decimal.mjs";
import {compileRelatedSums} from "../related-sum.mjs";
import {compileDetailSums} from "../detail-sum.mjs";
import {compileExactDebits,compileExactReversals} from "../exact-debit.mjs";
import {compileExactReconciliations,exactAdjustmentJournalSql} from "../exact-reconciliation.mjs";
import {compileOwnerScopes,resourceAliasConstraints,resourceTagPlans,resourceMembershipPlans,resourceChildrenPlans} from "../owner-scope.mjs";
import {assertPublicReadProfile} from "../public-read.mjs";
import {portableTimestampFields,serverTimestampDefault,clockUpdateSql,clockPatchAllowed} from "../read-response.mjs";
import {uniqueTogetherSql} from "../composite-uniqueness.mjs";
import {allowsEmptyText} from "../empty-text.mjs";
import {supportsDomainPattern,domainPatternSql} from "../domain-pattern.mjs";
import {intervalExclusionSql} from "../interval-exclusion.mjs";
import {cardinalitySql} from "../cardinality.mjs";
import {batchIncrementPlans} from "../batch-increment.mjs";
import {batchPlans} from "../batch-write.mjs";
import {relatedDecrementPlans} from "../related-collection-candidate.mjs";
import {ownedCollectionPlans} from "../owned-collection-mutation-candidate.mjs";
import {compoundReferenceSql,derivedReferencePlans} from "../compound-reference.mjs";
import {assertPatchTogether} from "../compound-patch.mjs";
import {assertMoveUnits,assertReverseUnits} from "../stock-transfer.mjs";
import {assertMoveBatch,assertReverseBatch} from "../multi-leg-transfer.mjs";
import {assertCreateDetails} from "../create-details.mjs";
import {assertExactAdjustment,assertExactAdjustmentLookup,exactAdjustmentWriteSql} from "../exact-adjustment.mjs";
import {uniqueWhenSql} from "../conditional-uniqueness.mjs";
import { fileURLToPath } from "node:url";

const toolRoot = resolve(dirname(fileURLToPath(import.meta.url)), "templates");
const j = (v) => JSON.stringify(v);
const n = (v) => typeof v === "number" && Number.isInteger(v) ? String(v) : "null";
function name(value) {
  if (typeof value !== "string" || !/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) throw Error("Unsafe identifier " + JSON.stringify(value));
  return value;
}
const snake = (v) => name(v).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
const resolveRef = (obj, value) => {
  if (value?.$ref) return value.$ref.split("/").slice(1).reduce((current, key) => current?.[key], obj);
  return value;
};
function queryParameter(spec, op, parameter) {
  const source = resolveRef(spec,spec.paths[op.path][op.method.toLowerCase()].parameters.find((p) => {
    const d = resolveRef(spec,p); return d?.name === parameter && d?.in === "query";
  }));
  const schema = resolveRef(spec,source?.schema);
  if (!schema || !Number.isInteger(schema.default) || !Number.isInteger(schema.minimum) ||
      !Number.isInteger(schema.maximum)) throw Error("Unresolved query bounds/default for " + op.name + "." + parameter);
  return schema;
}
function inputBounds(spec, op) {
  const operation = spec.paths[op.path]?.[op.method.toLowerCase()];
  const requestBody = resolveRef(spec,operation?.requestBody);
  const schema = resolveRef(spec,requestBody?.content?.["application/json"]?.schema);
  const field = resolveRef(spec,schema?.properties?.[op.behavior.input]);
  if (!field || !Number.isInteger(field.minimum) || !Number.isInteger(field.maximum))
    throw Error("Unresolved atomic increment input bounds from TypeSpec OpenAPI");
  return field;
}
export function generate(ir, openapi, outDir) {
  SPEC=openapi;
  // GEN-6: structured values are checked before any table is planned.
  const valueLinks=assertStructuredValues(ir);
  for(const op of ir.operations)accountLoginWire(ir,op,openapi);
  const managed=managedIdentitySql(ir,openapi);
  const administration=managed?.adminOperations?managedAdministrationSql(ir,openapi):null;
  const contextualPolicy=managedContextualPolicySql(ir,openapi),contextualPlans=contextualPolicy.plans;
  const contextual=contextualPolicy.read,contextualReads=contextualPolicy.reads,contextualEntities=new Set(contextualPolicy.resources),contextualTransitions=contextualPlans.transition,contextualCreates=contextualPlans.create,
    contextualLists=contextualPlans.list,contextualEdits=contextualPlans.edit,contextualProfiles=contextualPlans.profile,contextualUpserts=contextualPlans.upsert,contextualReassigns=contextualPlans.reassign,
    contextualCatalogs=["catalog_create","catalog_view","catalog_list","catalog_edit","catalog_delete"].flatMap(f=>contextualPlans[f]),catalogWrites=contextualCatalogs.filter(p=>p.family!=="catalog_view"&&p.family!=="catalog_list"),
    contextualRecords=["record_create","record_view","record_list","record_edit","record_delete"].flatMap(f=>contextualPlans[f]),recordWrites=contextualRecords.filter(p=>p.family!=="record_view"&&p.family!=="record_list");
  const transactionLog=managed?managedTransactionLogSql(ir):null;
  if(managed?.passwordReset&&!transactionLog?.notifications)throw Error("Managed password reset requires the transaction log notification outbox");
  if(managed&&(ir.entities.length!==1+contextualEntities.size||ir.operations.length!==(managed.provisionOperation?4:2)+(managed.passwordChangeOperation?1:0)+(managed.passwordResetRequestOperation?2:0)+(administration?4:0)+contextualReads.length+contextualTransitions.length+contextualCreates.length+contextualLists.length+contextualEdits.length+contextualReassigns.length+contextualProfiles.length+contextualUpserts.length+contextualCatalogs.length+contextualRecords.length+(transactionLog?1:0)||!ir.operations.some(o=>o.behavior.kind==="health"&&o.path==="/health"&&o.method==="GET"&&o.capability==="public")))throw Error("Managed identity runtime currently supports only isolated identity operations and health");
  const accountRelationships=accountRelationshipPlans(ir,openapi);
  const publication=publicationUiManifest(ir,openapi);
  if(ir.irVersion !== "vnext-a0.1") throw Error("Unsupported canonical IR version");
  // F2: a contract wholly covered by shared access may hold up to its maximum.
  if(!Array.isArray(ir.entities)||ir.entities.length===0||ir.entities.length>(sharedCoverage(ir)?SHARED_RESOURCE_MAXIMUM:11))
    throw Error("Modular A4 supports 1–8 entities");
  const relatedReads=assertPublicReadProfile(ir,openapi);
  const selectedReads=new Map([...selectedReadPlans(ir),...protectedWindowRuntimePlans(ir,openapi)]);
  assertVersionedWire(ir,openapi);
  const intervals=intervalExclusionSql(ir);
  const cardinalities=cardinalitySql(ir);
  const batchIncrements=batchIncrementPlans(ir,openapi);
  const relatedDecrements=relatedDecrementPlans(ir,openapi);
  const ownedCollections=ownedCollectionPlans(ir,openapi);
  for(const op of ir.operations)createIntegerBounds(openapi,op,ir.entities.find(e=>e.name===op.entity));
  const compoundReferences=compoundReferenceSql(ir);
  const derivedReferences=derivedReferencePlans(ir,openapi);
  const atomic=atomicCommandComposition(ir,openapi);
  const rankedCommands=new Map(ir.operations.filter(o=>["rankedTransaction","rankedCollectionTransaction"].includes(o.behavior.kind)).map(o=>[o.name,o.behavior.kind==="rankedTransaction"?rankedCommandSql(ir,o.name,openapi):rankedAuthoredCollectionSql(ir,o.name,openapi)]));
  const pendingJobs=ir.operations.filter(o=>o.behavior.kind==="partitionedPendingJob").map(o=>[o.name,partitionedPendingJobSql(ir,o.name,openapi)]);
  for(const [name,p] of pendingJobs)rankedCommands.set(name,{...p,functionName:p.enqueueFunctionName,coveredEntities:[p.entity],ddl:p.enqueueSql});
  const allDeferred=[...deferredPlans(ir),...pendingJobs.map(([,p])=>({...p,schema:p.schema.filter(x=>x!==p.enqueueSql)}))];
  if(new Set([...rankedCommands.values()].map(p=>p.functionName)).size!==rankedCommands.size||new Set(allDeferred.map(p=>p.functionName)).size!==allDeferred.length)throw Error("Duplicate ranked or worker function");
  const exactTables=compileExactTableOperations(ir,openapi);
  if(exactTables.size&&(ir.entities.some(e=>e.fields.some(f=>f.ownerManaged||f.readCapability))||ir.operations.some(o=>o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")||o.behavior.pricedDocument||o.behavior.groupedPlacement||o.behavior.frozenReceipt)))throw Error("Exact table preview: unsupported composition");
  const priced=runtimePricedDocument(ir,openapi);
  const normalized=priced?.config.profile==="local-int32-normalized-v2";
  const coveredShared=sharedCoverage(ir);
  if(ir.entities.length>9&&!normalized&&!(ir.entities.length===10&&pendingJobs.length===1)&&!coveredShared)throw Error("Eleven resources require checked normalized composition");
  const saleNames=normalized?new Set([priced.doc.name,priced.line.name]):new Set();
  const procurement={...ir,entities:ir.entities.filter(e=>!saleNames.has(e.name)),operations:ir.operations.filter(o=>!saleNames.has(o.entity))};
  const durationReports=compileCompletedOrderDuration(procurement,openapi);
  const placement=runtimeGroupedPlacement({...procurement,operations:procurement.operations.filter(o=>!durationReports.has(o.name))},openapi);
  if(placement&&priced&&(!normalized||!priced.placement?.receipt||!placement.receipt))throw Error("Unsupported grouped placement and priced document composition");
  const receiptPlan=priced?.receipt??placement?.receipt;
  // The nine-entity authored collection profile is admitted only if its
  // checked graph and the checked companion commands cover every resource.
  // Arbitrary extra tables and the existing >9 limit remain unsupported.
  const rankedCoverage=new Set([...rankedCommands.values()].flatMap(p=>[...(p.coveredEntities??[]),...(p.serverOwnedEntity?[p.serverOwnedEntity]:[])]));
  const coveredRankedCollection=(ir.entities.length===9||ir.entities.length===10&&pendingJobs.length===1)&&[...rankedCommands.values()].some(p=>p.coveredEntities!==undefined)&&ir.entities.every(e=>rankedCoverage.has(e.name));
  // A managed identity contract whose every other resource is a checked contextual slice
  // (at most MANAGED_CONTEXTUAL_RESOURCE_MAXIMUM of them) is covered resource by resource.
  const coveredContextual=!!managed&&ir.entities.length===1+contextualEntities.size;
  if(ir.entities.length>8&&(!priced?.hierarchy||!priced?.receipt)&&!placement?.receipt&&!coveredRankedCollection&&!coveredContextual&&!coveredShared)throw Error("Nine resources require reviewed hierarchical receipt composition");
  const entities=ir.entities;
  const entityMap=new Map();
  const tableNames=new Set();
  for(const e of entities){
    name(e.name);
    if(entityMap.has(e.name)||tableNames.has(snake(e.name)))
      throw Error("Duplicate entity or SQL table identifier");
    uniqueTogetherSql(e); // Reject malformed or unsupported IR before any output.
    uniqueWhenSql(e,ir.operations); // Reject unsafe partial uniqueness early.
    entityMap.set(e.name,e);
    tableNames.add(snake(e.name));
    if(!supportedPublicIdentity(e))
      throw Error("External identity must be a required unique string or a server-assigned int32");
    const cols=new Set();
    for(const f of e.fields){
      name(f.name);
      if(cols.has(snake(f.name)))throw Error("Duplicate SQL column identifier");
      cols.add(snake(f.name));
      if(f.choices!==undefined&&(f.type!=="string"||f.reference||f.unique||
        !Array.isArray(f.choices)||f.choices.length<2||f.choices.length>16||
        new Set(f.choices.map(c=>c.value)).size!==f.choices.length||
        f.choices.some(c=>typeof c.value!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(c.value))))
        throw Error("Unsupported enum choices "+e.name+"."+f.name);
      if(f.forbidWhen){
        const source=e.fields.find(x=>x.name===f.forbidWhen.field);
        if(f.type!=="string"||f.required||f.nullable||f.unique||f.reference||
          f.initial!==undefined||f.computedSum||!source||source===f||
          source.type!=="string"||source.nullable||source.initial!==undefined||
          !source.choices?.some(x=>x.value===f.forbidWhen.equals)||
          (f.requiredWhen?.field===source.name&&f.requiredWhen.equals===f.forbidWhen.equals))
          throw Error("Invalid forbidden combination "+e.name+"."+f.name);
      }
      if(f.requiredWhen){
        const source=e.fields.find(x=>x.name===f.requiredWhen.field);
        if(f.type!=="string"||f.required||f.nullable||f.unique||
          f.initial!==undefined||f.reference||f.computedSum||f.choices||
          !source||source===f||source.type!=="string"||source.nullable||
          source.initial!==undefined||!source.choices?.some(x=>x.value===f.requiredWhen.equals))
          throw Error("Invalid conditional requirement "+e.name+"."+f.name);
      }
      if(f.pattern!==undefined&&!supportsDomainPattern(f))throw Error("Unsupported domain pattern "+e.name+"."+f.name);
      if(!["string","int32","utcDateTime","decimal","boolean"].includes(f.type)&&!isStructured(f))
        throw Error("Unsupported field type: "+f.type);
      assertDecimalField(f,e.name+"."+f.name);
      assertComputedProduct(f,e);
      assertComputedRoundedProduct(f,e);
      assertComputedDiscountedTotal(f,e);
      if(f.greaterThanField!==undefined){
        const source=e.fields.find(x=>x.name===f.greaterThanField);
        if(!source||source===f||(!source.required&&f.required)||source.nullable||
           source.greaterThanField||source.computedSum||source.reference||
           !((source.type==="int32"&&f.type==="int32")||
             (source.type==="decimal"&&f.type==="decimal"&&source.decimal&&f.decimal))||
           f.nullable||f.unique||f.reference||f.computedSum||
           f.initial!==undefined||f.requiredWhen)
          throw Error("Unsupported typed numeric comparison "+e.name+"."+f.name);
      }
      if(f.afterField!==undefined){
        const source=e.fields.find(x=>x.name===f.afterField);
        if(!source||source===f||source.type!=="utcDateTime"||!source.required||source.nullable||
           source.afterField||f.type!=="utcDateTime"||f.nullable||f.reference||f.computedSum||
           f.initial||f.requiredWhen||f.decimal||f.unique)
          throw Error("Unsupported temporal rule "+e.name+"."+f.name);
      }
    }
  }
  // F2: a reference deletes with its record only under shared access.
  const cascades=cascadeReferences(ir),trees=hierarchyReferences(ir),optional=optionalReferences(ir);
  for(const e of entities)for(const f of e.fields){
    if(!f.reference)continue;
    const parent=entityMap.get(f.reference.target);
    const pk=parent?.fields.find(x=>x.name===parent.publicIdentity);
    const typed=pk?.serverIdentity&&f.type==="int32"&&f.min===undefined&&f.max===undefined;
    const tree=trees.has(e.name+"."+f.name);
    if(!parent||parent===e&&!tree||!(f.reference.onDelete==="restrict"||f.reference.onDelete==="cascade"&&cascades.has(e.name+"."+f.name))||
       (!typed&&(f.type!=="string"||!pk||pk.type!=="string"))||!tree&&!optional.has(e.name+"."+f.name)&&(!f.required||f.nullable)||!pk||
       (!typed&&(f.maxLength??255)<(pk.maxLength??255)))
      throw Error("Unsupported FK "+e.name+"."+f.name+": reference another entity's public identity with onDelete=restrict");
  }
  const supported = new Set(["accountRole","accountDelete","keyAvailable","importRecords","exportRecords","relate","unrelate","login","managedProvision","managedLogout","managedPasswordChange","managedPasswordResetRequest","managedPasswordResetComplete","managedContextRead","managedContextTransition","managedContextCreate","managedContextList","managedTransactionLog","managedContextEdit","managedContextReassign","managedContextProfile","managedContextUpsert","managedCatalogCreate","managedCatalogView","managedCatalogList","managedCatalogEdit","managedCatalogDelete","managedRecordCreate","managedRecordView","managedRecordList","managedRecordEdit","managedRecordDelete","managedAdminView","managedAdminList","managedAdminUpdate","managedAdminDelete","currentAccount","updateAccount","accountProfile","accountRelate","accountUnrelate","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed","reset","view","selectOne","windowedDistinctAggregate","rankedTransaction","rankedCollectionTransaction","partitionedPendingJob","ownedCollectionDelete","ownedCollectionReplace","atomicRelatedDecrement","atomicBatchIncrement","atomicCommand","atomicHistory","exactTablePreview","completedOrderDurationPage","placeGroupedDocument","groupedStockPage","receiveFrozenOrder","commitPricedDocument","lookupExactAdjustment","adjustExact","create","get","listPage","queryPage","auditPage","inboxPage","ackNotification","patchFields","patchTogether","atomicIncrement","transition","reassignReference","sumRelated","sumDetails","reconcileExact","replaceDetails","delete","batch","compute","recompute","health"]);
  const methods = {recompute:"POST",accountRole:"PUT",accountDelete:"DELETE",keyAvailable:"GET",importRecords:"POST",exportRecords:"GET",relate:"POST",unrelate:"DELETE",login:"POST",managedProvision:"POST",managedLogout:"POST",managedPasswordChange:"POST",managedPasswordResetRequest:"POST",managedPasswordResetComplete:"POST",managedContextRead:"POST",managedContextTransition:"POST",managedContextCreate:"POST",managedContextList:"POST",managedTransactionLog:"POST",managedContextEdit:"POST",managedContextReassign:"POST",managedContextProfile:"POST",managedContextUpsert:"POST",managedCatalogCreate:"POST",managedCatalogView:"POST",managedCatalogList:"POST",managedCatalogEdit:"POST",managedCatalogDelete:"POST",managedRecordCreate:"POST",managedRecordView:"POST",managedRecordList:"POST",managedRecordEdit:"POST",managedRecordDelete:"POST",managedAdminView:"POST",managedAdminList:"POST",managedAdminUpdate:"POST",managedAdminDelete:"POST",currentAccount:"GET",updateAccount:"PUT",accountProfile:"GET",accountRelate:"POST",accountUnrelate:"DELETE",resourceRelate:"POST",resourceUnrelate:"DELETE",resourceChildCreate:"POST",resourceChildList:"GET",resourceChildDelete:"DELETE",resourceTagList:"GET",resourceFeed:"GET",reset:"POST",view:"GET",selectOne:"GET",windowedDistinctAggregate:"POST",rankedTransaction:"POST",rankedCollectionTransaction:"POST",partitionedPendingJob:"POST",atomicHistory:"GET",atomicCommand:"POST",exactTablePreview:"POST",completedOrderDurationPage:"GET",placeGroupedDocument:"POST",groupedStockPage:"GET",receiveFrozenOrder:"POST",commitPricedDocument:"POST",lookupExactAdjustment:"GET",adjustExact:"POST",create:"POST",get:"GET",listPage:"GET",queryPage:"GET",auditPage:"GET",inboxPage:"GET",ackNotification:"POST",patchFields:"PATCH",patchTogether:"PATCH",atomicIncrement:"PATCH",atomicBatchIncrement:"POST",batch:"POST",compute:"POST",atomicRelatedDecrement:"POST",ownedCollectionDelete:"POST",ownedCollectionReplace:"PUT",transition:"POST",reassignReference:"PATCH",sumRelated:"GET",sumDetails:"GET",reconcileExact:"GET",replaceDetails:"PUT",delete:"DELETE",health:"GET"};
  const success = {recompute:200,accountRole:204,accountDelete:204,keyAvailable:200,importRecords:200,exportRecords:200,relate:200,unrelate:200,login:200,managedProvision:204,managedLogout:204,managedPasswordChange:204,managedPasswordResetRequest:204,managedPasswordResetComplete:204,managedContextRead:200,managedContextTransition:204,managedContextCreate:201,managedContextList:200,managedTransactionLog:200,managedContextEdit:200,managedContextReassign:204,managedContextProfile:200,managedContextUpsert:200,managedCatalogCreate:201,managedCatalogView:200,managedCatalogList:200,managedCatalogEdit:200,managedCatalogDelete:204,managedRecordCreate:201,managedRecordView:200,managedRecordList:200,managedRecordEdit:200,managedRecordDelete:204,managedAdminView:200,managedAdminList:200,managedAdminUpdate:204,managedAdminDelete:204,currentAccount:200,updateAccount:200,accountProfile:200,accountRelate:200,accountUnrelate:200,resourceRelate:200,resourceUnrelate:200,resourceChildCreate:201,resourceChildList:200,resourceChildDelete:204,resourceTagList:200,resourceFeed:200,reset:200,view:200,selectOne:200,windowedDistinctAggregate:200,rankedTransaction:200,rankedCollectionTransaction:200,partitionedPendingJob:202,atomicHistory:200,atomicCommand:200,exactTablePreview:200,completedOrderDurationPage:200,placeGroupedDocument:201,groupedStockPage:200,receiveFrozenOrder:201,commitPricedDocument:201,lookupExactAdjustment:200,adjustExact:201,create:201,get:200,listPage:200,queryPage:200,auditPage:200,inboxPage:200,ackNotification:200,patchFields:200,patchTogether:200,atomicIncrement:200,atomicBatchIncrement:200,batch:200,compute:200,atomicRelatedDecrement:200,ownedCollectionDelete:204,ownedCollectionReplace:200,transition:200,reassignReference:200,sumRelated:200,sumDetails:200,reconcileExact:200,replaceDetails:200,delete:204,health:200};
  const ops = ir.operations;
  const accountEntity=ir.entities.find(e=>e.account);
  const inboxes=compileRecipientInboxes(ir);
  const groupedStock=compileGroupedStock(ir,openapi);
  const relatedSums=compileRelatedSums(ir);
  const detailSums=compileDetailSums(ir);
  const exactDebits=compileExactDebits(ir);
  const exactReversals=compileExactReversals(ir);
  const exactReconciliations=compileExactReconciliations(ir);
  const ownerScopes=compileOwnerScopes(ir);
  const fieldReadCapabilities=[...new Set(ir.entities.flatMap(e=>e.fields.map(f=>f.readCapability).filter(Boolean)))];
  for(const op of ops)assertInboxOpenApi(openapi,op);
  // GEN-1: account roles and administration (closed, validated plans).
  assertTypedStorage(ir);
  assertTransportWire(ir);
  // GEN-5: guarded writes (owner, override, parent owner; generic edits and boolean transitions).
  const guardedWrites=assertGuardedWrites(ir);
  const batches=batchPlans(ir);
  const sharedPlans=sharedAccessPlans(ir);
  const opLevels=ir.entities.some(e=>e.accessGrant)?accessLevels(ir):new Map();
  // F4: documents with lines, derivations and recomputations, run by PostgreSQL functions.
  const derivations=ir.entities.some(e=>e.accessGrant)?derivationPlans(ir,{sharedPlan:n=>sharedAccessPlan(ir,n),levelFunction,levels:opLevels,spec:openapi}):{plans:new Map(),schema:[]};
  const sharedNamed=r=>"new SharedNamed("+j(r.field)+","+j(r.lock)+","+(r.override?j(r.override):"null")+","+r.need+")";
  const accountRoles=accountRolePlan(ir),accountAdmin=accountAdminPlans(ir);
  const routes = new Set();
  for(const op of ops){
    if(!supported.has(op.behavior.kind)) throw Error("Unsupported operation " + op.behavior.kind);
    const bound=entityMap.get(op.entity);
    if(!bound || !/^[A-Z]+$/.test(op.method) ||
      !/^\/[A-Za-z0-9_\/{}-]+$/.test(op.path)) throw Error("Unsupported routing/entity binding");
    if(op.method !== transportMethod(op,guardedWrites.get(op.name)?.replace?"PUT":op.behavior.kind==="patchFields"&&relatedReads.get(op.name)?.mutation&&op.editFields&&op.method==="PUT"?"PUT":op.behavior.kind==="selectOne"&&(op.behavior.alternatives??[op.behavior.select]).every(x=>x?.source==="body")?"POST":methods[op.behavior.kind]) ||
       !Array.isArray(op.statuses) || !op.statuses.includes(op.behavior.kind==="resourceChildCreate"?relatedReads.get(op.name)?.authoredChildren?.createStatus:accountAdmin.has(op.name)?accountAdmin.get(op.name).status:batches.get(op.name)?.mode==="delete"?204:transportStatus(op,success[op.behavior.kind])))
      throw Error("Contract HTTP verb/status mismatch in " + op.name);
    if(op.behavior.kind==="patchTogether")assertPatchTogether(bound,op);
    if(op.behavior.kind==="patchFields"&&bound.uniqueTogether?.includes(op.behavior.field)){
      const f=bound.fields.find(x=>x.name===op.behavior.field);
      if(!f||f.type!=="string"||!f.required||f.nullable||f.reference||
         f.ownerManaged||f.initial!==undefined||op.behavior.input!==f.name||
         ![400,404,409].every(status=>op.statuses.includes(status)))
        throw Error("Unsafe compound-key PATCH "+op.name);
    }
    const key=bound.resourceAlias?.field??bound.publicIdentity;
    // GEN-4: a parent placeholder (first) and a link key on the path are validated by parentScope/the query plan.
    if(op.wire?.parent)parentScope(ir,op);
    const pathKeys=new Set([op.wire?.parent?.parameter,...(op.behavior.kind==="queryPage"?(op.behavior.filters??[]).filter(f=>f.path).map(f=>f.parameter):[])].filter(Boolean));
    const placeholders=[...op.path.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(m=>m[1]).filter(x=>!pathKeys.has(x));
    const requiresKey=["resourceChildCreate","resourceChildList","resourceRelate","resourceUnrelate","exportRecords","reset","view","atomicHistory","completedOrderDurationPage","groupedStockPage","get","auditPage","patchFields","patchTogether","atomicIncrement","transition","reassignReference","sumRelated","sumDetails","reconcileExact","adjustExact","ownedCollectionReplace","replaceDetails","recompute","delete"].includes(op.behavior.kind);
    // S25: relate/unrelate name the related row (the reference's target) in the path.
    const relatedKey=["relate","unrelate"].includes(op.behavior.kind)?ir.entities.find(x=>x.name===bound.fields.find(f=>f.name===op.behavior.field)?.reference?.target)?.publicIdentity:undefined;
    if(relatedKey!==undefined){
      if(placeholders.length!==1||placeholders[0]!==relatedKey)throw Error("Related row key must be {"+relatedKey+"} in "+op.name);
    }else if(accountAdmin.has(op.name)){
      if(placeholders.length!==1||placeholders[0]!==accountAdmin.get(op.name).keyParameter)throw Error("Account administration key must be {"+accountAdmin.get(op.name).keyParameter+"} in "+op.name);
    }else if(requiresKey && (placeholders.length!==1 || placeholders[0]!==(pathIdentity(ir,op)?.parameter??key)))
      throw Error("Public identity path must contain {" + key + "} in " + op.name);
    if(op.behavior.kind==="resourceChildDelete"?(placeholders.length!==2||placeholders[0]!==bound.resourceAlias?.field||placeholders[1]!==relatedReads.get(op.name)?.authoredChildren?.identity):op.behavior.kind==="lookupExactAdjustment"?
        (placeholders.length!==2||placeholders[0]!==key||placeholders[1]!=="adjustmentId"):
        accountRelationships.plans.has(op.name)?(placeholders.length!==1||placeholders[0]!==op.accountProjection.lookup):!requiresKey && relatedKey===undefined && !accountAdmin.has(op.name) && placeholders.length!==0 && op.behavior.kind!=="ackNotification")
      throw Error("Unexpected route placeholders in " + op.name);
    const routeKey=op.method+" "+op.path;
    if(routes.has(routeKey))throw Error("Duplicate HTTP route: "+routeKey);
    routes.add(routeKey);
    // S26: account sign-up and sign-in are the public writes, with a managed password reset (UC11 S2).
    const accountOp=!!bound.account&&(op.behavior.kind==="login"||op.behavior.kind==="create"&&!!op.password||!!managed?.passwordReset&&["managedPasswordResetRequest","managedPasswordResetComplete"].includes(op.behavior.kind));
    if(op.capability==="public" && !["health","get","listPage","accountProfile","resourceChildList","resourceTagList","keyAvailable"].includes(op.behavior.kind) && !accountOp) throw Error("Unsupported anonymous operation");
    if(["currentAccount","updateAccount"].includes(op.behavior.kind)&&(!bound.account||!bound.account.capabilities.includes(op.capability)))throw Error("Current account requires an account grant "+op.name);
    if(op.behavior.kind==="queryPage"){buildQueryPlan(ir,op);assertQueryOpenApi(openapi,op);}
    if(op.behavior.kind==="auditPage"){
      const history=ops.filter(x=>x.entity===bound.name&&x.behavior.audit?.length);
      const create=ops.find(x=>x.entity===bound.name&&x.behavior.kind==="create");
      const get=ops.find(x=>x.entity===bound.name&&x.behavior.kind==="get");
      if(!history.length||op.capability==="public"||
         op.capability===create?.capability||op.capability===get?.capability||
         !op.statuses.includes(400)||!op.statuses.includes(404)||
         op.behavior.field||op.behavior.input||op.behavior.audit||op.behavior.reserve||op.behavior.release)
        throw Error("Invalid independently authorized audit query "+op.name);
    }
    if(op.behavior.audit){
      const a=op.behavior.audit;
      if(!Array.isArray(a)||a.length<1||a.length>8||new Set(a).size!==a.length||
         !["create","transition","reassignReference","patchFields"].includes(op.behavior.kind)&&
           !(op.behavior.kind==="delete"&&ops.some(x=>x.behavior.createDetails?.versioned&&
             x.behavior.createDetails.childEntity===bound.name&&
             a.includes(x.behavior.createDetails.parentField)))||
         a.some(field=>!bound.fields.some(f=>f.name===field))||
         (["transition","reassignReference","patchFields"].includes(op.behavior.kind)&&(a.length!==1||a[0]!==op.behavior.field))||
         (["create","delete"].includes(op.behavior.kind)&&a.includes(bound.publicIdentity)))
        throw Error("Invalid audited mutation "+op.name);
    }
    if(op.behavior.moveUnits)assertMoveUnits(ir,bound,op);
    if(op.behavior.moveBatch)assertMoveBatch(ir,bound,op);
    if(!documentOperation(ir,op))if(op.behavior.createDetails)assertCreateDetails(ir,bound,op);
    if(op.behavior.reverseBatch)assertReverseBatch(ir,bound,op);
    if(op.behavior.reverseUnits)assertReverseUnits(ir,bound,op);
    if(op.behavior.reserve){
      const r=op.behavior.reserve,stock=entityMap.get(r.stockEntity);
      const available=stock?.fields.find(x=>x.name===r.availableField);
      const relation=bound.fields.find(x=>x.name===r.referenceField);
      const amount=bound.fields.find(x=>x.name===r.quantityField);
      if(op.behavior.kind!=="create"||!stock||stock===bound||
         !available||available.type!=="int32"||!available.required||available.nullable||
         (available.min??-1)<0 || !relation || relation.type!=="string" ||
         relation.reference?.target!==stock.name || !relation.required || relation.nullable ||
         !amount || amount.type!=="int32" || !amount.required || amount.nullable ||
         (amount.min??-1)<1 || !op.statuses.includes(400)||!op.statuses.includes(409))
        throw Error("Invalid atomic cross-entity reserve "+op.name);
    }
    if(op.behavior.release){
      const r=op.behavior.release,stock=entityMap.get(r.stockEntity);
      const available=stock?.fields.find(x=>x.name===r.availableField);
      const relation=bound.fields.find(x=>x.name===r.referenceField);
      const amount=bound.fields.find(x=>x.name===r.quantityField);
      const state=bound.fields.find(x=>x.name===op.behavior.field);
      const matching=ops.filter(x=>x.entity===bound.name && x.behavior.kind==="create" &&
        x.behavior.reserve && Object.keys(r).every(k=>x.behavior.reserve[k]===r[k]));
      if(op.behavior.kind!=="transition"||!state?.initial||
         op.behavior.from!==state.initial||!stock||stock===bound||
         !available||available.type!=="int32"||!available.required||available.nullable||(available.min??-1)<0||
         !relation||relation.reference?.target!==stock.name||relation.type!=="string"||!relation.required||relation.nullable||
         !amount||amount.type!=="int32"||!amount.required||amount.nullable||(amount.min??-1)<1||
         matching.length!==1||
         ops.some(x=>x.entity===bound.name&&x.behavior.kind==="transition"&&
           x.behavior.field===state.name&&x.behavior.from===op.behavior.to))
        throw Error("Invalid exactly-once stock release "+op.name);
    }
    if(op.behavior.kind==="reassignReference"){
      const f=bound.fields.find(x=>x.name===op.behavior.field);
      if(!f?.reference||f.type!=="string"||!f.required||f.nullable||
         f.initial!==undefined||op.behavior.input!==f.name||
         !op.behavior.audit||op.behavior.audit.length!==1||
         op.behavior.audit[0]!==f.name||
         ![400,404,409].every(status=>op.statuses.includes(status))||
         op.behavior.reserve||op.behavior.release||op.behavior.from||op.behavior.to)
        throw Error("Invalid guarded FK reassignment "+op.name);
    }
    if(op.behavior.kind==="transition"&&guardedWrites.get(op.name)?.fieldType!=="boolean"){
      const f=bound.fields.find(x=>x.name===op.behavior.field);
      const b=op.behavior;
      const safe=x=>typeof x==="string" && /^[a-z][a-z0-9_-]{0,63}$/.test(x) &&
        x.length>=(f?.minLength??1) && x.length<=(f?.maxLength??255);
      if(!f||!f.initial||f.type!=="string"||!f.required||f.nullable||
        !safe(b.from)||!safe(b.to)||b.from===b.to||b.input)
        throw Error("Invalid guarded transition "+op.name);
      if(!op.statuses.includes(409))throw Error("Transition must declare 409 "+op.name);
    }
    if(["atomicIncrement","patchFields"].includes(op.behavior.kind)&&!(guardedWrites.has(op.name)&&op.behavior.field===undefined)){
      const f=bound.fields.find(x=>x.name===op.behavior.field);
      if(!f||op.behavior.input!==op.behavior.field&&op.behavior.kind==="patchFields") throw Error("Unsupported field/input mapping");
      if(op.behavior.kind==="atomicIncrement"&&f.type!=="int32") throw Error("Atomic addition requires int32 field");
      if(op.behavior.kind==="patchFields"&&(
         (f.nullable&&!(f.type==="string"&&(op.behavior.audit?.length===1||clockPatchAllowed(ir,op))))||f.initial!==undefined||
         (f.type!=="string"&&!(f.type==="boolean"&&!f.nullable&&!op.behavior.audit?.length)&&!(
           f.type==="int32"&&op.behavior.audit?.length===1&&
           (f.min??0)>=1&&(f.max??2147483647)<=1000000000))))
        throw Error("Current patchFields runtime requires string (nullable only with audit or a validated update clock) or audited bounded positive int32 field");
    }
  }
  const byKind=(kind,entity)=>ops.filter(o=>o.behavior.kind===kind&&(!entity||o.entity===entity));
  if(byKind("health").length!==1)throw Error("Exactly one health operation required");
  const readCaps=[],writeCaps=[],auditCaps=[],assignmentCaps=[];
  for(const e of entities){
    const rankedOwner=[...rankedCommands.values()].find(p=>p.serverOwnedEntity===e.name||p.serverOwnedEntities?.includes(e.name));
    const serverOwned=!!rankedOwner||!!atomic||priced&&(priced.doc.name===e.name||priced.line.name===e.name||priced.receipt?.entity.name===e.name)||placement&&(placement.order.name===e.name||placement.line.name===e.name||placement.receipt?.entity.name===e.name);
    if(contextualEntities.has(e.name)){
      const mine=p=>p.entity===e.name;
      for(const p of [...contextualReads,...contextualProfiles,...contextualCatalogs.filter(p=>!catalogWrites.includes(p)),...contextualRecords.filter(p=>!recordWrites.includes(p))].filter(mine))if(!readCaps.includes(p.gate))readCaps.push(p.gate);
      for(const p of [...contextualTransitions,...contextualCreates,...contextualEdits,...contextualReassigns,...contextualUpserts,...catalogWrites,...recordWrites].filter(mine))if(!writeCaps.includes(p.gate))writeCaps.push(p.gate);
      continue;
    }
    const managedEntity=managed?.entity===e.name;
    const selfOnly=managedEntity||selfOnlyAccount(ir,e);
    if(!managedEntity)for(const op of ir.operations.filter(o=>o.entity===e.name))assertAccountResponse(ir,op,openapi);
    for(const kind of ["create","get","listPage"])
      // A relation junction (S25) is written by relate/unrelate, with or without a create.
      if(kind==="create"&&byKind("relate",e.name).length?byKind(kind,e.name).length>1:byKind(kind,e.name).length!==(managedEntity||kind==="create"&&serverOwned||selfOnly&&kind!=="create"||kind==="create"&&ops.some(o=>o.behavior?.createDetails?.childEntity===e.name&&documentOperation(ir,o))?0:1))throw Error("Invalid "+kind+" on "+e.name);
    for(const kind of ["patchTogether","atomicIncrement","atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace","auditPage","queryPage","reassignReference","replaceDetails","delete"])
      // GEN-4: an entity may add collection reads scoped by a parent or a link on the path.
      if(byKind(kind,e.name).filter(o=>!scopedQuery(o)).length>1)throw Error("Duplicate "+kind+" for "+e.name);
    const edits=byKind("patchFields",e.name).filter(o=>!guardedWrites.has(o.name));
    const associated=ops.some(op=>op.behavior.createDetails?.childEntity===e.name);
    if(edits.length>1&&(edits.length>3||
      new Set(edits.map(op=>op.behavior.field)).size!==edits.length||
      edits.some(op=>op.behavior.audit?.length!==1)))
      throw Error("Only unique audited fields support multiple PATCH operations");
    const read=managedEntity?"public":(byKind("get",e.name)[0]??byKind("currentAccount",e.name)[0])?.capability??e.account?.capabilities[0];
    const write=managedEntity?managed.administration:byKind("relate",e.name)[0]&&!byKind("create",e.name).length?byKind("relate",e.name)[0].capability:atomic?atomic.commands[0].capability:rankedOwner?rankedOwner.commandCapability:serverOwned?(priced?.doc.name===e.name?priced.capability:priced?.receipt?.entity.name===e.name?priced.receipt.op.capability:placement?.order.name===e.name?placement.op.capability:placement?.receipt?.entity.name===e.name?placement.receipt.op.capability:undefined):(byKind("create",e.name)[0]??ops.find(o=>o.behavior?.createDetails?.childEntity===e.name&&documentOperation(ir,o))).capability;
    // S26: an account is created by public sign-up; no grant writes it.
    const signUp=!!e.account&&write==="public"&&byKind("create",e.name).some(op=>op.password);
    if(!read||(!write&&!(priced&&priced.line.name===e.name)&&!(placement&&placement.line.name===e.name))||read===write||(write==="public"&&!signUp))
      throw Error("Invalid capabilities on "+e.name);
    if(read!=="public"&&!readCaps.includes(read))readCaps.push(read);
    if(write&&!signUp&&!writeCaps.includes(write))writeCaps.push(write);
    if(atomic)for(const command of atomic.commands)if(!writeCaps.includes(command.capability))writeCaps.push(command.capability);
    for(const op of ir.operations.filter(o=>o.entity===e.name&&rankedCommands.has(o.name)))if(!writeCaps.includes(op.capability))writeCaps.push(op.capability);
    const transitionAuthority=auditedTransitionAuthority(ir,e,read,write);
    auditedTenantStatePolicy(ir,e); // Reject mixed/unreviewed tenant operator grants.
    if(transitionAuthority){
      for(const cap of [transitionAuthority.submit,transitionAuthority.decide])
        if(!writeCaps.includes(cap))writeCaps.push(cap);
    }
    const auditRead=byKind("auditPage",e.name)[0];
    if(auditRead){
      if(auditRead.capability===read||auditRead.capability===write||
         !ops.some(x=>x.entity===e.name&&x.behavior.audit?.length))
        throw Error("Audit view must have an independent capability and source events");
      if(!auditCaps.includes(auditRead.capability))auditCaps.push(auditRead.capability);
    }
    for(const op of ops.filter(o=>o.entity===e.name&&o.behavior.kind==="reassignReference")){
      if(op.capability==="public"||op.capability===read||op.capability===write||op.capability===auditRead?.capability)
        throw Error("Reference reassignment needs a separate capability");
      if(!assignmentCaps.includes(op.capability))assignmentCaps.push(op.capability);
    }
    for(const op of ops.filter(o=>o.entity===e.name&&o.behavior.kind!=="health")){
      if(op.behavior.kind==="completedOrderDurationPage"){
        if(!durationReports.has(op.name))throw Error("Missing checked duration plan");
        if(!readCaps.includes(op.capability))readCaps.push(op.capability);
        continue;
      }
      if(["auditPage","reassignReference","inboxPage","ackNotification"].includes(op.behavior.kind))continue;
      // S26: sign-in is public; the signed-in account reads itself with an account grant.
      // S27: importing creates rows (the write grant); exporting reads them.
      const expected=managedEntity&&(op.behavior.kind==="managedProvision"||Object.hasOwn(managed.adminOperations??{},op.behavior.kind))?managed.administration:managedEntity&&(op.behavior.kind==="managedLogout"||op.behavior.kind==="managedPasswordChange"||op.behavior.kind==="managedTransactionLog")?op.capability:relatedReads.get(op.name)?.feed?relatedReads.get(op.name).feed.capability:relatedReads.get(op.name)?.authoredChildren?(op.behavior.kind==="resourceChildList"?"public":relatedReads.get(op.name).authoredChildren.capability):relatedReads.get(op.name)?.membership?relatedReads.get(op.name).membership.capability:op.behavior.kind==="importRecords"?write:op.behavior.kind==="exportRecords"?read:["relate","unrelate"].includes(op.behavior.kind)?write:["login","managedPasswordResetRequest","managedPasswordResetComplete"].includes(op.behavior.kind)?"public":op.behavior.kind==="accountProfile"?"public":["currentAccount","updateAccount","accountRelate","accountUnrelate"].includes(op.behavior.kind)?(e.account?.capabilities.includes(op.capability)?op.capability:undefined):op.behavior.kind==="atomicRelatedDecrement"?relatedDecrements.get(op.name).requiredWrite:op.behavior.kind==="atomicCommand"?atomic.commands.find(c=>c.name===op.name)?.capability:rankedCommands.has(op.name)?op.capability:["reset","atomicCommand","placeGroupedDocument","receiveFrozenOrder","commitPricedDocument","create","patchFields","patchTogether","atomicIncrement","atomicBatchIncrement","ownedCollectionDelete","ownedCollectionReplace","transition","reassignReference","replaceDetails","delete","batch","recompute"].includes(op.behavior.kind)?write:read;
      if(relatedReads.get(op.name)?.feed&&!readCaps.includes(op.capability))readCaps.push(op.capability);
      if((relatedReads.get(op.name)?.membership||relatedReads.get(op.name)?.authoredChildren&&op.behavior.kind!=="resourceChildList")&&!writeCaps.includes(op.capability))writeCaps.push(op.capability);
      const ownerPatch=op.behavior.kind==="patchFields"&&!guardedWrites.has(op.name)&&e.fields.some(f=>f.ownerManaged);
      const reviewedAdjustment=["adjustExact","lookupExactAdjustment"].includes(op.behavior.kind);
      if(reviewedAdjustment){
        if(op.behavior.kind==="adjustExact")assertExactAdjustment(ir,openapi,op,exactReconciliations);
        else assertExactAdjustmentLookup(ir,openapi,op,exactReconciliations);
        if(!writeCaps.includes(op.capability))writeCaps.push(op.capability);
      }
      if(ownerPatch){
        if(!op.capability||op.capability==="public"||op.capability===read||op.capability===write)
          throw Error("Owner field patch requires independent capability "+op.name);
        if(!writeCaps.includes(op.capability))writeCaps.push(op.capability);
      }else if(op.behavior.kind==="patchFields"&&associated&&op.behavior.audit?.length===1){
        if(!op.capability||op.capability==="public"||op.capability===read||
          op.capability===auditRead?.capability)
          throw Error("Invalid independently authorized detail editor "+op.name);
        if(!writeCaps.includes(op.capability))writeCaps.push(op.capability);
      }else if(op.behavior.kind==="compute"){
        // F3: a pure calculation carries its own granted capability.
        if(!op.capability||op.capability==="public")throw Error("Unsupported anonymous operation");
      }else if(op.behavior.kind==="keyAvailable"&&keyAvailabilityPlans(ir).has(op.name)||accountAdmin.has(op.name)){
        // GEN-1: availability carries its own declared grant, checked by its plan.
      }else if(op.behavior.kind==="transition"&&transitionAuthority?.allowed.get(op.name)===op.capability){
        // Per-operation CAS authority is allowed only for the approved DAG.
      }else if(!reviewedAdjustment&&op.capability!==expected)throw Error("Inconsistent capability on "+op.name);
    }
  }
  // Managed role grants supplement the declared capability inventory, not its
  // CRUD classification. The administrative write grant is already declared.
  if(managed)for(const cap of accountEntity.account.capabilities)
    if(!readCaps.includes(cap)&&!writeCaps.includes(cap)&&!auditCaps.includes(cap)&&!assignmentCaps.includes(cap))readCaps.push(cap);
  readCaps.push(...new Set(inboxes.map(r=>r.readCapability)));
  assignmentCaps.push(...new Set(inboxes.map(r=>r.ackCapability)));
  if(readCaps.some(x=>writeCaps.includes(x))||auditCaps.some(x=>readCaps.includes(x)||writeCaps.includes(x))||assignmentCaps.some(x=>readCaps.includes(x)||writeCaps.includes(x)||auditCaps.includes(x)))throw Error("Read/write/audit authorities cannot overlap");
  if(existsSync(outDir) && readdirSync(outDir,{withFileTypes:true}).length>0)throw Error("Output is not empty; refusing to overwrite consumer files");
  const base="src/main/java/dev/protocolia/modular/";
  const outputs=[];
  function write(path,data) {
    const full=join(outDir,path);
    mkdirSync(dirname(full),{recursive:true});
    writeFileSync(full,data);
    outputs.push(path);
  }
  function copy(path,source) {
    const full=join(outDir,path);
    mkdirSync(dirname(full),{recursive:true});
    copyFileSync(join(toolRoot,source),full);
    outputs.push(path);
  }
  const overdueRules=compileOverduePolicies(ir);
  const queryPlans=ops.filter(op=>op.behavior.kind==="queryPage").map(op=>({op,plan:buildQueryPlan(ir,op)}));
  for(const op of ops.filter(o=>o.behavior.kind==="create"))
    assertDecimalWireSchema(openapi,op,entityMap.get(op.entity),ir);
  const classes=[
    "package dev.protocolia.modular;",
    "import java.util.List;",
    "public final class Manifest {",
    "  private Manifest() {}",
    "  public static final List<String> UI_PAGE_PATHS=List.of("+publicationPagePaths(publication).map(j).join(",")+");",
    "  public static final boolean HAS_OVERDUE_RULES="+(overdueRules.length>0?"true":"false")+";",
    "  public static final boolean PROVIDER_INBOX_ENABLED="+([...exactReconciliations.values()].some(x=>x.unverifiedProofField)?"true":"false")+";",
    "  public record Field(String name,String column,String type,boolean required,boolean nullable,Integer min,Integer max,Integer minLength,Integer maxLength,String pattern,String referenceTarget,String initial,boolean fixedInitial,boolean computed,List<String> choices,String requiredSource,String requiredValue,String forbidSource,String forbidValue,Integer precision,Integer scale,String decimalMin,String decimalMax,String afterField,String greaterThanField,String readCapability,boolean allowEmptyText,boolean unique,String value) {}",
    "  public static final java.util.Set<String> SERVER_IDENTITIES=java.util.Set.of("+entities.filter(e=>e.fields.some(f=>f.serverIdentity&&f.name===e.publicIdentity)).map(e=>j(e.name)).join(",")+");",
    "  public static final java.util.Map<String,Object> FIELD_DEFAULTS=java.util.Map.ofEntries("+entities.flatMap(e=>e.fields.filter(f=>f.default!==undefined).map(f=>"java.util.Map.entry("+j(e.name+"."+f.name)+","+(typeof f.default==="boolean"?(f.default?"Boolean.TRUE":"Boolean.FALSE"):typeof f.default==="number"?"Integer.valueOf("+f.default+")":j(f.default))+")")).join(",")+");",
    "  // GEN-3: declared page/size transports and delete acknowledgments.",
    "  public record WirePage(String index,String size,int base,int indexMax,int sizeMin,int sizeMax,int sizeDefault,String items,String number,String sizeField,String total,String pages,String first,String last) {}",
    "  public static final java.util.Map<String,WirePage> WIRE_PAGES=java.util.Map.ofEntries("+ops.filter(o=>o.wire?.page).map(o=>{const w=o.wire.page,q=v=>v===undefined?"null":j(v);return "java.util.Map.entry("+j(o.name)+",new WirePage("+[j(w.index),j(w.size),w.base,w.indexMax,w.sizeMin,w.sizeMax,w.sizeDefault,j(w.items),q(w.number),q(w.sizeField),q(w.total),q(w.pages),q(w.first),q(w.last)].join(",")+"))";}).join(",")+");",
    "  public static final java.util.Map<String,java.util.Map<String,Object>> WIRE_ACKNOWLEDGMENTS=java.util.Map.ofEntries("+ops.filter(o=>o.wire?.acknowledgment).map(o=>"java.util.Map.entry("+j(o.name)+",java.util.Map.<String,Object>ofEntries("+Object.entries(o.wire.acknowledgment).map(([k,v])=>"java.util.Map.entry("+j(k)+","+(v=>typeof v==="boolean"?(v?"Boolean.TRUE":"Boolean.FALSE"):typeof v==="number"?(Number.isInteger(v)?"Integer.valueOf("+v+")":"Double.valueOf("+v+")"):j(v))(v)+")").join(",")+"))").join(",")+");",
    "  public static final java.util.Map<String,String> INTEGER_PATHS=java.util.Map.ofEntries("+ops.flatMap(o=>integerPathParameters(ir,o).slice(0,1).map(p=>"java.util.Map.entry("+j(o.name)+","+j(p)+")")).join(",")+");",
    "  public record CreateIntegerBound(String field,int min,int max) {}",
    "  public static final java.util.Map<String,List<CreateIntegerBound>> CREATE_INTEGER_BOUNDS=java.util.Map.ofEntries("+ops.filter(o=>o.behavior.kind==="create").flatMap(o=>{
      const bounds=createIntegerBounds(openapi,o,entityMap.get(o.entity));
      return bounds.length?["java.util.Map.entry("+j(o.name)+",List.of("+bounds.map(b=>"new CreateIntegerBound("+j(b.field)+","+b.min+","+b.max+")").join(",")+"))"]:[];
    }).join(",")+");",
    "  public record Review(String column,String read,String decide) {}",
    "  public static final java.util.Map<String,Review> REVIEWS=java.util.Map.ofEntries("+[...ownerScopes].filter(([,s])=>s.review).map(([name,{review:r}])=>"java.util.Map.entry("+j(name)+",new Review("+[r.column,r.read,r.decide].map(j).join(",")+"))").join(",")+");",
    "  public record OwnerRelation(String field,String parentTable,String parentKey,String parentOwnerColumn,String parentReadCapability) {}",
    "  public record DerivedReference(String key,String table,String identity,String readCapability,List<String> fields,List<String> columns) {}",
    "  public record Entity(String name,String table,String identity,String identityColumn,String ownerField,String ownerColumn,OwnerRelation ownerRelation,List<Field> fields) {}",
    "  public static final java.util.Map<String,DerivedReference> DERIVED_REFERENCES=java.util.Map.ofEntries("+[...derivedReferences].map(([name,p])=>"java.util.Map.entry("+j(name)+",new DerivedReference("+[p.key,p.table,p.identity,p.readCapability].map(j).join(",")+",List.of("+p.fields.map(j).join(",")+"),List.of("+p.columns.map(j).join(",")+")))").join(",")+");",
    "  public static final java.util.Map<String,String> BATCH_INCREMENTS=java.util.Map.ofEntries("+[...batchIncrements].map(([name,p])=>"java.util.Map.entry("+j(name)+","+j(p.functionName)+")").join(",")+");",
    "  public record OwnedCollection(String functionName,List<String> authorities,String input) {}",
    "  public static final java.util.Map<String,OwnedCollection> OWNED_COLLECTIONS=java.util.Map.ofEntries("+[...ownedCollections].map(([name,p])=>"java.util.Map.entry("+j(name)+",new OwnedCollection("+j(p.functionName)+",List.of("+p.authorities.map(j).join(",")+"),"+(p.input?j(p.input):"null")+"))").join(",")+");",
    "  public record RelatedDecrement(String functionName,String input,List<String> requiredRead,String suppliedField,String resultField) {}",
    "  public static final java.util.Map<String,RelatedDecrement> RELATED_DECREMENTS=java.util.Map.ofEntries("+[...relatedDecrements].map(([name,p])=>"java.util.Map.entry("+j(name)+",new RelatedDecrement("+j(p.functionName)+","+j(p.input)+",List.of("+p.requiredRead.map(j).join(",")+"),"+(p.difference?j(p.difference.suppliedField)+","+j(p.difference.resultField):"null,null")+"))").join(",")+");",
    "  public record Reserve(String stockTable,String stockKeyColumn,String availableColumn,String referenceField,String amountField,String stockWriteCapability) {}",
    "  public record MoveUnits(String stockTable,String stockKeyColumn,String availableColumn,String sourceField,String targetField,String amountField,int maxBalance,String parentWriteCapability) {}",
    "  public record MoveLeg(String sourceField,String targetField,String quantityField) {}",
    "  public record CreateDetails(String childEntity,String parentField,String rowsField,String childWriteCapability,int maxRows,boolean versioned,String closeField,String closeState,String chargeAmountField,String chargeTotalField) {}",
    "  public record MoveBatch(String stockTable,String stockKeyColumn,String availableColumn,int maxBalance,String parentWriteCapability,List<MoveLeg> legs) {}",
    "  public record ReverseUnits(String stockTable,String stockKeyColumn,String availableColumn,String sourceColumn,String targetColumn,String amountColumn,int maxBalance,String parentWriteCapability) {}",
    "  public record ExactDebit(String balanceTable,String balanceKey,String balanceColumn,String referenceField,String amountField,String parentWriteCapability) {}",
    "  public record ExactReverse(String balanceTable,String balanceKey,String balanceColumn,String referenceColumn,String amountColumn,String parentWriteCapability,String maxBalance) {}",
    "  public record QueryFilter(String name,String expression,String comparator,String type,Integer minLength,Integer maxLength,Integer min,Integer max,String pattern,String predicate,List<String> choices,String group,String fallback) {}",
    "  public record QuerySort(String name,java.util.Map<String,String> fields,String tie,int max) {}",
    "  public record QueryAccess(String function,String column) {}",
    "  // GEN-4: a parent or link named on the path; resolve binds :parent, member :id and :parent, a predicate's ? is the bound value.",
    "  public record QueryScope(String name,String type,Integer minLength,Integer maxLength,Integer min,Integer max,String pattern,String resolve,String predicate) {}",
    "  public record QuerySpec(List<String> requiredRead,String projection,String source,String order,List<QueryFilter> filters,QueryScope scope,QuerySort sortable,QueryAccess access) {}",
    "  // GEN-5: a write guarded by row ownership; lock binds :id (and :parent), a transition write :to, :id, :from.",
    "  public record GuardedField(String name,String column,String type) {}",
    "  public record ReferenceRead(String field,String capability) {}",
    "  public record NamedRow(String field,String lock,String override) {}",
    "  public static final java.util.Map<String,List<NamedRow>> NAMED_ROWS=java.util.Map.ofEntries("+[...ownerScopes].filter(([,s])=>s.composed?.namedRows?.length).map(([name,s])=>"java.util.Map.entry("+j(name)+",List.of("+s.composed.namedRows.map(r=>"new NamedRow("+j(r.field)+","+j(r.lock)+","+(r.override?j(r.override):"null")+")").join(",")+"))").join(",")+");",
    "  public record GuardedWrite(String entity,String table,String identity,String mode,List<GuardedField> fields,boolean replace,List<ReferenceRead> referenceReads,String fieldType,Object from,Object to,String ownerColumn,int denial,String override,boolean parentOwner,String lock,String write) {}",
    "  public static final java.util.Map<String,GuardedWrite> GUARDED_WRITES=java.util.Map.ofEntries("+[...guardedWrites].map(([name,g])=>{const q=v=>v==null?"null":j(v),o=v=>v===undefined?"null":typeof v==="boolean"?(v?"Boolean.TRUE":"Boolean.FALSE"):j(v);return "java.util.Map.entry("+j(name)+",new GuardedWrite("+[j(g.entity),j(g.table),j(g.identity),j(g.mode),"List.of("+(g.fields??[]).map(f=>"new GuardedField("+[f.name,f.column,f.type].map(j).join(",")+")").join(",")+")",String(Boolean(g.replace)),"List.of("+(g.referenceReads??[]).map(r=>"new ReferenceRead("+j(r.field)+","+j(r.capability)+")").join(",")+")",q(g.fieldType),o(g.from),o(g.to),q(g.owner?.column),String(g.owner?.denial??403),q(g.owner?.override),String(Boolean(g.owner?.parent)),j(g.lock),q(g.write)].join(",")+"))";}).join(",")+");",
    // F2: rows an edit names, checked under the edit's owner lock.
    "  public static final java.util.Map<String,List<NamedRow>> EDIT_NAMED_ROWS=java.util.Map.ofEntries("+[...guardedWrites].filter(([,g])=>g.namedRows?.some(r=>r.need===undefined)).map(([name,g])=>"java.util.Map.entry("+j(name)+",List.of("+g.namedRows.filter(r=>r.need===undefined).map(r=>"new NamedRow("+j(r.field)+","+j(r.lock)+","+(r.override?j(r.override):"null")+")").join(",")+"))").join(",")+");",
    // F2: rows under shared access: the level function, the named records and the level each write needs.
    "  public record SharedNamed(String field,String lock,String override,int need) {}",
    "  public record SharedTree(String field,String lock,String move) {}",
    "  public record SharedAccess(String function,String override,List<SharedNamed> named,SharedTree tree,String callerLevel,java.util.Map<String,Integer> hidden) {}",
    // F4: operations that need more than the default shared level (@accessLevel); field: the reference a created row is reached through.
    "  public record OwnLevel(int level,String field) {}",
    // F4: a document create (function, lines field, line entity, at most) and a recomputation (function).
    "  public record Document(String function,String rowsField,String childEntity,int maxRows,List<String> derived,List<List<String>> locks) {}",
    "  public static final java.util.Map<String,Document> DOCUMENTS=java.util.Map.ofEntries("+[...derivations.plans].filter(([,p])=>p.document).map(([name,p])=>"java.util.Map.entry("+j(name)+",new Document("+j(p.document.function)+","+(p.document.rowsField?j(p.document.rowsField):"null")+","+(p.document.childEntity?j(p.document.childEntity):"null")+","+(p.document.maxRows??0)+",List.of("+p.document.derived.map(j).join(",")+"),List.of("+p.document.locks.map(l=>"List.of("+j(l.field)+","+j(l.sql)+")").join(",")+")))").join(",")+");",
    "  public static final java.util.Map<String,String> RECOMPUTES=java.util.Map.ofEntries("+[...derivations.plans].filter(([,p])=>p.recompute).map(([name,p])=>"java.util.Map.entry("+j(name)+","+j(p.recompute.function)+")").join(",")+");",
    "  public static final java.util.Map<String,OwnLevel> ACCESS_LEVELS=java.util.Map.ofEntries("+[...opLevels].map(([name,l])=>"java.util.Map.entry("+j(name)+",new OwnLevel("+l.level+","+(l.field?j(l.field):"null")+"))").join(",")+");",
    "  public record AccessCheck(String function,String override,int need,int read) {}",
    "  public static final java.util.Map<String,SharedAccess> SHARED_ACCESS=java.util.Map.ofEntries("+[...sharedPlans].map(([name,p])=>"java.util.Map.entry("+j(name)+",new SharedAccess("+j(p.function)+","+(p.override?j(p.override):"null")+",List.of("+p.named.map(sharedNamed).join(",")+"),"+(p.tree?"new SharedTree("+[p.tree.field,p.tree.lock,p.tree.move].map(j).join(",")+")":"null")+","+(p.callerLevel?j(p.callerLevel):"null")+",java.util.Map.ofEntries("+Object.entries(p.hidden??{}).map(([f,l])=>"java.util.Map.entry("+j(f)+","+l+")").join(",")+")))").join(",")+");",
    "  public static final java.util.Map<String,AccessCheck> ACCESS_CHECKS=java.util.Map.ofEntries("+[...guardedWrites].filter(([,g])=>g.access).map(([name,g])=>"java.util.Map.entry("+j(name)+",new AccessCheck("+j(g.access.function)+","+(g.access.override?j(g.access.override):"null")+","+g.access.need+","+(g.access.read??1)+"))").join(",")+");",
    "  public static final java.util.Map<String,List<SharedNamed>> SHARED_EDIT_NAMED=java.util.Map.ofEntries("+[...guardedWrites].filter(([,g])=>g.namedRows?.some(r=>r.need!==undefined)).map(([name,g])=>"java.util.Map.entry("+j(name)+",List.of("+g.namedRows.filter(r=>r.need!==undefined).map(sharedNamed).join(",")+"))").join(",")+");",
    // F2: a guarded write applied to many rows in one transaction.
    "  public record Batch(String of,String mode,String ids,String changes,int max,String identityType) {}",
    "  public static final java.util.Map<String,Batch> BATCHES=java.util.Map.ofEntries("+[...batches].map(([name,b])=>"java.util.Map.entry("+j(name)+",new Batch("+[j(b.of),j(b.mode),j(b.ids),b.changes?j(b.changes):"null",String(b.max),j(b.identityType)].join(",")+"))").join(",")+");",
    "  public static final java.util.Map<String,List<ReferenceRead>> CREATE_READS=java.util.Map.ofEntries("+[...ownerScopes].filter(([,s])=>s.composed?.createReads?.length).map(([name,s])=>"java.util.Map.entry("+j(name)+",List.of("+s.composed.createReads.map(r=>"new ReferenceRead("+j(r.field)+","+j(r.capability)+")").join(",")+"))").join(",")+");",
    "  public static final java.util.Map<String,List<String>> TRANSITION_STATES=java.util.Map.ofEntries("+entities.filter(e=>transitionStates(ir,e).length).map(e=>"java.util.Map.entry("+j(e.name)+",List.of("+transitionStates(ir,e).map(j).join(",")+"))").join(",")+");",
    // GEN-7: the declared default of each transition state, which a create may state.
    "  public static final java.util.Map<String,Object> TRANSITION_DEFAULTS=java.util.Map.ofEntries("+entities.flatMap(e=>transitionStates(ir,e).map(n=>[e,e.fields.find(f=>f.name===n)])).filter(([,f])=>typeof f?.default==="boolean"||typeof f?.default==="string"||f?.type==="int32"&&Number.isInteger(f?.default)).map(([e,f])=>"java.util.Map.entry("+j(e.name+"."+f.name)+","+(typeof f.default==="string"?j(f.default):String(f.default))+")").join(",")+");",
    "  public record ParentScope(String parameter,String field,String column,String type,Integer minLength,Integer maxLength,Integer min,Integer max,String pattern,List<String> requiredRead,String resolve,String member) {}",
    "  public static final java.util.Map<String,ParentScope> PARENT_SCOPES=java.util.Map.ofEntries("+ops.filter(o=>o.wire?.parent&&o.behavior.kind!=="queryPage").map(o=>{const p=parentScope(ir,o),q=v=>v==null?"null":j(v);return "java.util.Map.entry("+j(o.name)+",new ParentScope("+[j(p.parameter),j(p.field),j(p.column),j(p.type),n(p.minLength),n(p.maxLength),n(p.min),n(p.max),q(p.pattern),"List.of("+p.requiredRead.map(j).join(",")+")",j(p.resolve),q(p.member)].join(",")+"))";}).join(",")+");",
    "  public record AtomicHistory(String sql,List<String> requiredRead) {}",
    "  public static final java.util.Map<String,AtomicHistory> ATOMIC_HISTORIES=java.util.Map.ofEntries(",
    (atomic?.histories??[]).map(p=>"java.util.Map.entry("+j(p.name)+",new AtomicHistory("+j(p.sqlSpring)+",List.of("+atomic.requiredRead.map(j).join(",")+")))").join(",\n"),
    "  );",
    "  public record AtomicParameter(String name,String type) {}",
    "  public record AtomicCommand(String name,String functionName,List<AtomicParameter> parameters,java.util.Map<String,String> scopeColumns,List<String> requiredRead) {}",
    "  public static final List<AtomicCommand> ATOMIC_COMMANDS=List.of("+(atomic?atomic.commands.map(command=>"new AtomicCommand("+[j(command.name),j(command.functionName),"List.of("+command.parameters.map(p=>"new AtomicParameter("+j(p.name)+","+j(p.type)+")").join(",")+")","java.util.Map.ofEntries("+Object.entries(atomic.scopeColumns).map(([k,v])=>"java.util.Map.entry("+j(k)+","+j(v)+")").join(",")+")","List.of("+atomic.requiredRead.map(j).join(",")+")"].join(",")+")").join(","):"")+");",
    "  public static final AtomicCommand ATOMIC_COMMAND=ATOMIC_COMMANDS.isEmpty()?null:ATOMIC_COMMANDS.get(0);",
    "  public static final java.util.Map<String,String> CONTEXTUAL_READS=java.util.Map.ofEntries("+Object.entries(atomic?.readFunctions??{}).map(([k,v])=>"java.util.Map.entry("+j(k)+","+j(v)+")").join(",")+");",
    "  public record ExactBound(String name,String min,String max) {}",
    "  public record ExactTable(String sql,List<ExactBound> parameters,List<ExactBound> columns,String count) {}",
    "  public static final java.util.Map<String,ExactTable> EXACT_TABLES=java.util.Map.ofEntries(",
    [...exactTables.entries()].map(([name,p])=>{
      const bounds=xs=>"List.of("+xs.map(x=>"new ExactBound("+[x.name,x.min,x.max].map(j).join(",")+")").join(",")+")";
      return "    java.util.Map.entry("+j(name)+",new ExactTable("+[j(p.sqlSpring),bounds(p.parameters),bounds(p.columns),j(p.count)].join(",")+"))";
    }).join(",\n"),
    "  );",
    "  public record DurationReport(String sql,List<String> requiredRead) {}",
    "  public static final java.util.Map<String,DurationReport> DURATION_REPORTS=java.util.Map.ofEntries(",
    [...durationReports.entries()].map(([name,p])=>"    java.util.Map.entry("+j(name)+",new DurationReport("+j(p.sqlSpring)+",List.of("+p.requiredRead.map(j).join(",")+")))").join(",\n"),
    "  );",
    "  public record GroupedStock(String sql,List<String> requiredRead) {}",
    "  public static final java.util.Map<String,GroupedStock> GROUPED_STOCK=java.util.Map.ofEntries(",
    [...groupedStock.entries()].map(([name,p])=>"    java.util.Map.entry("+j(name)+",new GroupedStock("+j(p.sqlSpring)+",List.of("+p.requiredRead.map(j).join(",")+")))").join(",\\n"),
    "  );",
    "  public record RelatedSum(String sql,String childReadCapability) {}",
    "  public record ExactReconciliation(String parentEntity,String sql,String childReadCapability,String openingField,String availableField,List<String> chargeSources,boolean serverOnly) {}",
    "  public static final java.util.Map<String,ExactReconciliation> EXACT_RECONCILIATIONS=java.util.Map.ofEntries(",
    [...exactReconciliations.entries()].map(([key,v])=>"    java.util.Map.entry("+j(key)+",new ExactReconciliation("+
      [j(v.parentEntity),j(v.sqlSpring),j(v.childReadCapability),j(v.openingField),j(v.availableField),"List.of("+v.chargeSources.map(j).join(",")+")",v.serverOnly===true?"true":"false"].join(",")+"))").join(",\\n"),
    "  );",
    "  public static final java.util.Map<String,RelatedSum> RELATED_SUMS=java.util.Map.ofEntries(",
    [...relatedSums.entries()].map(([name,plan])=>"    java.util.Map.entry("+j(name)+",new RelatedSum("+j(plan.sqlSpring)+","+j(plan.childReadCapability)+"))").join(",\\n"),
    "  );",
    "  public static final java.util.Map<String,RelatedSum> DETAIL_SUMS=java.util.Map.ofEntries(",
    [...detailSums.entries()].map(([name,plan])=>"    java.util.Map.entry("+j(name)+",new RelatedSum("+j(plan.sqlSpring)+","+j(plan.childReadCapability)+"))").join(",\\n"),
    "  );",
    "  public static final java.util.Map<String,QuerySpec> QUERIES=java.util.Map.ofEntries(",
    queryPlans.map(({op,plan})=>"    java.util.Map.entry("+j(op.name)+",new QuerySpec("+
      ["List.of("+plan.requiredRead.map(j).join(",")+")",j(plan.projection),j(plan.source),j(plan.order),"List.of("+
        plan.filters.map(f=>"new QueryFilter("+[
          j(f.name),f.expression?j(f.expression):"null",f.comparator?j(f.comparator):"null",j(f.type),
          n(f.minLength),n(f.maxLength),n(f.min),n(f.max),f.pattern?j(f.pattern):"null",f.predicate?j(f.predicate):"null",
          f.choices?"List.of("+f.choices.map(j).join(",")+")":"null",f.group?j(f.group):"null",f.default!==undefined?j(f.default):"null"
        ].join(",")+")").join(",")+")",
        plan.scope?"new QueryScope("+[j(plan.scope.name),j(plan.scope.type),n(plan.scope.minLength),n(plan.scope.maxLength),n(plan.scope.min),n(plan.scope.max),plan.scope.pattern?j(plan.scope.pattern):"null",j(plan.scope.resolve),j(plan.scope.predicate)].join(",")+")":"null",
        plan.sortable?"new QuerySort("+j(plan.sortable.name)+",java.util.Map.ofEntries("+Object.entries(plan.sortable.fields).map(([k,v])=>"java.util.Map.entry("+j(k)+","+j(v)+")").join(",")+"),"+j(plan.sortable.tie)+","+plan.sortable.max+")":"null",
        plan.access?"new QueryAccess("+j(plan.access.function)+","+j(plan.access.column)+")":"null"].join(",")+
      "))").join(",\n"),
    "  );",
    "  public record GroupedPlacement(String functionName,String batch,String store,List<String> required) {}",
    "  public static final GroupedPlacement GROUPED_PLACEMENT="+(placement?"new GroupedPlacement("+[placement.wire.functionName,placement.wire.batch,placement.wire.store].map(j).join(",")+",List.of("+placement.wire.required.map(j).join(",")+"))":"null")+";",
    "  public record FrozenReceipt(String functionName,String order,String version,String confirmation,List<String> required) {}",
    "  public static final FrozenReceipt FROZEN_RECEIPT="+(receiptPlan?"new FrozenReceipt("+[receiptPlan.wire.functionName,receiptPlan.wire.order,receiptPlan.wire.version,receiptPlan.wire.confirmation].map(j).join(",")+",List.of("+receiptPlan.wire.required.map(j).join(",")+"))":"null")+";",
    "  public record PricedDocument(String functionName,String scope,String tender,String rows,String catalogRef,String units,String catalogWrite,List<String> requiredRead,String expectedPrice) {}",
    "  public static final PricedDocument PRICED_DOCUMENT="+(priced?"new PricedDocument("+[priced.wire.functionName,priced.wire.scope,priced.wire.tender,priced.wire.rows,priced.wire.catalogRef,priced.wire.units,priced.wire.catalogWrite].map(j).join(",")+",List.of("+priced.wire.requiredRead.map(j).join(",")+"),"+j(priced.wire.expectedPrice)+")":"null")+";",
    "  public static final java.util.Map<String,String> PRINCIPAL_READ_ISSUERS=java.util.Map.ofEntries("+[...relatedReads].filter(([,p])=>p.principalIssuer).map(([name,p])=>"java.util.Map.entry("+j(name)+","+j(p.principalIssuer)+")").join(",")+");",
    "  public static final java.util.Map<String,List<String>> RELATED_READ_CAPABILITIES=java.util.Map.ofEntries("+[...relatedReads].filter(([,p])=>p.requiredReads).map(([name,p])=>"java.util.Map.entry("+j(name)+",List.of("+p.requiredReads.map(j).join(",")+"))").join(",")+");",
    "  public static final java.util.Set<String> VERSIONED_ENTITIES=java.util.Set.of("+ir.entities.filter(e=>e.versioned).map(e=>j(e.name)).join(",")+");",
    "  public static final java.util.Map<String,Integer> CREATED_STATUS=java.util.Map.ofEntries("+ir.operations.filter(o=>o.wire?.success).map(o=>"java.util.Map.entry("+j(o.name)+","+o.wire.success+")").join(",")+");",
    "  public static final java.util.Set<String> PRECONDITION_OPS=java.util.Set.of("+ir.operations.filter(o=>o.precondition==="ifMatch").map(o=>j(o.name)).join(",")+");",
    "  public record ResetPlan(String functionName,List<String> requiredWrites) {}",
    "  public static final java.util.Map<String,ResetPlan> RESETS=java.util.Map.ofEntries("+[...resetPlans(ir)].map(([name,p])=>"java.util.Map.entry("+j(name)+",new ResetPlan("+j(p.functionName)+",List.of("+p.requiredWrites.map(j).join(",")+")))").join(",")+");",
    "  public record SelectedParameter(String name,String type,int minLength,int maxLength,long min,long max) {}",
    "  public record SelectedAlternative(String sql,List<SelectedParameter> parameters,String position) {}",
    "  public record SelectedRead(List<SelectedAlternative> alternatives,String source,List<String> requiredReads) {}",
    "  public record Account(String entity,String login,String table,String identityColumn,String loginColumn,List<String> capabilities,String scheme,boolean generatedIdentity) {}",
    "  public static final Account ACCOUNT="+(accountEntity?"new Account("+[j(accountEntity.name),j(accountEntity.account.login),j(snake(accountEntity.name)),j(snake(accountEntity.publicIdentity)),
      j(snake(accountEntity.account.login)),"List.of("+accountEntity.account.capabilities.map(j).join(",")+")",j(accountEntity.account.scheme),String(accountEntity.account.identityMode==="generated")].join(",")+")":"null")+";",
    "  public static final java.util.Map<String,String> MANAGED_TRANSACTION_LOGS=java.util.Map.ofEntries("+(transactionLog?"java.util.Map.entry("+j(transactionLog.operation)+","+j(transactionLog.functionName)+")":"")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_LISTS=java.util.Map.ofEntries("+contextualLists.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_EDITS=java.util.Map.ofEntries("+contextualEdits.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_PROFILES=java.util.Map.ofEntries("+contextualProfiles.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_UPSERTS=java.util.Map.ofEntries("+contextualUpserts.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CATALOGS=java.util.Map.ofEntries("+contextualCatalogs.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_RECORDS=java.util.Map.ofEntries("+contextualRecords.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_REASSIGNS=java.util.Map.ofEntries("+contextualReassigns.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_CREATES=java.util.Map.ofEntries("+contextualCreates.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_TRANSITIONS=java.util.Map.ofEntries("+contextualTransitions.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+");",
    "  public static final java.util.Map<String,String> MANAGED_CONTEXT_READS="+(contextualReads.length===1?"java.util.Map.of("+j(contextual.operation)+","+j(contextual.functionName)+")":contextualReads.length?"java.util.Map.ofEntries("+contextualReads.map(p=>"java.util.Map.entry("+j(p.operation)+","+j(p.functionName)+")").join(",")+")":"java.util.Map.of()")+";",
    "  public static final boolean MANAGED_IDENTITY="+String(!!managed)+";",
    "  public static final int MANAGED_PASSWORD_MIN="+(managed?.passwordBounds.min??0)+";",
    "  public static final int MANAGED_PASSWORD_MAX="+(managed?.passwordBounds.max??0)+";",
    "  public static final int MANAGED_RESET_SECRET_LENGTH="+(managed?.passwordReset?.secretLength??0)+";",
    "  public static final String MANAGED_RESET_LOGIN="+(managed?.passwordReset?j(managed.login):"null")+";",
    "  public static final int MANAGED_RESET_LOGIN_MIN="+(managed?.passwordReset?resetLoginField(ir,managed).minLength:0)+";",
    "  public static final int MANAGED_RESET_LOGIN_MAX="+(managed?.passwordReset?resetLoginField(ir,managed).maxLength:0)+";",
    "  public static final String MANAGED_RESET_LOGIN_PATTERN="+(managed?.passwordReset&&resetLoginField(ir,managed).pattern?j(resetLoginField(ir,managed).pattern):"null")+";",
    "  public static final String MANAGED_ROLE_FIELD="+(managed?j(managed.roleField):"null")+";",
    "  public static final String MANAGED_ENABLED_FIELD="+(managed?j(managed.enabledField):"null")+";",
    "  public record AccountProjection(String table,String accountTable,String keyColumn,String lookupColumn,String lookup,String membership,String envelope,String select) {}",
    "  public static final java.util.Map<String,AccountProjection> ACCOUNT_PROJECTIONS=java.util.Map.ofEntries("+[...accountRelationships.plans].map(([name,p])=>"java.util.Map.entry("+j(name)+",new AccountProjection("+[p.table,p.accountTable,p.keyColumn,p.lookupColumn,p.lookup,p.membership,p.envelope,p.select].map(j).join(",")+"))").join(",")+");",
    "  public record ResourceAlias(String field,String column,String source,int digestPrefixMax,boolean forbiddenOwner) {}",
    "  public static final java.util.Map<String,ResourceAlias> RESOURCE_ALIASES=java.util.Map.ofEntries("+[...ownerScopes].filter(([,s])=>s.resourceAlias).map(([name,{resourceAlias:a}])=>"java.util.Map.entry("+j(name)+",new ResourceAlias("+[...([a.field,a.column,a.source].map(j)),String(a.digestPrefixMax??0),String(a.ownerDenial==="forbidden")].join(",")+"))").join(",")+");",
    "  public record ResourceTags(String name,int maximum,int maxLength,String catalog,String link) {}",
    "  public static final java.util.Map<String,ResourceTags> RESOURCE_TAGS=java.util.Map.ofEntries("+[...resourceTagPlans(ir)].map(([name,t])=>"java.util.Map.entry("+j(name)+",new ResourceTags("+[j(t.name),t.maximum,t.maxLength,j(t.catalog),j(t.link)].join(",")+"))").join(",")+");",
    "  public static final java.util.Set<String> LOCAL_ACCOUNT_OWNERS=java.util.Set.of("+[...ownerScopes].filter(([,s])=>s.localAccount).map(([name])=>j(name)).join(",")+");",
    "  public static final java.util.Set<String> OWNER_SHARED_READS=java.util.Set.of("+ir.entities.filter(e=>e.fields.some(f=>f.ownerManaged&&f.ownerScope==="writes")).map(e=>j(e.name)).join(",")+");",
    "  public record DeferredJob(String entity,String functionName,List<String> requiredWrites,List<String> clientDenied,boolean serializable) {}",
    "  public static final List<DeferredJob> DEFERRED=List.of("+allDeferred.map(d=>"new DeferredJob("+[j(d.entity),j(d.functionName),"List.of("+d.requiredWrites.map(j).join(",")+")","List.of("+d.clientDenied.map(j).join(",")+")",String(d.isolation==="serializable")].join(",")+")").join(",")+");",
    "  public record TextField(String name,String codec) {}",
    "  public record TextImport(String createOp,List<TextField> fields,String tailField,String tailEquals,List<String> identityFrom,String list,String skipped,String request) {}",
    "  public static final java.util.Map<String,TextImport> TEXT_IMPORTS=java.util.Map.ofEntries("+ops.filter(o=>o.behavior.kind==="importRecords").map(o=>{
      const t=o.textRecords,create=ops.find(x=>x.entity===o.entity&&x.behavior.kind==="create");
      return "java.util.Map.entry("+j(o.name)+",new TextImport("+[j(create.name),"List.of("+t.fields.map(f=>"new TextField("+j(f.name)+","+(f.codec?j(f.codec):"null")+")").join(",")+")",
        t.tailWhen?j(t.tailWhen.field):"null",t.tailWhen?j(t.tailWhen.equals):"null","List.of("+(t.identityFrom??[]).map(j).join(",")+")",j(t.list),j(t.skipped),j(t.request)].join(",")+"))";}).join(",")+");",
    "  public record TextColumn(String codec,String column,String joinTable,String joinAlias,String joinOn,String joinKey) {}",
    "  public record TextSection(String table,String referenceColumn,String identityColumn,List<String> requiredReads,List<TextColumn> columns) {}",
    "  public static final java.util.Map<String,List<TextSection>> TEXT_EXPORTS=java.util.Map.ofEntries("+ops.filter(o=>o.behavior.kind==="exportRecords").map(o=>"java.util.Map.entry("+j(o.name)+",List.of("+
      o.textExport.map(x=>{const child=ir.entities.find(e=>e.name===x.child);
        const reads=[...new Set([ops.find(z=>z.entity===x.child&&z.behavior.kind==="get")?.capability,...x.fields.filter(f=>f.path.includes(".")).map(f=>{
          const t=child.fields.find(z=>z.name===f.path.split(".")[0]).reference.target;return ops.find(z=>z.entity===t&&z.behavior.kind==="get")?.capability;})].filter(Boolean))];
        const cols=x.fields.map(f=>{const [a,b2]=f.path.split(".");
          if(b2===undefined)return "new TextColumn("+(f.codec?j(f.codec):"null")+","+j("t."+snake(a))+",null,null,null,null)";
          const target=ir.entities.find(e=>e.name===child.fields.find(z=>z.name===a).reference.target);
          return "new TextColumn("+(f.codec?j(f.codec):"null")+","+j("j_"+snake(a)+"."+snake(b2))+","+j(snake(target.name))+","+j("j_"+snake(a))+","+j(snake(a))+","+j(snake(target.publicIdentity))+")";});
        return "new TextSection("+[j(snake(x.child)),j(snake(x.reference)),j(snake(child.publicIdentity)),"List.of("+reads.map(j).join(",")+")","List.of("+cols.join(",")+")"].join(",")+")";}).join(",")+"))").join(",")+");",
    "  public record Relation(String table,String identityColumn,String ownerColumn,String fieldColumn,String respondWith) {}",
    "  public static final java.util.Map<String,Relation> RELATIONS=java.util.Map.ofEntries("+ops.filter(o=>["relate","unrelate"].includes(o.behavior.kind)).map(o=>{
      const e=ir.entities.find(x=>x.name===o.entity),owner=e.fields.find(f=>f.ownerManaged);
      return "java.util.Map.entry("+j(o.name)+",new Relation("+[j(snake(e.name)),j(snake(e.publicIdentity)),j(snake(owner.name)),j(snake(o.behavior.field)),j(o.respondWith)].join(",")+"))";}).join(",")+");",
    "  public record AccountOp(String password,String issueToken,String requestEnvelope,String responseEnvelope,List<String> signUpFields,List<String> signUpRequired,List<String> emptyToNull,String loginInput,List<String> loginColumns,boolean tokenOnly,String schemeField,List<String> replyFields,java.util.Map<String,Object> acknowledgment,int passwordMin,int passwordMax) {}",
    "  public static final java.util.Map<String,AccountOp> ACCOUNT_OPS=java.util.Map.ofEntries("+ops.filter(o=>o.password||o.issueToken||o.requestEnvelope||o.responseEnvelope||o.accountReply)
      .map(o=>{
        const shape=accountSignUpShape(ir,o,openapi),loginWire=accountLoginWire(ir,o,openapi);
        return "java.util.Map.entry("+j(o.name)+",new AccountOp("+[o.password,o.issueToken,o.requestEnvelope,o.responseEnvelope].map(v=>v===undefined?"null":j(v)).join(",")+
          ",List.of("+(shape?.fields??[]).map(j).join(",")+"),List.of("+(shape?.required??[]).map(j).join(",")+"),List.of("+(shape?.emptyToNull??[]).map(j).join(",")+"),"+(loginWire?.loginInput?j(loginWire.loginInput):"null")+",List.of("+(loginWire?.loginColumns??[]).map(j).join(",")+"),"+String(loginWire?.tokenOnly===true)+","+(loginWire?.schemeField?j(loginWire.schemeField):"null")+","+(o.accountReply?.fields?"List.of("+o.accountReply.fields.map(j).join(",")+")":"null")+","+(o.accountReply?.acknowledgment?"java.util.Map.of("+Object.entries(o.accountReply.acknowledgment).map(([k,v])=>j(k)+","+(typeof v==="string"?j(v):String(v))).join(",")+")":"null")+","+(o.passwordBounds?.min??8)+","+(o.passwordBounds?.max??256)+"))";
      }).join(",")+");",
    "  public static final java.util.Map<String,SelectedRead> SELECTED_READS=java.util.Map.ofEntries("+[...selectedReads].map(([name,p])=>"java.util.Map.entry("+j(name)+",new SelectedRead(List.of("+p.alternatives.map(a=>"new SelectedAlternative("+j(a.spring)+",List.of("+a.parameters.map(x=>"new SelectedParameter("+[j(x.name),j(x.type),x.minLength??0,x.maxLength??0,(x.min??0)+"L",(x.max??0)+"L"].join(",")+")").join(",")+"),"+j(a.position)+")").join(",")+"),"+j(p.source)+",List.of("+p.requiredReads.map(j).join(",")+")))").join(",")+");",
    "  public record RankedTransaction(String functionName,List<String> requiredCapabilities) {}",
    "  public static final java.util.Map<String,RankedTransaction> RANKED_TRANSACTIONS=java.util.Map.ofEntries("+[...rankedCommands].map(([name,p])=>"java.util.Map.entry("+j(name)+",new RankedTransaction("+j(p.functionName)+",List.of("+p.requiredCapabilities.map(j).join(",")+")))").join(",")+");",
    "  public record ResourceChildren(String table,String resourceTable,String resourceKey,String alias,String identity,String single,String body,int maxLength,int createStatus) {}",
    "  public static final java.util.Map<String,ResourceChildren> RESOURCE_CHILDREN=java.util.Map.ofEntries("+ops.filter(o=>relatedReads.get(o.name)?.authoredChildren).map(o=>{const p=relatedReads.get(o.name).authoredChildren;return "java.util.Map.entry("+j(o.name)+",new ResourceChildren("+[p.table,p.resourceTable,p.resourceKey,p.alias,p.identity,p.single,p.body].map(j).concat(p.maxLength,p.createStatus).join(",")+"))";}).join(",")+");",
    "  public record ResourceMembership(String table,String resourceTable,String resourceKey,String alias) {}",
    "  public static final java.util.Map<String,ResourceMembership> RESOURCE_MEMBERSHIPS=java.util.Map.ofEntries("+ops.filter(o=>relatedReads.get(o.name)?.membership).map(o=>{const p=relatedReads.get(o.name).membership;return "java.util.Map.entry("+j(o.name)+",new ResourceMembership("+[p.table,p.resourceTable,p.resourceKey,p.alias].map(j).join(",")+"))";}).join(",")+");",
    "  public static final java.util.Map<String,List<String>> PROJECTED_MUTATIONS=java.util.Map.ofEntries("+ops.filter(o=>relatedReads.get(o.name)?.mutation&&!relatedReads.get(o.name)?.membership).map(o=>"java.util.Map.entry("+j(o.name)+",List.of("+(o.editFields??(o.behavior.kind==="patchFields"?[o.behavior.field]:[])).map(j).join(",")+"))").join(",")+");",
    "  public record AccountRoles(String field,String column,String initial,String bootstrap,java.util.Map<String,List<String>> grants) {}",
    "  public static final AccountRoles ACCOUNT_ROLES="+(accountRoles?"new AccountRoles("+[j(accountRoles.field),j(accountRoles.column),j(accountRoles.initial),accountRoles.bootstrap?j(accountRoles.bootstrap):"null"].join(",")+",java.util.Map.ofEntries("+Object.entries(accountRoles.grants).map(([k,v])=>"java.util.Map.entry("+j(k)+",List.of("+v.map(j).join(",")+"))").join(",")+"))":"null")+";",
    "  public record AccountAdmin(String kind,String keyParameter,int status,java.util.Map<String,Object> acknowledgment,String value,String input,List<String> roles,java.util.Map<String,String> sql) {}",
    "  public static final java.util.Map<String,AccountAdmin> ACCOUNT_ADMIN=java.util.Map.ofEntries("+[...accountAdmin].map(([name,p])=>{const q=accountAdminSql(ir,p,{actor:":actor",key:":key",target:":target",value:":value"});
      return "java.util.Map.entry("+j(name)+",new AccountAdmin("+[j(p.kind),j(p.keyParameter),String(p.status),p.acknowledgment?"java.util.Map.of("+Object.entries(p.acknowledgment).flatMap(([k,v])=>[j(k),typeof v==="string"?j(v):String(v)]).join(",")+")":"null",p.value?j(p.value):"null",p.input?j(p.input):"null",p.roles?"List.of("+p.roles.map(j).join(",")+")":"null",
        "java.util.Map.ofEntries("+Object.entries(q).map(([k,v])=>"java.util.Map.entry("+j(k)+","+j(v)+")").join(",")+")"].join(",")+"))";}).join(",")+");",
    "  public record KeyAvailability(String parameter,String response,int minLength,int maxLength,String sql) {}",
    // F3: owner implementations of declared pure calculations.
    "  public record ComputeField(String name,String type,boolean required,Integer min,Integer max,Integer minLength,Integer maxLength,String pattern,List<String> choices) {}",
    "  public record Compute(String name,String version,String className,List<ComputeField> input,List<ComputeField> output) {}",
    "  public static final java.util.Map<String,Compute> COMPUTE=java.util.Map.ofEntries("+computeOperations(ir).map(op=>{const x=assertComputeOperation(op);
      const fields=list=>"List.of("+list.map(f=>"new ComputeField("+[j(f.name),j(f.type),String(f.required),...["min","max","minLength","maxLength"].map(k=>f[k]===undefined?"null":String(f[k])),
        f.pattern===undefined?"null":j(f.pattern),f.choices?"List.of("+f.choices.map(j).join(",")+")":"null"].join(",")+")").join(",")+")";
      return "java.util.Map.entry("+j(op.name)+",new Compute("+[j(x.name),j(x.version),j("protocolia.extensions."+pascal(x.name)),fields(x.input),fields(x.output)].join(",")+"))";}).join(",")+");",
    "  public static final java.util.Map<String,KeyAvailability> KEY_AVAILABILITY=java.util.Map.ofEntries("+[...keyAvailabilityPlans(ir)].map(([name,k])=>"java.util.Map.entry("+j(name)+",new KeyAvailability("+[k.parameter,k.response].map(j).join(",")+","+k.minLength+","+k.maxLength+","+j(k.spring)+"))").join(",")+");",
    "  public static final java.util.Map<String,String> RELATED_READ_SQL=java.util.Map.ofEntries("+[...relatedReads].map(([name,p])=>"java.util.Map.entry("+j(name)+","+j(p.spring)+")").join(",")+");",
    "  public static final java.util.Set<String> SERVER_TIMESTAMP_FIELDS=java.util.Set.of("+ir.entities.flatMap(e=>e.fields.filter(f=>f.serverTimestamp===true||f.serverTimestamp==="update").map(f=>j(e.name+"."+f.name))).join(",")+");",
    "  public static final java.util.Set<String> PORTABLE_TIMESTAMP_FIELDS=java.util.Set.of("+ir.entities.flatMap(e=>portableTimestampFields(ir,e).map(f=>j(e.name+"."+f.name))).join(",")+");",
    "  public record ReadFilter(String parameter,int minLength,int maxLength) {}",
    "  public static final java.util.Map<String,List<ReadFilter>> RELATED_READ_FILTERS=java.util.Map.ofEntries("+[...relatedReads].filter(([,p])=>p.filters?.length).map(([name,p])=>"java.util.Map.entry("+j(name)+",List.of("+p.filters.map(f=>"new ReadFilter("+j(f.parameter)+","+f.minLength+","+f.maxLength+")").join(",")+"))").join(",")+");",
    "  public record ReadResponse(String envelope,List<String> fields,String count) {}",
    "  public static final java.util.Map<String,ReadResponse> READ_RESPONSES=java.util.Map.ofEntries("+ops.filter(op=>op.responseMapping).map(op=>{const m=op.responseMapping;return "java.util.Map.entry("+j(op.name)+",new ReadResponse("+j(m.envelope)+",List.of("+m.fields.map(j).join(",")+"),"+(m.count===undefined?"null":j(m.count))+"))";}).join(",")+");",
    "  // S27c: declared external error bodies (status and envelope property).",
    "  public record ErrorMessage(String key,String message,String code) {}",
    "  public record ErrorField(String name,String role,Object value) {}",
    "  public record ErrorBody(int status,String envelope,List<ErrorMessage> messages,String cause,List<ErrorField> fields) {}",
    "  public static final java.util.Map<String,List<ErrorBody>> ERROR_BODIES=java.util.Map.ofEntries("+ops.filter(op=>op.errorBodies).map(op=>"java.util.Map.entry("+j(op.name)+",List.of("+op.errorBodies.map(b=>"new ErrorBody("+b.status+","+j(b.envelope)+",List.of("+(b.messages??[]).map(m=>"new ErrorMessage("+j(m.key)+","+j(m.message)+","+(m.code===undefined?"null":j(m.code))+")").join(",")+"),"+(b.cause===undefined?"null":j(b.cause))+","+(b.fields===undefined?"null":"List.of("+b.fields.map(f=>"new ErrorField("+j(f.name)+","+(f.role===undefined?"null":j(f.role))+","+(f.value===undefined?"null":typeof f.value==="string"?j(f.value):String(f.value))+")").join(",")+")")+")").join(",")+"))").join(",")+");",
    "  public record Op(String name,String method,String path,String entity,String kind,String capability,String field,String input,int inputMin,int inputMax,int limitDefault,int limitMin,int limitMax,int offsetDefault,int offsetMax,String fromState,String toState,Reserve reserve,Reserve release,ExactDebit exactDebit,ExactReverse exactReverse,MoveUnits moveUnits,ReverseUnits reverseUnits,MoveBatch moveBatch,MoveBatch reverseBatch,CreateDetails createDetails,List<String> audit) {}",
    "  public static final List<String> READ_CAPABILITIES=List.of("+readCaps.map(j).join(",")+");",
    "  public static final List<String> WRITE_CAPABILITIES=List.of("+writeCaps.map(j).join(",")+");",
    "  public static final List<String> AUDIT_CAPABILITIES=List.of("+auditCaps.map(j).join(",")+");",
    "  public static final List<String> FIELD_READ_CAPABILITIES=List.of("+fieldReadCapabilities.map(j).join(",")+");",
    "  public static final List<String> ASSIGN_CAPABILITIES=List.of("+assignmentCaps.map(j).join(",")+");",
    "  public static final List<Entity> ENTITIES=List.of(",
    entities.map(e=>{
      const linkOf=f=>valueLinks.get(e.name)?.find(x=>x.field===f.name);
      const parts=e.fields.map(f=>"      new Field("+[
        j(f.name),isReferenceList(f)?j(referenceListReadSql(linkOf(f))):j(snake(f.name)),j(f.type),f.required,f.nullable,
        n(f.min),n(f.max),n(f.minLength),n(f.maxLength),f.pattern?j(f.pattern):"null",f.reference?j(f.reference.target):"null",f.initial!==undefined?j(f.initial):"null",Boolean(f.fixedInitial),Boolean(f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal),
        "List.of("+(f.choices??[]).map(c=>j(c.value)).join(",")+")",
        f.requiredWhen?j(f.requiredWhen.field):"null",f.requiredWhen?j(f.requiredWhen.equals):"null",
        f.forbidWhen?j(f.forbidWhen.field):"null",f.forbidWhen?j(f.forbidWhen.equals):"null",
        n(f.decimal?.precision),n(f.decimal?.scale),f.decimal?.min!==undefined?j(f.decimal.min):"null",f.decimal?.max!==undefined?j(f.decimal.max):"null",
        f.afterField!==undefined?j(f.afterField):"null",
        f.greaterThanField!==undefined?j(f.greaterThanField):"null",
        f.readCapability!==undefined?j(f.readCapability):"null",allowsEmptyText(e,f),Boolean(f.unique),
        storedValue(f)||isReferenceList(f)?j(JSON.stringify({...structuredValueSpec(f),...(isReferenceList(f)?{link:linkOf(f)}:{})})):"null"
      ].join(",")+")").join(",\n");
      const owned=ownerScopes.get(e.name);
      const rel=owned?.relation;
      const ownerRelation=rel?"new OwnerRelation("+[j(rel.field),j(rel.parentTable),j(rel.parentKey),j(rel.parentOwnerColumn),j(rel.parentReadCapability)].join(",")+")":"null";
      return "    new Entity("+[j(e.name),j(snake(e.name)),j(e.publicIdentity),j(snake(e.publicIdentity)),owned?j(owned.field):"null",owned?j(owned.column):"null",ownerRelation].join(",")+
        ",List.of(\n"+parts+"\n    ))";
    }).join(",\n"),
    "  );",
    "  public static final List<Op> OPS=List.of(",
  ];
  const mapped=orderRoutes(ops).filter(op=>op.behavior.kind!=="health").map(op=>{
    const b=op.behavior;
    let mn=0,mx=0,ld=0,lmin=0,lmax=0,od=0,om=0;
    if(b.kind==="atomicIncrement"){
      const range=inputBounds(openapi,op);mn=range.minimum;mx=range.maximum;
    }
    if(["completedOrderDurationPage","groupedStockPage","listPage","resourceFeed","queryPage","auditPage","inboxPage"].includes(b.kind)){
      const declared=pageBounds(op);
      if(declared)({limitDefault:ld,limitMin:lmin,limitMax:lmax,offsetDefault:od,offsetMax:om}=declared);
      else{
      const l=queryParameter(openapi,op,"limit");
      const o=queryParameter(openapi,op,"offset");
      ld=l.default;lmin=l.minimum;lmax=l.maximum;od=o.default;om=o.maximum;
      }
    }
    let reserve="null";
    if(b.reserve){
      const stock=entityMap.get(b.reserve.stockEntity);
      const stockWrite=byKind("create",stock.name)[0]?.capability;
      if(!stockWrite||stockWrite==="public")throw Error("Missing stock write capability");
      reserve="new Reserve("+[
        j(snake(stock.name)),j(snake(stock.publicIdentity)),j(snake(b.reserve.availableField)),
        j(b.reserve.referenceField),j(b.reserve.quantityField),j(stockWrite)
      ].join(",")+")";
    }
    let moveUnits="null";
    if(b.moveUnits){
      const plan=assertMoveUnits(ir,entityMap.get(op.entity),op);
      moveUnits="new MoveUnits("+[
        j(snake(plan.stock.name)),j(snake(plan.stock.publicIdentity)),
        j(snake(plan.available.name)),j(b.moveUnits.sourceField),
        j(b.moveUnits.targetField),j(b.moveUnits.quantityField),
        n(plan.available.max??2147483647),j(plan.parentWriteCapability)
      ].join(",")+")";
    }
    let reverseUnits="null";
    if(b.reverseUnits){
      const plan=assertReverseUnits(ir,entityMap.get(op.entity),op);
      reverseUnits="new ReverseUnits("+[
        j(snake(plan.stock.name)),j(snake(plan.stock.publicIdentity)),
        j(snake(plan.available.name)),j(snake(plan.source.name)),
        j(snake(plan.target.name)),j(snake(plan.amount.name)),
        n(plan.available.max??2147483647),j(plan.parentWriteCapability)
      ].join(",")+")";
    }
    let moveBatch="null";
    if(b.moveBatch){
      const plan=assertMoveBatch(ir,entityMap.get(op.entity),op);
      moveBatch="new MoveBatch("+[
        j(snake(plan.stock.name)),j(snake(plan.stock.publicIdentity)),
        j(snake(plan.available.name)),n(plan.available.max??2147483647),
        j(plan.parentWriteCapability),"List.of("+
          plan.legs.map(leg=>"new MoveLeg("+[
            j(leg.sourceField),j(leg.targetField),j(leg.quantityField)
          ].join(",")+")").join(",")+")"
      ].join(",")+")";
    }
    let reverseBatch="null";
    if(b.reverseBatch){
      const plan=assertReverseBatch(ir,entityMap.get(op.entity),op);
      reverseBatch="new MoveBatch("+[
        j(snake(plan.stock.name)),j(snake(plan.stock.publicIdentity)),
        j(snake(plan.available.name)),n(plan.available.max??2147483647),
        j(plan.parentWriteCapability),"List.of("+
          plan.legs.map(leg=>"new MoveLeg("+[
            j(snake(leg.sourceField)),j(snake(leg.targetField)),j(snake(leg.quantityField))
          ].join(",")+")").join(",")+")"
      ].join(",")+")";
    }
    let createDetails="null";
    if(b.createDetails&&!documentOperation(ir,op)){
      const plan=assertCreateDetails(ir,entityMap.get(op.entity),op);
      createDetails="new CreateDetails("+[
        j(plan.child.name),j(plan.relation.name),j(plan.rowsField),
        j(plan.childWriteCapability),n(plan.maxRows),b.createDetails.versioned===true?"true":"false",
        j(b.createDetails.closeField??""),j(b.createDetails.closeState??""),
        j(plan.chargeAmountField??""),j(plan.chargeTotalField??"")
      ].join(",")+")";
    }
    let release="null";
    if(b.release){
      const stock=entityMap.get(b.release.stockEntity);
      const stockWrite=byKind("create",stock.name)[0]?.capability;
      if(!stockWrite||stockWrite==="public")throw Error("Missing stock write capability");
      release="new Reserve("+[
        j(snake(stock.name)),j(snake(stock.publicIdentity)),j(snake(b.release.availableField)),
        j(b.release.referenceField),j(b.release.quantityField),j(stockWrite)
      ].join(",")+")";
    }
    const debit=exactDebits.get(op.name);
    const exactDebit=debit?"new ExactDebit("+[
      j(debit.balanceTable),j(debit.balanceKey),j(debit.balanceColumn),
      j(debit.referenceField),j(debit.amountField),j(debit.parentWriteCapability)
    ].join(",")+")":"null";
    const reversal=exactReversals.get(op.name);
    const exactReverse=reversal?"new ExactReverse("+[
      j(reversal.balanceTable),j(reversal.balanceKey),j(reversal.balanceColumn),
      j(reversal.referenceColumn),j(reversal.amountColumn),
      j(reversal.parentWriteCapability),j(reversal.maxBalance)
    ].join(",")+")":"null";
    return "    new Op("+[j(op.name),j(wireMethod(op)),j(op.path),j(op.entity),j(b.kind),
      j(op.capability),j(b.field??""),j(b.input??""),
      mn,mx,ld,lmin,lmax,od,om,j(b.from??""),j(b.to??""),reserve,release,exactDebit,exactReverse,moveUnits,reverseUnits,moveBatch,reverseBatch,createDetails,"List.of("+(b.audit??[]).map(j).join(",")+")"].join(",")+")";
  });
  classes.push(mapped.join(",\n"),"  );","}");
  write(base+"Manifest.java",classes.join("\n")+"\n");
  for(const filename of ["AccountTokens.java","ContractApplication.java","SecurityConfig.java","DomainRuntime.java","TenantSqlRouting.java","HumanSqlRouting.java","BffSession.java","BffKeyring.java","BffHttpSessionConfig.java","ProviderWebhookVerifier.java"]) copy(base+filename,filename);
  copy("pom.xml","pom.xml");
  copy("src/main/resources/application.properties","application.properties");
  copy("src/main/resources/db/migration/V2__protocolia_bff_http_session.sql","BffHttpSessionSchema.sql");
  // Views and selections carry their own response shape and renderer, so they
  // do not hide the entity's ordinary screens (S29); mapped reads still do.
  const ownResponseShape=new Set(["view","selectOne"]);
  const apiOnlyResources=entities.filter(entity=>managed?.entity===entity.name||contextualEntities.has(entity.name)||selfOnlyAccount(ir,entity)||ops.some(op=>!ownResponseShape.has(op.behavior.kind)&&((op.entity===entity.name&&op.responseMapping)||op.responseMapping?.through?.link===entity.name||op.responseMapping?.countRelation?.link===entity.name))).map(entity=>entity.name);
  const scopedEntry=op=>({...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...bodyEnvelopes(op),...(op.wire?.page?{wirePage:op.wire.page}:{}),requiredCapabilities:buildQueryPlan(ir,op).requiredRead});
  const resources=entities.filter(entity=>!apiOnlyResources.includes(entity.name)).map(entity=>{
    const ledger=ops.find(op=>op.entity===entity.name&&
      op.behavior.kind==="reconcileExact")?.behavior.reconcileExact;
    const chargeCreator=ops.find(x=>x.entity===entity.name&&
      x.behavior.createDetails?.chargeAmountField);
    const financialChild=ops.some(x=>x.behavior.createDetails?.chargeAmountField&&
      x.behavior.createDetails.childEntity===entity.name);
    const internal=new Set(ledger?.serverOnly===true?
      [ledger.openingField,ledger.availableField,
        ...(chargeCreator?[chargeCreator.behavior.createDetails.chargeTotalField]:[])]:[]);
    for(const name of derivedReferences.get(entity.name)?.fields??[])internal.add(name);
    for(const field of entity.fields)if(field.serverIdentity)internal.add(field.name);
    for(const name of serverAnswered(ir,openapi,entity))internal.add(name);
    // GEN-5: a state flipped by a transition starts at its default.
    for(const name of transitionStates(ir,entity))internal.add(name);
    return {
    entity:{...entity,fields:entity.fields.map(field=>({
      ...field,...(internal.has(field.name)?{serverDerived:true}:{})
    }))},view:entity.view??entity.name,
    transitions:ops.filter(op=>op.entity===entity.name&&op.behavior.kind==="transition").map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{})})),
    patchFieldsOptions:ops.filter(op=>op.entity===entity.name&&op.behavior.kind==="patchFields")
      .map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(guardedWrites.get(op.name)?.fields&&!op.behavior.field?{editFields:op.editFields}:{}),...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{})})),
    ...(atomic?.histories?.length?{atomicHistories:ops.filter(op=>op.entity===entity.name&&op.behavior.kind==="atomicHistory").map(op=>({name:op.name,path:op.path,capability:op.capability,behavior:op.behavior,columns:atomic.histories.find(p=>p.name===op.name).columns,requiredRead:atomic.requiredRead}))}:{}),
    ...(atomic?{atomicCommands:ops.filter(op=>op.entity===entity.name&&op.behavior.kind==="atomicCommand").map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{})}))}:{}),
    ...(uiScopedQueries(ir,entity,ops,scopedEntry).length?{scopedQueries:uiScopedQueries(ir,entity,ops,scopedEntry)}:{}),
    operations:Object.fromEntries(ops.filter(op=>op.entity===entity.name&&!scopedQuery(op)&&op.behavior.kind!=="health"&&op.behavior.kind!=="transition"&&
      !(op.password&&op.behavior.kind==="create")&&!(financialChild&&op.behavior.kind==="create")).map(op=>[
      op.behavior.kind,{...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(op.wire?.page?{wirePage:op.wire.page}:{}),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{}),
          ...(op.behavior.kind==="queryPage"?{requiredCapabilities:buildQueryPlan(ir,op).requiredRead}:{}),
          ...(rankedCommands.has(op.name)?{requiredCapabilities:rankedCommands.get(op.name).requiredCapabilities}:{}),
          ...(op.behavior.kind==="ownedCollectionReplace"?{requiredCapabilities:ownedCollections.get(op.name).authorities}:{}),
          ...(op.behavior.kind==="ownedCollectionDelete"?{requiredCapabilities:ownedCollections.get(op.name).authorities,maxRows:ownedCollections.get(op.name).maxRows}:{}),
          ...(op.behavior.kind==="atomicRelatedDecrement"?{requiredCapabilities:relatedDecrements.get(op.name).requiredRead}:{}),
          ...(durationReports.has(op.name)?{requiredRead:durationReports.get(op.name).requiredRead}:{})}
    ]))
  };
  });
  const uiTasks=uiTaskManifest(ir);
  const accountUI=managed?null:accountUiManifest(ir);
  write("src/main/resources/static/protocolia-ui.json",JSON.stringify({
    ...resources[0], resources,...(uiTasks.length?{tasks:uiTasks}:{}),...(accountUI?{account:accountUI}:{}),...(publication?{publication}:{}),...(apiOnlyResources.length?{apiOnlyResources,...(!resources.length?{apiOnly:true}:{})}:{})
  },null,2)+"\n");
  for(const file of [
    "package.json","index.html","vite.config.mjs",
    "src/main.jsx","src/App.jsx","src/RelatedNavigation.js","src/OAuthPkce.js","src/AuthSession.js","src/PagedReferencePicker.jsx","src/NotificationInbox.jsx","src/PricedDocumentPanel.jsx","src/FrozenReceiptPanel.jsx","src/GroupedStockPanel.jsx","src/CompletedOrderDurationPanel.jsx","src/GroupedPlacementPanel.jsx","src/ExactTablePreviewPanel.jsx","src/AtomicCommandPanel.jsx","src/AtomicHistoryPanel.jsx","src/TaskRunner.jsx","src/style.css"
  ]) copy("web/"+file,"web/"+(publication&&file==="src/main.jsx"?"src/PublicationMain.jsx":file));
  if(publication){
    write("web/src/publication-plan.json",JSON.stringify(publication,null,2)+"\n");
    for(const f of ["PublicationApp.jsx","Publication.css"])copy("web/src/"+f,"web/src/"+f);
    copy("src/main/resources/static/assets/default-avatar.svg","web/src/default-avatar.svg");
    write(base+"PublicationPages.java",["package dev.protocolia.modular;","import org.springframework.stereotype.Controller;","import org.springframework.web.bind.annotation.GetMapping;","@Controller public class PublicationPages {"," @GetMapping({"+publicationPagePaths(publication).map(j).join(",")+"}) public String page(){return \"forward:/index.html\";}","}"].join("\n")+"\n");
  }
  for(const file of ["Dockerfile","compose.yaml",".env.example",".dockerignore"])
    copy(file,file);
  // F3: the owner's compiled implementations travel beside the jar.
  if(computeOperations(ir).length){
    const docker=join(outDir,"Dockerfile"),text=readFileSync(docker,"utf8"),anchor="EXPOSE 8080\n";
    if(!text.includes(anchor))throw Error("Unexpected Dockerfile template");
    writeFileSync(docker,text.replace(anchor,"COPY target/protocolia-extensions /app/extensions\n"+anchor));
  }
  const sql=[];
  for(const e of entities){
    const table=snake(e.name),key=e.publicIdentity;
    const columns=e.fields.filter(f=>!isReferenceList(f)).map(f=>{
      const col=snake(f.name);
      if(storedValue(f))return "  "+col+" "+structuredColumnSql(f);
      const type=typedColumnSql(f)??(f.type==="string"?"VARCHAR("+(f.maxLength??255)+")":
        f.type==="int32"?"INTEGER":f.type==="decimal"?decimalSql(f,col).type:"TIMESTAMP WITH TIME ZONE");
      const checks=[];
      if(f.name===key)checks.push("PRIMARY KEY");
      if((f.required||f.default!==undefined)&&!f.nullable)checks.push("NOT NULL");
      if(f.unique&&f.name!==key)checks.push("UNIQUE");
      if(f.type==="string"&&f.minLength!==undefined)
        checks.push("CHECK (char_length("+col+") >= "+f.minLength+")");
      if(f.type==="string"&&f.required&&!f.nullable)
        checks.push("CHECK ("+(allowsEmptyText(e,f)?col+" = '' OR ":"")+"char_length(btrim("+col+")) > 0)");
      if(f.pattern!==undefined)checks.push(domainPatternSql(col,f));
      if(f.choices?.length)checks.push("CHECK ("+col+" IN ("+f.choices.map(c=>"'"+c.value+"'").join(",")+"))");
      if(f.min!==undefined)checks.push("CHECK ("+col+">="+f.min+")");
      if(f.max!==undefined)checks.push("CHECK ("+col+"<="+f.max+")");
      if(f.type==="decimal")checks.push(...decimalSql(f,col).checks);
      if(f.fixedInitial){
        if(typeof f.initial!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(f.initial)||
          f.type!=="string"||!f.required||f.nullable)
          throw Error("Invalid fixed server-only initial "+e.name+"."+f.name);
        checks.push("CHECK ("+col+" = '"+f.initial+"')");
      }else if(f.initial!==undefined){
        // S28: a job's state values are its declared choices (moved by the processor).
        const values=new Set([f.initial,...((e.deferred?.state===f.name||pendingJobs.some(([,p])=>p.entity===e.name&&p.stateField===f.name))?(f.choices??[]).map(c=>c.value):[]),...ops.filter(op=>
          op.entity===e.name&&op.behavior.kind==="transition"&&op.behavior.field===f.name)
          .flatMap(op=>[op.behavior.from,op.behavior.to])]);
        if(values.size<2||[...values].some(x=>typeof x!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(x)))
          throw Error("Unresolved finite state values "+e.name+"."+f.name);
        checks.push("CHECK ("+col+" IN ("+[...values].sort().map(x=>"'"+x+"'").join(",")+"))");
      }
      const generated=f.computedSum?" GENERATED ALWAYS AS ("+f.computedSum.map(snake).join(" + ")+") STORED":
        f.computedProduct?" GENERATED ALWAYS AS ("+f.computedProduct.map(snake).join(" * ")+") STORED":
        f.computedRoundedProduct?" GENERATED ALWAYS AS (round("+
          snake(f.computedRoundedProduct.left)+" * "+snake(f.computedRoundedProduct.right)+
          ", "+f.decimal.scale+")) STORED":
        f.computedDiscountedTotal?" GENERATED ALWAYS AS (round(("+
          snake(f.computedDiscountedTotal.price)+" * "+snake(f.computedDiscountedTotal.quantity)+
          " * (100 - "+snake(f.computedDiscountedTotal.discount)+")) / 100, "+
          f.decimal.scale+")) STORED":"";
      return "  "+col+" "+type+generated+serverTimestampDefault(f)+defaultSql(f)+" "+checks.join(" ");
    });
    const conditional=e.fields.filter(f=>f.requiredWhen).map(f=>{
      const col=snake(f.name),source=snake(f.requiredWhen.field);
      return "  CONSTRAINT ck_cond_"+table+"_"+col+" CHECK ("+
        source+" IS DISTINCT FROM '"+f.requiredWhen.equals+"' OR "+
        "("+col+" IS NOT NULL AND char_length(btrim("+col+")) > 0))";
    });
    const forbidden=e.fields.filter(f=>f.forbidWhen).map(f=>{
      const col=snake(f.name),source=snake(f.forbidWhen.field);
      return "  CONSTRAINT ck_forbid_"+table+"_"+col+" CHECK ("+
        source+" IS DISTINCT FROM '"+f.forbidWhen.equals+"' OR "+col+" IS NULL)";
    });
    const chronological=e.fields.filter(f=>f.afterField!==undefined).map(f=>{
      const col=snake(f.name),source=snake(f.afterField);
      return "  CONSTRAINT ck_order_"+table+"_"+col+" CHECK ("+
        col+" IS NULL OR "+col+" > "+source+")";
    });
    const compared=e.fields.filter(f=>f.greaterThanField!==undefined).map(f=>{
      const col=snake(f.name),source=snake(f.greaterThanField);
      return "  CONSTRAINT ck_gt_"+table+"_"+col+" CHECK ("+
        col+" IS NULL OR "+col+" > "+source+")";
    });
    const versioned=ops.some(op=>op.entity===e.name&&op.behavior.createDetails?.versioned);
    // Managed identity is independently bound and has no generic read or
    // transition route; do not invent a maker-checker authority for it.
    const checked=managed?.entity===e.name||contextualEntities.has(e.name)?false:auditedTransitionAuthority(ir,e,
      (byKind("get",e.name)[0]??byKind("currentAccount",e.name)[0])?.capability??e.account?.capabilities[0],(byKind("create",e.name)[0]??ops.find(o=>o.behavior?.createDetails?.childEntity===e.name&&documentOperation(ir,o)))?.capability??(priced?.doc.name===e.name?priced.capability:undefined))?.makerChecker;
    sql.push("CREATE TABLE "+table+" (\n"+[...columns,...(checked?[
      "  protocolia_submitted_by VARCHAR(128) CHECK (char_length(btrim(protocolia_submitted_by)) > 0)"
    ]:[]),...(versioned?["  document_version INTEGER NOT NULL DEFAULT 1 CHECK (document_version >= 1)"]:[]),...conditional,...forbidden,...chronological,...compared,...uniqueTogetherSql(e),...resourceAliasConstraints(ownerScopes.get(e.name)?.resourceAlias)].join(",\n")+"\n);");
    // Only the independently preflighted, transition-free priced document resources lack create routes.
    if(!atomic&&(!priced||![priced.doc.name,priced.line.name,priced.receipt?.entity.name].includes(e.name))&&(!placement||![placement.order.name,placement.line.name,placement.receipt?.entity.name].includes(e.name)))sql.push(...checkedMakerGuardDdl(ir,e));
    sql.push(...tenantStateSchemaDdl(ir,e));
  }
  sql.push(...clockUpdateSql(ir),...[...resourceTagPlans(ir).values()].flatMap(t=>t.ddl),...resourceMembershipPlans(ir).schema,...resourceChildrenPlans(ir).schema);
  // S28: job processors (one PostgreSQL function per deferred entity).
  for(const plan of allDeferred)sql.push(...plan.schema);
  if(accountEntity)sql.push("CREATE TABLE protocolia_account_credential (\n  account_id TEXT PRIMARY KEY REFERENCES "+snake(accountEntity.name)+
    "("+snake(accountEntity.publicIdentity)+") ON DELETE CASCADE,\n  password_hash TEXT NOT NULL CHECK (password_hash LIKE 'pbkdf2-sha256$%')\n);");
  if(accountEntity)sql.push(...accountLoginKeySql(ir),...accountRoleSql(ir));
  if(managed)sql.push(...managed.schema);
  if(administration)sql.push(...administration.schema);
  for(const p of contextualReads)sql.push(...p.schema);
  for(const [index,p] of contextualTransitions.entries())sql.push(...(index===0?p.schema:p.schema.slice(2)));
  for(const p of contextualCreates)sql.push(...p.schema);
  for(const p of contextualLists)sql.push(...p.schema);
  for(const p of contextualEdits)sql.push(...p.schema);
  for(const p of contextualReassigns)sql.push(...p.schema);
  for(const p of [...contextualProfiles,...contextualUpserts,...contextualCatalogs,...contextualRecords])sql.push(...p.schema);
  if(transactionLog)sql.push(...transactionLog.schema);
  sql.push(...accountRelationships.schema);
  sql.push(...intervals,...compoundReferences,...cardinalities,...collectionIndexes(ir),...versioningSql(ir),...resetSql(ir),...selectedReadIndexes(ir),...[...batchIncrements.values(),...relatedDecrements.values(),...ownedCollections.values()].map(p=>p.sql));
  for(const e of entities)sql.push(...uniqueWhenSql(e,ops));
  // GEN-6: link tables of reference lists, after every table they name.
  for(const plans of valueLinks.values())for(const plan of plans)sql.push(referenceListTableSql(ir,plan));
  for(const e of entities)for(const f of e.fields){
    if(!f.reference)continue;
    const parent=entityMap.get(f.reference.target);
    sql.push("ALTER TABLE "+snake(e.name)+" ADD CONSTRAINT fk_"+snake(e.name)+"_"+
      snake(f.name)+" FOREIGN KEY ("+snake(f.name)+") REFERENCES "+
      snake(parent.name)+" ("+snake(parent.publicIdentity)+") ON DELETE "+(cascades.has(e.name+"."+f.name)?"CASCADE":"RESTRICT")+";");
  }
  // F2: one access-level function per record kind under shared access.
  sql.push(...sharedAccessSchema(ir));
  sql.push(...derivations.schema);
  sql.push(...principalAccessSchema(ir));
  // F2: a directed link kept together with its declared inverse.
  sql.push(...inverseLinkSchema(ir));
  sql.push(...stampedFieldSchema(ir));
  if(placement||priced?.receipt||ops.some(op=>op.behavior.audit))sql.push(
    "CREATE TABLE protocolia_audit_event (id BIGSERIAL PRIMARY KEY, "+
    "actor VARCHAR(255) NOT NULL, entity_name VARCHAR(128) NOT NULL, "+
    "resource_id VARCHAR(255) NOT NULL, operation_name VARCHAR(128) NOT NULL, "+
    "field_name VARCHAR(128) NOT NULL, before_value TEXT, after_value TEXT, "+
    "occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);",
    "CREATE INDEX idx_protocolia_audit_resource ON protocolia_audit_event (entity_name,resource_id,id);");
  const queryIndexDdl=new Set(queryPlans.flatMap(x=>x.plan.ddl));
  sql.push(...queryIndexDdl);
  sql.push(...overdueSchemaSql(overdueRules),...recipientInboxSql(inboxes),
    ...exactAdjustmentJournalSql(exactReconciliations),
    ...exactAdjustmentWriteSql(ir,exactReconciliations),
    ...providerEnvelopeInboxSql(exactReconciliations));
  if(overdueRules.length)write("protocolia-overdue-rules.json",JSON.stringify(
    overdueRules.map(({ddl,...policy})=>policy),null,2)+"\n");
  if(priced)sql.push(priced.sql);
  if(receiptPlan)sql.push(receiptPlan.sql);
  if(placement)sql.push(placement.sql);
  if(atomic)sql.push(...atomic.ddl);
  for(const p of rankedCommands.values())sql.push(p.ddl);
  const signature=createHash("sha256").update(JSON.stringify(entities)).digest("hex");
  write("src/main/resources/db/migration/V1__contract_baseline.sql",
    "-- ProtocolIA schema SHA256 "+signature+" (generated from canonical IR)\n"+
    sql.join("\n")+"\n");
  const roleRls=tenantRlsRoleCandidateSql(ir);
  // Operator-only research artifact; never part of Flyway migrations.
  if(roleRls)write("protocolia-tenant-rls-role-candidate.sql",roleRls);
  const identitySql=subjectRoleGuardCandidateSql(ir);
  // Never add the experimental role-to-human identity script to Flyway.
  if(identitySql)write("protocolia-subject-role-guard-candidate.sql",identitySql);
  if([...exactReconciliations.values()].some(x=>x.unverifiedProofField)) {
    write("protocolia-provider-journal-truncate-upgrade.sql",providerJournalTruncateUpgradeSql());
    write("protocolia-provider-journal-runtime-isolation.sql",providerJournalRuntimeIsolationSql());
    write("protocolia-reconciliation-internal-export.sql",providerInternalStatementExportSql(exactReconciliations));
  }
  const manifest={
    adapter:"modular-spring-a0",irVersion:ir.irVersion,sourceSha256:createHash("sha256").update(JSON.stringify(ir)).digest("hex"),
    supportedKinds:[...supported].sort(),outcomes:"Generated; not proof of compilation or HTTP conformance",
    files:outputs.sort()
  };
  write("protocolia-generation.json",JSON.stringify(manifest,null,2)+"\n");
  return manifest;
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [irFile,openapiFile,output]=process.argv.slice(2);
  if(!irFile||!openapiFile||!output)throw Error("Usage: node generate.mjs ir.json openapi.json output-dir");
  const manifest=generate(JSON.parse(readFileSync(irFile,"utf8")),JSON.parse(readFileSync(openapiFile,"utf8")),resolve(output));
  console.log("MODULAR_A0_PROJECT_GENERATED "+JSON.stringify({files:manifest.files.length,sourceSha256:manifest.sourceSha256}));
}
// The reset request names the account by its login; the runtime checks it with the login field's own bounds.
function resetLoginField(ir,managed){
  const f=ir.entities.find(e=>e.name===managed.entity)?.fields.find(x=>x.name===managed.login);
  if(f?.type!=="string"||!Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength))throw Error("Managed password reset requires a bounded login field");
  return f;
}
