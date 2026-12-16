import test from "node:test";
import assert from "node:assert/strict";
import {accountLoginWire} from "../../packages/adapters/account-login-wire.mjs";
const entity={"name":"Member","publicIdentity":"id","account":{"identityMode":"generated","login":"username","scheme":"Bearer"},"fields":[{"name":"id","type":"string","required":true,"unique":true},{"name":"username","type":"string","required":true,"unique":true},{"name":"email","type":"string","required":true,"unique":true}]};
const op={"name":"signin","entity":"Member","method":"POST","path":"/sessions","capability":"public","behavior":{"kind":"login"},"password":"secret","issueToken":"accessToken","loginLookup":{"input":"identifier","fields":["username","email"]},"tokenResponse":{"schemeField":"tokenType"}};
const api={"paths":{"/sessions":{"post":{"requestBody":{"required":true,"content":{"application/json":{"schema":{"type":"object","properties":{"identifier":{"type":"string"},"secret":{"type":"string"}},"required":["identifier","secret"]}}}},"responses":{"200":{"content":{"application/json":{"schema":{"type":"object","properties":{"accessToken":{"type":"string"},"tokenType":{"type":"string"}},"required":["accessToken","tokenType"]}}}}}}}}};
const ir={entities:[entity],operations:[op]};
test("alternate unique login and token-only response are independent of profile shape",()=>{
 assert.deepEqual(accountLoginWire(ir,op,api),{loginInput:"identifier",loginColumns:["username","email"],tokenOnly:true,schemeField:"tokenType"});
 assert.deepEqual(accountLoginWire(ir,{...op,tokenResponse:undefined},api),{loginInput:"identifier",loginColumns:["username","email"]});
 assert.deepEqual(accountLoginWire(ir,{...op,loginLookup:undefined,tokenResponse:undefined}),null);
});
test("refuse identity, duplicate fields, password collisions, role changes and managed accounts",()=>{
 for(const fields of [["username","id"],["username","username"],["email","missing"],["username","missing"]])assert.throws(()=>accountLoginWire(ir,{...op,loginLookup:{input:"identifier",fields}},api),/Account login wire/);
 for(const bad of [{...op,capability:"users.self"},{...op,loginLookup:{input:"secret",fields:["username","email"]}},{...op,tokenResponse:{schemeField:"email"}},{...op,tokenResponse:{schemeField:"accessToken"}}])assert.throws(()=>accountLoginWire(ir,bad,api),/Account login wire/);
 assert.throws(()=>accountLoginWire({entities:[{...entity,managedIdentity:{}}]},op,api),/Account login wire/);
 assert.throws(()=>accountLoginWire({entities:[{...entity,fields:entity.fields.map(f=>f.name==="email"?{...f,unique:false}:f)}]},op,api),/Account login wire/);
});
test("wire shapes cannot silently disclose a profile or accept extra credentials",()=>{
 const extra=structuredClone(api);
 extra.paths["/sessions"].post.responses["200"].content["application/json"].schema.properties.email={type:"string"};
 extra.paths["/sessions"].post.responses["200"].content["application/json"].schema.required.push("email");
 assert.throws(()=>accountLoginWire(ir,op,extra),/closed wire shape/);
 const request=structuredClone(api);request.paths["/sessions"].post.requestBody.content["application/json"].schema.required.pop();
 assert.throws(()=>accountLoginWire(ir,op,request),/closed wire shape/);
});
