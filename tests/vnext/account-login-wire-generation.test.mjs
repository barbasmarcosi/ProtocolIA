import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";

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
