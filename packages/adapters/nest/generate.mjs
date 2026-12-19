import {serverAnswered} from "../ui-create.mjs";
import {accountUiManifest,uiTaskManifest} from "../account-ui.mjs";
import {publicationUiManifest,publicationPagePaths} from "../publication-ui.mjs";
import {selfOnlyAccount,accountSignUpShape,assertAccountResponse} from "../account-profile.mjs";
import {accountLoginWire,accountLoginKeySql} from "../account-login-wire.mjs";
import {keyAvailabilityPlans} from "../key-availability.mjs";
import {assertComputeOperation,computeOperations,implementationPath} from "../extension.mjs";
import {accountRolePlan,accountAdminPlans,accountRoleSql,accountAdminSql} from "../account-roles.mjs";
import {assertTypedStorage,supportedPublicIdentity,typedColumnSql,defaultSql,integerPathParameters} from "../typed-storage.mjs";
import {assertStructuredValues,isStructured,isReferenceList,storedValue,structuredColumnSql,structuredValueSpec,referenceListReadSql,referenceListTableSql,principalAccessSchema} from "../structured-values.mjs";
import {assertTransportWire,transportMethod,transportStatus,pageBounds,bodyEnvelopes,pathIdentity,wireBinding,uiMethod,wireMethod} from "../transport-wire.mjs";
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
import {createHash} from "node:crypto";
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
import {assertMoveUnits,assertReverseUnits} from "../stock-transfer.mjs";
import {assertMoveBatch,assertReverseBatch} from "../multi-leg-transfer.mjs";
import {assertCreateDetails} from "../create-details.mjs";
import {assertExactAdjustment,assertExactAdjustmentLookup,exactAdjustmentWriteSql} from "../exact-adjustment.mjs";
import {assertPatchTogether} from "../compound-patch.mjs";
import {uniqueWhenSql} from "../conditional-uniqueness.mjs";
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,existsSync,readdirSync} from "node:fs";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root=dirname(fileURLToPath(import.meta.url));
const uiRoot=resolve(root,"../modular/templates/web");
const safe=x=>{if(typeof x!=="string"||!/^[A-Za-z][A-Za-z0-9_]*$/.test(x))throw Error("Unsafe identifier "+x);return x;};
const snake=x=>safe(x).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const deref=(s,p)=>p?.$ref?p.$ref.split("/").slice(1).reduce((o,k)=>o?.[k],s):p;
function numberSchema(spec,op,query){
  const endpoint=spec.paths?.[op.path]?.[wireMethod(op).toLowerCase()];
  let field;
  if(query){
    const param=endpoint?.parameters?.map(p=>deref(spec,p)).find(p=>p.name===query&&p.in==="query");
    field=deref(spec,param?.schema);
  }else{
    const body=deref(spec,endpoint?.requestBody);
    const model=deref(spec,body?.content?.["application/json"]?.schema);
    field=deref(spec,model?.properties?.[op.behavior.input]);
  }
  if(!field||!Number.isInteger(field.minimum)||!Number.isInteger(field.maximum)||
     (query&&!Number.isInteger(field.default)))throw Error("Unresolved bounds "+op.name+" "+query);
  return field;
}
export function generate(ir,spec,out){
  SPEC=spec;
  for(const op of ir.operations)accountLoginWire(ir,op,spec);
  const managed=managedIdentitySql(ir,spec);
  const administration=managed?.adminOperations?managedAdministrationSql(ir,spec):null;
  const contextualPolicy=managedContextualPolicySql(ir,spec),contextualPlans=contextualPolicy.plans;
  const contextual=contextualPolicy.read,contextualReads=contextualPolicy.reads,contextualEntities=new Set(contextualPolicy.resources),contextualTransitions=contextualPlans.transition,contextualCreates=contextualPlans.create,
    contextualLists=contextualPlans.list,contextualEdits=contextualPlans.edit,contextualProfiles=contextualPlans.profile,contextualUpserts=contextualPlans.upsert,contextualReassigns=contextualPlans.reassign,
    contextualCatalogs=["catalog_create","catalog_view","catalog_list","catalog_edit","catalog_delete"].flatMap(f=>contextualPlans[f]),catalogWrites=contextualCatalogs.filter(p=>p.family!=="catalog_view"&&p.family!=="catalog_list"),
    contextualRecords=["record_create","record_view","record_list","record_edit","record_delete"].flatMap(f=>contextualPlans[f]),recordWrites=contextualRecords.filter(p=>p.family!=="record_view"&&p.family!=="record_list");
  const transactionLog=managed?managedTransactionLogSql(ir):null;
  if(managed?.passwordReset&&!transactionLog?.notifications)throw Error("Managed password reset requires the transaction log notification outbox");
  if(managed&&(ir.entities.length!==1+contextualEntities.size||ir.operations.length!==(managed.provisionOperation?4:2)+(managed.passwordChangeOperation?1:0)+(managed.passwordResetRequestOperation?2:0)+(administration?4:0)+contextualReads.length+contextualTransitions.length+contextualCreates.length+contextualLists.length+contextualEdits.length+contextualReassigns.length+contextualProfiles.length+contextualUpserts.length+contextualCatalogs.length+contextualRecords.length+(transactionLog?1:0)||!ir.operations.some(o=>o.behavior.kind==="health"&&o.path==="/health"&&o.method==="GET"&&o.capability==="public")))throw Error("Managed identity runtime currently supports only isolated identity operations and health");
  const accountRelationships=accountRelationshipPlans(ir,spec);
  const publication=publicationUiManifest(ir,spec);
  if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||
    ir.entities.length<1||ir.entities.length>(sharedCoverage(ir)?SHARED_RESOURCE_MAXIMUM:11)||!Array.isArray(ir.operations))
    throw Error("Unsupported canonical contract IR for NestJS");
  const relatedReads=assertPublicReadProfile(ir,spec);
  const selectedReads=new Map([...selectedReadPlans(ir),...protectedWindowRuntimePlans(ir,spec)]);
  assertVersionedWire(ir,spec);
  const intervals=intervalExclusionSql(ir);
  const cardinalities=cardinalitySql(ir);
  const batchIncrements=batchIncrementPlans(ir,spec);
  const relatedDecrements=relatedDecrementPlans(ir,spec);
  const ownedCollections=ownedCollectionPlans(ir,spec);
  for(const op of ir.operations)createIntegerBounds(spec,op,ir.entities.find(e=>e.name===op.entity));
  const compoundReferences=compoundReferenceSql(ir);
  const derivedReferences=derivedReferencePlans(ir,spec);
  const atomic=atomicCommandComposition(ir,spec);
  const rankedCommands=new Map(ir.operations.filter(o=>["rankedTransaction","rankedCollectionTransaction"].includes(o.behavior.kind)).map(o=>[o.name,o.behavior.kind==="rankedTransaction"?rankedCommandSql(ir,o.name,spec):rankedAuthoredCollectionSql(ir,o.name,spec)]));
  const pendingJobs=ir.operations.filter(o=>o.behavior.kind==="partitionedPendingJob").map(o=>[o.name,partitionedPendingJobSql(ir,o.name,spec)]);
  for(const [name,p] of pendingJobs)rankedCommands.set(name,{...p,functionName:p.enqueueFunctionName,coveredEntities:[p.entity],ddl:p.enqueueSql});
  const allDeferred=[...deferredPlans(ir),...pendingJobs.map(([,p])=>({...p,schema:p.schema.filter(x=>x!==p.enqueueSql)}))];
  if(new Set([...rankedCommands.values()].map(p=>p.functionName)).size!==rankedCommands.size||new Set(allDeferred.map(p=>p.functionName)).size!==allDeferred.length)throw Error("Duplicate ranked or worker function");
  const exactTables=compileExactTableOperations(ir,spec);
  if(exactTables.size&&(ir.entities.some(e=>e.fields.some(f=>f.ownerManaged||f.readCapability))||ir.operations.some(o=>o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")||o.behavior.pricedDocument||o.behavior.groupedPlacement||o.behavior.frozenReceipt)))throw Error("Exact table preview: unsupported composition");
  const priced=runtimePricedDocument(ir,spec);
  const normalized=priced?.config.profile==="local-int32-normalized-v2";
  const coveredShared=sharedCoverage(ir);
  if(ir.entities.length>9&&!normalized&&!(ir.entities.length===10&&pendingJobs.length===1)&&!coveredShared)throw Error("Eleven resources require checked normalized composition");
  const saleNames=normalized?new Set([priced.doc.name,priced.line.name]):new Set();
  const procurement={...ir,entities:ir.entities.filter(e=>!saleNames.has(e.name)),operations:ir.operations.filter(o=>!saleNames.has(o.entity))};
  const durationReports=compileCompletedOrderDuration(procurement,spec);
  const placement=runtimeGroupedPlacement({...procurement,operations:procurement.operations.filter(o=>!durationReports.has(o.name))},spec);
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
  if(existsSync(out)&&readdirSync(out).length)throw Error("Output not empty; refusing overwrite");
  const entities=new Map(),tables=new Set(),reads=[],writes=[],audits=[],assignments=[],compiled=[];
  for(const e of ir.entities){
    safe(e.name);safe(e.publicIdentity);
    if(entities.has(e.name)||tables.has(snake(e.name)))throw Error("Duplicate entity/table");
    uniqueTogetherSql(e); // Reject unsupported business rule before generation.
    uniqueWhenSql(e,ir.operations); // Check partial-key lifecycle before generation.
    entities.set(e.name,e);tables.add(snake(e.name));
    if(!supportedPublicIdentity(e))
      throw Error("Public identity must be a required unique string or a server-assigned int32");
    const columns=new Set();
    for(const f of e.fields){
      safe(f.name);
      if(columns.has(snake(f.name)))throw Error("Duplicate SQL column");
      columns.add(snake(f.name));
      if(!["string","int32","utcDateTime","decimal","boolean"].includes(f.type)&&!isStructured(f))throw Error("Unsupported field type");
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
      if(f.computedSum!==undefined && (f.type!=="int32"||f.name===e.publicIdentity||!f.required||f.nullable||
        !Array.isArray(f.computedSum)||f.computedSum.length<2||f.computedSum.length>8||
        new Set(f.computedSum).size!==f.computedSum.length||
        f.computedSum.some(n=>{const s=e.fields.find(x=>x.name===n);return !s||s===f||s.type!=="int32"||
          !s.required||s.nullable||s.computedSum||s.min===undefined||s.min<0||!Number.isInteger(s.max);})||
        e.fields.filter(x=>f.computedSum.includes(x.name)).reduce((n,x)=>n+x.max,0)>2147483647))
        throw Error("Invalid computedSum "+e.name+"."+f.name);
      if(f.initial!==undefined && (f.type!=="string"||!f.required||f.nullable||f.unique||
        f.reference||typeof f.initial!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(f.initial)||
        f.initial.length<(f.minLength??1)||f.initial.length>(f.maxLength??255)))
        throw Error("Invalid finite-state initial value "+e.name+"."+f.name);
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
      if(f.type==="string"&&(!Number.isInteger(f.maxLength??255)||(f.maxLength??255)<1))
        throw Error("Invalid string maximum length");
    }
  }
  // F2: a reference deletes with its record only under shared access.
  const cascades=cascadeReferences(ir),trees=hierarchyReferences(ir),optional=optionalReferences(ir);
  for(const e of ir.entities)for(const f of e.fields)if(f.reference){
    const tree=trees.has(e.name+"."+f.name);
    const target=entities.get(f.reference.target);
    const targetField=target?.fields.find(x=>x.name===target.publicIdentity);
    const typed=targetField?.serverIdentity&&f.type==="int32"&&f.min===undefined&&f.max===undefined;
    if(!target||target===e&&!tree||!targetField||(!typed&&(targetField.type!=="string"||f.type!=="string"))||
      !(f.reference.onDelete==="restrict"||f.reference.onDelete==="cascade"&&cascades.has(e.name+"."+f.name))||!tree&&!optional.has(e.name+"."+f.name)&&(!f.required||f.nullable)||
      (!typed&&(f.maxLength??255)<(targetField.maxLength??255)))
      throw Error("Unsupported FK: "+e.name+"."+f.name);
  }
  const inboxes=compileRecipientInboxes(ir);
  const groupedStock=compileGroupedStock(ir,spec);
  const relatedSums=compileRelatedSums(ir);
  const detailSums=compileDetailSums(ir);
  const exactDebits=compileExactDebits(ir);
  const exactReversals=compileExactReversals(ir);
  const exactReconciliations=compileExactReconciliations(ir);
  const ownerScopes=compileOwnerScopes(ir);
  const keyAvailability=keyAvailabilityPlans(ir);
  // GEN-1: account roles and administration (validated plans, numbered SQL).
  assertTypedStorage(ir);
  const valueLinks=assertStructuredValues(ir);
  assertTransportWire(ir);
  // GEN-5: guarded writes (owner, override, parent owner; generic edits and boolean transitions).
  const guardedWrites=assertGuardedWrites(ir);
  // F4: the lines of a document are created by the document alone.
  const documentLine=e=>ir.operations.some(o=>o.behavior?.createDetails?.childEntity===e.name&&documentOperation(ir,o));
  // F4: operations that need more than the default shared level.
  const levels=ir.entities.some(e=>e.accessGrant)?accessLevels(ir):new Map();
  // F4: documents with lines, derivations and recomputations, run by PostgreSQL functions.
  const derivations=ir.entities.some(e=>e.accessGrant)?derivationPlans(ir,{sharedPlan:n=>sharedAccessPlan(ir,n),levelFunction,levels,spec}):{plans:new Map(),schema:[]};
  const batches=batchPlans(ir);
  const accountRoles=accountRolePlan(ir),accountAdmin=accountAdminPlans(ir);
  const numbered=sql=>{const order=[];const text=sql.replace(/:([a-z]+)\b/g,(_,n)=>{if(!order.includes(n))order.push(n);return "$"+(order.indexOf(n)+1);});return {text,params:order};};
  const adminManifest=name=>{const plan=accountAdmin.get(name);const sql=accountAdminSql(ir,plan,{actor:":actor",key:":key",target:":target",value:":value"});
    return {...plan,sql:Object.fromEntries(Object.entries(sql).map(([k,v])=>[k,numbered(v)]))};};
  const fieldReadCapabilities=[...new Set(ir.entities.flatMap(e=>e.fields.map(f=>f.readCapability).filter(Boolean)))];
  for(const op of ir.operations)assertInboxOpenApi(spec,op);
  const methods={accountRole:"PUT",accountDelete:"DELETE",keyAvailable:"GET",importRecords:"POST",exportRecords:"GET",relate:"POST",unrelate:"DELETE",login:"POST",managedProvision:"POST",managedLogout:"POST",managedPasswordChange:"POST",managedPasswordResetRequest:"POST",managedPasswordResetComplete:"POST",managedContextRead:"POST",managedContextTransition:"POST",managedContextCreate:"POST",managedContextList:"POST",managedTransactionLog:"POST",managedContextEdit:"POST",managedContextReassign:"POST",managedContextProfile:"POST",managedContextUpsert:"POST",managedCatalogCreate:"POST",managedCatalogView:"POST",managedCatalogList:"POST",managedCatalogEdit:"POST",managedCatalogDelete:"POST",managedRecordCreate:"POST",managedRecordView:"POST",managedRecordList:"POST",managedRecordEdit:"POST",managedRecordDelete:"POST",managedAdminView:"POST",managedAdminList:"POST",managedAdminUpdate:"POST",managedAdminDelete:"POST",currentAccount:"GET",updateAccount:"PUT",accountProfile:"GET",accountRelate:"POST",accountUnrelate:"DELETE",resourceRelate:"POST",resourceUnrelate:"DELETE",resourceChildCreate:"POST",resourceChildList:"GET",resourceChildDelete:"DELETE",resourceTagList:"GET",resourceFeed:"GET",reset:"POST",view:"GET",selectOne:"GET",windowedDistinctAggregate:"POST",rankedTransaction:"POST",rankedCollectionTransaction:"POST",partitionedPendingJob:"POST",atomicHistory:"GET",atomicCommand:"POST",exactTablePreview:"POST",completedOrderDurationPage:"GET",placeGroupedDocument:"POST",groupedStockPage:"GET",receiveFrozenOrder:"POST",commitPricedDocument:"POST",lookupExactAdjustment:"GET",adjustExact:"POST",create:"POST",get:"GET",listPage:"GET",queryPage:"GET",auditPage:"GET",inboxPage:"GET",ackNotification:"POST",patchFields:"PATCH",patchTogether:"PATCH",
    atomicIncrement:"PATCH",atomicBatchIncrement:"POST",batch:"POST",compute:"POST",recompute:"POST",atomicRelatedDecrement:"POST",ownedCollectionDelete:"POST",ownedCollectionReplace:"PUT",transition:"POST",reassignReference:"PATCH",sumRelated:"GET",sumDetails:"GET",reconcileExact:"GET",replaceDetails:"PUT",delete:"DELETE",health:"GET"};
  const ok={accountRole:204,accountDelete:204,keyAvailable:200,importRecords:200,exportRecords:200,relate:200,unrelate:200,login:200,managedProvision:204,managedLogout:204,managedPasswordChange:204,managedPasswordResetRequest:204,managedPasswordResetComplete:204,managedContextRead:200,managedContextTransition:204,managedContextCreate:201,managedContextList:200,managedTransactionLog:200,managedContextEdit:200,managedContextReassign:204,managedContextProfile:200,managedContextUpsert:200,managedCatalogCreate:201,managedCatalogView:200,managedCatalogList:200,managedCatalogEdit:200,managedCatalogDelete:204,managedRecordCreate:201,managedRecordView:200,managedRecordList:200,managedRecordEdit:200,managedRecordDelete:204,managedAdminView:200,managedAdminList:200,managedAdminUpdate:204,managedAdminDelete:204,currentAccount:200,updateAccount:200,accountProfile:200,accountRelate:200,accountUnrelate:200,resourceRelate:200,resourceUnrelate:200,resourceChildCreate:201,resourceChildList:200,resourceChildDelete:204,resourceTagList:200,resourceFeed:200,reset:200,view:200,selectOne:200,windowedDistinctAggregate:200,rankedTransaction:200,rankedCollectionTransaction:200,partitionedPendingJob:202,atomicHistory:200,atomicCommand:200,exactTablePreview:200,completedOrderDurationPage:200,placeGroupedDocument:201,groupedStockPage:200,receiveFrozenOrder:201,commitPricedDocument:201,lookupExactAdjustment:200,adjustExact:201,create:201,get:200,listPage:200,queryPage:200,auditPage:200,inboxPage:200,ackNotification:200,patchFields:200,patchTogether:200,
    atomicIncrement:200,atomicBatchIncrement:200,batch:200,compute:200,recompute:200,atomicRelatedDecrement:200,ownedCollectionDelete:204,ownedCollectionReplace:200,transition:200,reassignReference:200,sumRelated:200,sumDetails:200,reconcileExact:200,replaceDetails:200,delete:204,health:200};
  const routeKeys=new Set(),of=(kind,entity)=>ir.operations.filter(o=>
    o.behavior?.kind===kind&&(!entity||o.entity===entity));
  if(of("health").length!==1)throw Error("One health operation required");
  for(const e of ir.entities){
    const rankedOwner=[...rankedCommands.values()].find(p=>p.serverOwnedEntity===e.name||p.serverOwnedEntities?.includes(e.name));
    const serverOwned=!!rankedOwner||!!atomic||priced&&(priced.doc.name===e.name||priced.line.name===e.name||priced.receipt?.entity.name===e.name)||placement&&(placement.order.name===e.name||placement.line.name===e.name||placement.receipt?.entity.name===e.name);
    if(contextualEntities.has(e.name)){
      const mine=p=>p.entity===e.name;
      for(const p of [...contextualReads,...contextualProfiles,...contextualCatalogs.filter(p=>!catalogWrites.includes(p)),...contextualRecords.filter(p=>!recordWrites.includes(p))].filter(mine))if(!reads.includes(p.gate))reads.push(p.gate);
      for(const p of [...contextualTransitions,...contextualCreates,...contextualEdits,...contextualReassigns,...contextualUpserts,...catalogWrites,...recordWrites].filter(mine))if(!writes.includes(p.gate))writes.push(p.gate);
      for(const p of [...contextualReads,...contextualTransitions,...contextualCreates,...contextualLists,...contextualEdits,...contextualReassigns,...contextualProfiles,...contextualUpserts,...contextualCatalogs,...contextualRecords].filter(mine)){
        const op=ir.operations.find(o=>o.name===p.operation);
        if(op.wire?.method||op.wire?.success)throw Error("Unsupported declared binding "+op.name);
        compiled.push({name:op.name,entity:op.entity,method:op.method,path:op.path,kind:op.behavior.kind,capability:op.capability,...(op.errorBodies?{errorBodies:op.errorBodies}:{})});
      }
      continue;
    }
    const managedEntity=managed?.entity===e.name;
    const selfOnly=managedEntity||selfOnlyAccount(ir,e);
    if(!managedEntity)for(const op of ir.operations.filter(o=>o.entity===e.name))assertAccountResponse(ir,op,spec);
    for(const kind of ["create","get","listPage"])
      // A relation junction (S25) is written by relate/unrelate, with or without a create.
      if(kind==="create"&&of("relate",e.name).length?of(kind,e.name).length>1:of(kind,e.name).length!==(managedEntity||kind==="create"&&serverOwned||selfOnly&&kind!=="create"||kind==="create"&&documentLine(e)?0:1))throw Error("Invalid "+kind+" on "+e.name);
    for(const kind of ["patchTogether","atomicIncrement","atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace","auditPage","queryPage","reassignReference","replaceDetails","delete"])
      // GEN-4: an entity may add collection reads scoped by a parent or a link on the path.
      if(of(kind,e.name).filter(o=>!scopedQuery(o)).length>1)throw Error("Duplicate "+kind+" on "+e.name);
    const edits=of("patchFields",e.name).filter(o=>!guardedWrites.has(o.name));
    const associated=ir.operations.some(op=>op.behavior.createDetails?.childEntity===e.name);
    if(edits.length>1&&(edits.length>3||
      new Set(edits.map(op=>op.behavior.field)).size!==edits.length||
      edits.some(op=>op.behavior.audit?.length!==1)))
      throw Error("Only distinct audited fields support multiple PATCH operations");
    const read=managedEntity?"public":(of("get",e.name)[0]??of("currentAccount",e.name)[0])?.capability??e.account?.capabilities[0],write=managedEntity?managed.administration:of("relate",e.name)[0]&&!of("create",e.name).length?of("relate",e.name)[0].capability:atomic?atomic.commands[0].capability:rankedOwner?rankedOwner.commandCapability:serverOwned?(priced?.doc.name===e.name?priced.capability:priced?.receipt?.entity.name===e.name?priced.receipt.op.capability:placement?.order.name===e.name?placement.op.capability:placement?.receipt?.entity.name===e.name?placement.receipt.op.capability:undefined):(of("create",e.name)[0]??ir.operations.find(o=>o.behavior?.createDetails?.childEntity===e.name&&documentOperation(ir,o))).capability;
    // S26: an account is created by public sign-up; no grant writes it.
    const signUp=!!e.account&&write==="public"&&of("create",e.name).some(op=>op.password);
    if(!read||(!write&&!(priced&&priced.line.name===e.name)&&!(placement&&placement.line.name===e.name))||read===write||(write==="public"&&!signUp))
      throw Error("Invalid read/write capabilities");
    if(read!=="public"&&!reads.includes(read))reads.push(read);
    if(write&&!signUp&&!writes.includes(write))writes.push(write);
    if(atomic)for(const command of atomic.commands)if(!writes.includes(command.capability))writes.push(command.capability);
    for(const op of ir.operations.filter(o=>o.entity===e.name&&rankedCommands.has(o.name)))if(!writes.includes(op.capability))writes.push(op.capability);
    const transitionAuthority=auditedTransitionAuthority(ir,e,read,write);
    auditedTenantStatePolicy(ir,e); // Reject mixed/unreviewed tenant operator grants.
    if(transitionAuthority){
      for(const cap of [transitionAuthority.submit,transitionAuthority.decide])
        if(!writes.includes(cap))writes.push(cap);
    }
    const auditRead=of("auditPage",e.name)[0];
    if(auditRead){
      if(auditRead.capability==="public"||auditRead.capability===read||auditRead.capability===write||
         !ir.operations.some(x=>x.entity===e.name&&x.behavior.audit?.length))
        throw Error("Audit reader requires own capability and source events");
      if(!audits.includes(auditRead.capability))audits.push(auditRead.capability);
    }
    for(const op of of("reassignReference",e.name)){
      if(op.capability==="public"||op.capability===read||op.capability===write||op.capability===auditRead?.capability)
        throw Error("Reference reassignment needs independent capability");
      if(!assignments.includes(op.capability))assignments.push(op.capability);
    }
    for(const op of ir.operations.filter(o=>o.entity===e.name)){
      const b=op.behavior,kind=b?.kind;
      // A selection may read its criteria from the body of a read-only POST.
      const method=transportMethod(op,guardedWrites.get(op.name)?.replace?"PUT":kind==="patchFields"&&relatedReads.get(op.name)?.mutation&&op.editFields&&op.method==="PUT"?"PUT":kind==="selectOne"&&(b.alternatives??[b.select]).every(x=>x?.source==="body")?"POST":methods[kind]);
      if(!methods[kind]||op.method!==method||!op.statuses?.includes(kind==="resourceChildCreate"?relatedReads.get(op.name)?.authoredChildren?.createStatus:accountAdmin.has(op.name)?accountAdmin.get(op.name).status:batches.get(op.name)?.mode==="delete"?204:transportStatus(op,ok[kind])))
        throw Error("Verb/status mismatch "+op.name);
      if(kind==="patchTogether")assertPatchTogether(e,op);
      if(kind==="patchFields"&&e.uniqueTogether?.includes(b.field)){
        const f=e.fields.find(x=>x.name===b.field);
        if(!f||f.type!=="string"||!f.required||f.nullable||f.reference||
           f.ownerManaged||f.initial!==undefined||b.input!==f.name||
           ![400,404,409].every(status=>op.statuses.includes(status)))
          throw Error("Unsafe compound-key PATCH "+op.name);
      }
      // S26: sign-in is public; the signed-in account reads itself with an account grant.
      // S25: relating and unrelating use the junction's write grant.
      // S27: importing creates rows (the write grant); exporting reads them.
      const cap=managedEntity&&(kind==="managedProvision"||Object.hasOwn(managed.adminOperations??{},kind))?managed.administration:managedEntity&&(kind==="managedLogout"||kind==="managedPasswordChange"||kind==="managedTransactionLog")?op.capability:relatedReads.get(op.name)?.feed?relatedReads.get(op.name).feed.capability:relatedReads.get(op.name)?.authoredChildren?(kind==="resourceChildList"?"public":relatedReads.get(op.name).authoredChildren.capability):relatedReads.get(op.name)?.membership?relatedReads.get(op.name).membership.capability:kind==="importRecords"?write:kind==="exportRecords"?read:kind==="relate"||kind==="unrelate"?write:kind==="health"||kind==="login"||kind==="managedPasswordResetRequest"||kind==="managedPasswordResetComplete"?"public":kind==="accountProfile"?"public":["currentAccount","updateAccount","accountRelate","accountUnrelate"].includes(kind)?(e.account?.capabilities.includes(op.capability)?op.capability:undefined):kind==="atomicRelatedDecrement"?relatedDecrements.get(op.name).requiredWrite:kind==="atomicCommand"?atomic.commands.find(c=>c.name===op.name)?.capability:rankedCommands.has(op.name)?op.capability:
        ["reset","atomicCommand","placeGroupedDocument","receiveFrozenOrder","commitPricedDocument","create","patchFields","patchTogether","atomicIncrement","atomicBatchIncrement","ownedCollectionDelete","ownedCollectionReplace","transition","replaceDetails","delete","batch","recompute"].includes(kind)?write:read;
      if(relatedReads.get(op.name)?.feed&&!reads.includes(op.capability))reads.push(op.capability);
      if((relatedReads.get(op.name)?.membership||relatedReads.get(op.name)?.authoredChildren&&kind!=="resourceChildList")&&!writes.includes(op.capability))writes.push(op.capability);
      const guarded=guardedWrites.get(op.name);
      const ownerPatch=kind==="patchFields"&&!guarded&&e.fields.some(field=>field.ownerManaged);
      const reviewedAdjustment=["adjustExact","lookupExactAdjustment"].includes(kind);
      if(reviewedAdjustment){
        if(kind==="adjustExact")assertExactAdjustment(ir,spec,op,exactReconciliations);
        else assertExactAdjustmentLookup(ir,spec,op,exactReconciliations);
        if(!writes.includes(op.capability))writes.push(op.capability);
      }
      if(kind==="completedOrderDurationPage"){
        if(!durationReports.has(op.name))throw Error("Missing checked duration plan");
        if(!reads.includes(op.capability))reads.push(op.capability);
      }
      if(ownerPatch){
        if(!op.capability||op.capability==="public"||op.capability===read||op.capability===write)
          throw Error("Owner field patch must use independent field write capability "+op.name);
        if(!writes.includes(op.capability))writes.push(op.capability);
      }
      if(!ownerPatch&&kind==="patchFields"&&associated&&b.audit?.length===1){
        if(!op.capability||op.capability==="public"||op.capability===read||
          op.capability===auditRead?.capability)throw Error("Unsafe detail editor capability "+op.name);
        if(!writes.includes(op.capability))writes.push(op.capability);
      }else if(kind==="transition"&&transitionAuthority?.allowed.get(op.name)===op.capability){
        // The reviewed source-bound submit/decide authority profile is the only
        // exception to per-entity writer capabilities for transition operations.
      }else if(!ownerPatch&&!reviewedAdjustment&&kind!=="completedOrderDurationPage"&&kind!=="auditPage"&&kind!=="reassignReference"&&kind!=="inboxPage"&&kind!=="ackNotification"&&kind!=="keyAvailable"&&kind!=="compute"&&!accountAdmin.has(op.name)&&op.capability!==cap)throw Error("Wrong capability "+op.name);
      if(!/^\/[A-Za-z0-9_/{}/-]+$/.test(op.path)||routeKeys.has(op.method+" "+op.path))
        throw Error("Duplicate/invalid route "+op.name);
      routeKeys.add(op.method+" "+op.path);
      // GEN-4: a parent placeholder (first) and a link key on the path are validated by parentScope/the query plan.
      if(op.wire?.parent)parentScope(ir,op);
      const pathKeys=new Set([op.wire?.parent?.parameter,...(kind==="queryPage"?(b.filters??[]).filter(f=>f.path).map(f=>f.parameter):[])].filter(Boolean));
      const tokens=[...op.path.matchAll(/\{([A-Za-z][A-Za-z0-9_]*)\}/g)].map(x=>x[1]).filter(x=>!pathKeys.has(x));
      const keyed=["resourceChildCreate","resourceChildList","resourceRelate","resourceUnrelate","exportRecords","reset","view","atomicHistory","completedOrderDurationPage","groupedStockPage","get","auditPage","patchFields","patchTogether","atomicIncrement","transition","reassignReference","sumRelated","sumDetails","reconcileExact","adjustExact","ownedCollectionReplace","replaceDetails","delete","recompute"].includes(kind);
      if(kind==="resourceChildDelete"?(tokens.length!==2||tokens[0]!==e.resourceAlias?.field||tokens[1]!==relatedReads.get(op.name)?.authoredChildren?.identity):kind==="lookupExactAdjustment"?
          (tokens.length!==2||tokens[0]!==e.publicIdentity||tokens[1]!=="adjustmentId"):
          ["relate","unrelate"].includes(kind)?(tokens.length!==1||tokens[0]!==ir.entities.find(x=>x.name===e.fields.find(f=>f.name===b.field)?.reference?.target)?.publicIdentity):
          keyed?(tokens.length!==1||tokens[0]!==(op.wire?.pathIdentity??e.resourceAlias?.field??e.publicIdentity)):accountRelationships.plans.has(op.name)?(tokens.length!==1||tokens[0]!==op.accountProjection.lookup):accountAdmin.has(op.name)?(tokens.length!==1||tokens[0]!==accountAdmin.get(op.name).keyParameter):tokens.length>0&&kind!=="ackNotification")
        throw Error("Public identity mismatch "+op.name);
      if(kind==="queryPage"){buildQueryPlan(ir,op);assertQueryOpenApi(spec,op);}
      if(kind==="auditPage"&&(b.audit||b.reserve||b.release||b.field||b.input||
         !op.statuses.includes(400)||!op.statuses.includes(404)))
        throw Error("Invalid read-only auditPage metadata "+op.name);
      if(b.audit){
        const fields=b.audit;
        if(!Array.isArray(fields)||fields.length===0||fields.length>8||
           new Set(fields).size!==fields.length||!["create","transition","reassignReference","patchFields"].includes(kind)&&
           !(kind==="delete"&&ir.operations.some(x=>x.behavior.createDetails?.versioned&&
             x.behavior.createDetails.childEntity===e.name&&
             fields.includes(x.behavior.createDetails.parentField)))||
           fields.some(x=>!e.fields.some(f=>f.name===x))||
           (["transition","reassignReference","patchFields"].includes(kind)&&(fields.length!==1||fields[0]!==b.field))||
           (["create","delete"].includes(kind)&&fields.includes(e.publicIdentity)))
          throw Error("Invalid audited operation "+op.name);
      }
      if(b.moveUnits)assertMoveUnits(ir,e,op);
      if(b.moveBatch)assertMoveBatch(ir,e,op);
      if(!documentOperation(ir,op))if(b.createDetails)assertCreateDetails(ir,e,op);
      if(b.reverseBatch)assertReverseBatch(ir,e,op);
      if(b.reverseUnits)assertReverseUnits(ir,e,op);
      if(b.reserve){
        const stock=entities.get(b.reserve.stockEntity);
        const available=stock?.fields.find(f=>f.name===b.reserve.availableField);
        const relation=e.fields.find(f=>f.name===b.reserve.referenceField);
        const amount=e.fields.find(f=>f.name===b.reserve.quantityField);
        if(kind!=="create"||!stock||stock===e||!available||
           available.type!=="int32"||!available.required||available.nullable||
           (available.min??-1)<0||!relation||relation.type!=="string"||
           !relation.required||relation.nullable||relation.reference?.target!==stock.name||
           !amount||amount.type!=="int32"||!amount.required||amount.nullable||
           (amount.min??-1)<1||!op.statuses?.includes(400)||!op.statuses?.includes(409))
          throw Error("Invalid atomic reserve "+op.name);
      }
      if(b.release){
        const r=b.release,stock=entities.get(r.stockEntity);
        const available=stock?.fields.find(f=>f.name===r.availableField);
        const relation=e.fields.find(f=>f.name===r.referenceField);
        const amount=e.fields.find(f=>f.name===r.quantityField);
        const state=e.fields.find(f=>f.name===b.field);
        const matching=of("create",e.name).filter(x=>x.behavior.reserve &&
          Object.keys(r).every(k=>x.behavior.reserve[k]===r[k]));
        if(kind!=="transition"||!state?.initial||b.from!==state.initial||
           !stock||stock===e||!available||available.type!=="int32"||!available.required||
           available.nullable||(available.min??-1)<0||!relation||relation.type!=="string"||
           !relation.required||relation.nullable||relation.reference?.target!==stock.name||
           !amount||amount.type!=="int32"||!amount.required||amount.nullable||
           (amount.min??-1)<1||matching.length!==1||
           ir.operations.some(x=>x.entity===e.name&&x.behavior.kind==="transition"&&
             x.behavior.field===state.name&&x.behavior.from===b.to))
          throw Error("Invalid exactly-once release "+op.name);
      }
      if(kind==="reassignReference"){
        const relation=e.fields.find(f=>f.name===b.field);
        if(!relation?.reference||relation.type!=="string"||!relation.required||
           relation.nullable||relation.initial!==undefined||b.input!==relation.name||
           !b.audit||b.audit.length!==1||b.audit[0]!==relation.name||
           ![400,404,409].every(status=>op.statuses.includes(status))||
           b.reserve||b.release||b.from||b.to)
          throw Error("Invalid guarded reference reassignment "+op.name);
      }
      if(kind==="transition"&&guarded?.fieldType!=="boolean"){
        const field=e.fields.find(f=>f.name===b.field);
        const safe=x=>typeof x==="string" && /^[a-z][a-z0-9_-]{0,63}$/.test(x) &&
          x.length>=(field?.minLength??1) && x.length<=(field?.maxLength??255);
        if(!field||!field.initial||field.type!=="string"||!field.required||field.nullable||
          !safe(b.from)||!safe(b.to)||b.from===b.to||b.input||!op.statuses?.includes(409))
          throw Error("Invalid source-guarded transition "+op.name);
      }
      if(["patchFields","atomicIncrement"].includes(kind)&&!(guarded&&b.field===undefined)){
        const field=e.fields.find(f=>f.name===b.field);
        if(!field||!b.input||
           (kind==="patchFields"&&((field.nullable&&!(field.type==="string"&&(b.audit?.length===1||clockPatchAllowed(ir,op))))||field.initial!==undefined||
             field.computedSum||b.input!==b.field||
             (field.type!=="string"&&!(field.type==="boolean"&&!field.nullable&&!b.audit?.length)&&!(field.type==="int32"&&b.audit?.length===1&&
               (field.min??0)>=1&&(field.max??2147483647)<=1000000000))))||
           (kind==="atomicIncrement"&&field.type!=="int32"))
          throw Error("Unsupported mutation "+op.name);
      }
      const item={name:op.name,method:op.method,path:op.path,entity:e.name,...wireBinding(op),
        kind,capability:op.capability,...(guarded?{guardedWrite:guarded}:{}),...(levels.has(op.name)?{accessLevel:levels.get(op.name)}:{}),...(derivations.plans.get(op.name)??{}),...(batches.has(op.name)?{batch:batches.get(op.name)}:{}),...(kind==="compute"?{compute:{...assertComputeOperation(op),file:implementationPath(op.behavior.extension.name,"nestjs")}}:{}),...(op.wire?.parent&&kind!=="queryPage"?{parentScope:parentScope(ir,op)}:{}),...(op.wire?.acknowledgment?{wireAcknowledgment:op.wire.acknowledgment}:{}),...(integerPathParameters(ir,op).length?{integerPath:integerPathParameters(ir,op)}:{}),...(pathIdentity(ir,op)?{pathIdentity:pathIdentity(ir,op)}:{}),...(accountAdmin.has(op.name)?{accountAdmin:adminManifest(op.name)}:{}),...(keyAvailability.has(op.name)?{keyAvailability:(({nest,spring,...k})=>({...k,sql:nest}))(keyAvailability.get(op.name))}:{}),...(accountRelationships.plans.has(op.name)?{accountProjection:accountRelationships.plans.get(op.name)}:{}),...(op.precondition?{precondition:op.precondition}:{}),...(op.responseMapping?{responseMapping:op.responseMapping}:{}),...(relatedReads.has(op.name)?{relatedReadSql:relatedReads.get(op.name).nest,...(relatedReads.get(op.name).requiredReads?{relatedReadCapabilities:relatedReads.get(op.name).requiredReads}:{}),relatedReadFilters:relatedReads.get(op.name).filters??[],...(relatedReads.get(op.name).principalIssuer?{principalIssuer:relatedReads.get(op.name).principalIssuer}:{})}:{}),...(b.audit?{audit:b.audit}:{}),...(b.field?{field:b.field}:{}),
        ...(b.input?{input:b.input}:{}),...(kind==="transition"?{from:b.from,to:b.to}:{}),
        ...(op.password?{password:op.password}:{}),...(op.passwordBounds?{passwordBounds:op.passwordBounds}:{}),...((op.password&&kind==="create"||kind==="updateAccount")?{signUpShape:accountSignUpShape(ir,op,spec)}:{}),...(op.respondWith?{respondWith:op.respondWith}:{}),...(relatedReads.get(op.name)?.authoredChildren?{resourceChildren:relatedReads.get(op.name).authoredChildren}:relatedReads.get(op.name)?.membership?{resourceMembership:relatedReads.get(op.name).membership}:relatedReads.get(op.name)?.mutation?{projectedMutation:true,editFields:op.editFields??(kind==="patchFields"?[b.field]:[])}:{}),...(op.textRecords?{textRecords:op.textRecords}:{}),...(op.textExport?{textExport:op.textExport.map(x=>({...x,table:snake(x.child),referenceColumn:snake(x.reference),
          identityColumn:snake(ir.entities.find(e=>e.name===x.child).publicIdentity),
          columns:x.fields.map(f=>{const [a,b2]=f.path.split(".");const child=ir.entities.find(e=>e.name===x.child);
            if(b2===undefined)return {path:f.path,codec:f.codec,column:"t."+snake(a)};
            const target=ir.entities.find(e=>e.name===child.fields.find(z=>z.name===a).reference.target);
            return {path:f.path,codec:f.codec,join:{table:snake(target.name),alias:"j_"+snake(a),on:snake(a),key:snake(target.publicIdentity)},column:"j_"+snake(a)+"."+snake(b2)};}),
          requiredReads:[...new Set([ir.operations.find(o=>o.entity===x.child&&o.behavior.kind==="get")?.capability,...x.fields.filter(f=>f.path.includes(".")).map(f=>{
            const child=ir.entities.find(e=>e.name===x.child),t=child.fields.find(z=>z.name===f.path.split(".")[0]).reference.target;
            return ir.operations.find(o=>o.entity===t&&o.behavior.kind==="get")?.capability;})].filter(Boolean))]}))}:{}),...(op.issueToken?{issueToken:op.issueToken}:{}),...(op.accountReply?{accountReply:op.accountReply}:{}),
        ...(op.requestEnvelope?{requestEnvelope:op.requestEnvelope}:{}),...(op.responseEnvelope?{responseEnvelope:op.responseEnvelope}:{}),...((op.loginLookup||op.tokenResponse)?{accountLoginWire:accountLoginWire(ir,op,spec)}:{})};
      if(kind==="atomicHistory"){const p=atomic?.histories?.find(x=>x.name===op.name);if(!p)throw Error("Missing history plan");item.atomicHistory={sql:p.sqlNest,requiredRead:atomic.requiredRead};}
      if(kind==="placeGroupedDocument")item.groupedPlacement=placement.wire;
      if(kind==="receiveFrozenOrder")item.frozenReceipt=receiptPlan.wire;
      if(kind==="commitPricedDocument")item.pricedDocument=priced.wire;
      if(b.reverseUnits){
        const plan=assertReverseUnits(ir,e,op);
        item.reverseUnits={
          stockTable:snake(plan.stock.name),
          stockKeyColumn:snake(plan.stock.publicIdentity),
          availableColumn:snake(plan.available.name),
          sourceColumn:snake(plan.source.name),
          targetColumn:snake(plan.target.name),
          amountColumn:snake(plan.amount.name),
          maxBalance:plan.available.max??2147483647,
          parentWriteCapability:plan.parentWriteCapability
        };
      }
      if(b.reverseBatch){
        const plan=assertReverseBatch(ir,e,op);
        item.reverseBatch={
          stockTable:snake(plan.stock.name),
          stockKeyColumn:snake(plan.stock.publicIdentity),
          availableColumn:snake(plan.available.name),
          maxBalance:plan.available.max??2147483647,
          parentWriteCapability:plan.parentWriteCapability,
          legs:plan.legs.map(leg=>({
            sourceField:snake(leg.sourceField),
            targetField:snake(leg.targetField),
            quantityField:snake(leg.quantityField)
          }))
        };
      }
      if(b.createDetails&&!documentOperation(ir,op)){
        const plan=assertCreateDetails(ir,e,op);
        item.createDetails={
          versioned:b.createDetails.versioned===true,
          ...(b.createDetails.closeField?{closeField:b.createDetails.closeField,
            closeState:b.createDetails.closeState}:{}),
          childEntity:plan.child.name,
          parentField:plan.relation.name,
          rowsField:plan.rowsField,
          maxRows:plan.maxRows,
          childWriteCapability:plan.childWriteCapability,
          ...(plan.chargeAmountField?{chargeAmountField:plan.chargeAmountField,
            chargeTotalField:plan.chargeTotalField}:{})
        };
      }
      if(b.moveBatch){
        const plan=assertMoveBatch(ir,e,op);
        item.moveBatch={
          stockTable:snake(plan.stock.name),
          stockKeyColumn:snake(plan.stock.publicIdentity),
          availableColumn:snake(plan.available.name),
          maxBalance:plan.available.max??2147483647,
          parentWriteCapability:plan.parentWriteCapability,
          legs:plan.legs
        };
      }
      if(b.moveUnits){
        const plan=assertMoveUnits(ir,e,op);
        item.moveUnits={
          stockTable:snake(plan.stock.name),stockKeyColumn:snake(plan.stock.publicIdentity),
          availableColumn:snake(plan.available.name),
          sourceField:b.moveUnits.sourceField,targetField:b.moveUnits.targetField,
          quantityField:b.moveUnits.quantityField,
          maxBalance:plan.available.max??2147483647,
          parentWriteCapability:plan.parentWriteCapability
        };
      }
      if(b.reserve){
        const stock=entities.get(b.reserve.stockEntity);
        const stockCreate=of("create",stock.name)[0];
        if(!stockCreate||stockCreate.capability==="public")throw Error("Missing stock writer capability");
        item.reserve={
          stockTable:snake(stock.name),stockKeyColumn:snake(stock.publicIdentity),
          availableColumn:snake(b.reserve.availableField),referenceField:b.reserve.referenceField,
          quantityField:b.reserve.quantityField,stockWriteCapability:stockCreate.capability
        };
      }
      if(b.debitExact)item.exactDebit=exactDebits.get(op.name);
      if(b.reverseExact)item.exactReverse=exactReversals.get(op.name);
      if(b.release){
        const stock=entities.get(b.release.stockEntity);
        const write=of("create",stock.name)[0];
        if(!write||write.capability==="public")throw Error("Missing stock writer capability");
        item.release={
          stockTable:snake(stock.name),stockKeyColumn:snake(stock.publicIdentity),
          availableColumn:snake(b.release.availableField),
          referenceColumn:snake(b.release.referenceField),amountColumn:snake(b.release.quantityField),
          stockWriteCapability:write.capability
        };
      }
      if(["completedOrderDurationPage","groupedStockPage","listPage","resourceFeed","queryPage","auditPage","inboxPage"].includes(kind)){
        const declared=pageBounds(op);
        if(declared)Object.assign(item,declared,{wirePage:op.wire.page});
        else{
        const l=numberSchema(spec,op,"limit"),o=numberSchema(spec,op,"offset");
        Object.assign(item,{limitMin:l.minimum,limitMax:l.maximum,limitDefault:l.default,
          offsetDefault:o.default,offsetMax:o.maximum});
        }
      }
      if(kind==="queryPage")item.query=buildQueryPlan(ir,op);
      if(kind==="reset"){
        const plan=resetPlans(ir).get(op.name);
        if(!plan)throw Error("Missing reset plan "+op.name);
        item.reset={functionName:plan.functionName,requiredWrites:plan.requiredWrites};
      }
      if(rankedCommands.has(op.name)){
        const p=rankedCommands.get(op.name);if(!p)throw Error("Missing ranked transaction plan");
        item.rankedTransaction={functionName:p.functionName,requiredCapabilities:p.requiredCapabilities};
      }
      if(kind==="selectOne"||kind==="windowedDistinctAggregate"){
        const plan=selectedReads.get(op.name);
        if(!plan)throw Error("Missing selected read plan "+op.name);
        item.selectedRead={alternatives:plan.alternatives.map(a=>({sql:a.nest,parameters:a.parameters,position:a.position})),source:plan.source,requiredReads:plan.requiredReads};
      }
      if(kind==="groupedStockPage")item.groupedStock=groupedStock.get(op.name);
      if(kind==="completedOrderDurationPage")item.durationReport=durationReports.get(op.name);
      if(kind==="exactTablePreview"){
        const p=exactTables.get(op.name);if(!p)throw Error("Missing exact table plan");
        item.exactTable={sql:p.sql,parameters:p.parameters,columns:p.columns,count:p.count};
      }
      if(kind==="sumRelated")item.relatedSum=relatedSums.get(op.name);
      if(kind==="sumDetails")item.detailSum=detailSums.get(op.name);
      if(kind==="reconcileExact")item.exactReconciliation=exactReconciliations.get(op.name);
      if(["ownedCollectionDelete","ownedCollectionReplace"].includes(kind)){const p=ownedCollections.get(op.name);item.ownedCollection={functionName:p.functionName,authorities:p.authorities,...(p.input?{input:p.input}:{})};}
      if(kind==="atomicRelatedDecrement"){const p=relatedDecrements.get(op.name);item.relatedDecrement={functionName:p.functionName,input:p.input,requiredRead:p.requiredRead,...(p.difference?{difference:p.difference}:{})};}
      if(kind==="atomicBatchIncrement")item.batchIncrement={functionName:batchIncrements.get(op.name).functionName};
      if(kind==="atomicIncrement"){
        const n=numberSchema(spec,op);
        Object.assign(item,{inputMin:n.minimum,inputMax:n.maximum});
      }
      if(kind==="create"){
        const bounds=createIntegerBounds(spec,op,e);
        if(bounds.length)item.createIntegerBounds=bounds;
      }
      // S27c: the declared external error body (status + envelope) of this operation.
      if(op.errorBodies)item.errorBodies=op.errorBodies;
      compiled.push(item);
    }
  }
  reads.push(...new Set(inboxes.map(r=>r.readCapability)));
  assignments.push(...new Set(inboxes.map(r=>r.ackCapability)));
  if(reads.some(x=>writes.includes(x))||audits.some(x=>reads.includes(x)||writes.includes(x))||assignments.some(x=>reads.includes(x)||writes.includes(x)||audits.includes(x)))throw Error("Ambiguous read/write/audit authority");
  const contents=[];
  const write=(p,t)=>{
    const full=join(out,p);mkdirSync(dirname(full),{recursive:true});
    writeFileSync(full,t);contents.push(p);
  };
  const copy=(p,source)=>{
    const full=join(out,p);mkdirSync(dirname(full),{recursive:true});
    copyFileSync(source,full);contents.push(p);
  };
  for(const op of ir.operations.filter(o=>o.behavior.kind==="create"))
    assertDecimalWireSchema(spec,op,ir.entities.find(e=>e.name===op.entity),ir);
  const overdueRules=compileOverduePolicies(ir);
  const schema=[];
  for(const e of ir.entities){
    const fields=e.fields.filter(f=>!isReferenceList(f)).map(f=>{
      if(storedValue(f))return "  "+snake(f.name)+" "+structuredColumnSql(f);
      const col=snake(f.name),sqlType=typedColumnSql(f)??(f.type==="string"?"VARCHAR("+(f.maxLength??255)+")":
        f.type==="int32"?"INTEGER":f.type==="decimal"?decimalSql(f,col).type:"TIMESTAMP WITH TIME ZONE");
      const checks=[f.name===e.publicIdentity?"PRIMARY KEY":"",
        (f.required||f.default!==undefined)&&!f.nullable?"NOT NULL":"",
        f.unique&&f.name!==e.publicIdentity?"UNIQUE":"",
        f.type==="string"&&f.minLength!==undefined?"CHECK (char_length("+col+") >= "+f.minLength+")":"",
        f.type==="string"&&f.required&&!f.nullable?"CHECK ("+(allowsEmptyText(e,f)?col+" = '' OR ":"")+"char_length(btrim("+col+")) > 0)":"",
        f.pattern!==undefined?domainPatternSql(col,f):"",
        f.choices?.length?"CHECK ("+col+" IN ("+f.choices.map(c=>"'"+c.value+"'").join(",")+"))":"",
        f.min!==undefined?"CHECK ("+col+">="+f.min+")":"",
        f.max!==undefined?"CHECK ("+col+"<="+f.max+")":"",
        ...(f.type==="decimal"?decimalSql(f,col).checks:[])].filter(Boolean);
      if(f.fixedInitial){
        if(typeof f.initial!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(f.initial)||
          f.type!=="string"||!f.required||f.nullable)
          throw Error("Invalid fixed server-only initial "+e.name+"."+f.name);
        checks.push("CHECK ("+col+" = '"+f.initial+"')");
      }else if(f.initial!==undefined){
        // S28: a job's state values are its declared choices (moved by the processor).
        const states=new Set([f.initial,...((e.deferred?.state===f.name||pendingJobs.some(([,p])=>p.entity===e.name&&p.stateField===f.name))?(f.choices??[]).map(c=>c.value):[]),...ir.operations.filter(op=>
          op.entity===e.name&&op.behavior.kind==="transition"&&op.behavior.field===f.name)
          .flatMap(op=>[op.behavior.from,op.behavior.to])]);
        if(states.size<2||[...states].some(v=>typeof v!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(v)))
          throw Error("Invalid finite-state transition values");
        checks.push("CHECK ("+col+" IN ("+[...states].sort().map(v=>"'"+v+"'").join(",")+"))");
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
      return "  "+col+" "+sqlType+generated+serverTimestampDefault(f)+defaultSql(f)+" "+checks.join(" ");
    });
    const conditional=e.fields.filter(f=>f.requiredWhen).map(f=>{
      const col=snake(f.name),source=snake(f.requiredWhen.field);
      return "  CONSTRAINT ck_cond_"+snake(e.name)+"_"+col+" CHECK ("+
        source+" IS DISTINCT FROM '"+f.requiredWhen.equals+"' OR "+
        "("+col+" IS NOT NULL AND char_length(btrim("+col+")) > 0))";
    });
    const forbidden=e.fields.filter(f=>f.forbidWhen).map(f=>{
      const col=snake(f.name),source=snake(f.forbidWhen.field);
      return "  CONSTRAINT ck_forbid_"+snake(e.name)+"_"+col+" CHECK ("+
        source+" IS DISTINCT FROM '"+f.forbidWhen.equals+"' OR "+col+" IS NULL)";
    });
    const chronological=e.fields.filter(f=>f.afterField!==undefined).map(f=>{
      const col=snake(f.name),source=snake(f.afterField);
      return "  CONSTRAINT ck_order_"+snake(e.name)+"_"+col+" CHECK ("+
        col+" IS NULL OR "+col+" > "+source+")";
    });
    const compared=e.fields.filter(f=>f.greaterThanField!==undefined).map(f=>{
      const col=snake(f.name),source=snake(f.greaterThanField);
      return "  CONSTRAINT ck_gt_"+snake(e.name)+"_"+col+" CHECK ("+
        col+" IS NULL OR "+col+" > "+source+")";
    });
    const versioned=ir.operations.some(op=>op.entity===e.name&&op.behavior.createDetails?.versioned);
    // Persist the maker identity server-side, never exposed as a TypeSpec field.
    // The only permitted writer is the guarded submit transition.
    // Managed identity is independently bound and has no generic read or
    // transition route; do not invent a maker-checker authority for it.
    const checked=managed?.entity===e.name||contextualEntities.has(e.name)?false:auditedTransitionAuthority(ir,e,
      (of("get",e.name)[0]??of("currentAccount",e.name)[0])?.capability??e.account?.capabilities[0],of("create",e.name)[0]?.capability??(priced?.doc.name===e.name?priced.capability:undefined))?.makerChecker;
    schema.push("CREATE TABLE "+snake(e.name)+" (\n"+[...fields,...(checked?[
      "  protocolia_submitted_by VARCHAR(128) CHECK (char_length(btrim(protocolia_submitted_by)) > 0)"
    ]:[]),...(versioned?["  document_version INTEGER NOT NULL DEFAULT 1 CHECK (document_version >= 1)"]:[]),...conditional,...forbidden,...chronological,...compared,...uniqueTogetherSql(e),...resourceAliasConstraints(ownerScopes.get(e.name)?.resourceAlias)].join(",\n")+"\n);");
    // Only the independently preflighted, transition-free priced document resources lack create routes.
    if(!atomic&&(!priced||![priced.doc.name,priced.line.name,priced.receipt?.entity.name].includes(e.name))&&(!placement||![placement.order.name,placement.line.name,placement.receipt?.entity.name].includes(e.name)))schema.push(...checkedMakerGuardDdl(ir,e));
    schema.push(...tenantStateSchemaDdl(ir,e));
  }
  schema.push(...clockUpdateSql(ir),...[...resourceTagPlans(ir).values()].flatMap(t=>t.ddl),...resourceMembershipPlans(ir).schema,...resourceChildrenPlans(ir).schema);
  schema.push(...intervals,...compoundReferences,...cardinalities,...collectionIndexes(ir),...versioningSql(ir),...resetSql(ir),...selectedReadIndexes(ir),...[...batchIncrements.values(),...relatedDecrements.values(),...ownedCollections.values()].map(p=>p.sql));
  for(const e of ir.entities)schema.push(...uniqueWhenSql(e,ir.operations));
  // GEN-6: link tables of reference lists, after every table they name.
  for(const plans of valueLinks.values())for(const plan of plans)schema.push(referenceListTableSql(ir,plan));
  for(const e of ir.entities)for(const f of e.fields)if(f.reference){
    const parent=entities.get(f.reference.target);
    schema.push("ALTER TABLE "+snake(e.name)+" ADD CONSTRAINT fk_"+snake(e.name)+"_"+
      snake(f.name)+" FOREIGN KEY ("+snake(f.name)+") REFERENCES "+
      snake(parent.name)+" ("+snake(parent.publicIdentity)+") ON DELETE "+(cascades.has(e.name+"."+f.name)?"CASCADE":"RESTRICT")+";");
  }
  // F2: one access-level function per record kind under shared access.
  const sharedPlans=sharedAccessPlans(ir);
  schema.push(...sharedAccessSchema(ir));
  schema.push(...(ir.entities.some(e=>e.accessGrant)?derivationPlans(ir,{sharedPlan:n=>sharedAccessPlan(ir,n),levelFunction,levels:accessLevels(ir),spec}).schema:[]));
  schema.push(...principalAccessSchema(ir));
  // F2: a directed link kept together with its declared inverse.
  schema.push(...inverseLinkSchema(ir));
  schema.push(...stampedFieldSchema(ir));
  const queryIndexDdl=new Set();
  for(const op of ir.operations.filter(op=>op.behavior.kind==="queryPage"))
    for(const ddl of buildQueryPlan(ir,op).ddl)queryIndexDdl.add(ddl);
  schema.push(...queryIndexDdl);
  schema.push(...overdueSchemaSql(overdueRules));
  if(placement||priced?.receipt||ir.operations.some(op=>op.behavior.audit))schema.push(
    "CREATE TABLE protocolia_audit_event (id BIGSERIAL PRIMARY KEY, "+
    "actor VARCHAR(255) NOT NULL, entity_name VARCHAR(128) NOT NULL, "+
    "resource_id VARCHAR(255) NOT NULL, operation_name VARCHAR(128) NOT NULL, "+
    "field_name VARCHAR(128) NOT NULL, before_value TEXT, after_value TEXT, "+
    "occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);",
    "CREATE INDEX idx_protocolia_audit_resource ON protocolia_audit_event (entity_name,resource_id,id);");
  schema.push(...exactAdjustmentJournalSql(exactReconciliations),
    ...exactAdjustmentWriteSql(ir,exactReconciliations));
  schema.push(...recipientInboxSql(inboxes),...providerEnvelopeInboxSql(exactReconciliations));
  if(priced)schema.push(priced.sql);
  if(receiptPlan)schema.push(receiptPlan.sql);
  if(placement)schema.push(placement.sql);
  if(atomic)schema.push(...atomic.ddl);
  for(const p of rankedCommands.values())schema.push(p.ddl);
  // S26: the account entity, its login column and the grants of its sessions.
  const accountEntity=ir.entities.find(e=>e.account);
  const account=accountEntity?{entity:accountEntity.name,login:accountEntity.account.login,table:snake(accountEntity.name),identityColumn:snake(accountEntity.publicIdentity),
    loginColumn:snake(accountEntity.account.login),capabilities:accountEntity.account.capabilities,scheme:accountEntity.account.scheme,...(accountRoles?{roles:{field:accountRoles.field,column:accountRoles.column,initial:accountRoles.initial,grants:accountRoles.grants,...(accountRoles.bootstrap?{bootstrap:accountRoles.bootstrap}:{})}}:{}),...(accountEntity.account.identityMode?{identityMode:accountEntity.account.identityMode}:{})}:undefined;
  if(accountEntity)schema.push("CREATE TABLE protocolia_account_credential (\n  account_id TEXT PRIMARY KEY REFERENCES "+snake(accountEntity.name)+
    "("+snake(accountEntity.publicIdentity)+") ON DELETE CASCADE,\n  password_hash TEXT NOT NULL CHECK (password_hash LIKE 'pbkdf2-sha256$%')\n);");
  if(accountEntity)schema.push(...accountLoginKeySql(ir),...accountRoleSql(ir));
  if(managed){schema.push(...managed.schema);if(administration)schema.push(...administration.schema);for(const p of contextualReads)schema.push(...p.schema);for(const [index,p] of contextualTransitions.entries())schema.push(...(index===0?p.schema:p.schema.slice(2)));for(const p of contextualCreates)schema.push(...p.schema);for(const p of contextualLists)schema.push(...p.schema);for(const p of contextualEdits)schema.push(...p.schema);for(const p of contextualReassigns)schema.push(...p.schema);for(const p of [...contextualProfiles,...contextualUpserts,...contextualCatalogs,...contextualRecords])schema.push(...p.schema);if(transactionLog)schema.push(...transactionLog.schema);for(const cap of accountEntity.account.capabilities)if(!reads.includes(cap)&&!writes.includes(cap)&&!audits.includes(cap)&&!assignments.includes(cap))reads.push(cap);}
  schema.push(...accountRelationships.schema);
  // S28: job processors (one PostgreSQL function per deferred entity).
  const deferred=allDeferred;
  for(const plan of deferred)schema.push(...plan.schema);
  const manifest={...(publication?{uiPagePaths:publicationPagePaths(publication)}:{}),...(deferred.length?{deferred:deferred.map(({entity,functionName,requiredWrites,clientDenied,isolation})=>({entity,functionName,requiredWrites,clientDenied,...(isolation?{isolation}:{})}))}:{}),...(account?{account}:{}),...(managed?{managedIdentity:{passwordMin:managed.passwordBounds.min,passwordMax:managed.passwordBounds.max,roleField:managed.roleField,enabledField:managed.enabledField,administration:managed.administration,...(managed.passwordReset?{reset:{secretLength:managed.passwordReset.secretLength,login:resetLogin(ir,managed)}}:{})}}:{}),...(contextualReads.length?{managedContextReads:Object.fromEntries(contextualReads.map(p=>[p.operation,p.functionName]))}:{}),...(contextualTransitions.length?{managedContextTransitions:Object.fromEntries(contextualTransitions.map(p=>[p.operation,p.functionName]))}:{}),...(contextualCreates.length?{managedContextCreates:Object.fromEntries(contextualCreates.map(p=>[p.operation,p.functionName]))}:{}),...(contextualLists.length?{managedContextLists:Object.fromEntries(contextualLists.map(p=>[p.operation,p.functionName])),...(transactionLog?{managedTransactionLogs:{[transactionLog.operation]:transactionLog.functionName}}:{})}:{}),...(contextualEdits.length?{managedContextEdits:Object.fromEntries(contextualEdits.map(p=>[p.operation,p.functionName]))}:{}),...(contextualReassigns.length?{managedContextReassigns:Object.fromEntries(contextualReassigns.map(p=>[p.operation,p.functionName]))}:{}),...(contextualProfiles.length?{managedContextProfiles:Object.fromEntries(contextualProfiles.map(p=>[p.operation,p.functionName]))}:{}),...(contextualUpserts.length?{managedContextUpserts:Object.fromEntries(contextualUpserts.map(p=>[p.operation,p.functionName]))}:{}),...(contextualCatalogs.length?{managedCatalogs:Object.fromEntries(contextualCatalogs.map(p=>[p.operation,p.functionName]))}:{}),...(contextualRecords.length?{managedRecords:Object.fromEntries(contextualRecords.map(p=>[p.operation,p.functionName]))}:{}),...(atomic?.readFunctions?{contextualReads:atomic.readFunctions}:{}),...(atomic?{atomicCommand:{name:atomic.commands[0].name,functionName:atomic.commands[0].functionName,parameters:atomic.commands[0].parameters,scopeColumns:atomic.scopeColumns,requiredRead:atomic.requiredRead},atomicCommands:atomic.commands.map(({name,functionName,parameters})=>({name,functionName,parameters,scopeColumns:atomic.scopeColumns,requiredRead:atomic.requiredRead}))}:{}),entities:ir.entities.map(e=>({name:e.name,table:snake(e.name),
    publicIdentity:e.publicIdentity,identityColumn:snake(e.publicIdentity),
    ...(derivedReferences.has(e.name)?{derivedReference:derivedReferences.get(e.name)}:{}),
    ...(ownerScopes.get(e.name)?.localAccount?{localAccountOwner:true}:{}),
    ...(ownerScopes.get(e.name)?.resourceAlias?{resourceAlias:ownerScopes.get(e.name).resourceAlias}:{}),
    ...(ownerScopes.get(e.name)?.resourceTags?{resourceTags:Object.fromEntries(Object.entries(ownerScopes.get(e.name).resourceTags).filter(([k])=>k!=="ddl"))}:{}),
    ...(ownerScopes.get(e.name)?.review?{review:ownerScopes.get(e.name).review}:{}),
    ...(ownerScopes.get(e.name)?.relation?{ownerRelation:ownerScopes.get(e.name).relation}:{}),
    ...(ownerScopes.get(e.name)?.composed?{ownerComposition:ownerScopes.get(e.name).composed}:{}),
    ...(transitionStates(ir,e).length?{transitionStates:transitionStates(ir,e)}:{}),
    ...(e.versioned?{versioned:true}:{}),
    ...(sharedPlans.has(e.name)?{sharedAccess:(({function:fn,override,named,tree,callerLevel,hidden})=>({function:fn,...(override?{override}:{}),named,...(tree?{tree}:{}),...(callerLevel?{callerLevel}:{}),...(Object.keys(hidden??{}).length?{hidden}:{})}))(sharedPlans.get(e.name))}:{}),
    fields:e.fields.map(f=>({...f,column:snake(f.name),
      ...(storedValue(f)||isReferenceList(f)?{value:structuredValueSpec(f)}:{}),
      ...(isReferenceList(f)?{link:{...valueLinks.get(e.name).find(x=>x.field===f.name),read:referenceListReadSql(valueLinks.get(e.name).find(x=>x.field===f.name))}}:{}),...(allowsEmptyText(e,f)?{allowEmptyText:true}:{}),...(portableTimestampFields(ir,e).some(x=>x.name===f.name)?{portableTimestamp:true}:{})}))})),
    operations:orderRoutes(compiled),readCapabilities:reads,writeCapabilities:writes,auditCapabilities:audits,assignmentCapabilities:assignments,
    fieldReadCapabilities,
    hasOverdueRules:overdueRules.length>0,
    providerInboxEnabled:[...exactReconciliations.values()].some(x=>x.unverifiedProofField)};
  write("src/manifest.json",JSON.stringify(manifest,null,2)+"\n");
  write("src/schema.sql",schema.join("\n")+"\n");
  const roleRls=tenantRlsRoleCandidateSql(ir);
  // Operator-only research artifact; never part of the automatic migration.
  if(roleRls)write("protocolia-tenant-rls-role-candidate.sql",roleRls);
  const identitySql=subjectRoleGuardCandidateSql(ir);
  // Never execute this experimental operator-only identity SQL during startup.
  if(identitySql)write("protocolia-subject-role-guard-candidate.sql",identitySql);
  if([...exactReconciliations.values()].some(x=>x.unverifiedProofField)) {
    write("protocolia-provider-journal-truncate-upgrade.sql",providerJournalTruncateUpgradeSql());
    write("protocolia-provider-journal-runtime-isolation.sql",providerJournalRuntimeIsolationSql());
    write("protocolia-reconciliation-internal-export.sql",providerInternalStatementExportSql(exactReconciliations));
  }
  if(overdueRules.length)write("protocolia-overdue-rules.json",JSON.stringify(
    overdueRules.map(({ddl,...policy})=>policy),null,2)+"\n");
  mkdirSync(join(out,"src/migrations"),{recursive:true});
  copy("src/main.ts",join(root,"templates/main.ts"));
  copy("src/BffSession.ts",join(root,"templates/BffSession.ts"));
  copy("src/BffKeyring.ts",join(root,"templates/BffKeyring.ts"));
  copy("src/ProviderWebhookVerifier.ts",join(root,"templates/ProviderWebhookVerifier.ts"));
  write("package.json",JSON.stringify({name:"protocolia-nest-generated",
    private:true,version:"0.0.1",
    scripts:{build:"tsc -p tsconfig.json",start:"node dist/main.js"},
    dependencies:{"@nestjs/common":"11.2.14","@nestjs/core":"11.2.14",
      "@nestjs/platform-express":"11.2.14","pg":"8.16.3","jose":"5.10.0",
      "reflect-metadata":"0.2.2","rxjs":"7.8.2"},
    devDependencies:{"typescript":"5.9.3","@types/node":"24.3.0","@types/pg":"8.15.5"}
  },null,2)+"\n");
  write("tsconfig.json",JSON.stringify({compilerOptions:{target:"ES2022",
    module:"CommonJS",moduleResolution:"Node",outDir:"dist",rootDir:"src",
    strict:false,esModuleInterop:true,experimentalDecorators:true,
    emitDecoratorMetadata:true,resolveJsonModule:true,skipLibCheck:true},
    include:["src/**/*.ts"]},null,2)+"\n");
  for(const f of ["package.json","index.html","src/main.jsx","src/App.jsx","src/RelatedNavigation.js","src/OAuthPkce.js","src/AuthSession.js","src/PagedReferencePicker.jsx","src/NotificationInbox.jsx","src/PricedDocumentPanel.jsx","src/FrozenReceiptPanel.jsx","src/GroupedStockPanel.jsx","src/CompletedOrderDurationPanel.jsx","src/GroupedPlacementPanel.jsx","src/ExactTablePreviewPanel.jsx","src/AtomicCommandPanel.jsx","src/AtomicHistoryPanel.jsx","src/TaskRunner.jsx","src/style.css"])
    copy("web/"+f,join(uiRoot,publication&&f==="src/main.jsx"?"src/PublicationMain.jsx":f));
  if(publication){
    write("web/src/publication-plan.json",JSON.stringify(publication,null,2)+"\n");
    for(const f of ["PublicationApp.jsx","Publication.css"])copy("web/src/"+f,join(uiRoot,"src",f));
    copy("dist/static/assets/default-avatar.svg",join(uiRoot,"src","default-avatar.svg"));
  }
  write("web/vite.config.mjs",'import {defineConfig} from "vite";\n'+
    'export default defineConfig({base:"/",build:{outDir:"../dist/static",emptyOutDir:false}});\n');
  // Views and selections carry their own response shape and renderer, so they
  // do not hide the entity's ordinary screens (S29); mapped reads still do.
  const ownResponseShape=new Set(["view","selectOne"]);
  const apiOnlyResources=ir.entities.filter(entity=>managed?.entity===entity.name||contextualEntities.has(entity.name)||selfOnlyAccount(ir,entity)||ir.operations.some(op=>!ownResponseShape.has(op.behavior.kind)&&((op.entity===entity.name&&op.responseMapping)||op.responseMapping?.through?.link===entity.name||op.responseMapping?.countRelation?.link===entity.name))).map(entity=>entity.name);
  const scopedEntry=op=>({...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...bodyEnvelopes(op),...(op.wire?.page?{wirePage:op.wire.page}:{}),requiredCapabilities:buildQueryPlan(ir,op).requiredRead});
  const resources=ir.entities.filter(entity=>!apiOnlyResources.includes(entity.name)).map(entity=>{
    const ledger=ir.operations.find(op=>op.entity===entity.name&&
      op.behavior.kind==="reconcileExact")?.behavior.reconcileExact;
    const chargeCreator=ir.operations.find(x=>x.entity===entity.name&&
      x.behavior.createDetails?.chargeAmountField);
    const financialChild=ir.operations.some(x=>x.behavior.createDetails?.chargeAmountField&&
      x.behavior.createDetails.childEntity===entity.name);
    const internal=new Set(ledger?.serverOnly===true?
      [ledger.openingField,ledger.availableField,
        ...(chargeCreator?[chargeCreator.behavior.createDetails.chargeTotalField]:[])]:[]);
    for(const name of derivedReferences.get(entity.name)?.fields??[])internal.add(name);
    for(const field of entity.fields)if(field.serverIdentity)internal.add(field.name);
    for(const name of serverAnswered(ir,spec,entity))internal.add(name);
    // GEN-5: a state flipped by a transition starts at its default.
    for(const name of transitionStates(ir,entity))internal.add(name);
    return {entity:{...entity,fields:entity.fields.map(field=>({
      ...field,...(internal.has(field.name)?{serverDerived:true}:{})
    }))},view:entity.view??entity.name,
    transitions:ir.operations.filter(op=>op.entity===entity.name&&op.behavior.kind==="transition")
      .map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{})})),
    patchFieldsOptions:ir.operations.filter(op=>op.entity===entity.name&&op.behavior.kind==="patchFields")
      .map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(guardedWrites.get(op.name)?.fields&&!op.behavior.field?{editFields:op.editFields}:{}),...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{})})),
    ...(atomic?.histories?.length?{atomicHistories:ir.operations.filter(op=>op.entity===entity.name&&op.behavior.kind==="atomicHistory").map(op=>({name:op.name,path:op.path,capability:op.capability,behavior:op.behavior,columns:atomic.histories.find(p=>p.name===op.name).columns,requiredRead:atomic.requiredRead}))}:{}),
    ...(atomic?{atomicCommands:ir.operations.filter(op=>op.entity===entity.name&&op.behavior.kind==="atomicCommand").map(op=>({name:op.name,...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{})}))}:{}),
    ...(uiScopedQueries(ir,entity,ir.operations,scopedEntry).length?{scopedQueries:uiScopedQueries(ir,entity,ir.operations,scopedEntry)}:{}),
    operations:Object.fromEntries(ir.operations.filter(op=>
      op.entity===entity.name&&!scopedQuery(op)&&op.behavior.kind!=="health"&&op.behavior.kind!=="transition"&&
      !(op.behavior.kind==="create"&&op.password)&&
      !(financialChild&&op.behavior.kind==="create")).map(op=>[
        op.behavior.kind,{...uiMethod(op),path:op.path,capability:op.capability,behavior:op.behavior,...(op.precondition?{precondition:op.precondition}:{}),...bodyEnvelopes(op),...(op.wire?.page?{wirePage:op.wire.page}:{}),...(uiParent(ir,op)?{parent:uiParent(ir,op)}:{}),
          ...(op.behavior.kind==="queryPage"?{requiredCapabilities:buildQueryPlan(ir,op).requiredRead}:{}),
          ...(rankedCommands.has(op.name)?{requiredCapabilities:rankedCommands.get(op.name).requiredCapabilities}:{}),
          ...(op.behavior.kind==="ownedCollectionReplace"?{requiredCapabilities:ownedCollections.get(op.name).authorities}:{}),
          ...(op.behavior.kind==="ownedCollectionDelete"?{requiredCapabilities:ownedCollections.get(op.name).authorities,maxRows:ownedCollections.get(op.name).maxRows}:{}),
          ...(op.behavior.kind==="atomicRelatedDecrement"?{requiredCapabilities:relatedDecrements.get(op.name).requiredRead}:{}),
          ...(durationReports.has(op.name)?{requiredRead:durationReports.get(op.name).requiredRead}:{})}
      ]))};
  });
  const uiTasks=uiTaskManifest(ir);
  const accountUI=managed?null:accountUiManifest(ir);
  write("dist/static/protocolia-ui.json",JSON.stringify({...resources[0],resources,...(uiTasks.length?{tasks:uiTasks}:{}),...(accountUI?{account:accountUI}:{}),...(publication?{publication}:{}),...(apiOnlyResources.length?{apiOnlyResources,...(!resources.length?{apiOnly:true}:{})}:{})},null,2)+"\n");
  write("Dockerfile",[
    "FROM node:24-bookworm-slim","WORKDIR /app",
    "COPY package*.json ./","RUN npm ci --omit=dev",
    "COPY dist ./dist","COPY src/schema.sql ./src/schema.sql",
    "COPY src/migrations ./src/migrations",
    ...(computeOperations(ir).length?["COPY extensions/nestjs ./extensions/nestjs"]:[]),
    "EXPOSE 8080",'CMD ["node","dist/main.js"]',""
  ].join("\n"));
  write(".dockerignore","node_modules/\nweb/\n.protocolia-toolchain/\n.env\n");
  write(".env.example",[
    "PROTOCOLIA_DB_PASSWORD=", "# Optional split: runtime DB uses restricted role; migration DB uses privileged role",
    "PROTOCOLIA_RUNTIME_DB_USER=", "PROTOCOLIA_RUNTIME_DB_PASSWORD=",
    "PROTOCOLIA_MIGRATION_DB_USER=", "PROTOCOLIA_MIGRATION_DB_PASSWORD=",
    "# Optional HMAC-only sandbox ingress SQL principal; requires operator-applied journal split.",
    "PROTOCOLIA_PROVIDER_INGRESS_DB_USER=", "PROTOCOLIA_PROVIDER_INGRESS_DB_PASSWORD=",
    "PROTOCOLIA_AUTH_MODE=demo",
    "# Use jwt for verified Bearer resource-server APIs (demo and jwt are mutually exclusive).",
    "PROTOCOLIA_JWT_ISSUER=","PROTOCOLIA_JWT_AUDIENCE=","PROTOCOLIA_JWT_JWKS_URI=",
    "PROTOCOLIA_JWT_ALLOW_TEST_HTTP=false",
    "# Optional browser OAuth2 Authorization Code + PKCE (requires a CORS-enabled public token endpoint).",
    "PROTOCOLIA_OIDC_AUTHORIZATION_ENDPOINT=","PROTOCOLIA_OIDC_TOKEN_ENDPOINT=",
    "PROTOCOLIA_OIDC_CLIENT_ID=","PROTOCOLIA_OIDC_REDIRECT_URI=","PROTOCOLIA_OIDC_SCOPE=openid profile",
    "# Opt-in strict OIDC discovery issuer/endpoints/JWKS validation at startup.",
    "PROTOCOLIA_OIDC_DISCOVERY_REQUIRED=false",
    "# Verify signed OIDC ID token, nonce and subject on login (requires strict discovery).",
    "PROTOCOLIA_OIDC_ID_TOKEN_REQUIRED=false",
    "# NestJS-only opt-in BFF; credentials stay in encrypted PostgreSQL sessions.",
    "PROTOCOLIA_BFF_ENABLED=false",
    "# Concurrent-safe expired BFF session cleanup, default 5 minutes.",
    "PROTOCOLIA_BFF_CLEANUP_INTERVAL_MS=300000","PROTOCOLIA_BFF_ENCRYPTION_KEY=",
    "# Optional comma-separated retired keys for transitional decryption only (max 3).",
    "PROTOCOLIA_BFF_DECRYPTION_KEYS=",
    "PROTOCOLIA_OIDC_BFF_REDIRECT_URI=",
    "PROTOCOLIA_ALLOW_DEMO_AUTH=false",
    "PROTOCOLIA_READER_USERNAME=reader","PROTOCOLIA_READER_PASSWORD=",
    "PROTOCOLIA_MANAGER_USERNAME=manager","PROTOCOLIA_MANAGER_PASSWORD=", 
    "# Optional test-only third subject: must supply all three when enabled.",
    "PROTOCOLIA_SCOPED_USERNAME=","PROTOCOLIA_SCOPED_PASSWORD=","PROTOCOLIA_SCOPED_CAPABILITIES=",
    "# S26 local accounts: at least 32 random characters signing account tokens.",
    "PROTOCOLIA_ACCOUNT_SECRET=",
    ...(accountRoles?.bootstrap?["PROTOCOLIA_ACCOUNT_BOOTSTRAP="]:[]),
    "# TEST ONLY: tenant values bound to isolated demo identities; JWT must use signed protocolia_tenant claim.",
    "PROTOCOLIA_TEST_TENANT_MANAGER=","PROTOCOLIA_TEST_TENANT_READER=","PROTOCOLIA_TEST_TENANT_SCOPED=",
    "# RLS-S1: only runtime mode, distinct SQL login per organization; no fallback to migration credentials.",
    "PROTOCOLIA_TENANT_SQL_ROUTING=",
    "PROTOCOLIA_TENANT_SQL_ALPHA_USER=","PROTOCOLIA_TENANT_SQL_ALPHA_PASSWORD=",
    "PROTOCOLIA_TENANT_SQL_BETA_USER=","PROTOCOLIA_TENANT_SQL_BETA_PASSWORD=",
    "# S2 human-jwt-v1: secure four-human SQL LOGIN map injected by operator, not user-controlled.",
    "PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON=",""
  ].join("\n"));
  write("compose.yaml",[
    "services:","  db:","    image: postgres:16.15-alpine",
    "    environment:","      POSTGRES_DB: protocolia",
    "      POSTGRES_USER: protocolia",
    '      POSTGRES_PASSWORD: ${PROTOCOLIA_DB_PASSWORD:?set PROTOCOLIA_DB_PASSWORD}',
    '    volumes: ["protocolia_nest_data:/var/lib/postgresql/data"]',
    "    healthcheck:",
    '      test: ["CMD-SHELL", "pg_isready -U protocolia -d protocolia"]',
    "      interval: 5s","      retries: 15",
    "  app:","    build: .","    ports:",
    '      - "127.0.0.1:${PROTOCOLIA_HOST_PORT:-8080}:8080"',
    "    depends_on:","      db:","        condition: service_healthy",
    "    environment:",'      PORT: "8080"',
    '      PROTOCOLIA_EXECUTION_MODE: ${PROTOCOLIA_EXECUTION_MODE:-legacy}',
    '      PROTOCOLIA_MIGRATION_HANDOFF_ID: ${PROTOCOLIA_MIGRATION_HANDOFF_ID:-}',
    "      PROTOCOLIA_JDBC_URL: postgresql://db:5432/protocolia",
    '      PROTOCOLIA_JDBC_USER: ${PROTOCOLIA_RUNTIME_DB_USER:-protocolia}',
    '      PROTOCOLIA_JDBC_PASSWORD: ${PROTOCOLIA_RUNTIME_DB_PASSWORD:-${PROTOCOLIA_DB_PASSWORD:?set PROTOCOLIA_DB_PASSWORD}}',
    '      PROTOCOLIA_MIGRATION_JDBC_USER: ${PROTOCOLIA_MIGRATION_DB_USER:-}',
    '      PROTOCOLIA_MIGRATION_JDBC_PASSWORD: ${PROTOCOLIA_MIGRATION_DB_PASSWORD:-}',
    '      PROTOCOLIA_AUTH_MODE: ${PROTOCOLIA_AUTH_MODE:-demo}',
    '      PROTOCOLIA_JWT_ISSUER: ${PROTOCOLIA_JWT_ISSUER:-}',
    '      PROTOCOLIA_JWT_AUDIENCE: ${PROTOCOLIA_JWT_AUDIENCE:-}',
    '      PROTOCOLIA_JWT_JWKS_URI: ${PROTOCOLIA_JWT_JWKS_URI:-}',
    '      PROTOCOLIA_JWT_ALLOW_TEST_HTTP: ${PROTOCOLIA_JWT_ALLOW_TEST_HTTP:-false}',
    '      PROTOCOLIA_OIDC_AUTHORIZATION_ENDPOINT: ${PROTOCOLIA_OIDC_AUTHORIZATION_ENDPOINT:-}',
    '      PROTOCOLIA_OIDC_TOKEN_ENDPOINT: ${PROTOCOLIA_OIDC_TOKEN_ENDPOINT:-}',
    '      PROTOCOLIA_OIDC_CLIENT_ID: ${PROTOCOLIA_OIDC_CLIENT_ID:-}',
    '      PROTOCOLIA_OIDC_REDIRECT_URI: ${PROTOCOLIA_OIDC_REDIRECT_URI:-}',
    '      PROTOCOLIA_OIDC_SCOPE: ${PROTOCOLIA_OIDC_SCOPE:-openid profile}',
    '      PROTOCOLIA_OIDC_DISCOVERY_REQUIRED: ${PROTOCOLIA_OIDC_DISCOVERY_REQUIRED:-false}',
    '      PROTOCOLIA_OIDC_ID_TOKEN_REQUIRED: ${PROTOCOLIA_OIDC_ID_TOKEN_REQUIRED:-false}',
    '      PROTOCOLIA_BFF_ENABLED: ${PROTOCOLIA_BFF_ENABLED:-false}',
    '      PROTOCOLIA_BFF_CLEANUP_INTERVAL_MS: ${PROTOCOLIA_BFF_CLEANUP_INTERVAL_MS:-300000}',
    '      PROTOCOLIA_BFF_ENCRYPTION_KEY: ${PROTOCOLIA_BFF_ENCRYPTION_KEY:-}',
    '      PROTOCOLIA_BFF_DECRYPTION_KEYS: ${PROTOCOLIA_BFF_DECRYPTION_KEYS:-}',
    '      PROTOCOLIA_OIDC_BFF_REDIRECT_URI: ${PROTOCOLIA_OIDC_BFF_REDIRECT_URI:-}',
    '      PROTOCOLIA_ALLOW_DEMO_AUTH: ${PROTOCOLIA_ALLOW_DEMO_AUTH:-false}',
    '      PROTOCOLIA_READER_USERNAME: ${PROTOCOLIA_READER_USERNAME:-reader}',
    '      PROTOCOLIA_READER_PASSWORD: ${PROTOCOLIA_READER_PASSWORD:?set PROTOCOLIA_READER_PASSWORD}',
    '      PROTOCOLIA_MANAGER_USERNAME: ${PROTOCOLIA_MANAGER_USERNAME:-manager}',
    '      PROTOCOLIA_MANAGER_PASSWORD: ${PROTOCOLIA_MANAGER_PASSWORD:?set PROTOCOLIA_MANAGER_PASSWORD}',
    '      PROTOCOLIA_SCOPED_USERNAME: ${PROTOCOLIA_SCOPED_USERNAME:-}',
    '      PROTOCOLIA_SCOPED_PASSWORD: ${PROTOCOLIA_SCOPED_PASSWORD:-}',
    '      PROTOCOLIA_SCOPED_CAPABILITIES: ${PROTOCOLIA_SCOPED_CAPABILITIES:-}',
    '      PROTOCOLIA_ACCOUNT_SECRET: ${PROTOCOLIA_ACCOUNT_SECRET:-}',
    ...(accountRoles?.bootstrap?['      PROTOCOLIA_ACCOUNT_BOOTSTRAP: ${PROTOCOLIA_ACCOUNT_BOOTSTRAP:-}']:[]),
    '      PROTOCOLIA_JOB_WORKER: ${PROTOCOLIA_JOB_WORKER:-on}',
    '      PROTOCOLIA_JOB_INTERVAL_MS: ${PROTOCOLIA_JOB_INTERVAL_MS:-1000}',
    '      PROTOCOLIA_TEST_TENANT_MANAGER: ${PROTOCOLIA_TEST_TENANT_MANAGER:-}',
    '      PROTOCOLIA_TEST_TENANT_READER: ${PROTOCOLIA_TEST_TENANT_READER:-}',
    '      PROTOCOLIA_TEST_TENANT_SCOPED: ${PROTOCOLIA_TEST_TENANT_SCOPED:-}',
    '      PROTOCOLIA_TENANT_SQL_ROUTING: ${PROTOCOLIA_TENANT_SQL_ROUTING:-}',
    '      PROTOCOLIA_TENANT_SQL_ALPHA_USER: ${PROTOCOLIA_TENANT_SQL_ALPHA_USER:-}',
    '      PROTOCOLIA_TENANT_SQL_ALPHA_PASSWORD: ${PROTOCOLIA_TENANT_SQL_ALPHA_PASSWORD:-}',
    '      PROTOCOLIA_TENANT_SQL_BETA_USER: ${PROTOCOLIA_TENANT_SQL_BETA_USER:-}',
    '      PROTOCOLIA_TENANT_SQL_BETA_PASSWORD: ${PROTOCOLIA_TENANT_SQL_BETA_PASSWORD:-}',
    '      PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON: ${PROTOCOLIA_S2_HUMAN_SQL_BINDINGS_JSON:-}',
    '      PROTOCOLIA_PROVIDER_SANDBOX_ENABLED: ${PROTOCOLIA_PROVIDER_SANDBOX_ENABLED:-false}',
    '      PROTOCOLIA_PROVIDER_SANDBOX_KEY_HEX: ${PROTOCOLIA_PROVIDER_SANDBOX_KEY_HEX:-}',
    '      PROTOCOLIA_PROVIDER_SANDBOX_KEYS: ${PROTOCOLIA_PROVIDER_SANDBOX_KEYS:-}',
    '      PROTOCOLIA_PROVIDER_INGRESS_JDBC_USER: ${PROTOCOLIA_PROVIDER_INGRESS_DB_USER:-}',
    '      PROTOCOLIA_PROVIDER_INGRESS_JDBC_PASSWORD: ${PROTOCOLIA_PROVIDER_INGRESS_DB_PASSWORD:-}',
    "volumes:","  protocolia_nest_data:",""
  ].join("\n"));
  const result={adapter:"nestjs",irVersion:ir.irVersion,
    sourceSha256:createHash("sha256").update(JSON.stringify(ir)).digest("hex"),
    files:contents.sort(),outcomes:"Generated; tests required"};
  write("protocolia-generation.json",JSON.stringify(result,null,2)+"\n");
  return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [input,openapi,out]=process.argv.slice(2);
  if(!input||!openapi||!out)throw Error("Usage: generate.mjs ir.json openapi.json out");
  const r=generate(JSON.parse(readFileSync(input,"utf8")),
    JSON.parse(readFileSync(openapi,"utf8")),resolve(out));
  console.log("PROTOCOLIA_NEST_PROJECT_GENERATED "+JSON.stringify({files:r.files.length,sourceSha256:r.sourceSha256}));
}
// The reset request names the account by its login; the runtime checks it with the login field's own bounds.
function resetLogin(ir,managed){
  const f=ir.entities.find(e=>e.name===managed.entity)?.fields.find(x=>x.name===managed.login);
  if(f?.type!=="string"||!Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength))throw Error("Managed password reset requires a bounded login field");
  return {field:managed.login,min:f.minLength,max:f.maxLength,...(f.pattern?{pattern:f.pattern}:{})};
}
