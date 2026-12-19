#!/usr/bin/env node
// R3: deterministic portable documentation derived ONLY from canonical ProtocolIA IR.
// No LLM calls, source edits, external effects or implied business approval.
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,lstatSync} from "node:fs";
import {join,dirname,resolve,relative,sep} from "node:path";
import {fileURLToPath} from "node:url";
import {compileOwnerScopes} from "../../packages/adapters/owner-scope.mjs";
import {compileExactTable} from "../../packages/adapters/exact-table.mjs";
import {validateAtomicCommandBindings} from "../../packages/adapters/atomic-command.mjs";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {relatedDecrementPlans} from "../../packages/adapters/related-collection-candidate.mjs";
import {ownedCollectionPlans} from "../../packages/adapters/owned-collection-mutation-candidate.mjs";
import {validateCreateIntegerBounds} from "../../packages/adapters/create-integer-bounds.mjs";
import {protectedCollectionPlans} from "../../packages/adapters/protected-collection.mjs";
import {selectedReadPlans} from "../../packages/adapters/selected-read.mjs";
import {windowedDistinctAggregatePlans} from "../../packages/adapters/windowed-distinct-aggregate.mjs";
import {rankedWirePlan} from "../../packages/adapters/ranked-command-wire.mjs";
import {bindRankedCollectionCommand} from "../../packages/adapters/ranked-collection-command.mjs";
import {bindPartitionedPendingJob} from "../../packages/adapters/partitioned-pending-job.mjs";
import {versionedDocuments} from "../../packages/adapters/versioning.mjs";
import {resetPlans} from "../../packages/adapters/document-reset.mjs";
import {selfOnlyAccount} from "../../packages/adapters/account-profile.mjs";
import {bindManagedIdentity} from "../../packages/adapters/managed-identity-plan.mjs";
import {bindManagedContextualPolicy,managedContextualPolicyModel} from "../../packages/adapters/managed-contextual-policy.mjs";
import {bindManagedTransactionLog,managedTransactionLogModel} from "../../packages/adapters/managed-transaction-log.mjs";
import {accountRelationshipPlans} from "../../packages/adapters/account-relationships.mjs";
const VALID_ID=/^[A-Za-z][A-Za-z0-9_]{0,79}$/;
const KINDS=new Set("accountRole accountDelete keyAvailable importRecords exportRecords relate unrelate login managedProvision managedLogout managedPasswordChange managedPasswordResetRequest managedPasswordResetComplete managedContextRead managedContextTransition managedContextCreate managedContextList managedTransactionLog managedContextEdit managedContextReassign managedContextProfile managedContextUpsert managedCatalogCreate managedCatalogView managedCatalogList managedCatalogEdit managedCatalogDelete managedRecordCreate managedRecordView managedRecordList managedRecordEdit managedRecordDelete managedAdminView managedAdminList managedAdminUpdate managedAdminDelete currentAccount updateAccount accountProfile accountRelate accountUnrelate resourceRelate resourceUnrelate resourceChildCreate resourceChildList resourceChildDelete resourceTagList resourceFeed reset view selectOne windowedDistinctAggregate rankedTransaction rankedCollectionTransaction partitionedPendingJob atomicCommand atomicHistory exactTablePreview completedOrderDurationPage placeGroupedDocument groupedStockPage receiveFrozenOrder commitPricedDocument lookupExactAdjustment adjustExact create get listPage auditPage inboxPage ackNotification queryPage sumRelated sumDetails reconcileExact replaceDetails patchFields patchTogether atomicIncrement atomicBatchIncrement atomicRelatedDecrement ownedCollectionDelete ownedCollectionReplace transition reassignReference delete batch compute recompute health".split(" "));
const TYPES=new Set(["string","int32","utcDateTime","decimal","boolean","object","list"]);
const ORIGINS=new Set(["explicit_owner","approved_policy","trusted_existing_contract","source_brief_unverified","agent_assumption"]);
const sha=v=>createHash("sha256").update(v).digest("hex");
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function check(x,message){if(!x)throw Error(message);}
function id(x,kind){check(typeof x==="string"&&VALID_ID.test(x),"unsafe "+kind);}
function ordered(xs,key="name"){return [...xs].sort((a,b)=>a[key].localeCompare(b[key],"en"));}
function unique(xs,thing){check(new Set(xs).size===xs.length,"duplicate "+thing);}
function json(x){const canonical=x=>Array.isArray(x)?x.map(canonical):obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;return JSON.stringify(canonical(x),null,2)+"\n";}
function read(path){const s=lstatSync(resolve(path));check(s.isFile()&&!s.isSymbolicLink()&&s.size<4194304,"unsafe file input");return readFileSync(resolve(path));}
export function validateIr(ir){
 check(obj(ir)&&ir.irVersion==="vnext-a0.1","unsupported IR version");id(ir.namespace,"namespace");
 check(Array.isArray(ir.entities)&&ir.entities.length>0&&ir.entities.length<=100,"invalid entities");
 check(Array.isArray(ir.operations)&&ir.operations.length<=600,"invalid operations");
 for(const e of ir.entities){
  id(e.name,"entity");id(e.publicIdentity,"identity");check(Array.isArray(e.fields)&&e.fields.length>0&&e.fields.length<=150,"invalid fields");
  for(const f of e.fields){id(f.name,"field");check(TYPES.has(f.type),"unsupported field type");
   check(typeof f.required==="boolean"&&typeof f.nullable==="boolean","invalid required/nullable");
   if(f.reference){id(f.reference.target,"FK target");check(["restrict","cascade"].includes(f.reference.onDelete),"unsupported FK behavior");check(f.reference.authority===undefined||["read","write","admin"].includes(f.reference.authority),"unsupported reference authority");}
   if(f.initial!==undefined)check(typeof f.initial==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(f.initial),"invalid state");
  }
  unique(e.fields.map(f=>f.name),"fields");check(e.fields.some(f=>f.name===e.publicIdentity),"missing public identity");
 }
 unique(ir.entities.map(e=>e.name),"entities");const names=new Set(ir.entities.map(e=>e.name));
 for(const e of ir.entities)for(const f of e.fields)if(f.reference)check(names.has(f.reference.target),"unresolved FK");
 for(const op of ir.operations){
  id(op.name,"operation");id(op.entity,"operation entity");check(names.has(op.entity),"unknown operation entity");
  validateCreateIntegerBounds(op,ir.entities.find(e=>e.name===op.entity));
  check(obj(op.behavior)&&KINDS.has(op.behavior.kind),"unsupported behavior");
  check(["GET","POST","PUT","PATCH","DELETE"].includes(op.method),"invalid method");
  check(typeof op.path==="string"&&/^\/[A-Za-z0-9_{}\/.-]*$/.test(op.path),"unsafe path");
  check(typeof op.capability==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(op.capability),"invalid capability");
  if(op.behavior.kind==="placeGroupedDocument"){
   const c=op.behavior.groupedPlacement,keys=["enterprise","store","supplier","product","enrollment","stock","storeEnterprise","productSupplier","enrollmentEnterprise","enrollmentSupplier","stockStore","stockProduct","quantity","minimum","maximum","line","batch","orderStore","orderSupplier","orderedAt","lineParent","lineProduct","lineUnits"];
   check(obj(c)&&Object.keys(c).length===keys.length+1&&keys.every(k=>Object.hasOwn(c,k))&&c.profile==="local-grouped-placement-v0"&&op.method==="POST"&&op.capability!=="public","invalid grouped placement metadata");
   for(const k of keys)id(c[k],"grouped placement binding");
   check([c.enterprise,c.store,c.supplier,c.product,c.enrollment,c.stock,c.line].every(n=>names.has(n)),"unresolved grouped placement resources");
  }else check(op.behavior.groupedPlacement===undefined,"unexpected grouped placement metadata");
  if(op.behavior.kind==="exactTablePreview"){
   const c=op.behavior.exactTable;
   check(obj(c)&&Object.keys(c).sort().join(",")==="profile,spec"&&c.profile==="exact-table-v1"&&op.method==="POST"&&op.capability!=="public","invalid exact table metadata");
   compileExactTable(c.spec);
   check(ir.operations.filter(o=>o.entity===op.entity&&o.behavior.kind==="get"&&o.capability===op.capability).length===1,"missing exact table read authority");
  }else check(op.behavior.exactTable===undefined,"unexpected exact table metadata");
  if(op.behavior.kind==="completedOrderDurationPage"){
   const c=op.behavior.durationReport;
   check(obj(c)&&Object.keys(c).sort().join(",")==="placement,profile,receipt"&&c.profile==="local-completed-order-duration-v0"&&op.method==="GET"&&op.capability!=="public","invalid duration report metadata");
   id(c.placement,"placement operation");id(c.receipt,"receipt operation");
   check(ir.operations.some(o=>o.name===c.placement&&o.behavior.kind==="placeGroupedDocument"&&o.behavior.groupedPlacement?.enterprise===op.entity)&&ir.operations.some(o=>o.name===c.receipt&&o.behavior.kind==="receiveFrozenOrder"&&o.behavior.frozenReceipt?.profile==="local-placed-v1"),"unresolved duration sources");
  }else check(op.behavior.durationReport===undefined,"unexpected duration report metadata");
  if(op.behavior.kind==="groupedStockPage"){
   const c=op.behavior.groupedStock,keys=["enterprise","store","stock","enterpriseRef","storeRef","group","quantity"];
   check(obj(c)&&Object.keys(c).length===keys.length+1&&keys.every(k=>Object.hasOwn(c,k))&&c.profile==="grouped-stock-local-v0"&&op.method==="GET"&&op.capability!=="public","invalid grouped stock metadata");
   for(const k of keys)id(c[k],"grouped stock binding");
   check(c.enterprise===op.entity&&[c.enterprise,c.store,c.stock].every(n=>names.has(n)),"unresolved grouped stock resources");
  }else check(op.behavior.groupedStock===undefined,"unexpected grouped stock metadata");
  if(op.behavior.kind==="receiveFrozenOrder"){
   const c=op.behavior.frozenReceipt,keys=c?.profile==="local-placed-v1"?["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","orderedAt","receiptOrder","receivedAt","confirmation"]:["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","state","receiptOrder","reviewedVersion","receivedAt","confirmation"];
   check(obj(c)&&Object.keys(c).length===keys.length+1&&keys.every(k=>Object.hasOwn(c,k))&&["local-frozen-v1","local-placed-v1"].includes(c.profile)&&op.method==="POST"&&op.capability!=="public","invalid frozen receipt metadata");
   for(const k of keys)id(c[k],"frozen receipt binding");
   check([c.order,c.line,c.stock,c.scope].every(n=>names.has(n)),"unresolved frozen receipt resources");
  }else check(op.behavior.frozenReceipt===undefined,"unexpected frozen receipt metadata");
  if(op.behavior.kind==="commitPricedDocument"){
   const c=op.behavior.pricedDocument;
   const keys=["catalogEntity","childEntity","catalogScope","catalogUnits","catalogPrice","documentScope","tender","total","change","parentRef","catalogRef","lineUnits","linePrice","subtotal","rows","maxRows","profile"];
   if(["local-int32-scoped-v1","local-int32-normalized-v2"].includes(c?.profile)){keys.push("scopeEntity","lookupField");if(c.expectedPrice!==undefined)keys.push("expectedPrice");}
   check(obj(c)&&Object.keys(c).length===keys.length&&keys.every(k=>Object.hasOwn(c,k))&&["local-int32-v0","local-int32-scoped-v1","local-int32-normalized-v2"].includes(c.profile)&&c.maxRows===20&&op.method==="POST"&&op.capability!=="public","invalid priced document metadata");
   for(const k of keys.filter(k=>!["maxRows","profile"].includes(k)))id(c[k],"priced document binding");
   const parent=ir.entities.find(e=>e.name===op.entity),catalog=ir.entities.find(e=>e.name===c.catalogEntity),child=ir.entities.find(e=>e.name===c.childEntity);
   check(catalog&&child&&new Set([parent.name,catalog.name,child.name]).size===3,"unresolved priced document entities");
   for(const [entity,bindings] of [[parent,["documentScope","tender","total","change"]],[catalog,["catalogScope","catalogUnits","catalogPrice"]],[child,["parentRef","catalogRef","lineUnits","linePrice","subtotal"]]])
     check(bindings.every(k=>entity.fields.some(f=>f.name===c[k])),"unresolved priced document field");
   if(["local-int32-scoped-v1","local-int32-normalized-v2"].includes(c.profile))check(names.has(c.scopeEntity)&&catalog.fields.some(f=>f.name===c.lookupField)&&
     catalog.fields.find(f=>f.name===c.catalogScope)?.reference?.target===c.scopeEntity&&
     parent.fields.find(f=>f.name===c.documentScope)?.reference?.target===c.scopeEntity,"unresolved priced document scope");
  }else check(op.behavior.pricedDocument===undefined,"unexpected priced document metadata");
  if(op.behavior.kind!=="selectOne")check(op.behavior.select===undefined&&op.behavior.alternatives===undefined,"unexpected selection metadata");
  if(op.behavior.kind!=="reset")check(op.behavior.reset===undefined,"unexpected reset metadata");
  if(op.behavior.kind==="transition")check([op.behavior.from,op.behavior.to].every(s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(s)),"invalid transition");
 }
 unique(ir.operations.map(op=>op.name),"operations");bindManagedIdentity(ir);bindManagedContextualPolicy(ir);bindManagedTransactionLog(ir);for(const e of ir.entities.filter(e=>e.account?.identityMode==="generated"&&e.managedIdentity===undefined))selfOnlyAccount(ir,e);accountRelationshipPlans(ir);protectedCollectionPlans(ir);selectedReadPlans(ir);windowedDistinctAggregatePlans(ir);for(const op of ir.operations){if(op.behavior.kind==="rankedTransaction")rankedWirePlan(ir,op.name);else if(op.behavior.kind==="rankedCollectionTransaction")bindRankedCollectionCommand(ir,op.name);else if(op.behavior.kind==="partitionedPendingJob")bindPartitionedPendingJob(ir,op.name);else check(op.behavior.spec===undefined,"orphan ranked transaction spec");}versionedDocuments(ir);resetPlans(ir);validateAtomicCommandBindings(ir);batchIncrementPlans(ir);relatedDecrementPlans(ir);ownedCollectionPlans(ir);if(ir.entities.some(e=>e.resourceAlias!==undefined||e.resourceMembership!==undefined||e.resourceChildren!==undefined||e.fields.some(f=>f.assignedReviewer!==undefined||f.ownerManaged&&f.reference))||ir.operations.some(o=>["resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind)))compileOwnerScopes(ir);return ir;
}
function claims(map,ir){
 if(map===undefined)return [];
 check(obj(map)&&map.schemaVersion==="protocolia-requirements/v1"&&Array.isArray(map.requirements)&&map.requirements.length<=1000,"invalid requirements");
 const known=new Set(ir.operations.map(o=>o.name));const all=[];
 for(const r of map.requirements){
  check(obj(r)&&typeof r.id==="string"&&/^[A-Z][A-Z0-9-]{1,50}$/.test(r.id),"invalid requirement ID");all.push(r.id);
  check(typeof r.text==="string"&&r.text.length>0&&r.text.length<=1000,"invalid requirement text");
  check(ORIGINS.has(r.origin),"invalid origin");
  check(Array.isArray(r.evidenceRefs)&&r.evidenceRefs.length<=20&&r.evidenceRefs.every(x=>typeof x==="string"&&x.length>0&&x.length<256),"invalid evidence");
  check(Array.isArray(r.operations)&&r.operations.length<=100,"invalid mapped operations");unique(r.operations,"mapped operations");
  for(const op of r.operations)check(known.has(op),"unknown mapped operation");
  if(r.origin==="agent_assumption")check(r.operations.length===0,"AI assumption cannot claim executable coverage");
 }
 unique(all,"requirements");return ordered(map.requirements,"id");
}
function decisionClaims(doc){
 if(doc===undefined)return [];
 check(obj(doc)&&doc.schemaVersion==="protocolia-decision-ledger/v0.1"&&doc.authority==="SELF_DECLARED_UNVERIFIED"&&
   typeof doc.sourceSha256==="string"&&/^[0-9a-f]{64}$/.test(doc.sourceSha256)&&
   Array.isArray(doc.decisions)&&doc.decisions.length<=100,"invalid decision ledger");
 const types=new Set(["reversible_technical","material_business","security_privilege","external_effect","destructive_change"]);
 const states=new Set(["resolved","unresolved","provisional"]);
 const ids=[];
 for(const d of doc.decisions){
  check(obj(d)&&typeof d.id==="string"&&/^[A-Z][A-Z0-9-]{1,50}$/.test(d.id),"invalid decision ID");ids.push(d.id);
  check(typeof d.question==="string"&&d.question.trim().length>0&&d.question.length<=1000,"invalid decision question");
  check(types.has(d.classification)&&states.has(d.state),"unknown classification/state");
  check(typeof d.affectsSupported==="boolean"&&ORIGINS.has(d.origin),"invalid decision origin/scope");
  check(Array.isArray(d.evidenceRefs)&&d.evidenceRefs.length<=20&&d.evidenceRefs.every(x=>typeof x==="string"&&x.length>0&&x.length<=200),"invalid decision references");
  if(d.decision!==undefined)check(typeof d.decision==="string"&&d.decision.trim().length>0&&d.decision.length<=500,"invalid proposed decision");
  if(d.state==="resolved")check(typeof d.decision==="string"&&d.origin!=="agent_assumption"&&d.evidenceRefs.length>0,"resolved decision lacks declared evidence");
  if(d.state==="provisional")check(d.classification==="reversible_technical"&&d.origin==="agent_assumption","unsafe provisional decision");
 }
 unique(ids,"decisions");return ordered(doc.decisions,"id");
}
function plain(v){return String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/[\r\n]/g," ").replace(/\x60/g,"\\x60").replace(/\|/g,"\\|");}
function filesFor(ir,h,rs,rh,ds,dh){
 const entities=ordered(ir.entities),ops=ordered(ir.operations);
 const er=["erDiagram"],edges=[];
 for(const e of entities)for(const f of ordered(e.fields))if(f.reference)edges.push("  "+f.reference.target+" "+(f.required&&!f.nullable?"||--o{":"o|--o{")+" "+e.name+" : \""+f.name+"\"");
 er.push(...edges.sort());
 for(const e of entities){er.push("  "+e.name+" {");for(const f of ordered(e.fields))er.push("    "+f.type+" "+f.name+(f.name===e.publicIdentity?" PK":f.reference?" FK":f.unique?" UK":""));er.push("  }");}
 const states=["stateDiagram-v2"],trans=ops.filter(op=>op.behavior.kind==="transition");
 if(!trans.length)states.push("  %% No declared finite-state transitions.");
 for(const op of trans)states.push("  "+op.entity+"_"+op.behavior.from.replaceAll("-","_")+" --> "+op.entity+"_"+op.behavior.to.replaceAll("-","_")+": "+op.name);
 const policy=managedContextualPolicyModel(ir);
 const policyDoc=policy?["# Contextual authority policy","",
  "Derived from the bound IR plans. It states what the generated SQL functions enforce; it is not observed production behavior.","",
  "| Operation | Family | Effect | Gate | Read gate | Relational scope | Precondition | Concurrency | Roles | Success |","|---|---|---|---|---|---|---|---|---|---|",
  ...policy.operations.map(o=>"| "+[o.operation,o.family,o.effect,o.authority.gate,o.authority.readGate??"—",
   (o.authority.scope??[]).map(s=>s.capability+" via "+s.reference).join(", ")||"—",
   o.when?o.when.field+" in "+o.when.values.join("/"):"—",o.concurrency??"—",o.roles.join(", ")||"none",String(o.success)].join(" | ")+" |"),"",
  "Answers, where the family declares them: 401 without a session, 403 without the gate, 400 for a body outside the closed schema, 404 when the caller has no relational scope on the resource, 409 for a precondition or concurrency conflict. Machine-readable form: contextual-policy.json.",""]:null;
 const transactionLog=managedTransactionLogModel(ir);
 const logDoc=transactionLog?["# Transaction log","",
  "Derived from the bound IR. Every contextual call writes one entry in the same transaction as its audit row; the read below is logged under its own code. It states what the generated SQL enforces; it is not observed production behavior.","",
  "| Code | Operation | Family | Secondary account | Visible to secondary |","|---|---|---|---|---|",
  "| "+[transactionLog.code,transactionLog.operation,"own-log read","—","no"].join(" | ")+" |",
  ...transactionLog.entries.map(e=>"| "+[e.code,e.operation,e.family,e.secondary?e.secondary.join(" or "):"—",e.secondaryViewable?"yes":"no"].join(" | ")+" |"),"",
  ...(transactionLog.identityEvents?["## Identity events","","Written from the managed identity's own audit rows, in the same transaction.","","| Code | Event | Entry belongs to | Visible to secondary |","|---|---|---|---|",
   ...transactionLog.identityEvents.map(e=>"| "+[e.code,e.event,e.primary==="required"?"the account":e.primary==="optional"?"the account when known, otherwise the origin digest":"the origin digest (no account reads it)",e.secondaryViewable?"yes":"no"].join(" | ")+" |"),""]:[]),
  ...(transactionLog.notifications?["## Notifications","",
   "Each listed event queues one message in the engine's outbox, in the same transaction, and logs it under its own code for the recipient. The address is the "+transactionLog.notifications.mailbox.address+" of the recipient's own "+transactionLog.notifications.mailbox.entity+" record (by "+transactionLog.notifications.mailbox.owner+"); without one the message is kept as unaddressed. The engine delivers nothing: the outbox is the record of what would be sent, and no message carries a credential.","",
   "| Code | Message | Raised by | Recipient | Subject |","|---|---|---|---|---|",
   ...transactionLog.notifications.rules.map(r=>"| "+[r.code,r.name,r.on.join(", "),r.recipient==="primary"?"the account of the entry":"the secondary account of the entry",r.subject].join(" | ")+" |"),""]:[]),
  "Every signed-in role reads its own entries through "+transactionLog.operation+" (gate "+transactionLog.gate+"): entries it made, and entries about it that are visible to it. Machine-readable form: transaction-log.json.",""]:null;
 const intro=[
  "# Project Passport — "+ir.namespace,"",
  "> Generated from TypeSpec canonical IR. No deployment, tests or owner intentions are certified.","",
  "## Model","","- IR SHA-256: "+h,"- IR schema: "+ir.irVersion,
  "- Requirements map: "+(rh?"provided, assertions not independently verified":"absent"),
  "- Decision ledger: "+(dh?"provided (self-declared only)":"absent (rationale UNKNOWN)"),
  "- Entities: "+entities.length+"; operations: "+ops.length+".",
  "- Public identities: "+entities.map(e=>e.name+"."+e.publicIdentity).join(", "),"",
  "## Read next","","- [Domain entities](docs/domain/entities.md)","- [Operations and permissions](docs/domain/operations.md)",
  "- [ER diagram](docs/architecture/data-model.mmd)","- [State diagram](docs/architecture/states.mmd)",
  "- [Traceability](docs/traceability.json)","- [Decision ledger](docs/domain/decisions.md)","- [Operations and limitations](docs/operations/README.md)",
  ...(policy?["- [Contextual authority policy](docs/security/contextual-policy.md)"]:[]),
  "- [Agent handoff](AGENTS.md)","",
  "## Not recoverable solely from IR","","- Business rationale and human decision history.",
  "- Actual DB/HTTP/browser test outcomes, deployed IAM, backups, migrations or bank settlement.",
  "- Verified C4 container/deployment topology. Do not invent it.",""];
 const entityDoc=["# Entities","","These declarations describe intent in IR, not observed production enforcement.",""];
 for(const e of entities){entityDoc.push("## "+e.name,"","Identity: "+e.publicIdentity,"",
  ...(e.accessGrant?["Shared access grant: gives "+e.accessGrant.principal+" the level in "+e.accessGrant.level+" on "+e.accessGrant.resource+" (read < write < admin)"+
    (e.accessGrant.roles?"; roles: "+Object.entries(e.accessGrant.roles).map(([r,l])=>r+" = "+l).join(", "):"")+".",""]:[]),
  ...(e.accessVia?["Shared access: reached through "+e.accessVia.field+"; its level is the level on that record.",""]:[]),
  "| Field | Type | Required | Nullable | Constraints |","|---|---|---|---|---|");
  for(const f of ordered(e.fields)){
   const c=[];if(f.unique)c.push("unique");if(f.reference)c.push("FK "+f.reference.target+" ("+f.reference.onDelete+(f.reference.authority?", needs "+f.reference.authority+" on it":"")+")");
   if(f.initial!==undefined)c.push("initial "+f.initial);
   for(const n of ["min","max","minLength","maxLength"])if(f[n]!==undefined)c.push(n+" "+f[n]);
   if(f.decimal)c.push("exact decimal "+f.decimal.precision+","+f.decimal.scale);
   if(f.type==="object")c.push("embedded value ("+f.shape.map(x=>x.name+(x.type==="object"?" {"+x.shape.map(y=>y.name).join(", ")+"}":"")).join(", ")+")");
   if(f.type==="list"){c.push("ordered list of "+f.items.type+(f.items.choices?" choice":"")+", at most "+f.maxItems+(f.minItems?", at least "+f.minItems:""));
    if(f.distinctItems)c.push("distinct items");if(f.referenceList)c.push("links "+f.referenceList.target+"."+f.referenceList.key+" ("+f.referenceList.mode+")");}
   if(f.computedSum)c.push("computed sum");if(f.readLevel)c.push("answered only from shared level "+f.readLevel);if(f.ownerManaged)c.push("owner-managed");if(f.assignedReviewer)c.push("assigned reviewer with independent decision grant");
   entityDoc.push("| "+f.name+" | "+f.type+" | "+(f.required?"yes":"no")+" | "+(f.nullable?"yes":"no")+" | "+c.join("; ")+" |");
  }entityDoc.push("");
 }
 const operationDoc=["# Operations","","Declared routes and capabilities, not verified HTTP results.","",
  "| Name | Route | Entity | Behavior | Capability |","|---|---|---|---|---|"];
 for(const op of ops)operationDoc.push("| "+op.name+" | "+op.method+" "+op.path+" | "+op.entity+" | "+op.behavior.kind+(op.behavior.kind==="transition"?" ("+op.behavior.from+" → "+op.behavior.to+")":"")+" | "+op.capability+(op.accessLevel?" (needs shared level "+op.accessLevel+")":"")+" |");
 // F3: an extension is owner-provided code, never native generation.
 for(const op of ops.filter(op=>op.behavior.kind==="compute")){
  const x=op.behavior.extension,list=fs=>fs.map(f=>f.name+" ("+f.type+(f.required?"":", optional")+")").join(", ");
  operationDoc.push("","### "+op.name+" — EXTENDED, not native","","- Extension: "+x.name+" "+x.version+", implemented by trusted owner code in extensions/ (one implementation per target), outside the generated tree.",
   "- Input: "+list(x.input)+"; output: "+list(x.output)+". The generated layer checks both; the implementation sees only the input and no database.",
   "- No sandbox is claimed: the implementation runs in the application process with the owner's trust.");
 }
 for(const op of ops.filter(op=>op.behavior.kind==="commitPricedDocument")){
  const c=op.behavior.pricedDocument;
  operationDoc.push("","### "+op.name+" — bounded local priced document","","- Profile: "+c.profile+"; maximum input rows: "+c.maxRows+".","- Catalog: "+c.catalogEntity+"; document: "+op.entity+"; lines: "+c.childEntity+".","- Server values: "+[c.total,c.change,c.linePrice,c.subtotal].join(", ")+".","- Atomicity, authorization, migration safety and runtime acceptance require independent verification.");
 }
 operationDoc.push("");
 const decisionsDoc=["# Domain decisions and unresolved questions","","Candidate-supplied assertions; NOT authenticated owner intent or automatically implemented features.",""];
 if(!dh)decisionsDoc.push("No decision ledger supplied. Business rationale remains UNKNOWN.","");
 for(const d of ds)decisionsDoc.push("## "+plain(d.id)+" — "+plain(d.state),"",
   "**Question:** "+plain(d.question),"","**Classification:** "+plain(d.classification),"",
   "**Affects supported slice:** "+(d.affectsSupported?"yes":"no"),"",
   "**Declared origin, unverified:** "+plain(d.origin),"",
   "**Candidate decision:** "+(d.decision?plain(d.decision):"UNKNOWN / unresolved"),"",
   "**Evidence references, unauthenticated:** "+(d.evidenceRefs.length?d.evidenceRefs.map(plain).join(", "):"none"),"");
 const trace={schemaVersion:"protocolia-passport-trace/v0.1",irSha256:h,traceAuthority:"DECLARED_UNVERIFIED",requirementMappingProvided:!!rh,
  requirements:rs.map(r=>({id:r.id,text:r.text,origin:r.origin,evidenceRefs:r.evidenceRefs,operations:[...r.operations].sort(),verification:"NOT_RUN"})),
  unmappedOperations:ops.filter(o=>!rs.some(r=>r.operations.includes(o.name))).map(o=>o.name),
  caveat:"Mappings are assertions, not authenticated owner approval or independent test evidence."};
 const operationGuide=["# Operating and evolving the application","","This Passport does not certify production readiness.","",
  "1. Locate the TypeSpec sources, generated app and build metadata; compare IR hashes.",
  "2. Follow the generated app runbook; hostnames, secrets, infrastructure and credentials are not inferred here.",
  "3. Execute independent DB, HTTP and browser conformance on the appropriate target.",
  "4. Rehearse checkpoint/restore and safe migration before modifying a populated database.",
  "5. Regenerate Passport in a fresh empty folder. Verify refuses source or documentation drift.",
  "6. When reasons for a decision are missing, record UNKNOWN; do not infer them from code.",""];
 const agents=["# Agent handoff","","Begin at PROJECT_PASSPORT.md and docs/traceability.json. Then read TypeSpec/IR and independent test results.","",
  "TypeSpec is authoritative for supported executable behavior; generated docs are projections, not proof.",
  "No conversation transcript is required to navigate these files, but unknown rationale remains unknown.",
  "Before edits: review domain constraints, permissions, regression and migration risks.",
  "Never deploy, export private data, process real payments or destructively migrate without scoped permission.",""];
 return new Map([
  ["PROJECT_PASSPORT.md",intro.join("\n")+"\n"],
  ["docs/domain/entities.md",entityDoc.join("\n")+"\n"],
  ["docs/domain/operations.md",operationDoc.join("\n")+"\n"],
  ["docs/domain/decisions.md",decisionsDoc.join("\n")+"\n"],
  ["docs/architecture/data-model.mmd",er.join("\n")+"\n"],
  ["docs/architecture/states.mmd",states.join("\n")+"\n"],
  ["docs/traceability.json",json(trace)],
  ["docs/operations/README.md",operationGuide.join("\n")+"\n"],
  ["AGENTS.md",agents.join("\n")+"\n"],
  ...(policy?[["docs/security/contextual-policy.json",json(policy)],["docs/security/contextual-policy.md",policyDoc.join("\n")+"\n"]]:[]),
  ...(transactionLog?[["docs/security/transaction-log.json",json(transactionLog)],["docs/security/transaction-log.md",logDoc.join("\n")+"\n"]]:[])
 ]);
}
function expected(irPath,mappingPath,decisionsPath){
 const bytes=read(irPath),ir=validateIr(JSON.parse(bytes.toString("utf8")));
 const mbytes=mappingPath?read(mappingPath):null;
 const dbytes=decisionsPath?read(decisionsPath):null;
 const req=mbytes?claims(JSON.parse(mbytes.toString("utf8")),ir):[];
 const dec=dbytes?decisionClaims(JSON.parse(dbytes.toString("utf8"))):[];
 const h=sha(bytes),mh=mbytes?sha(mbytes):null,dh=dbytes?sha(dbytes):null,files=filesFor(ir,h,req,mh,dec,dh);
 const lock={schemaVersion:"protocolia-passport/v0.1",generator:"protocolia-passport@0.1.0",
  source:{irSha256:h,requirementsSha256:mh,decisionsSha256:dh},
  files:Object.fromEntries([...files].map(([p,s])=>[p,sha(s)]).sort((a,b)=>a[0].localeCompare(b[0]))),
  limitations:["Unsigned local hash consistency only","No approval or production attestation inferred"]};
 return {files,lock};
}
function location(out,ir,req){const d=resolve(out);check(d!==resolve(ir)&&d!==resolve(req||"__missing__"),"output aliases input");if(existsSync(d))check(lstatSync(d).isDirectory()&&!lstatSync(d).isSymbolicLink(),"unsafe output directory");return d;}
function enumerate(root){const found=[];function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){check(!e.isSymbolicLink(),"symlink artifact");const p=join(dir,e.name);if(e.isDirectory())walk(p);else{check(e.isFile(),"invalid artifact");found.push(relative(root,p).split(sep).join("/"));}}}walk(root);return found.sort();}
export function validatePassportInputs(ir,map,decisions){
 const {lock}=expected(ir,map,decisions);
 return lock.source;
}
export function generatePassport(ir,out,map,decisions){
 const {files,lock}=expected(ir,map,decisions),dest=location(out,ir,map);
 check(!existsSync(dest)||readdirSync(dest).length===0,"output directory must be empty");
 if(!existsSync(dest))mkdirSync(dest,{recursive:true});
 for(const [p,s] of files){const file=join(dest,p);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,s,{flag:"wx"});}
 writeFileSync(join(dest,"protocolia-passport.lock.json"),json(lock),{flag:"wx"});
 return {status:"GENERATED_NOT_ATTESTED",files:files.size,irSha256:lock.source.irSha256};
}
export function verifyPassport(ir,out,map,decisions){
 const {files,lock}=expected(ir,map,decisions),dest=location(out,ir,map);
 check(existsSync(dest)&&lstatSync(dest).isDirectory(),"Passport missing");
 check(JSON.stringify(enumerate(dest))===JSON.stringify([...files.keys(),"protocolia-passport.lock.json"].sort()),"missing or unexpected artifact");
 for(const [p,s] of files)check(sha(read(join(dest,p)))===sha(s),"Passport drift: "+p);
 check(read(join(dest,"protocolia-passport.lock.json")).toString("utf8")===json(lock),"stale Passport manifest");
 return {status:"PASS_PORTABLE_INTEGRITY_ONLY",files:files.size,irSha256:lock.source.irSha256};
}
export function main(argv){
 check(["generate","verify"].includes(argv[0]),"usage: project-passport.mjs generate|verify --ir <ir.json> --out <dir> [--requirements <map.json>] [--decisions <ledger.json>]");
 const a={};for(let i=1;i<argv.length;i+=2){check(["--ir","--out","--requirements","--decisions"].includes(argv[i])&&argv[i+1]&&!a[argv[i]],"unexpected option");a[argv[i]]=argv[i+1];}
 check(a["--ir"]&&a["--out"],"missing --ir or --out");
 const result=argv[0]==="generate"?generatePassport(a["--ir"],a["--out"],a["--requirements"],a["--decisions"]):verifyPassport(a["--ir"],a["--out"],a["--requirements"],a["--decisions"]);
 process.stdout.write(json(result));return 0;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{process.exitCode=main(process.argv.slice(2));}
 catch(e){process.stderr.write("PROJECT_PASSPORT_REJECTED: "+String(e.message).slice(0,180)+"\n");process.exitCode=1;}
}
