import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualProfiles,managedContextualProfileSql,managedContextualUpsertSql,assertManagedContextualProfileSchema,assertManagedContextualUpsertSchema,withoutProfiles} from "../../packages/adapters/managed-contextual-profile.mjs";
import {bindManagedContextualPolicy,managedContextualPolicyModel,MANAGED_CONTEXTUAL_FAMILIES} from "../../packages/adapters/managed-contextual-policy.mjs";
const field=(name,type="string",extra={})=>({name,type,required:true,nullable:false,unique:false,...extra});
const uuid={minLength:36,maxLength:36};
const op=(ir,name)=>ir.operations.find(o=>o.name===name);
function fixture(){
 const member={name:"Member",publicIdentity:"code",account:{login:"login",scheme:"Bearer",identityMode:"generated",capabilities:["accounts.manage","profile.own","profile.patients"]},fields:[
  field("code","string",{...uuid,unique:true}),field("login","string",{unique:true,minLength:6,maxLength:20,pattern:"^[A-Za-z_-]+$"}),
  field("role","string",{choices:["admin","patient","hcp"].map(value=>({value,label:value}))}),field("enabled","int32",{min:0,max:1})],
 managedIdentity:{administration:"accounts.manage",roleField:"role",enabledField:"enabled",roles:[{role:"admin",capabilities:["accounts.manage"]},{role:"patient",capabilities:["profile.own"]},{role:"hcp",capabilities:["profile.own","profile.patients"]}],session:{idleSeconds:600,absoluteSeconds:86400,attempt:{accountFailures:3,originFailures:6,lockSeconds:3600,lockoutsToBan:3,banWindowSeconds:86400}}}};
 const demographics={name:"Demographics",publicIdentity:"code",fields:[field("code","string",{...uuid,unique:true}),field("owner","string",{...uuid,unique:true,reference:{target:"Member",onDelete:"restrict"}}),
  field("firstName","string",{minLength:1,maxLength:20,pattern:"^[A-Za-z' -]+$"}),field("preferredName","string",{minLength:0,maxLength:30}),field("state","string",{choices:["NC","SC"].map(value=>({value,label:value}))})]};
 const fields=["firstName","preferredName","state"];
 const mk=(name,path,kind,key,spec,statuses,capability)=>({name,entity:"Demographics",method:"POST",path,capability,statuses,behavior:{kind},[key]:{entity:"Demographics",operation:name,owner:"owner",fields,...spec}});
 const ir={entities:[member,demographics],operations:[{name:"login",entity:"Member",method:"POST",path:"/api/login",capability:"public",password:"password",issueToken:"token",statuses:[200,400,401],behavior:{kind:"login"}},
  mk("readOwnDemographics","/api/demographics/own","managedContextProfile","managedContextualProfile",{scope:"self"},[200,400,401,403,404],"profile.own"),
  mk("saveOwnDemographics","/api/demographics/own/save","managedContextUpsert","managedContextualUpsert",{scope:"self",concurrency:"compareEdited"},[200,400,401,403,404,409],"profile.own"),
  mk("readPatientDemographics","/api/demographics/patient","managedContextProfile","managedContextualProfile",{scope:{roles:["patient"]}},[200,400,401,403,404],"profile.patients"),
  mk("savePatientDemographics","/api/demographics/patient/save","managedContextUpsert","managedContextualUpsert",{scope:{roles:["patient"]},concurrency:"compareEdited"},[200,400,401,403,404,409],"profile.patients")]};
 return {ir};
}
const scalar={firstName:{type:"string",minLength:1,maxLength:20,pattern:"^[A-Za-z' -]+$"},preferredName:{type:"string",minLength:0,maxLength:30},state:{type:"string",enum:["NC","SC"]}};
const obj=(props,required=Object.keys(props))=>({type:"object",properties:props,required});
const values=obj(scalar);
const account={type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"};
const ep=(input,codes)=>({post:{requestBody:{required:true,content:{"application/json":{schema:input}}},responses:Object.fromEntries(codes.map(c=>[String(c),c===200?{content:{"application/json":{schema:values}}}:{}]))}});
const api=()=>({paths:{
 "/api/demographics/own":ep(obj({}),[200,400,401,403,404]),
 "/api/demographics/own/save":ep(obj({values,expected:values},["values"]),[200,400,401,403,404,409]),
 "/api/demographics/patient":ep(obj({account}),[200,400,401,403,404]),
 "/api/demographics/patient/save":ep(obj({account,values,expected:values},["account","values"]),[200,400,401,403,404,409])}});

test("account profiles bind self and owner-role scopes on one owner reference",()=>{
 const {ir}=fixture(),plans=bindManagedContextualProfiles(ir);
 assert.deepEqual(plans.profile.map(p=>[p.operation,p.scope,p.eligible]),[["readOwnDemographics","self",["hcp","patient"]],["readPatientDemographics",{roles:["patient"]},["patient"]]]);
 assert.deepEqual(plans.upsert.map(p=>[p.operation,p.concurrency,p.owner]),[["saveOwnDemographics","compareEdited","owner"],["savePatientDemographics","compareEdited","owner"]]);
 assert.deepEqual(withoutProfiles(ir).operations.map(o=>o.name),["login"]);
 assert.deepEqual(bindManagedContextualProfiles({entities:[],operations:[]}),{profile:[],upsert:[]});
});

test("account profiles refuse borrowed, unbounded or ambiguous descriptors",()=>{
 for(const mutate of [
  i=>{op(i,"readPatientDemographics").managedContextualProfile.scope={roles:["admin"]};},
  i=>{op(i,"readPatientDemographics").managedContextualProfile.scope={roles:["nobody"]};},
  i=>{op(i,"readPatientDemographics").managedContextualProfile.scope="all";},
  i=>{op(i,"saveOwnDemographics").managedContextualUpsert.fields=["firstName"];},
  i=>{delete op(i,"saveOwnDemographics").managedContextualUpsert.concurrency;},
  i=>{op(i,"readOwnDemographics").managedContextualProfile.fields=["owner"];},
  i=>{i.entities[1].fields[1].unique=false;},
  i=>{i.entities[1].fields[1].reference.onDelete="cascade";},
  i=>{i.entities[1].fields[2].type="object";},
  i=>{op(i,"readOwnDemographics").capability="accounts.manage";},
  i=>{op(i,"readOwnDemographics").capability="public";},
  i=>{op(i,"readPatientDemographics").managedContextualProfile.scope="self";},
  i=>{op(i,"readOwnDemographics").statuses=[200,400,401,403];},
  i=>{op(i,"readOwnDemographics").managedContextualUpsert=op(i,"readOwnDemographics").managedContextualProfile;},
  i=>{i.operations.push({name:"other",entity:"Demographics",method:"POST",path:"/api/demographics/other",capability:"profile.own",statuses:[200,400,401,403,404],behavior:{kind:"managedContextRead"}});},
  i=>{op(i,"readOwnDemographics").managedContextualProfile.extra=true;}
 ]){const {ir}=fixture();mutate(ir);assert.throws(()=>bindManagedContextualProfiles(ir),/Unsupported/);}
});

test("profile SQL authorizes, resolves the owner, locks shared and audits one row per read",()=>{
 const {ir}=fixture();
 const own=managedContextualProfileSql(ir,"readOwnDemographics").schema.join("\n"),other=managedContextualProfileSql(ir,"readPatientDemographics",{withTable:false}).schema.join("\n");
 assert.match(own,/CREATE TABLE public\.protocolia_context_profile_event[^;]*operation IN \('readOwnDemographics','readPatientDemographics'\)/);
 assert.match(own,/EXISTS\(SELECT 1 FROM jsonb_object_keys\(p_input\) AS x\(k\)\)/);assert.doesNotMatch(own+other,/IN \(\)/);
 assert.match(own,/v_target:=decision->>'account'/);assert.doesNotMatch(own,/p_input->>'account'/);
 assert.doesNotMatch(other,/CREATE TABLE/);
 assert.match(other,/WHERE "code"=p_input->>'account' AND "role" IN \('patient'\) FOR SHARE;\n IF NOT FOUND THEN RETURN jsonb_build_object\('status',404\)/);
 const order=["pia_managed_access","'status',403","'status',400","FOR SHARE","INSERT INTO public.protocolia_context_profile_event"];
 const at=order.map(x=>other.indexOf(x));assert.ok(at.every((x,i)=>x>=0&&(i===0||x>at[i-1])),String(at));
 assert.doesNotMatch(own+other,/"owner"'|'owner',/);
});

test("upsert SQL creates once when unexpected, updates only on matching expectation and records changed field names",()=>{
 const {ir}=fixture(),sql=managedContextualUpsertSql(ir,"savePatientDemographics").schema.join("\n");
 assert.match(sql,/CREATE TABLE public\.protocolia_context_upsert_event[^;]*created boolean NOT NULL, changed_fields jsonb/);
 assert.match(sql,/IF p_input \? 'expected' THEN RETURN jsonb_build_object\('status',409\); END IF;\n  v_key:=gen_random_uuid\(\)::text;/);
 assert.match(sql,/ON CONFLICT \("owner"\) DO NOTHING;\n  IF NOT FOUND THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(sql,/IF NOT \(p_input \? 'expected'\) OR /);
 assert.match(sql,/FOR UPDATE;/);
 assert.match(sql,/jsonb_build_array\('firstName','preferredName','state'\)/);
 assert.equal(managedContextualUpsertSql(ir,"saveOwnDemographics",{withTable:false}).schema.some(s=>s.startsWith("CREATE TABLE")),false);
});

test("profile OpenAPI must close the selector, both value objects and the projection",()=>{
 const {ir}=fixture();
 for(const [n,f] of [["readOwnDemographics",assertManagedContextualProfileSchema],["readPatientDemographics",assertManagedContextualProfileSchema],["saveOwnDemographics",assertManagedContextualUpsertSchema],["savePatientDemographics",assertManagedContextualUpsertSchema]])
  assert.equal(f(ir,n,api()).operation,n);
 for(const [n,f,mutate] of [
  ["readOwnDemographics",assertManagedContextualProfileSchema,a=>{a.paths["/api/demographics/own"].post.requestBody.content["application/json"].schema=obj({account});}],
  ["readPatientDemographics",assertManagedContextualProfileSchema,a=>{a.paths["/api/demographics/patient"].post.requestBody.content["application/json"].schema.properties.account={type:"string"};}],
  ["saveOwnDemographics",assertManagedContextualUpsertSchema,a=>{a.paths["/api/demographics/own/save"].post.requestBody.content["application/json"].schema.required=["values","expected"];}],
  ["saveOwnDemographics",assertManagedContextualUpsertSchema,a=>{a.paths["/api/demographics/own/save"].post.responses["200"].content["application/json"].schema=obj({...scalar,owner:{type:"string"}});}],
  ["savePatientDemographics",assertManagedContextualUpsertSchema,a=>{delete a.paths["/api/demographics/patient/save"].post.responses["409"];}]
 ]){const a=api();mutate(a);assert.throws(()=>f(ir,n,a),/Unsupported/,n);}
});

test("the policy carries profiles as two outer families, bound on their own resource",()=>{
 assert.deepEqual(MANAGED_CONTEXTUAL_FAMILIES.slice(-12,-10).map(f=>f.family),["profile","upsert"]);
 const {ir}=fixture(),policy=bindManagedContextualPolicy(ir);
 assert.deepEqual(policy.resources,["Demographics"]);
 assert.deepEqual(policy.operations.map(o=>o.family+":"+o.operation),["profile:readOwnDemographics","profile:readPatientDemographics","upsert:saveOwnDemographics","upsert:savePatientDemographics"]);
 const model=managedContextualPolicyModel(ir),row=model.operations.find(o=>o.operation==="savePatientDemographics");
 assert.equal(row.effect,"upsert");assert.deepEqual(row.change.owner,{reference:"owner",scope:{roles:["patient"]}});
 assert.doesNotMatch(JSON.stringify(model),/CREATE|SELECT|pia_|protocolia_context/);
});
