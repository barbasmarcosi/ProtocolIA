import test from "node:test";
import assert from "node:assert/strict";
import {selfOnlyAccount} from "../../packages/adapters/account-profile.mjs";
test("self-only account profile does not require a private directory",()=>{
 const entity={name:"Member",account:{capabilities:["users.self"]}};
 const op=(kind,capability,password)=>({entity:"Member",behavior:{kind},capability,issueToken:"token",...(password?{password:"password"}:{})});
 const ir={operations:[op("create","public",true),op("login","public",true),op("currentAccount","users.self",false)]};
 assert.equal(selfOnlyAccount(ir,entity),true);
 assert.throws(()=>selfOnlyAccount({...ir,operations:[...ir.operations,op("delete","public",false)]},entity),/Invalid self-only account/);
 assert.equal(selfOnlyAccount({...ir,operations:[...ir.operations,op("get","users.read",false)]},entity),false);
 assert.throws(()=>selfOnlyAccount({...ir,operations:ir.operations.slice(0,2)},entity),/Invalid self-only account/);
});
