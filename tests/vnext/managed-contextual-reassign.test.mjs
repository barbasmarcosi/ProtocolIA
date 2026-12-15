import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualRelations,managedContextualReassignSql,managedContextualReassignsSql,assertManagedContextualReassignSchema} from "../../packages/adapters/managed-contextual-reassign.mjs";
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
const op=ir=>ir.operations.find(o=>o.name==="reassignRecord");
const clone=x=>JSON.parse(JSON.stringify(x));

test("contextual reassignment binds one identity reference on the composed surface",()=>{
 const {ir}=reassignFixture(),relations=bindManagedContextualRelations(ir),[p]=relations.reassigns;
 assert.equal(relations.surface.discovery.lists.length,1);assert.ok(!relations.surfaceIr.operations.some(o=>o.name==="reassignRecord"));
 assert.equal(p.reference,"assigned");assert.deepEqual(p.grant,{capability:"record.assigned",reference:"assigned"});
 assert.deepEqual(p.eligible,["operator"]);assert.equal(p.concurrency,"compareReference");
});

test("contextual reassignment SQL locks the recipient before the resource and answers 404 before recipient conflicts",()=>{
 const {ir}=reassignFixture(),p=managedContextualReassignSql(ir,"reassignRecord"),ddl=p.schema.join("\n");
 assert.equal(p.functionName,"pia_context_reassign_reassign_record");assert.deepEqual(p.lockOrder,["identity","resource"]);
 assert.match(ddl,/CHECK\(from_id<>to_id\)/);
 assert.match(ddl,/"role" IN \('operator'\) FOR SHARE/);
 const order=["'status',401","'status',403","'status',400","FOR SHARE","FOR UPDATE","'status',404","v_row.\"state\"","IS DISTINCT FROM v_expected OR v_to=v_expected OR NOT v_eligible","UPDATE public","INSERT INTO public.protocolia_context_reassign_event"].map(x=>ddl.indexOf(x));
 assert.ok(order.every(i=>i>0));assert.deepEqual([...order].sort((a,b)=>a-b),order);
 const set=ddl.match(/UPDATE public\."record" SET (.*) WHERE/)[1];assert.equal(set,'"assigned"=v_to');
});

test("contextual reassignment rejects non-scope references, shared authority and open descriptors",()=>{
 for(const mutate of [
  (i,s)=>s.reference="summary",(i,s)=>s.reference="code",(i,s)=>s.reference="missing",
  (i,s)=>s.rules=[{capability:"record.assigned",reference:"subject"}],(i,s)=>s.rules=[],
  (i,s)=>s.concurrency="lastWriterWins",(i,s)=>{delete s.concurrency;},(i,s)=>s.extra=1,
  (i,s)=>s.when={field:"state",values:["closed"]},(i,s)=>s.when={field:"assigned",values:["x"]},
  (i,s)=>op(i).capability="record.read",(i,s)=>op(i).capability="record.decide",(i,s)=>op(i).capability="record.request",(i,s)=>op(i).capability="public",(i,s)=>op(i).capability="accounts.manage",
  (i,s)=>i.entities[0].managedIdentity.roles.find(r=>r.role==="operator").capabilities=["record.read","record.assigned","record.decide"],
  (i,s)=>op(i).statuses=[200,400,401,403,404,409],(i,s)=>op(i).method="PATCH",(i,s)=>op(i).path="/api/records/list",
  (i,s)=>op(i).managedContextualEdit={},(i,s)=>op(i).behavior={kind:"managedContextReassign",field:"assigned"}
 ]){const {ir,spec}=reassignFixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualRelations(ir),/Unsupported/);}
});

test("contextual reassignment OpenAPI is three opaque selectors and a bodyless 204",()=>{
 const {ir}=reassignFixture(),sel={type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"};
 const doc={paths:{"/api/records/reassign":{post:{requestBody:{required:true,content:{"application/json":{schema:{type:"object",properties:{target:sel,expected:sel,to:sel},required:["target","expected","to"]}}}},responses:{"204":{},"400":{},"401":{},"403":{},"404":{},"409":{}}}}}};
 assert.equal(assertManagedContextualReassignSchema(ir,"reassignRecord",doc).reference,"assigned");
 const body=d=>d.paths["/api/records/reassign"].post.requestBody.content["application/json"].schema;
 for(const mutate of [d=>body(d).properties.subject=sel,d=>body(d).required=["target","to"],d=>body(d).properties.to={type:"string"},d=>body(d).additionalProperties=true,
  d=>d.paths["/api/records/reassign"].post.responses["204"]={content:{"application/json":{schema:{type:"object"}}}},d=>d.paths["/api/records/reassign"].post.responses["200"]={}]){
  const d=clone(doc);mutate(d);assert.throws(()=>assertManagedContextualReassignSchema(ir,"reassignRecord",d),/Unsupported/);}
});

test("several contextual reassignments share one audit table",()=>{
 const {ir}=reassignFixture();
 ir.operations.push({name:"returnRecord",entity:"Record",method:"POST",path:"/api/records/return",capability:"record.reassign",statuses:[204,400,401,403,404,409],behavior:{kind:"managedContextReassign"},
  managedContextualReassign:{entity:"Record",operation:"returnRecord",reference:"assigned",rules:[{capability:"record.assigned",reference:"assigned"}],concurrency:"compareReference"}});
 const plans=managedContextualReassignsSql(ir);
 assert.deepEqual(plans.map(p=>p.functionName),["pia_context_reassign_reassign_record","pia_context_reassign_return_record"]);
 assert.equal(plans.map(p=>p.schema.join("\n")).join("\n").split("CREATE TABLE").length,2);
 assert.match(plans[0].schema[0],/operation IN \('reassignRecord','returnRecord'\)/);
});
