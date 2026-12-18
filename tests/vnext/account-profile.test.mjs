import test from "node:test";
import assert from "node:assert/strict";
import {selfOnlyAccount,accountSignUpShape} from "../../packages/adapters/account-profile.mjs";
import {accountRelationshipPlans} from "../../packages/adapters/account-relationships.mjs";
test("self-only account profile does not require a private directory",()=>{
 const entity={name:"Member",account:{capabilities:["users.self"]}};
 const op=(kind,capability,password)=>({entity:"Member",behavior:{kind},capability,issueToken:"token",...(password?{password:"password"}:{})});
 const ir={operations:[op("create","public",true),op("login","public",true),op("currentAccount","users.self",false)]};
 assert.equal(selfOnlyAccount(ir,entity),true);
 assert.throws(()=>selfOnlyAccount({...ir,operations:[...ir.operations,op("delete","public",false)]},entity),/Invalid self-only account/);
 assert.equal(selfOnlyAccount({...ir,operations:[...ir.operations,op("get","users.read",false)]},entity),false);
 // F1: sign-up and sign-in are required; the own-profile read is a separate operation a contract may leave out.
 assert.equal(selfOnlyAccount({...ir,operations:ir.operations.slice(0,2)},entity),true);
 assert.throws(()=>selfOnlyAccount({...ir,operations:[ir.operations[0],ir.operations[2]]},entity),/Invalid self-only account/);
 assert.throws(()=>selfOnlyAccount({...ir,operations:ir.operations.slice(1)},entity),/Invalid self-only account/);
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

test("account relationship plan binds a closed alias projection and rejects private fields or route collisions",()=>{
 const entity={name:"Member",publicIdentity:"id",account:{identityMode:"generated",login:"email",capabilities:["users.self"]},fields:[
  {name:"id",type:"string",required:true,unique:true},{name:"username",type:"string",required:true,unique:true},{name:"email",type:"string",required:true,unique:true},{name:"bio",type:"string",required:false,nullable:true}
 ]};
 const projection={relation:"Follow",lookup:"username",fields:["username","bio"],membership:"following",envelope:"profile"};
 const operations=[["accountProfile","GET","/api/profiles/{username}","public"],["accountRelate","POST","/api/profiles/{username}/follow","users.self"],["accountUnrelate","DELETE","/api/profiles/{username}/follow","users.self"]].map(([kind,method,path,capability])=>({name:kind,entity:"Member",method,path,capability,statuses:[200,401,404,422],behavior:{kind},accountProjection:projection}));
 const ir={entities:[entity],operations};
 const plan=accountRelationshipPlans(ir);
 assert.equal(plan.plans.size,3);assert.equal(plan.schema.length,2);
 assert.match(plan.schema[0],/PRIMARY KEY\(source_id,target_id\)/);
 assert.match(plan.schema[0],/REFERENCES member\(id\) ON DELETE CASCADE/);
 for(const field of ["email","id"]){
  const bad={...ir,operations:operations.map(o=>({...o,accountProjection:{...projection,fields:[...projection.fields,field]}}))};
  assert.throws(()=>accountRelationshipPlans(bad),/invalid account operation/);
 }
 assert.throws(()=>accountRelationshipPlans({...ir,operations:[...operations,{name:"overlap",method:"GET",path:"/api/profiles/me",behavior:{kind:"get"}}]}),/invalid account operation/);
 assert.throws(()=>accountRelationshipPlans({...ir,operations:operations.slice(0,2)}),/requires read, relate and unrelate/);
});

test('empty normalization is restricted to declared nullable account edit fields',()=>{
 const entity={name:'Member',publicIdentity:'id',account:{identityMode:'generated'},fields:[{name:'id',type:'string',required:true,unique:true},{name:'username',type:'string',required:true,unique:true},{name:'bio',type:'string',nullable:true},{name:'image',type:'string',nullable:true}]};
 const op={name:'edit',entity:'Member',behavior:{kind:'updateAccount'},path:'/user',requestEnvelope:'user',emptyToNull:['bio','image']};
 const shape={type:'object',properties:{bio:{type:'string'},image:{type:'string'},username:{type:'string'}}};
 const api={paths:{'/user':{put:{requestBody:{required:true,content:{'application/json':{schema:{type:'object',properties:{user:shape},required:['user']}}}}}}}};
 const ir={entities:[entity]};
 assert.deepEqual(accountSignUpShape(ir,op,api).emptyToNull,['bio','image']);
 for(const bad of [['username'],['id'],['unknown'],['bio','bio']])assert.throws(()=>accountSignUpShape(ir,{...op,emptyToNull:bad},api),/Invalid account empty normalization/);
});
