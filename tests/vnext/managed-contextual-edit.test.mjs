import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualSurface,managedContextualEditSql,managedContextualEditsSql,assertManagedContextualEditSchema} from "../../packages/adapters/managed-contextual-edit.mjs";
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

// Typed fixture: read and transition only, because contextual creation maps closed string inputs.
function editFixture(){
 const {ir,spec:transition}=transitionFixture(),identity=ir.entities[0],record=ir.entities[1];
 ir.operations[2].managedContextualTransition=transition;
 identity.account.capabilities.push("record.amend");identity.managedIdentity.roles.find(r=>r.role==="subject").capabilities.push("record.amend");
 record.fields.push(field("priority","int32",{min:1,max:5}),field("category","string",{choices:["routine","urgent"].map(value=>({value,label:value}))}));
 ir.operations[1].managedContextualRead.fields.push("priority","category");
 ir.operations.push({name:"amendRecord",entity:"Record",method:"POST",path:"/api/records/amend",capability:"record.amend",statuses:[200,400,401,403,404,409],behavior:{kind:"managedContextEdit"}});
 const spec={entity:"Record",operation:"amendRecord",fields:["summary","priority","category"],rules:[{capability:"record.self",reference:"subject"}],when:{field:"state",values:["pending"]},concurrency:"compareEdited"};
 ir.operations[3].managedContextualEdit=spec;
 return {ir,spec};
}
// Composed fixture: the edit wraps the verified lifecycle and discovery surface.
function composedFixture(){
 const {ir,spec:list}=listingFixture(),identity=ir.entities[0];
 ir.operations[4].managedContextualList=list;
 identity.account.capabilities.push("record.amend");identity.managedIdentity.roles.find(r=>r.role==="subject").capabilities.push("record.amend");
 ir.operations.push({name:"amendRecord",entity:"Record",method:"POST",path:"/api/records/amend",capability:"record.amend",statuses:[200,400,401,403,404,409],behavior:{kind:"managedContextEdit"},
  managedContextualEdit:{entity:"Record",operation:"amendRecord",fields:["summary"],rules:[{capability:"record.self",reference:"subject"}],when:{field:"state",values:["pending"]},concurrency:"compareEdited"}});
 return {ir};
}
const editOp=ir=>ir.operations.find(o=>o.name==="amendRecord");
const clone=x=>JSON.parse(JSON.stringify(x));
function api(ir){
 const s=(type,extra={})=>({type,...extra}),selector=s("string",{minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"});
 const values=()=>({type:"object",properties:{summary:s("string",{minLength:1,maxLength:80}),priority:s("integer",{minimum:1,maximum:5}),category:s("string",{enum:["routine","urgent"]})},required:["summary","priority","category"]});
 const out={type:"object",properties:{code:s("string"),summary:s("string"),state:s("string",{enum:["pending","approved","declined"]}),priority:s("integer"),category:s("string",{enum:["routine","urgent"]})},required:["code","summary","state","priority","category"]};
 return {paths:{"/api/records/amend":{post:{requestBody:{required:true,content:{"application/json":{schema:{type:"object",properties:{target:selector,expected:values(),values:values()},required:["target","expected","values"]}}}},
  responses:{"200":{content:{"application/json":{schema:out}}},"400":{},"401":{},"403":{},"404":{},"409":{}}}}}};
}

test("contextual edit composes the verified lifecycle and discovery surface",()=>{
 const {ir}=composedFixture(),surface=bindManagedContextualSurface(ir);
 assert.equal(surface.discovery.lists.length,1);assert.equal(surface.discovery.lifecycle.creates.length,1);
 assert.ok(!surface.discoveryIr.operations.some(o=>o.name==="amendRecord"));
 assert.deepEqual(surface.edits[0].fields,[{name:"summary",type:"string",min:1,max:80}]);
 // The edit authority must differ from creation authority.
 editOp(ir).capability="record.request";assert.throws(()=>bindManagedContextualSurface(ir),/Unsupported/);
});

test("contextual edit binds explicit typed fields",()=>{
 const {ir}=editFixture(),surface=bindManagedContextualSurface(ir);
 const [p]=surface.edits;
 assert.deepEqual(p.fields,[{name:"summary",type:"string",min:1,max:80},{name:"priority",type:"int32",min:1,max:5},{name:"category",type:"enum",values:["routine","urgent"]}]);
 assert.equal(p.gate,"record.amend");assert.equal(p.readGate,"record.read");assert.equal(p.concurrency,"compareEdited");
 assert.deepEqual(p.projection,["code","summary","state","priority","category"]);
});

test("contextual edit SQL locks, rechecks scope and state, compares the edited values and audits field names only",()=>{
 const {ir}=editFixture(),p=managedContextualEditSql(ir,"amendRecord"),ddl=p.schema.join("\n");
 assert.equal(p.functionName,"pia_context_edit_amend_record");
 assert.match(ddl,/CREATE TABLE public\.protocolia_context_edit_event/);
 assert.match(ddl,/FOR UPDATE;/);
 assert.match(ddl,/r\."subject"=decision->>'account'/);
 assert.match(ddl,/v_row\."state"::text NOT IN \('pending'\) THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(ddl,/IS DISTINCT FROM p_input->'expected'->'summary' OR .*IS DISTINCT FROM p_input->'expected'->'priority' OR .*IS DISTINCT FROM p_input->'expected'->'category' THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(ddl,/BETWEEN 1 AND 5/);assert.match(ddl,/IN \('routine','urgent'\)/);assert.match(ddl,/char_length\(.*BETWEEN 1 AND 80/);
 const set=ddl.match(/UPDATE public\."record" SET (.*) WHERE/)[1];
 assert.deepEqual(set.split(",").map(x=>x.split("=")[0]),['"summary"','"priority"','"category"']);
 assert.doesNotMatch(set,/internal_note|subject|assigned|state|"code"/);
 assert.doesNotMatch(ddl.split("CREATE FUNCTION")[0],/summary|priority|category/);
 // Authorization precedes input inspection; relation lookup precedes the state and value comparison.
 const order=["'status',401","'status',403","'status',400","FOR UPDATE","'status',404","'status',409","UPDATE public","INSERT INTO public.protocolia_context_edit_event"].map(x=>ddl.indexOf(x));
 assert.deepEqual([...order].sort((a,b)=>a-b),order);assert.ok(order.every(i=>i>0));
});

test("contextual edit rejects identity, relation, state, hidden, untyped and unbounded edits",()=>{
 for(const mutate of [
  (i,s)=>s.fields=["code"],(i,s)=>s.fields=["subject"],(i,s)=>s.fields=["assigned"],(i,s)=>s.fields=["state"],(i,s)=>s.fields=["internalNote"],
  (i,s)=>s.fields=[],(i,s)=>s.fields=["summary","summary"],(i,s)=>s.fields=["missing"],(i,s)=>s.fields=Array(9).fill("summary"),
  (i,s)=>{delete s.concurrency;},(i,s)=>s.concurrency="lastWriterWins",(i,s)=>s.extra=true,
  (i,s)=>s.rules=[{capability:"record.assigned",reference:"subject"}],(i,s)=>s.rules=[],(i,s)=>s.rules=[{capability:"record.self",reference:"subject"},{capability:"record.self",reference:"subject"}],
  (i,s)=>s.when={field:"state",values:["closed"]},(i,s)=>s.when={field:"summary",values:["x"]},(i,s)=>s.when={field:"state",values:[]},
  (i,s)=>editOp(i).capability="record.read",(i,s)=>editOp(i).capability="public",(i,s)=>editOp(i).capability="accounts.manage",(i,s)=>editOp(i).capability="record.decide",
  (i,s)=>i.entities[0].managedIdentity.roles.find(r=>r.role==="subject").capabilities=["record.read","record.self"],
  (i,s)=>editOp(i).method="PATCH",(i,s)=>editOp(i).statuses=[200,400,401,403,404],(i,s)=>editOp(i).path="/api/records/read",
  (i,s)=>editOp(i).behavior={kind:"managedContextEdit",field:"summary"},(i,s)=>editOp(i).managedContextualList={},
  (i,s)=>{const f=i.entities[1].fields.find(x=>x.name==="summary");f.maxLength=undefined;},
  (i,s)=>{const f=i.entities[1].fields.find(x=>x.name==="summary");f.nullable=true;},
  (i,s)=>{const f=i.entities[1].fields.find(x=>x.name==="summary");f.unique=true;}
 ]){const {ir,spec}=editFixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualSurface(ir),/Unsupported/);}
});

test("contextual edit OpenAPI must close both value objects and the read projection",()=>{
 const {ir}=editFixture(),doc=api(ir);
 assert.equal(assertManagedContextualEditSchema(ir,"amendRecord",doc).operation,"amendRecord");
 const body=d=>d.paths["/api/records/amend"].post.requestBody.content["application/json"].schema;
 for(const mutate of [
  d=>body(d).properties.values.properties.internalNote={type:"string"},
  d=>body(d).properties.values.required=["summary"],
  d=>body(d).properties.expected.properties.priority.maximum=6,
  d=>body(d).properties.values.properties.category.enum=["routine"],
  d=>body(d).properties.values.properties.summary.pattern="^x$",
  d=>body(d).properties.target.pattern=undefined,
  d=>body(d).additionalProperties=true,
  d=>body(d).properties.extra={type:"string"},
  d=>d.paths["/api/records/amend"].post.responses["422"]={},
  d=>d.paths["/api/records/amend"].post.responses["200"].content["application/json"].schema.properties.internalNote={type:"string"}
 ]){const d=clone(doc);mutate(d);assert.throws(()=>assertManagedContextualEditSchema(ir,"amendRecord",d),/Unsupported/);}
});

test("several contextual edits share one audit table and distinct functions",()=>{
 const {ir}=editFixture();
 ir.operations.push({name:"recategorize",entity:"Record",method:"POST",path:"/api/records/recategorize",capability:"record.amend",statuses:[200,400,401,403,404,409],behavior:{kind:"managedContextEdit"},
  managedContextualEdit:{entity:"Record",operation:"recategorize",fields:["category"],rules:[{capability:"record.self",reference:"subject"}],concurrency:"compareEdited"}});
 const plans=managedContextualEditsSql(ir);
 assert.deepEqual(plans.map(p=>p.functionName),["pia_context_edit_amend_record","pia_context_edit_recategorize"]);
 assert.equal(plans.map(p=>p.schema.join("\n")).join("\n").split("CREATE TABLE").length,2);
 assert.match(plans[0].schema[0],/operation IN \('amendRecord','recategorize'\)/);
 assert.ok(!plans[1].when);
});

test("contextual edit accepts a portable patterned text field and refuses an unportable one",()=>{
 const {ir}=editFixture(),record=ir.entities[1];
 record.fields.push(field("label","string",{minLength:5,maxLength:12,pattern:"^[A-Z]{3}-[0-9]{1,8}$"}));
 ir.operations[1].managedContextualRead.fields.push("label");ir.operations[3].managedContextualEdit.fields.push("label");
 const [p]=bindManagedContextualSurface(ir).edits;
 assert.deepEqual(p.fields.at(-1),{name:"label",type:"string",min:5,max:12,pattern:"^[A-Z]{3}-[0-9]{1,8}$"});
 const ddl=managedContextualEditSql(ir,"amendRecord").schema.join("\n");
 assert.match(ddl,/COLLATE "C" ~ '\^\[A-Z\]\{3\}-\[0-9\]\{1,8\}\$'/);
 record.fields.at(-1).pattern="^(a+)+$";
 assert.throws(()=>bindManagedContextualSurface(ir),/Unsupported/);
});
