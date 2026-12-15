import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualTransition,managedContextualTransitionSql,bindManagedContextualProfile,assertManagedContextualTransitionSchema} from "../../packages/adapters/managed-contextual-transition.mjs";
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
test("contextual transition combines live issuer, independent write grant, relationship and state lock",()=>{
 const {ir,spec}=transitionFixture(),p=managedContextualTransitionSql(ir,spec),ddl=p.schema.join("\n");
 assert.equal(p.gate,"record.decide");assert.equal(p.readGate,"record.read");
 assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
 assert.match(ddl,/\? 'record\.decide'/);
 assert.match(ddl,/\? 'record\.read'/);
 assert.match(ddl,/\? 'record\.assigned' AND r\."assigned"=decision->>'account'/);
 assert.doesNotMatch(ddl,/record\.self|accounts\.manage|password_hash|SECURITY DEFINER/);
 assert.match(ddl,/FOR UPDATE/);
 assert.match(ddl,/previous IS DISTINCT FROM 'pending'/);
 assert.match(ddl,/SET "state"='approved' WHERE "code"=p_key AND "state"='pending'/);
 assert.match(ddl,/INSERT INTO public\.protocolia_context_transition_event/);
 assert.match(ddl,/RETURN jsonb_build_object\('status',204\)/);
});
test("reject state, relation and grant widening and generic route bypass",()=>{
 for(const mutate of [
  (i,s)=>s.to="pending",(i,s)=>s.from="missing",(i,s)=>s.field="summary",
  (i,s)=>s.rules[0].reference="subject",(i,s)=>s.rules.push({capability:"record.self",reference:"subject"}),
  (i,s)=>i.operations[2].capability="record.read",(i,s)=>i.operations[2].capability="accounts.manage",
  (i,s)=>i.operations[2].path="/api/records/read",(i,s)=>i.operations[2].path="/api/records/READ",
  (i,s)=>i.operations.push({...i.operations[2],name:"other",behavior:{kind:"patchFields"}}),
  (i,s)=>i.entities[0].managedIdentity.roles.find(r=>r.role==="operator").capabilities=i.entities[0].managedIdentity.roles.find(r=>r.role==="operator").capabilities.filter(g=>g!=="record.decide")
 ]){const {ir,spec}=transitionFixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualTransition(ir,spec),/Unsupported/);}
});

test("contextual mutation is bound only to the body target and empty success",()=>{
 const {ir,spec}=transitionFixture(),op=ir.operations[2];op.managedContextualTransition=spec;
 const api={paths:{[op.path]:{post:{requestBody:{required:true,content:{"application/json":{schema:{type:"object",required:["target"],properties:{target:{type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"}}}}}},responses:{"204":{},"400":{},"401":{},"403":{},"404":{},"409":{}}}}}};
 const p=bindManagedContextualProfile(ir);assert.equal(p.reads.length,1);assert.equal(p.transitions.length,1);assert.equal(p.readIr.operations.length,2);
 assert.equal(assertManagedContextualTransitionSchema(ir,op.name,api).to,"approved");
 for(const mutate of [
 (i,a)=>delete i.operations[2].managedContextualTransition,
 (i,a)=>i.operations[2].behavior.kind="patchFields",
 (i,a)=>i.operations[2].managedContextualTransition.operation="other",
 (i,a)=>i.operations[2].managedContextualRead={},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.state={type:"string"},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.actor={type:"string"},
 (i,a)=>a.paths[op.path].post.responses["204"].content={"application/json":{schema:{type:"object"}}},
 (i,a)=>delete a.paths[op.path].post.responses["409"]
 ]){const i=JSON.parse(JSON.stringify(ir)),a=JSON.parse(JSON.stringify(api));mutate(i,a);assert.throws(()=>assertManagedContextualTransitionSchema(i,op.name,a),/Unsupported/);}
});

test("distinct competing state edges share an exact audit constraint and no generic bypass",()=>{
 const {ir,spec}=transitionFixture();ir.operations[2].managedContextualTransition=spec;
 const reject={...spec,operation:"declineRecord",to:"declined"};
 ir.operations.push({...ir.operations[2],name:"declineRecord",path:"/api/records/decline",managedContextualTransition:reject});
 const p=bindManagedContextualProfile(ir);assert.equal(p.transitions.length,2);
 const a=managedContextualTransitionSql(ir,spec),b=managedContextualTransitionSql(ir,reject);
 assert.equal(a.schema[0],b.schema[0]);
 assert.match(a.schema[0],/operation='approveRecord' AND previous_state='pending' AND next_state='approved'/);
 assert.match(a.schema[0],/operation='declineRecord' AND previous_state='pending' AND next_state='declined'/);
 assert.match(b.schema.join("\n"),/SET "state"='declined'/);
 for(const mutate of [
 i=>i.operations[3].managedContextualTransition.to="approved",
 i=>i.operations[3].managedContextualTransition.field="summary",
 i=>i.operations[3].managedContextualTransition=undefined,
 i=>i.operations[3].path="/api/records/approve",
 i=>i.operations.push({...i.operations[2],name:"generic",behavior:{kind:"patchFields"},managedContextualTransition:undefined})
 ]){const copy=JSON.parse(JSON.stringify(ir));mutate(copy);assert.throws(()=>bindManagedContextualProfile(copy),/Unsupported/);}
});

test("TypeSpec and both target generators preserve the competing contextual state graph",async()=>{
 const {compile,NodeHost}=await import("@typespec/compiler"),{getOpenAPI3}=await import("@typespec/openapi3"),{compileDomain}=await import("../../packages/compiler/dist/index.js");
 const {validateIr}=await import("../../scripts/research/project-passport.mjs");
 const {resolve,join}=await import("node:path"),{mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os");
 const program=await compile(NodeHost,resolve("examples/vnext/managed-contextual-transition-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});const api=JSON.parse(JSON.stringify(out.document));
 assert.equal(validateIr(ir),ir);assert.equal(bindManagedContextualProfile(ir).transitions.length,2);
 const {generate:nest}=await import("../../packages/adapters/nest/generate.mjs"),{generate:spring}=await import("../../packages/adapters/modular/generate.mjs");
 const dir=mkdtempSync(join(tmpdir(),"pia-context-transition-"));
 try{nest(ir,api,join(dir,"nest"));spring(ir,api,join(dir,"spring"));
 for(const file of ["nest/src/schema.sql","spring/src/main/resources/db/migration/V1__contract_baseline.sql"]){
   const ddl=readFileSync(join(dir,file),"utf8");
   assert.equal((ddl.match(/CREATE TABLE public\.protocolia_context_transition_event/g)||[]).length,1);
   assert.match(ddl,/CREATE FUNCTION public\.pia_context_transition_approve_record/);
   assert.match(ddl,/CREATE FUNCTION public\.pia_context_transition_decline_record/);
   assert.match(ddl,/CREATE FUNCTION public\.pia_context_read_read_record/);
 }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
