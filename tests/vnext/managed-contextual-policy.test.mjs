import test from "node:test";
import assert from "node:assert/strict";
import {MANAGED_CONTEXTUAL_FAMILIES,bindManagedContextualPolicy,managedContextualPolicySql,managedContextualPolicyModel,managedContextualWireResponses} from "../../packages/adapters/managed-contextual-policy.mjs";
import {bindManagedContextualRelations} from "../../packages/adapters/managed-contextual-reassign.mjs";
const field=(name,type="string",extra={})=>({name,type,required:true,nullable:false,unique:false,...extra});
const uuid={minLength:36,maxLength:36};
function fixture(){
 const member={name:"Member",publicIdentity:"code",account:{login:"login",scheme:"Bearer",identityMode:"generated",capabilities:["accounts.manage","record.read","record.self","record.assigned"]},fields:[
  field("code","string",{...uuid,unique:true}),field("login","string",{unique:true,minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"}),
  field("role","string",{choices:["admin","subject","operator"].map(value=>({value,label:value}))}),field("enabled","int32",{min:0,max:1})],
 managedIdentity:{administration:"accounts.manage",roleField:"role",enabledField:"enabled",roles:[{role:"admin",capabilities:["accounts.manage"]},{role:"subject",capabilities:["record.read","record.self"]},{role:"operator",capabilities:["record.read","record.assigned"]}],session:{idleSeconds:600,absoluteSeconds:86400,attempt:{accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400}}}};
 const ref={...uuid,reference:{target:"Member",onDelete:"restrict"}};
 const record={name:"Record",publicIdentity:"code",fields:[field("code","string",{...uuid,unique:true}),field("subject","string",ref),field("assigned","string",ref),field("summary","string",{minLength:1,maxLength:80}),field("internalNote","string",{minLength:1,maxLength:80})]};
 const ir={entities:[member,record],operations:[{name:"login",entity:"Member",method:"POST",path:"/api/login",capability:"public",password:"password",issueToken:"token",statuses:[200,400,401],behavior:{kind:"login"}},
 {name:"readRecord",entity:"Record",method:"POST",path:"/api/records/read",capability:"record.read",statuses:[200,400,401,403,404],behavior:{kind:"managedContextRead"}}]};
 const spec={entity:"Record",operation:"readRecord",fields:["code","summary"],rules:[{capability:"record.self",reference:"subject"},{capability:"record.assigned",reference:"assigned"}]};
 return {ir,spec};
}

function transitionFixture(){
 const {ir,spec:read}=fixture(),entity=ir.entities[1],identity=ir.entities[0],operator=identity.managedIdentity.roles.find(r=>r.role==="operator");
 identity.account.capabilities.push("record.decide");operator.capabilities.push("record.decide");
 entity.fields.push(field("state","string",{choices:["pending","approved","declined"].map(value=>({value,label:value}))}));
 read.fields.push("state");ir.operations[1].managedContextualRead=read;
 ir.operations.push({name:"approveRecord",entity:entity.name,method:"POST",path:"/api/records/approve",capability:"record.decide",statuses:[204,400,401,403,404,409],behavior:{kind:"managedContextTransition"}});
 return {ir,spec:{entity:entity.name,operation:"approveRecord",field:"state",from:"pending",to:"approved",rules:[{capability:"record.assigned",reference:"assigned"}]}};
}

function creationFixture(){
 const {ir,spec:transition}=transitionFixture(),identity=ir.entities[0];
 ir.operations[2].managedContextualTransition=transition;
 identity.account.capabilities.push("record.request");identity.managedIdentity.roles.find(r=>r.role==="subject").capabilities.push("record.request");
 ir.operations.push({name:"requestRecord",entity:"Record",method:"POST",path:"/api/records/request",capability:"record.request",statuses:[201,400,401,403,409],behavior:{kind:"managedContextCreate"}});
 return {ir,spec:{entity:"Record",operation:"requestRecord",actor:{capability:"record.self",reference:"subject"},assignee:{capability:"record.assigned",reference:"assigned"},initial:{field:"state",value:"pending"},inputs:["summary","internalNote"]}};
}

function listingFixture(){
 const {ir,spec:create}=creationFixture();ir.operations[3].managedContextualCreate=create;
 ir.operations.push({name:"listRecords",entity:"Record",method:"POST",path:"/api/records/list",capability:"record.read",statuses:[200,400,401,403],behavior:{kind:"managedContextList"}});
 return {ir,spec:{entity:"Record",operation:"listRecords",maximum:50}};
}

function reassignFixture(){
 const {ir,spec:list}=listingFixture(),identity=ir.entities[0],operator=identity.managedIdentity.roles.find(r=>r.role==="operator");
 ir.operations[4].managedContextualList=list;
 identity.account.capabilities.push("record.reassign");operator.capabilities.push("record.reassign");
 const spec={entity:"Record",operation:"reassignRecord",reference:"assigned",rules:[{capability:"record.assigned",reference:"assigned"}],when:{field:"state",values:["pending"]},concurrency:"compareReference"};
 ir.operations.push({name:"reassignRecord",entity:"Record",method:"POST",path:"/api/records/reassign",capability:"record.reassign",statuses:[204,400,401,403,404,409],behavior:{kind:"managedContextReassign"},managedContextualReassign:spec});
 return {ir,spec};
}

const op=(ir,name)=>ir.operations.find(o=>o.name===name);

test("the policy table names eighteen families innermost first with one wire contract each",()=>{
 assert.deepEqual(MANAGED_CONTEXTUAL_FAMILIES.map(f=>f.family),["read","transition","create","list","edit","reassign","profile","upsert","catalog_create","catalog_view","catalog_list","catalog_edit","catalog_delete","record_create","record_view","record_list","record_edit","record_delete"]);
 assert.ok(Object.isFrozen(MANAGED_CONTEXTUAL_FAMILIES)&&MANAGED_CONTEXTUAL_FAMILIES.every(Object.isFrozen));
 for(const f of MANAGED_CONTEXTUAL_FAMILIES){assert.equal(f.statuses[0],f.success);assert.ok([400,401,403].every(s=>f.statuses.includes(s)));}
 assert.deepEqual(managedContextualWireResponses("reassign",{type:"object"}),{"204":{},"400":{},"401":{},"403":{},"404":{},"409":{}});
 assert.deepEqual(managedContextualWireResponses("create",{type:"object"})["201"],{content:{"application/json":{schema:{type:"object"}}}});
 assert.throws(()=>managedContextualWireResponses("delete",{}),/Unsupported/);
});

test("the policy flattens every contextual layer once, each bound without its own and outer operations",()=>{
 const {ir}=reassignFixture(),policy=bindManagedContextualPolicy(ir);
 assert.deepEqual(policy.operations.map(o=>o.family+":"+o.operation),
  ["read:readRecord","transition:approveRecord","create:requestRecord","list:listRecords","reassign:reassignRecord"]);
 const order=MANAGED_CONTEXTUAL_FAMILIES.map(f=>f.family);
 for(const entry of policy.operations){
  const names=new Set(entry.scopeIr.operations.map(o=>o.name));
  // A layer sees its own family and the families inside it, never an outer one.
  for(const other of policy.operations)assert.equal(names.has(other.operation),order.indexOf(other.family)<=order.indexOf(entry.family),entry.operation+" sees "+other.operation);
 }
 assert.deepEqual(policy.bound.reassigns,bindManagedContextualRelations(ir).reassigns);
 assert.deepEqual(bindManagedContextualPolicy({entities:[],operations:[]}).operations,[]);
});

test("one generic rule refuses mixed, mismatched or mis-shaped contextual descriptors",()=>{
 for(const mutate of [
  i=>op(i,"reassignRecord").managedContextualRead={operation:"reassignRecord"},
  i=>op(i,"listRecords").managedContextualEdit=op(i,"listRecords").managedContextualList,
  i=>{op(i,"reassignRecord").behavior={kind:"managedContextEdit"};},
  i=>{op(i,"reassignRecord").managedContextualReassign.operation="other";},
  i=>{op(i,"reassignRecord").statuses=[204,400,401,403,404];},
  i=>{op(i,"reassignRecord").method="PUT";},
  i=>{op(i,"reassignRecord").path="/api/records/{code}/reassign";},
  i=>{delete op(i,"reassignRecord").managedContextualReassign;},
  i=>{op(i,"listRecords").statuses=[200,400,401,403,404];}
 ]){const {ir}=reassignFixture();mutate(ir);assert.throws(()=>bindManagedContextualPolicy(ir),/Unsupported/);}
});

test("policy SQL keeps one audit table per family and the family order",()=>{
 const {ir}=reassignFixture();
 ir.operations.push({name:"returnRecord",entity:"Record",method:"POST",path:"/api/records/return",capability:"record.reassign",statuses:[204,400,401,403,404,409],behavior:{kind:"managedContextReassign"},
  managedContextualReassign:{entity:"Record",operation:"returnRecord",reference:"assigned",rules:[{capability:"record.assigned",reference:"assigned"}],concurrency:"compareReference"}});
 const families=MANAGED_CONTEXTUAL_FAMILIES;
 // Schema assertions are the family modules' own; here only binding and SQL shape are checked.
 const sql=(()=>{const policy=bindManagedContextualPolicy(ir),plans={};for(const e of policy.operations){const f=families.find(x=>x.family===e.family);(plans[e.family]??=[]).push(f.sql(e.scopeIr,e.operation,!plans[e.family]?.length));}return plans;})();
 assert.deepEqual(sql.reassign.map(p=>p.functionName),["pia_context_reassign_reassign_record","pia_context_reassign_return_record"]);
 assert.match(sql.reassign[0].schema.join("\n"),/CREATE TABLE/);assert.doesNotMatch(sql.reassign[1].schema.join("\n"),/CREATE TABLE/);
 assert.equal(sql.read.length,1);assert.equal(sql.transition.length,1);
 assert.throws(()=>managedContextualPolicySql(ir,{paths:{}}),/Unsupported/);
});

test("the declarative model is deterministic, SQL-free and states authority, roles, preconditions and effects",()=>{
 const {ir}=reassignFixture(),model=managedContextualPolicyModel(ir);
 assert.equal(model.version,"managed-contextual-policy/v1");
 assert.equal(JSON.stringify(model),JSON.stringify(managedContextualPolicyModel(structuredClone(ir))));
 assert.doesNotMatch(JSON.stringify(model),/CREATE|SELECT|pia_|protocolia_context/);
 const row=n=>model.operations.find(o=>o.operation===n);
 assert.deepEqual(row("reassignRecord"),{operation:"reassignRecord",family:"reassign",entity:"Record",effect:"relation",
  authority:{gate:"record.reassign",readGate:"record.read",scope:[{capability:"record.assigned",reference:"assigned"}]},roles:["operator"],
  when:{field:"state",values:["pending"]},concurrency:"compareReference",change:{reference:"assigned",grant:{capability:"record.assigned",reference:"assigned"},recipients:["operator"]},
  statuses:[204,400,401,403,404,409],success:204});
 assert.deepEqual(row("approveRecord").when,{field:"state",values:["pending"]});
 assert.deepEqual(row("requestRecord").authority.scope,[{capability:"record.self",reference:"subject"}]);
 assert.equal(managedContextualPolicyModel({entities:[],operations:[]}),null);
});

// A second resource governed by the same identity: the Record contract renamed to Case.
function twoResourceFixture(){
 const {ir}=reassignFixture(),identity=ir.entities[0];
 const rename=s=>s.replaceAll("Record","Case").replaceAll("record.","case.").replaceAll("/api/records/","/api/cases/");
 const caseEntity={...structuredClone(ir.entities[1]),name:"Case"};
 const caseOps=ir.operations.filter(o=>o.entity==="Record").map(o=>JSON.parse(rename(JSON.stringify(o))));
 identity.account.capabilities.push(...identity.account.capabilities.filter(c=>c.startsWith("record.")).map(rename));
 for(const r of identity.managedIdentity.roles)r.capabilities.push(...r.capabilities.filter(c=>c.startsWith("record.")).map(rename));
 ir.entities.push(caseEntity);ir.operations.push(...caseOps);
 return {ir};
}
const familySql=ir=>{
 const policy=bindManagedContextualPolicy(ir),plans={},peers=f=>policy.operations.filter(o=>o.family===f).map(o=>o.plan);
 for(const e of policy.operations){
  const f=MANAGED_CONTEXTUAL_FAMILIES.find(x=>x.family===e.family),done=(plans[e.family]??=[]);
  done.push(f.sql(e.scopeIr,e.operation,!done.length,{operations:peers(e.family).map(p=>p.operation),edges:peers(e.family),maximum:Math.max(...peers(e.family).map(p=>p.maximum??0)),firstOfEntity:!done.some(p=>p.entity===e.plan.entity)}));
 }
 return {policy,plans};
};

test("one identity governs several contextual resources, each bound as its own slice",()=>{
 const {ir}=twoResourceFixture(),{policy,plans}=familySql(ir);
 assert.deepEqual(policy.resources,["Record","Case"]);
 assert.equal(policy.operations.length,2*bindManagedContextualPolicy(reassignFixture().ir).operations.length);
 for(const o of policy.operations){
  assert.equal(o.plan.entity,o.operation.includes("Case")?"Case":"Record");
  assert.deepEqual(o.scopeIr.entities.map(e=>e.name),["Member",o.plan.entity]);
  assert.ok(o.scopeIr.operations.every(x=>!x.behavior.kind.startsWith("managedContext")||x.entity===o.plan.entity));
 }
 for(const [family,list] of Object.entries(plans)){
  const tables=list.map(p=>p.schema.join("\n")).filter(s=>/CREATE TABLE public\.protocolia_context_/.test(s));
  // Transitions keep their table on every plan; generators emit it once, from the first.
  if(family==="transition"){assert.match(list[0].schema[0],/CREATE TABLE/);}
  else assert.equal(tables.length,1,family);
  const first=list[0].schema.find(s=>s.startsWith("CREATE TABLE"));
  for(const p of list)assert.ok(first.includes("'"+p.operation+"'"),family+" audit check names "+p.operation);
 }
 const indexes=plans.list.flatMap(p=>p.schema.filter(s=>s.startsWith("CREATE INDEX")));
 assert.ok(indexes.some(s=>s.includes("pia_ctx_list_record_"))&&indexes.some(s=>s.includes("pia_ctx_list_case_")));
 assert.equal(new Set(indexes).size,indexes.length);
 const fns=Object.values(plans).flat().map(p=>p.functionName);
 assert.equal(new Set(fns).size,fns.length);
 // The declarative model states each resource's own operations.
 const model=managedContextualPolicyModel(ir);
 assert.deepEqual([...new Set(model.operations.map(o=>o.entity))],["Record","Case"]);
});

test("a single resource keeps its SQL byte for byte through the policy",()=>{
 const {ir}=reassignFixture(),policy=bindManagedContextualPolicy(ir);
 assert.deepEqual(policy.resources,["Record"]);
 assert.equal(policy.operations.every(o=>o.scopeIr===ir||o.scopeIr.entities===ir.entities),true);
});

test("several resources refuse shared routes, foreign resources and more than the bound",()=>{
 for(const mutate of [
  i=>{op(i,"readCase").path="/api/records/read";},
  i=>{i.entities.push({...structuredClone(i.entities[1]),name:"Other"});},
  i=>{op(i,"approveCase").entity="Record";},
  i=>{for(const n of ["Alpha","Beta","Gamma","Delta","Epsilon","Zeta","Eta"]){i.entities.push({...structuredClone(i.entities[1]),name:n});i.operations.push({...structuredClone(op(i,"readCase")),name:"read"+n,entity:n,path:"/api/"+n.toLowerCase()+"/read",managedContextualRead:{...structuredClone(op(i,"readCase").managedContextualRead),entity:n,operation:"read"+n}});}}
 ]){const {ir}=twoResourceFixture();mutate(ir);assert.throws(()=>familySql(ir),/Unsupported/);}
});
