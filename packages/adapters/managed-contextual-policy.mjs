// Declarative policy model for managed contextual operations.
//
// The six contextual families compose as layers: every family is bound
// against the contract without its own operations and without the operations
// of the families outside it, so an inner family can never depend on an outer
// one. The family modules keep the reviewed semantics (validation, SQL and
// schema assertions); this module is the single table that names the layers,
// their wire contract and their order, and the single entry point that
// generators, the compiler and the Passport verifier consume.
import {assertManagedContextualReadSchema,managedContextualReadSql} from "./managed-contextual-read.mjs";
import {assertManagedContextualTransitionSchema,managedContextualTransitionSql} from "./managed-contextual-transition.mjs";
import {assertManagedContextualCreateSchema,managedContextualCreateSql} from "./managed-contextual-create.mjs";
import {assertManagedContextualListSchema,managedContextualListSql} from "./managed-contextual-list.mjs";
import {assertManagedContextualEditSchema,managedContextualEditSql} from "./managed-contextual-edit.mjs";
import {bindManagedContextualRelations,assertManagedContextualReassignSchema,managedContextualReassignSql} from "./managed-contextual-reassign.mjs";
import {bindManagedCatalogs,managedCatalogSql,assertManagedCatalogSchema,CATALOG_STATUSES,CATALOG_KINDS,CATALOG_KEY} from "./managed-catalog.mjs";
import {bindManagedRecords,managedRecordSql,assertManagedRecordSchema,recordParents,RECORD_STATUSES,RECORD_KINDS,RECORD_KEY} from "./managed-record.mjs";
import {bindManagedContextualProfiles,assertManagedContextualProfileSchema,assertManagedContextualUpsertSchema,managedContextualProfileSql,managedContextualUpsertSql} from "./managed-contextual-profile.mjs";

const fail=m=>{throw Error("Unsupported managed contextual policy: "+m);};
const spec=(ir,name,key)=>ir.operations.find(o=>o.name===name)[key];

