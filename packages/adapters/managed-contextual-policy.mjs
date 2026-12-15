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

const fail=m=>{throw Error("Unsupported managed contextual policy: "+m);};
const spec=(ir,name,key)=>ir.operations.find(o=>o.name===name)[key];

// Innermost first. `plural` is the field the layered binding exposes, `scope`
// how to reach the bound layer and the contract it was bound against.
export const MANAGED_CONTEXTUAL_FAMILIES=Object.freeze([
 {family:"read",kind:"managedContextRead",key:"managedContextualRead",effect:"read",success:200,body:true,statuses:[200,400,401,403,404],maximum:1,
  layer:b=>b.surface.discovery.lifecycle.profile,plural:"reads",scope:b=>b.surface.discovery.lifecycle.profile.readIr,
  sql:(ir,name)=>managedContextualReadSql(ir,spec(ir,name,"managedContextualRead")),assert:assertManagedContextualReadSchema},
 {family:"transition",kind:"managedContextTransition",key:"managedContextualTransition",effect:"state",success:204,body:false,statuses:[204,400,401,403,404,409],maximum:8,
  layer:b=>b.surface.discovery.lifecycle.profile,plural:"transitions",scope:b=>b.surface.discovery.lifecycle.transitionIr,
  sql:(ir,name)=>managedContextualTransitionSql(ir,spec(ir,name,"managedContextualTransition")),assert:assertManagedContextualTransitionSchema},
 {family:"create",kind:"managedContextCreate",key:"managedContextualCreate",effect:"insert",success:201,body:true,statuses:[201,400,401,403,409],maximum:1,
  layer:b=>b.surface.discovery.lifecycle,plural:"creates",scope:b=>b.surface.discovery.lifecycleIr,
  sql:(ir,name)=>managedContextualCreateSql(ir,spec(ir,name,"managedContextualCreate")),assert:assertManagedContextualCreateSchema},
 {family:"list",kind:"managedContextList",key:"managedContextualList",effect:"read",success:200,body:true,statuses:[200,400,401,403],maximum:4,
  layer:b=>b.surface.discovery,plural:"lists",scope:b=>b.surface.discoveryIr,
  sql:(ir,name,first)=>managedContextualListSql(ir,spec(ir,name,"managedContextualList"),{withTable:first}),assert:assertManagedContextualListSchema},
 {family:"edit",kind:"managedContextEdit",key:"managedContextualEdit",effect:"update",success:200,body:true,statuses:[200,400,401,403,404,409],maximum:4,
  layer:b=>b.surface,plural:"edits",scope:b=>b.surfaceIr,
  sql:(ir,name,first)=>managedContextualEditSql(ir,name,{withTable:first}),assert:assertManagedContextualEditSchema},
 {family:"reassign",kind:"managedContextReassign",key:"managedContextualReassign",effect:"relation",success:204,body:false,statuses:[204,400,401,403,404,409],maximum:4,
  layer:b=>b,plural:"reassigns",scope:(b,ir)=>ir,
  sql:(ir,name,first)=>managedContextualReassignSql(ir,name,{withTable:first}),assert:assertManagedContextualReassignSchema}
].map(f=>Object.freeze(f)));

const KINDS=new Map(MANAGED_CONTEXTUAL_FAMILIES.map(f=>[f.kind,f]));
const KEYS=MANAGED_CONTEXTUAL_FAMILIES.map(f=>f.key);

export function bindManagedContextualPolicy(ir){
 // One generic exclusivity rule for every family: an operation carries at
 // most one contextual descriptor, and it names the family of its behavior.
 for(const o of ir.operations){
  const keys=KEYS.filter(k=>o[k]!==undefined),family=KINDS.get(o.behavior?.kind);
  if(!family&&!keys.length)continue;
  if(!family||keys.length!==1||keys[0]!==family.key||o[family.key]?.operation!==o.name)fail("exact family binding for "+o.name);
  if(o.method!=="POST"||o.path.includes("{")||o.statuses.join(",")!==family.statuses.join(","))fail("wire contract for "+o.name);
 }
 const bound=bindManagedContextualRelations(ir),operations=[];
 for(const family of MANAGED_CONTEXTUAL_FAMILIES){
  const plans=family.layer(bound)[family.plural];
  if(plans.length>family.maximum)fail("too many "+family.family+" operations");
  for(const plan of plans)operations.push({family:family.family,operation:plan.operation,plan,scopeIr:family.scope(bound,ir)});
 }
 const listed=new Set(operations.map(o=>o.operation));
 if(ir.operations.some(o=>KINDS.has(o.behavior?.kind)&&!listed.has(o.name)))fail("unbound contextual operation");
 return {operations,bound};
}

// SQL plans per family, in family order, each asserted against the OpenAPI
// document of the target before its SQL is emitted.
export function managedContextualPolicySql(ir,api){
 const policy=bindManagedContextualPolicy(ir),plans=Object.fromEntries(MANAGED_CONTEXTUAL_FAMILIES.map(f=>[f.family,[]]));
 for(const entry of policy.operations){
  const family=MANAGED_CONTEXTUAL_FAMILIES.find(f=>f.family===entry.family);
  family.assert(entry.scopeIr,entry.operation,api);
  plans[entry.family].push(family.sql(entry.scopeIr,entry.operation,plans[entry.family].length===0));
 }
 return {policy,plans,read:plans.read[0],count:policy.operations.length};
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
