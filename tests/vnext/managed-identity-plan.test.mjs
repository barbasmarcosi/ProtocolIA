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

test("managed mutation pair binds admin authority and closed confirmation schema",()=>{
 const ir=fixture(),e=ir.entities[0],object=properties=>({type:"object",properties,required:Object.keys(properties)});
 e.account.capabilities.push("session.use");for(const r of e.managedIdentity.roles)r.capabilities.push("session.use");
 ir.operations.push({name:"provision",entity:"Member",method:"POST",path:"/api/members",capability:"accounts.manage",statuses:[204,400,401,403,409],behavior:{kind:"managedProvision"}},
 {name:"logout",entity:"Member",method:"POST",path:"/api/logout",capability:"session.use",statuses:[204,400,401,403],behavior:{kind:"managedLogout"}});
 const login={type:"string",minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"},password={type:"string",minLength:6,maxLength:20};
 const body=properties=>({required:true,content:{"application/json":{schema:object(properties)}}});
 const api={paths:{"/api/login":{post:{requestBody:body({login,password}),responses:{"200":{content:{"application/json":{schema:object({token:{type:"string",minLength:43,maxLength:43}})}}},"400":{},"401":{}}}},
 "/api/members":{post:{requestBody:body({login,password,confirmPassword:password,role:{type:"string",enum:["admin","reader","writer"]},enabled:{type:"integer",minimum:0,maximum:1}}),responses:{"204":{},"400":{},"401":{},"403":{},"409":{}}}},
 "/api/logout":{post:{responses:{"204":{},"400":{},"401":{},"403":{}}}}}};
 const p=managedIdentitySql(ir,api);assert.equal(p.provisionOperation,"provision");assert.equal(p.logoutOperation,"logout");
 ir.operations[1].capability="record.write";assert.throws(()=>bindManagedIdentity(ir),/Unsupported/);
 ir.operations[1].capability="accounts.manage";delete api.paths["/api/members"].post.requestBody.content["application/json"].schema.properties.confirmPassword;
 assert.throws(()=>assertManagedIdentityLoginSchema(ir,api),/Unsupported/);
 assert.throws(()=>bindManagedIdentity({entities:[],operations:[{behavior:{kind:"managedLogout"}}]}),/Unsupported/);
});

test("own password change binds a shared session gate, a closed three-field body and a locked epoch re-check",()=>{
 const build=()=>{
  const ir=fixture(),e=ir.entities[0],object=properties=>({type:"object",properties,required:Object.keys(properties)});
  e.account.capabilities.push("session.use");for(const r of e.managedIdentity.roles)r.capabilities.push("session.use");
  ir.operations.push({name:"provision",entity:"Member",method:"POST",path:"/api/members",capability:"accounts.manage",statuses:[204,400,401,403,409],behavior:{kind:"managedProvision"}},
  {name:"logout",entity:"Member",method:"POST",path:"/api/logout",capability:"session.use",statuses:[204,400,401,403],behavior:{kind:"managedLogout"}},
  {name:"changePassword",entity:"Member",method:"POST",path:"/api/password",capability:"session.use",statuses:[204,400,401,403],behavior:{kind:"managedPasswordChange"}});
  const login={type:"string",minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"},password={type:"string",minLength:6,maxLength:20};
  const body=properties=>({required:true,content:{"application/json":{schema:object(properties)}}});
  const api={paths:{"/api/login":{post:{requestBody:body({login,password}),responses:{"200":{content:{"application/json":{schema:object({token:{type:"string",minLength:43,maxLength:43}})}}},"400":{},"401":{}}}},
  "/api/members":{post:{requestBody:body({login,password,confirmPassword:password,role:{type:"string",enum:["admin","reader","writer"]},enabled:{type:"integer",minimum:0,maximum:1}}),responses:{"204":{},"400":{},"401":{},"403":{},"409":{}}}},
  "/api/logout":{post:{responses:{"204":{},"400":{},"401":{},"403":{}}}},
  "/api/password":{post:{requestBody:body({currentPassword:password,newPassword:password,confirmPassword:password}),responses:{"204":{},"400":{},"401":{},"403":{}}}}}};
  return {ir,api,change:ir.operations.at(-1)};
 };
 const {ir,api}=build(),p=managedIdentitySql(ir,api),ddl=p.schema.join("\n");
 assert.equal(p.passwordChangeOperation,"changePassword");assert.equal(p.passwordChangeFunction,"pia_managed_password_change");
 assert.match(ddl,/CREATE TABLE public\.protocolia_credential_event/);
 assert.match(ddl,/kind IN \('changed','rejected'\)/);
 // identity row, then credential (FOR UPDATE), then the session through the shared access check
 assert.match(ddl,/PERFORM 1 FROM public\."member" WHERE "code"=v_account FOR SHARE;\n SELECT auth_epoch INTO v_epoch FROM public\.protocolia_account_credential WHERE account_id=v_account FOR UPDATE;\n decision:=public\.pia_managed_access\(p_digest,false\);/);
 assert.match(ddl,/\(decision->'capabilities'\) \? 'session\.use'/);
 assert.match(ddl,/IF v_epoch IS DISTINCT FROM p_epoch THEN RAISE EXCEPTION USING ERRCODE='P0409'/);
 assert.match(ddl,/IF p_match THEN UPDATE public\.protocolia_account_credential SET password_hash=p_hash/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_managed_password_change\(text,bigint,boolean,text\) FROM PUBLIC/);
 assert.doesNotMatch(ddl,/SECURITY DEFINER/);
 const refuse=(label,mutate)=>{const b=build();mutate(b);assert.throws(()=>assertManagedIdentityLoginSchema(b.ir,b.api),/Unsupported managed identity/,label);};
 refuse("public gate",b=>{b.change.capability="public";});
 refuse("administrator gate",b=>{b.change.capability="accounts.manage";});
 refuse("gate not held by every role",b=>{b.change.capability="record.write";});
 refuse("second change operation",b=>{b.ir.operations.push({...b.change,name:"changeAgain",path:"/api/password2"});});
 refuse("shared path",b=>{b.change.path="/api/logout";});
 refuse("wrong statuses",b=>{b.change.statuses=[204,400,401,403,409];});
 refuse("without provisioning",b=>{b.ir.operations=b.ir.operations.filter(o=>!["provision","logout"].includes(o.name));});
 refuse("missing confirmation",b=>{delete b.api.paths["/api/password"].post.requestBody.content["application/json"].schema.properties.confirmPassword;});
 refuse("extra field",b=>{const s=b.api.paths["/api/password"].post.requestBody.content["application/json"].schema;s.properties.hint={type:"string"};s.required.push("hint");});
 refuse("looser bounds",b=>{b.api.paths["/api/password"].post.requestBody.content["application/json"].schema.properties.newPassword={type:"string",minLength:1,maxLength:20};});
 refuse("response body",b=>{b.api.paths["/api/password"].post.responses["204"]={content:{"application/json":{}}};});
});

test("password reset binds two public halves next to the own change, a closed body and a locked, expiring, counted temporary password",()=>{
 const build=()=>{
  const ir=fixture(),e=ir.entities[0],object=properties=>({type:"object",properties,required:Object.keys(properties)});
  e.account.capabilities.push("session.use");for(const r of e.managedIdentity.roles)r.capabilities.push("session.use");
  ir.operations.push({name:"provision",entity:"Member",method:"POST",path:"/api/members",capability:"accounts.manage",statuses:[204,400,401,403,409],behavior:{kind:"managedProvision"}},
  {name:"logout",entity:"Member",method:"POST",path:"/api/logout",capability:"session.use",statuses:[204,400,401,403],behavior:{kind:"managedLogout"}},
  {name:"changePassword",entity:"Member",method:"POST",path:"/api/password",capability:"session.use",statuses:[204,400,401,403],behavior:{kind:"managedPasswordChange"}},
  {name:"requestReset",entity:"Member",method:"POST",path:"/api/password/reset",capability:"public",statuses:[204,400,404,409],behavior:{kind:"managedPasswordResetRequest"}},
  {name:"completeReset",entity:"Member",method:"POST",path:"/api/password/reset/complete",capability:"public",statuses:[204,400,401,410],behavior:{kind:"managedPasswordResetComplete"}});
  const login={type:"string",minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"},password={type:"string",minLength:6,maxLength:20};
  const body=properties=>({required:true,content:{"application/json":{schema:object(properties)}}});
  const api={paths:{"/api/login":{post:{requestBody:body({login,password}),responses:{"200":{content:{"application/json":{schema:object({token:{type:"string",minLength:43,maxLength:43}})}}},"400":{},"401":{}}}},
  "/api/members":{post:{requestBody:body({login,password,confirmPassword:password,role:{type:"string",enum:["admin","reader","writer"]},enabled:{type:"integer",minimum:0,maximum:1}}),responses:{"204":{},"400":{},"401":{},"403":{},"409":{}}}},
  "/api/logout":{post:{responses:{"204":{},"400":{},"401":{},"403":{}}}},
  "/api/password":{post:{requestBody:body({currentPassword:password,newPassword:password,confirmPassword:password}),responses:{"204":{},"400":{},"401":{},"403":{}}}},
  "/api/password/reset":{post:{requestBody:body({login}),responses:{"204":{},"400":{},"404":{},"409":{}}}},
  "/api/password/reset/complete":{post:{requestBody:body({login,currentPassword:password,newPassword:password,confirmPassword:password}),responses:{"204":{},"400":{},"401":{},"410":{}}}}}};
  return {ir,api,request:ir.operations.at(-2),complete:ir.operations.at(-1)};
 };
 const {ir,api}=build(),p=managedIdentitySql(ir,api),ddl=p.schema.join("\n");
 assert.equal(p.passwordResetRequestOperation,"requestReset");assert.equal(p.passwordResetCompleteOperation,"completeReset");
 assert.deepEqual(p.passwordReset,{ttlSeconds:3600,attempts:3,secretLength:16});
 assert.equal(p.passwordResetRequestFunction,"pia_managed_password_reset_request");assert.equal(p.passwordResetCompleteFunction,"pia_managed_password_reset_complete");
 assert.match(ddl,/kind IN \('changed','rejected','reset'\)/);
 assert.match(ddl,/account_id text PRIMARY KEY REFERENCES public\.protocolia_account_credential\(account_id\) ON DELETE CASCADE/);
 assert.match(ddl,/CHECK\(expires_at=at_seconds\+3600\)/);
 assert.match(ddl,/attempts integer NOT NULL DEFAULT 0 CHECK\(attempts>=0 AND attempts<3\)/);
 assert.match(ddl,/delivery_secret text NULL CHECK\(delivery_secret ~ '\^\[A-Za-z0-9\]\{16\}\$'\)/);
 // unknown or disabled login: 404; no mail address: 409; one temporary password per account, replaced by a new request
 assert.match(ddl,/IF NOT FOUND OR v_active<>1 THEN RETURN jsonb_build_object\('status',404\)/);
 assert.match(ddl,/IF public\.pia_notification_address\(v_account\) IS NULL THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(ddl,/ON CONFLICT \(account_id\) DO UPDATE SET/);
 // completion: identity, credential, reset row under lock; the hash the runtime verified must still be the stored one
 assert.match(ddl,/PERFORM 1 FROM public\.protocolia_account_credential WHERE account_id=v_account FOR UPDATE;\n SELECT \* INTO v_reset FROM public\.protocolia_password_reset WHERE account_id=v_account FOR UPDATE;\n IF NOT FOUND OR v_reset\.secret_hash<>p_secret_hash THEN RETURN jsonb_build_object\('status',401\)/);
 assert.match(ddl,/IF now_s>=v_reset\.expires_at THEN\n  DELETE FROM public\.protocolia_password_reset WHERE account_id=v_account;\n  RETURN jsonb_build_object\('status',410\)/);
 assert.match(ddl,/IF v_reset\.attempts\+1>=3 THEN DELETE/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_managed_password_reset_request\(text,text,text\),public\.pia_managed_password_reset_complete\(text,text,boolean,text\) FROM PUBLIC/);
 assert.doesNotMatch(ddl,/SECURITY DEFINER/);
 const refuse=(label,mutate)=>{const b=build();mutate(b);assert.throws(()=>assertManagedIdentityLoginSchema(b.ir,b.api),/Unsupported managed identity/,label);};
 refuse("request alone",b=>{b.ir.operations=b.ir.operations.filter(o=>o!==b.complete);});
 refuse("completion alone",b=>{b.ir.operations=b.ir.operations.filter(o=>o!==b.request);});
 refuse("without own change",b=>{b.ir.operations=b.ir.operations.filter(o=>o.name!=="changePassword");});
 refuse("without provisioning",b=>{b.ir.operations=b.ir.operations.filter(o=>!["provision","logout"].includes(o.name));});
 refuse("protected request",b=>{b.request.capability="session.use";});
 refuse("protected completion",b=>{b.complete.capability="session.use";});
 refuse("second request",b=>{b.ir.operations.push({...b.request,name:"requestAgain",path:"/api/password/reset2"});});
 refuse("shared path",b=>{b.complete.path="/api/password";});
 refuse("request statuses",b=>{b.request.statuses=[204,400,404];});
 refuse("completion statuses",b=>{b.complete.statuses=[204,400,401];});
 refuse("request extra field",b=>{const s=b.api.paths["/api/password/reset"].post.requestBody.content["application/json"].schema;s.properties.email={type:"string"};s.required.push("email");});
 refuse("request looser login",b=>{b.api.paths["/api/password/reset"].post.requestBody.content["application/json"].schema.properties.login={type:"string",minLength:1,maxLength:200};});
 refuse("completion without login",b=>{delete b.api.paths["/api/password/reset/complete"].post.requestBody.content["application/json"].schema.properties.login;});
 refuse("completion looser password",b=>{b.api.paths["/api/password/reset/complete"].post.requestBody.content["application/json"].schema.properties.currentPassword={type:"string",minLength:1,maxLength:20};});
 refuse("response body",b=>{b.api.paths["/api/password/reset"].post.responses["204"]={content:{"application/json":{}}};});
 refuse("log without the reset event",b=>{b.ir.operations.push({name:"log",entity:"Member",method:"POST",path:"/api/log",capability:"session.use",behavior:{kind:"managedTransactionLog"},managedTransactionLog:{identity:[{event:"credential.changed",code:1101}],notifications:{rules:[{on:["credential.changed"]}]}}});});
 refuse("log without its notification",b=>{b.ir.operations.push({name:"log",entity:"Member",method:"POST",path:"/api/log",capability:"session.use",behavior:{kind:"managedTransactionLog"},managedTransactionLog:{identity:[{event:"credential.reset",code:1102}]}});});
});
