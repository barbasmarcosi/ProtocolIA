import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualRead,managedContextualReadSql,bindManagedContextualReads,assertManagedContextualReadSchema} from "../../packages/adapters/managed-contextual-read.mjs";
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
test("managed contextual read requires live grants and explicit relational scopes",()=>{
 const {ir,spec}=fixture(),p=managedContextualReadSql(ir,spec),ddl=p.schema.join("\n");
 assert.equal(p.gate,"record.read");
 assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
 assert.match(ddl,/\? 'record\.self' AND r\."subject"=decision->>'account'/);
 assert.match(ddl,/\? 'record\.assigned' AND r\."assigned"=decision->>'account'/);
 assert.match(ddl,/jsonb_build_object\('code',r\."code",'summary',r\."summary"\)/);
 assert.doesNotMatch(ddl,/internal_note|password_hash|SECURITY DEFINER|accounts\.manage/);
 assert.match(ddl,/FOR SHARE/);
 assert.match(ddl,/IF NOT FOUND THEN RETURN jsonb_build_object\('status',404\)/);
 assert.match(ddl,/INSERT INTO public\.protocolia_context_read_event/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_context_read_read_record/);
});
test("reject context bypass, unbound roles, unsafe projection, and nonrestrictive FK",()=>{
 for(const mutate of [
 (i,s)=>s.rules[0].capability="accounts.manage",
 (i,s)=>s.rules[0].reference="summary",
 (i,s)=>s.rules[1].capability=s.rules[0].capability,
 (i,s)=>s.fields.push("subject"),
 (i,s)=>i.entities[1].fields[1].reference.onDelete="cascade",
 (i,s)=>i.operations.push({...i.operations[1],name:"publicRead",capability:"public",behavior:{kind:"get"}}),
 (i,s)=>i.operations[1].path="/api/{mid}",
 (i,s)=>i.entities[1].fields[3].readCapability="record.assigned",
 (i,s)=>s.rules[0].reference="subject;DROP TABLE",
 (i,s)=>i.operations[1].capability="public"
 ]){const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualRead(ir,spec),/Unsupported/);}
});

test("contextual contract rejects alternate actor and output widening",()=>{
 const {ir,spec}=fixture(),op=ir.operations[1];op.managedContextualRead=spec;
 const obj=properties=>({type:"object",properties,required:Object.keys(properties)});
 const api={paths:{[op.path]:{post:{requestBody:{required:true,content:{"application/json":{schema:obj({target:{type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"}})}}},responses:{"200":{content:{"application/json":{schema:obj({code:{type:"string",minLength:36,maxLength:36},summary:{type:"string",minLength:1,maxLength:80}})}}},"400":{},"401":{},"403":{},"404":{}}}}}};
 assert.equal(bindManagedContextualReads(ir).length,1);
 assert.deepEqual(assertManagedContextualReadSchema(ir,op.name,api).fields,["code","summary"]);
 for(const mutate of [(i,a)=>delete i.operations[1].managedContextualRead,(i,a)=>i.operations[1].behavior.kind="get",(i,a)=>i.operations[1].managedContextualRead.operation="other",(i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.actor={type:"string"},(i,a)=>a.paths[op.path].post.responses["200"].content["application/json"].schema.properties.internalNote={type:"string"},(i,a)=>a.paths[op.path].post.responses["200"].content["application/json"].schema.properties.summary.maxLength=81,(i,a)=>delete a.paths[op.path].post.responses["404"],(i,a)=>i.entities[1].resourceAlias={field:"summary",source:"code"},(i,a)=>i.entities[1].fields[4].ownerManaged=true]){
  const i=JSON.parse(JSON.stringify(ir)),a=JSON.parse(JSON.stringify(api));mutate(i,a);assert.throws(()=>assertManagedContextualReadSchema(i,op.name,a),/Unsupported/);
 }
});

test("TypeSpec compiles and both adapters emit the same closed contextual read",async()=>{
 const {compile,NodeHost}=await import("@typespec/compiler"),{getOpenAPI3}=await import("@typespec/openapi3");
 const {compileDomain}=await import("../../packages/compiler/dist/index.js");
 const {validateIr}=await import("../../scripts/research/project-passport.mjs");
 const {resolve,join}=await import("node:path"),{mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os");
 const program=await compile(NodeHost,resolve("examples/vnext/managed-contextual-read-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});const api=JSON.parse(JSON.stringify(out.document));
 assert.equal(validateIr(ir),ir);assert.equal(bindManagedContextualReads(ir).length,1);
 const {generate:nest}=await import("../../packages/adapters/nest/generate.mjs"),{generate:spring}=await import("../../packages/adapters/modular/generate.mjs");
 const dir=mkdtempSync(join(tmpdir(),"pia-managed-context-"));
 try{nest(ir,api,join(dir,"nest"));spring(ir,api,join(dir,"spring"));
 for(const file of ["nest/src/schema.sql","spring/src/main/resources/db/migration/V1__contract_baseline.sql"]){
   const ddl=readFileSync(join(dir,file),"utf8");
   assert.match(ddl,/CREATE FUNCTION public\.pia_context_read_read_record/);
   assert.match(ddl,/CREATE FUNCTION public\.pia_managed_admin_delete/);
   assert.match(ddl,/protocolia_context_read_event/);
 }
 assert.deepEqual(ir.operations.filter(o=>o.entity==="ProtectedRecord").map(o=>o.behavior.kind),["managedContextRead"]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
