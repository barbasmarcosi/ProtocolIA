import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {accountLoginKeySql} from "../../packages/adapters/account-login-wire.mjs";

test("independent login transport compiles and both targets emit the declared selector",async()=>{
 const root=mkdtempSync(resolve("tests/vnext/.s32-login-"));
 try{
  const original=readFileSync("examples/vnext/realworld-account-edge/contracts/main.tsp","utf8");
  const source=original.replace("model Login {email:string;@password password:string;}","model Login {identifier:string;@password password:string;}\n model SessionToken {accessToken:string;tokenType:string;}")
   .replace('@route("/api/users/login") @post @behavior("login","Member") @requestEnvelope("user") @responseEnvelope("user") @issueToken("token") @capability("public")','@route("/api/users/login") @post @behavior("login","Member") @loginBy("identifier","email,username") @issueToken("accessToken","tokenType") @capability("public")')
   .replace('op login(@body input:{user:Login}):UserResponse|Unauthorized|Invalid;','op login(@body input:Login):SessionToken|Unauthorized|Invalid;');
  assert.notEqual(source,original);
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);assert.ok(ir,JSON.stringify(program.diagnostics.map(d=>d.message)));
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const op=ir.operations.find(o=>o.name==="login");
  assert.deepEqual(op.loginLookup,{input:"identifier",fields:["email","username"]});
  assert.deepEqual(op.tokenResponse,{schemeField:"tokenType"});
  for(const [target,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(result.document),join(root,target));
   const manifest=JSON.parse(readFileSync(join(root,target,target==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
   assert.equal(manifest.account.login.loginInput,"identifier");
   assert.equal(manifest.account.login.token,"accessToken");
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});

const lifecycle=readFileSync("examples/vnext/account-lifecycle/contracts/main.tsp","utf8");
async function compileVariant(source){
 const root=mkdtempSync(resolve("tests/vnext/.gen0-login-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,messages:program.diagnostics.map(d=>String(d.message))};
 }finally{rmSync(root,{recursive:true,force:true});}
}
test("independent coworking contract plans the login lookup and a cross-field login key guard",async()=>{
 const {ir,messages}=await compileVariant(lifecycle);
 assert.ok(ir,messages.join("\n"));
 const op=ir.operations.find(o=>o.name==="signIn");
 assert.deepEqual(op.loginLookup,{input:"identifier",fields:["handle","email"]});
 assert.deepEqual(op.tokenResponse,{schemeField:"tokenType"});
 const sql=accountLoginKeySql(ir).join("\n");
 assert.match(sql,/BEFORE INSERT OR UPDATE OF "email","handle" ON public\.member/);
 assert.match(sql,/pg_advisory_xact_lock/);
 assert.match(sql,/CONSTRAINT='member_email_key'/);assert.match(sql,/CONSTRAINT='member_handle_key'/);
 assert.deepEqual(accountLoginKeySql({entities:ir.entities,operations:ir.operations.filter(o=>o.name!=="signIn")}),[]);
});
test("unsupported or unsafe alternate login declarations are refused before generation",async()=>{
 const login='@loginBy("identifier","handle,email") @issueToken("accessToken","tokenType")';
 const cases={
  "identity field":lifecycle.replace(login,'@loginBy("identifier","handle,id") @issueToken("accessToken","tokenType")'),
  "non-unique field":lifecycle.replace(login,'@loginBy("identifier","email,displayName") @issueToken("accessToken","tokenType")'),
  "single field":lifecycle.replace(login,'@loginBy("identifier","email") @issueToken("accessToken","tokenType")'),
  "duplicate field":lifecycle.replace(login,'@loginBy("identifier","email,email") @issueToken("accessToken","tokenType")'),
  "missing primary login":lifecycle.replace('@account("email"','@account("handle"').replace(login,'@loginBy("identifier","email,displayName") @issueToken("accessToken","tokenType")'),
  "input is the secret":lifecycle.replace(login,'@loginBy("secret","handle,email") @issueToken("accessToken","tokenType")'),
  "lookup on sign-up":lifecycle.replace('@behavior("create","Member") @issueToken("accessToken")','@behavior("create","Member") @loginBy("handle","handle,email") @issueToken("accessToken")'),
  "profile leak in token answer":lifecycle.replace("model SessionToken {accessToken:string; tokenType:string;}","model SessionToken {accessToken:string; tokenType:string; email:string;}"),
  "scheme field is an account field":lifecycle.replace(login,'@loginBy("identifier","handle,email") @issueToken("accessToken","email")').replace("model SessionToken {accessToken:string; tokenType:string;}","model SessionToken {accessToken:string; email:string;}"),
  "optional login input":lifecycle.replace("model Credentials {identifier:string;","model Credentials {identifier?:string;")
 };
 for(const [name,source] of Object.entries(cases)){
  assert.notEqual(source,lifecycle,name);
  const {ir,messages}=await compileVariant(source);
  assert.equal(ir,undefined,name+" compiled");
  assert.ok(messages.length,name);
 }
});
