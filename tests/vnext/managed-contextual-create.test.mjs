import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualCreate,managedContextualCreateSql,bindManagedContextualLifecycle,assertManagedContextualCreateSchema} from "../../packages/adapters/managed-contextual-create.mjs";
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
test("contextual creation assigns owner, UUID and entry state server-side and checks recipient role",()=>{
 const {ir,spec}=creationFixture(),p=managedContextualCreateSql(ir,spec),ddl=p.schema.join("\n");
 assert.equal(p.gate,"record.request");assert.deepEqual(p.eligible,["operator"]);
 assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
 assert.match(ddl,/\? 'record\.self'/);
 assert.match(ddl,/jsonb_object_keys/);
 assert.match(ddl,/v_key:=gen_random_uuid\(\)::text/);
 assert.match(ddl,/"enabled"=1 AND "role" IN \('operator'\) FOR SHARE/);
 assert.match(ddl,/VALUES\(v_key,decision->>'account',v_assignee,'pending'/);
 assert.match(ddl,/INSERT INTO public\.protocolia_context_create_event/);
 assert.match(ddl,/jsonb_build_object\('status',201,'record',jsonb_build_object\('code',v_key\)\)/);
 assert.doesNotMatch(ddl,/password_hash|SECURITY DEFINER/);
});
test("contextual creation fails closed on forged ownership, state, input and grant changes",()=>{
 for(const mutate of [
 (i,s)=>s.inputs.push("subject"),(i,s)=>s.inputs.push("state"),(i,s)=>s.inputs.pop(),
 (i,s)=>s.initial.value="approved",(i,s)=>s.assignee.reference="subject",(i,s)=>s.actor.capability="record.assigned",
 (i,s)=>i.operations[3].capability="record.read",(i,s)=>i.operations[3].capability="accounts.manage",
 (i,s)=>i.operations[3].path="/api/records/read",(i,s)=>i.operations.push({...i.operations[3],name:"generic",behavior:{kind:"create"}}),
 (i,s)=>i.entities[1].fields.find(f=>f.name==="summary").maxLength=501
 ]){const {ir,spec}=creationFixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualCreate(ir,spec),/Unsupported/);}
});

test("creation receipt and input cannot expose or accept server-owned fields",()=>{
 const {ir,spec}=creationFixture(),op=ir.operations[3];op.managedContextualCreate=spec;
 const obj=properties=>({type:"object",properties,required:Object.keys(properties)});
 const api={paths:{[op.path]:{post:{requestBody:{required:true,content:{"application/json":{schema:obj({assigned:{type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"},summary:{type:"string",minLength:1,maxLength:80},internalNote:{type:"string",minLength:1,maxLength:80}})}}},responses:{"201":{content:{"application/json":{schema:obj({code:{type:"string",minLength:36,maxLength:36}})}}},"400":{},"401":{},"403":{},"409":{}}}}}};
 const p=bindManagedContextualLifecycle(ir);assert.equal(p.creates.length,1);assert.equal(p.profile.transitions.length,1);
 assert.equal(assertManagedContextualCreateSchema(ir,op.name,api).key,"code");
 for(const mutate of [
 (i,a)=>delete i.operations[3].managedContextualCreate,
 (i,a)=>i.operations[3].managedContextualCreate.operation="other",
 (i,a)=>i.operations[3].managedContextualTransition={},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.subject={type:"string"},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.state={type:"string"},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.summary.maxLength=81,
 (i,a)=>a.paths[op.path].post.responses["201"].content["application/json"].schema.properties.internalNote={type:"string"},
 (i,a)=>delete a.paths[op.path].post.responses["409"]
 ]){const i=JSON.parse(JSON.stringify(ir)),a=JSON.parse(JSON.stringify(api));mutate(i,a);assert.throws(()=>assertManagedContextualCreateSchema(i,op.name,a),/Unsupported/);}
});

test("TypeSpec and both targets generate creation, read and competing state edges",async()=>{
 const {compile,NodeHost}=await import("@typespec/compiler"),{getOpenAPI3}=await import("@typespec/openapi3"),{compileDomain}=await import("../../packages/compiler/dist/index.js");
 const {validateIr}=await import("../../scripts/research/project-passport.mjs");
 const {resolve,join}=await import("node:path"),{mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os");
 const program=await compile(NodeHost,resolve("examples/vnext/managed-contextual-create-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});const api=JSON.parse(JSON.stringify(out.document));
 assert.equal(validateIr(ir),ir);const plan=bindManagedContextualLifecycle(ir);assert.equal(plan.creates.length,1);assert.equal(plan.profile.transitions.length,2);
 const {generate:nest}=await import("../../packages/adapters/nest/generate.mjs"),{generate:spring}=await import("../../packages/adapters/modular/generate.mjs");
 const dir=mkdtempSync(join(tmpdir(),"pia-context-create-"));
 try{nest(ir,api,join(dir,"nest"));spring(ir,api,join(dir,"spring"));
 for(const file of ["nest/src/schema.sql","spring/src/main/resources/db/migration/V1__contract_baseline.sql"]){
   const ddl=readFileSync(join(dir,file),"utf8");
   for(const name of ["create_request_record","transition_approve_record","transition_decline_record","read_read_record"])assert.match(ddl,new RegExp("CREATE FUNCTION public\\.pia_context_"+name));
 }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test("contextual creation accepts typed inputs: bounded int32, enum and patterned string",()=>{
 const {ir,spec}=creationFixture(),record=ir.entities[1];
 record.fields.push(field("priority","int32",{min:1,max:9}),field("channel","string",{choices:["web","phone"].map(value=>({value,label:value}))}),field("slot","string",{minLength:8,maxLength:8,pattern:"^[0-9]{2}-[0-9]{2} (am|pm)$"}));
 spec.inputs.push("priority","channel","slot");
 const plan=bindManagedContextualCreate(ir,spec);
 assert.deepEqual(plan.inputs.map(v=>[v.name,v.type]),[["summary","string"],["internalNote","string"],["priority","int32"],["channel","enum"],["slot","string"]]);
 const ddl=managedContextualCreateSql(ir,spec).schema.join("\n");
 assert.match(ddl,/jsonb_typeof\(p_input->'priority'\)='number' AND \(p_input->'priority'\)::text ~ '\^-\?\[0-9\]\{1,10\}\$'/);
 assert.match(ddl,/\(\(p_input->'priority'\)::text\)::numeric BETWEEN 1 AND 9/);
 assert.match(ddl,/\(p_input->'channel'#>>'\{\}'\) IN \('web','phone'\)/);
 assert.match(ddl,/COLLATE "C" ~ '\^\[0-9\]\{2\}-\[0-9\]\{2\} \(am\|pm\)\$'/);
 assert.match(ddl,/\(p_input->>'priority'\)::integer/);
 // Typing is checked in its own statement before any bound is evaluated.
 assert.ok(ddl.indexOf("jsonb_typeof(p_input->'priority')")<ddl.indexOf("::numeric BETWEEN 1 AND 9"));
 for(const mutate of [
  r=>r.fields.find(f=>f.name==="priority").min=undefined,
  r=>r.fields.find(f=>f.name==="slot").pattern="(?i)x",
  r=>r.fields.find(f=>f.name==="channel").nullable=true
 ]){const c=creationFixture();c.ir.entities[1].fields.push(...JSON.parse(JSON.stringify(record.fields.slice(-3))));c.spec.inputs.push("priority","channel","slot");mutate(c.ir.entities[1]);assert.throws(()=>bindManagedContextualCreate(c.ir,c.spec),/Unsupported/);}
});
