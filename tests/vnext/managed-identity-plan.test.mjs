import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedIdentity,assertManagedIdentityLoginSchema} from "../../packages/adapters/managed-identity-plan.mjs";
import {managedIdentitySql} from "../../packages/adapters/managed-identity-sql.mjs";
const field=(name,type="string",extra={})=>({name,type,required:true,nullable:false,unique:false,...extra});
function fixture(){
 const entity={name:"Member",publicIdentity:"code",account:{login:"login",scheme:"Bearer",identityMode:"generated",capabilities:["accounts.manage","record.read","record.write"]},fields:[
  field("code","string",{unique:true,minLength:36,maxLength:36}),field("login","string",{unique:true,minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"}),
  field("role","string",{choices:["admin","reader","writer"].map(value=>({value,label:value}))}),field("enabled","int32",{min:0,max:1})],
 managedIdentity:{administration:"accounts.manage",roleField:"role",enabledField:"enabled",roles:[{role:"admin",capabilities:["accounts.manage"]},{role:"reader",capabilities:["record.read"]},{role:"writer",capabilities:["record.read","record.write"]}],session:{idleSeconds:600,absoluteSeconds:86400,attempt:{accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400}}}};
 return {entities:[entity],operations:[{name:"login",entity:"Member",method:"POST",path:"/api/login",capability:"public",password:"password",issueToken:"token",statuses:[200,400,401],behavior:{kind:"login"}}]};
}
test("managed identity keeps role grants distinct from account capability union",()=>{
 const ir=fixture(),p=bindManagedIdentity(ir);
 assert.equal(p.readiness,"candidate-only");assert.deepEqual(p.roles.find(r=>r.role==="reader").capabilities,["record.read"]);
 assert.equal(p.administration,"accounts.manage");assert.equal(p.session.policy.idleSeconds,600);
 assert.equal(bindManagedIdentity({entities:[],operations:[]}),null);
});
test("reject public signup, generic directory, role escalation and unsupported identity state",()=>{
 for(const mutate of [
  i=>i.operations.push({entity:"Member",behavior:{kind:"create"},capability:"public"}),
  i=>i.operations.push({entity:"Member",behavior:{kind:"get"},capability:"record.read"}),
  i=>i.entities[0].managedIdentity.roles[1].capabilities.push("accounts.manage"),
  i=>i.entities[0].managedIdentity.roles.pop(),
  i=>i.entities[0].fields[3].max=2,
  i=>i.entities[0].account.identityMode=undefined,
  i=>i.operations[0].issueToken="code",
  i=>i.operations[0].behavior.kind="currentAccount"
 ]){const ir=fixture();mutate(ir);assert.throws(()=>bindManagedIdentity(ir),/Unsupported/);}
});
test("login publishes only opaque token, not MID, role, enabled state or internal key",()=>{
 const ir=fixture(),object=properties=>({type:"object",properties,required:Object.keys(properties)});
 const ep={requestBody:{required:true,content:{"application/json":{schema:object({login:{type:"string",minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"},password:{type:"string",minLength:6,maxLength:20}})}}},responses:{"200":{content:{"application/json":{schema:object({token:{type:"string",minLength:43,maxLength:43}})}}},"400":{},"401":{}}};
 const api={paths:{"/api/login":{post:ep}}};
 assert.deepEqual(assertManagedIdentityLoginSchema(ir,api).passwordBounds,{min:6,max:20});
 ep.responses["200"].content["application/json"].schema=object({token:{type:"string",minLength:43,maxLength:43},login:{type:"string"}});
 assert.throws(()=>assertManagedIdentityLoginSchema(ir,api),/Unsupported/);
});

test("managed SQL checks live role, revokes prior sessions and provisions only via admin session",()=>{
 const ir=fixture(),object=properties=>({type:"object",properties,required:Object.keys(properties)});
 const api={paths:{"/api/login":{post:{requestBody:{required:true,content:{"application/json":{schema:object({login:{type:"string",minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"},password:{type:"string",minLength:6,maxLength:20}})}}},responses:{"200":{content:{"application/json":{schema:object({token:{type:"string",minLength:43,maxLength:43}})}}},"400":{},"401":{}}}}}};
 const p=managedIdentitySql(ir,api),ddl=p.schema.join("\n");
 assert.deepEqual(p.lockOrder,["identity","credential","attempt-account","attempt-origin","session"]);
 assert.match(ddl,/SELECT "enabled","role" INTO v_active,v_role FROM public\."member" WHERE "code"=v_account FOR SHARE/);
 assert.match(ddl,/WHEN 'reader' THEN '\["record.read"\]'::jsonb/);
 assert.match(ddl,/revoke_reason='identity'/);
 assert.match(ddl,/AFTER UPDATE OF "role","enabled"/);
 assert.match(ddl,/\(decision->'capabilities'\) \? 'accounts.manage'/);
 assert.match(ddl,/INSERT INTO public\."member"\("code","login","role","enabled"\)/);
 assert.match(ddl,/INSERT INTO public\.protocolia_identity_event/);
 assert.doesNotMatch(ddl,/SECURITY DEFINER/);
 assert.throws(()=>{ir.entities[0].fields[1].pattern=".*";managedIdentitySql(ir,api);},/Unsupported/);
});
