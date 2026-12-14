import test from "node:test";
import assert from "node:assert/strict";
import {selfOnlyAccount,accountSignUpShape} from "../../packages/adapters/account-profile.mjs";
test("self-only account profile does not require a private directory",()=>{
 const entity={name:"Member",account:{capabilities:["users.self"]}};
 const op=(kind,capability,password)=>({entity:"Member",behavior:{kind},capability,issueToken:"token",...(password?{password:"password"}:{})});
 const ir={operations:[op("create","public",true),op("login","public",true),op("currentAccount","users.self",false)]};
 assert.equal(selfOnlyAccount(ir,entity),true);
 assert.throws(()=>selfOnlyAccount({...ir,operations:[...ir.operations,op("delete","public",false)]},entity),/Invalid self-only account/);
 assert.equal(selfOnlyAccount({...ir,operations:[...ir.operations,op("get","users.read",false)]},entity),false);
 assert.throws(()=>selfOnlyAccount({...ir,operations:ir.operations.slice(0,2)},entity),/Invalid self-only account/);
});

test('signup never accepts an optional column absent from the declared DTO',()=>{
 const entity={name:'Member',account:{},fields:[{name:'username',required:true},{name:'bio',required:false}]};
 const op={entity:'Member',behavior:{kind:'create'},password:'password',path:'/users',requestEnvelope:'user'};
 const shape={type:'object',properties:{username:{type:'string'},password:{type:'string'}},required:['username','password']};
 const api={paths:{'/users':{post:{requestBody:{required:true,content:{'application/json':{schema:{type:'object',properties:{user:shape},required:['user']}}}}}}}};
 assert.deepEqual(accountSignUpShape({entities:[entity]},op,api),{fields:['password','username'],required:['password','username']});
 shape.properties.admin={type:'boolean'};
 assert.throws(()=>accountSignUpShape({entities:[entity]},op,api),/Invalid account signup DTO/);
});