// Innermost first. `plural` is the field the layered binding exposes, `scope`
// how to reach the bound layer and the contract it was bound against.
export const MANAGED_CONTEXTUAL_FAMILIES=Object.freeze([
 {family:"read",kind:"managedContextRead",key:"managedContextualRead",effect:"read",success:200,body:true,statuses:[200,400,401,403,404],maximum:1,
  layer:b=>b.surface.discovery.lifecycle.profile,plural:"reads",scope:b=>b.surface.discovery.lifecycle.profile.readIr,
  sql:(ir,name,first,audit)=>managedContextualReadSql(ir,spec(ir,name,"managedContextualRead"),audit?{withTable:first,auditOperations:audit.operations}:undefined),assert:assertManagedContextualReadSchema},
 {family:"transition",kind:"managedContextTransition",key:"managedContextualTransition",effect:"state",success:204,body:false,statuses:[204,400,401,403,404,409],maximum:8,
  layer:b=>b.surface.discovery.lifecycle.profile,plural:"transitions",scope:b=>b.surface.discovery.lifecycle.transitionIr,
  sql:(ir,name,first,audit)=>managedContextualTransitionSql(ir,spec(ir,name,"managedContextualTransition"),audit?{auditEdges:audit.edges}:undefined),assert:assertManagedContextualTransitionSchema},
 {family:"create",kind:"managedContextCreate",key:"managedContextualCreate",effect:"insert",success:201,body:true,statuses:[201,400,401,403,409],maximum:1,
  layer:b=>b.surface.discovery.lifecycle,plural:"creates",scope:b=>b.surface.discovery.lifecycleIr,
  sql:(ir,name,first,audit)=>managedContextualCreateSql(ir,spec(ir,name,"managedContextualCreate"),audit?{withTable:first,auditOperations:audit.operations}:undefined),assert:assertManagedContextualCreateSchema},
 {family:"list",kind:"managedContextList",key:"managedContextualList",effect:"read",success:200,body:true,statuses:[200,400,401,403],maximum:4,
  layer:b=>b.surface.discovery,plural:"lists",scope:b=>b.surface.discoveryIr,
  sql:(ir,name,first,audit)=>managedContextualListSql(ir,spec(ir,name,"managedContextualList"),audit?{withTable:first,withIndexes:audit.firstOfEntity,auditOperations:audit.operations,auditMaximum:audit.maximum}:{withTable:first}),assert:assertManagedContextualListSchema},
 {family:"edit",kind:"managedContextEdit",key:"managedContextualEdit",effect:"update",success:200,body:true,statuses:[200,400,401,403,404,409],maximum:4,
  layer:b=>b.surface,plural:"edits",scope:b=>b.surfaceIr,
  sql:(ir,name,first,audit)=>managedContextualEditSql(ir,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedContextualEditSchema},
 {family:"reassign",kind:"managedContextReassign",key:"managedContextualReassign",effect:"relation",success:204,body:false,statuses:[204,400,401,403,404,409],maximum:4,
  layer:b=>b,plural:"reassigns",scope:(b,ir)=>ir,
  sql:(ir,name,first,audit)=>managedContextualReassignSql(ir,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedContextualReassignSchema},
 // Account profiles: one record per account, selected by its owner, not by a record key. They bind on their own resource, outside the record layers.
 {family:"profile",kind:"managedContextProfile",key:"managedContextualProfile",effect:"read",success:200,body:true,statuses:[200,400,401,403,404],maximum:2,
  bind:ir=>bindManagedContextualProfiles(ir).profile,
  sql:(ir,name,first,audit)=>managedContextualProfileSql(ir,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedContextualProfileSchema},
 {family:"upsert",kind:"managedContextUpsert",key:"managedContextualUpsert",effect:"upsert",success:200,body:true,statuses:[200,400,401,403,404,409],maximum:2,
  bind:ir=>bindManagedContextualProfiles(ir).upsert,
  sql:(ir,name,first,audit)=>managedContextualUpsertSql(ir,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedContextualUpsertSchema},
 // Administered catalogs: records owned by no account, managed by a held capability. They bind on their own resource, outside the record layers.
 ...Object.entries({catalog_create:"insert",catalog_view:"read",catalog_list:"read",catalog_edit:"update",catalog_delete:"delete"}).map(([family,effect])=>({
  family,kind:CATALOG_KINDS[family],key:CATALOG_KEY,effect,success:CATALOG_STATUSES[family][0],body:family!=="catalog_delete",statuses:[...CATALOG_STATUSES[family]],maximum:4,
  bind:ir=>bindManagedCatalogs(ir)[family],
  sql:(ir,name,first,audit)=>managedCatalogSql(ir,family,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedCatalogSchema(family)})),
 // Authored records: one account writes a record about another (its subject). They bind on their own resource, outside the record layers.
 ...Object.entries({record_create:"insert",record_view:"read",record_list:"read",record_edit:"update",record_delete:"delete"}).map(([family,effect])=>({
  family,kind:RECORD_KINDS[family],key:RECORD_KEY,effect,success:RECORD_STATUSES[family][0],body:family!=="record_delete",statuses:[...RECORD_STATUSES[family]],maximum:4,
  bind:ir=>bindManagedRecords(ir)[family],
  sql:(ir,name,first,audit)=>managedRecordSql(ir,family,name,{withTable:first,...(audit?{auditOperations:audit.operations}:{})}),assert:assertManagedRecordSchema(family)}))
].map(f=>Object.freeze(f)));

const KINDS=new Map(MANAGED_CONTEXTUAL_FAMILIES.map(f=>[f.kind,f]));
const KEYS=[...new Set(MANAGED_CONTEXTUAL_FAMILIES.map(f=>f.key))];
const isContextual=o=>KINDS.has(o.behavior?.kind)||KEYS.some(k=>o[k]!==undefined);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
// Contextual resources one managed identity may govern. Each resource is a
// slice: the identity, that resource and the non-contextual operations. The
// family modules bind every slice exactly as they bind a single-resource
// contract, so a resource can never borrow another resource's grants.
export const MANAGED_CONTEXTUAL_RESOURCE_MAXIMUM=8;

function contextualSlices(ir){
 const names=[...new Set(ir.operations.filter(isContextual).map(o=>o.entity))];
 if(names.length>MANAGED_CONTEXTUAL_RESOURCE_MAXIMUM)fail("too many contextual resources");
 // A child record's parent is checked against the parent's own create operation before resources are sliced apart.
 recordParents(ir);
 if(names.length<=1)return [{entity:names[0],ir}];
 const governed=new Set(names);
 // A record resource also reads the birth dates its age bands name and the parent
 // records it belongs to (entities only: their operations, and so their grants, stay
 // in their own slice).
 const parentOf=o=>ir.entities.find(e=>e.name===o.entity)?.fields?.find(f=>f.name===o[RECORD_KEY]?.parent?.field)?.reference?.target;
 const reads=name=>new Set(ir.operations.filter(o=>o.entity===name).flatMap(o=>[o[RECORD_KEY]?.bands?.birth?.entity,parentOf(o)]).filter(Boolean));
 return names.map(name=>({entity:name,ir:{...ir,entities:ir.entities.filter(e=>e.name===name||!governed.has(e.name)||reads(name).has(e.name)),
  operations:ir.operations.filter(o=>!isContextual(o)||o.entity===name)}}));
}

export function bindManagedContextualPolicy(ir){
 // One generic exclusivity rule for every family: an operation carries at
 // most one contextual descriptor, and it names the family of its behavior.
 for(const o of ir.operations){
  const keys=KEYS.filter(k=>o[k]!==undefined),family=KINDS.get(o.behavior?.kind);
  if(!family&&!keys.length)continue;
  if(!family||keys.length!==1||keys[0]!==family.key||o[family.key]?.operation!==o.name)fail("exact family binding for "+o.name);
  if(o.method!=="POST"||o.path.includes("{")||o.statuses.join(",")!==family.statuses.join(","))fail("wire contract for "+o.name);
 }
 const slices=contextualSlices(ir).map(slice=>({...slice,bound:bindManagedContextualRelations(slice.ir)})),operations=[];
 for(const family of MANAGED_CONTEXTUAL_FAMILIES)for(const slice of slices){
  const plans=family.bind?family.bind(slice.ir):family.layer(slice.bound)[family.plural];
  if(plans.length>family.maximum)fail("too many "+family.family+" operations");
  for(const plan of plans){
   if(slices.length>1&&plan.entity!==slice.entity)fail("operation bound outside its resource "+plan.operation);
   operations.push({family:family.family,operation:plan.operation,plan,scopeIr:family.bind?slice.ir:family.scope(slice.bound,slice.ir)});
  }
 }
 const listed=new Set(operations.map(o=>o.operation));
 if(ir.operations.some(o=>KINDS.has(o.behavior?.kind)&&!listed.has(o.name)))fail("unbound contextual operation");
 // Across resources, every route and every SQL function name stays distinct.
 const routes=operations.map(o=>ir.operations.find(x=>x.name===o.operation).path.toLowerCase());
 const functions=operations.map(o=>o.family+":"+snake(o.operation));
 if(new Set(routes).size!==routes.length||new Set(functions).size!==functions.length)fail("distinct contextual routes and functions");
 return {operations,bound:slices[0].bound,resources:slices.map(s=>s.entity).filter(Boolean)};
}

// SQL plans per family, in family order, each asserted against the OpenAPI
// document of the target before its SQL is emitted.
export function managedContextualPolicySql(ir,api){
 const policy=bindManagedContextualPolicy(ir),plans=Object.fromEntries(MANAGED_CONTEXTUAL_FAMILIES.map(f=>[f.family,[]]));
 // With several resources each family still owns one audit table, created by
 // its first operation, whose closed checks name the operations of every resource.
 const shared=policy.resources.length>1;
 for(const entry of policy.operations){
  const family=MANAGED_CONTEXTUAL_FAMILIES.find(f=>f.family===entry.family);
  family.assert(entry.scopeIr,entry.operation,api);
  const peers=policy.operations.filter(o=>o.family===entry.family).map(o=>o.plan),done=plans[entry.family];
  const audit=shared?{operations:peers.map(p=>p.operation),edges:peers,maximum:Math.max(...peers.map(p=>p.maximum??0)),firstOfEntity:!done.some(p=>p.entity===entry.plan.entity)}:undefined;
  done.push(family.sql(entry.scopeIr,entry.operation,done.length===0,audit));
 }
 return {policy,plans,read:plans.read[0],reads:plans.read,resources:policy.resources,count:policy.operations.length};
}

// The OpenAPI shape each family requires, for compilers that build the
// document from source: a closed JSON body and the family's status set, with
// a JSON body only on the success status of families that return one.
export function managedContextualWireResponses(family,successSchema){
 const f=MANAGED_CONTEXTUAL_FAMILIES.find(x=>x.family===family);
 if(!f)fail("unknown family");
 return Object.fromEntries(f.statuses.map(s=>[String(s),s===f.success&&f.body?{content:{"application/json":{schema:successSchema}}}:{}]));
}

const authority=p=>{
 const out={gate:p.gate,...(p.readGate&&p.readGate!==p.gate?{readGate:p.readGate}:{})};
 const scope=p.rules??(p.actor?[p.actor]:null);
 if(scope)out.scope=scope.map(r=>({capability:r.capability,reference:r.reference}));
 return out;
};
const effectOf=(family,p)=>{
 switch(family){
  case "read":return {fields:[...p.fields]};
  case "list":return {fields:[...p.fields],maximum:p.maximum};
  case "transition":return {field:p.field,from:p.from,to:p.to};
  case "create":return {actor:{...p.actor},assignee:{...p.assignee},initial:{...p.initial},inputs:p.inputs.map(i=>i.name),recipients:[...p.eligible]};
  case "edit":return {fields:p.fields.map(f=>({...f})),projection:[...p.projection]};
  case "reassign":return {reference:p.reference,grant:{...p.grant},recipients:[...p.eligible]};
  case "profile":return {owner:{reference:p.owner,scope:p.scope==="self"?"self":{roles:[...p.scope.roles]}},fields:p.fields.map(f=>f.name)};
  case "upsert":return {owner:{reference:p.owner,scope:p.scope==="self"?"self":{roles:[...p.scope.roles]}},fields:p.fields.map(f=>({...f})),creates:"when absent and unexpected"};
  case "catalog_create":return {natural:p.natural,fields:p.fields.map(f=>({...f}))};
  case "catalog_view":return {fields:[p.key,...p.fields.map(f=>f.name)]};
  case "catalog_list":return {fields:[p.key,...p.fields.map(f=>f.name)],maximum:p.maximum};
  case "catalog_edit":return {natural:p.natural,fields:p.fields.map(f=>({...f})),concurrency:"compareAll"};
  case "catalog_delete":return {concurrency:"compareAll",referenced:"conflict"};
  case "record_create":return {author:p.author,subject:{reference:p.subject,roles:[...p.subjectRoles],...(p.parent?{from:{...p.parent}}:{})},fields:p.fields.map(f=>({...f})),...(p.order?{order:p.order.map(x=>[...x])}:{})};
  case "record_view":return {scope:p.scope,fields:[p.key,p.author,...(p.parent?[p.subject]:[]),...p.fields.map(f=>f.name)]};
  case "record_list":return {scope:p.scope,fields:[p.key,p.author,...(p.parent?[p.subject]:[]),...p.fields.map(f=>f.name)],maximum:p.maximum,...(p.filter?{filter:p.filter}:{})};
  case "record_edit":return {scope:p.scope,fields:p.fields.map(f=>({...f})),concurrency:"compareAll",...(p.parent?{parent:{field:p.parent.field,change:"conflict"}}:{}),...(p.order?{order:p.order.map(x=>[...x])}:{})};
  case "record_delete":return {scope:p.scope,concurrency:"compareAll",referenced:"conflict"};
 }
};

// A serializable, deterministic description of every contextual operation:
// who may call it, over which relational scope, under which precondition and
// concurrency rule, with which effect, answers and audit. It is derived from
// the bound plans only; it carries no SQL and no secrets.
export function managedContextualPolicyModel(ir){
 const {operations}=bindManagedContextualPolicy(ir);
 if(!operations.length)return null;
 const identity=ir.entities.find(e=>e.managedIdentity);
 const roles=(identity?.managedIdentity?.roles??[]).map(r=>({role:r.role,capabilities:new Set(r.capabilities)}));
 const rows=operations.map(({family,operation,plan})=>{
  const f=MANAGED_CONTEXTUAL_FAMILIES.find(x=>x.family===family),a=authority(plan);
  return {operation,family,entity:plan.entity,effect:f.effect,authority:a,
   roles:roles.filter(r=>[a.gate,...(a.readGate?[a.readGate]:[])].every(c=>r.capabilities.has(c))&&(!a.scope?.length||a.scope.some(s=>r.capabilities.has(s.capability)))).map(r=>r.role),
   ...(plan.when?{when:{field:plan.when.field,values:[...plan.when.values]}}:family==="transition"?{when:{field:plan.field,values:[plan.from]}}:{}),
   ...(plan.concurrency?{concurrency:plan.concurrency}:{}),
   change:effectOf(family,plan),statuses:[...f.statuses],success:f.success};
 });
 return {version:"managed-contextual-policy/v1",families:MANAGED_CONTEXTUAL_FAMILIES.map(f=>f.family),operations:rows};
}
