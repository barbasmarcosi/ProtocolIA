import test from "node:test";
import assert from "node:assert/strict";
import {bindManagedContextualList,managedContextualListSql,bindManagedContextualDiscovery,assertManagedContextualListSchema} from "../../packages/adapters/managed-contextual-list.mjs";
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

function transitionFixture(){
 const {ir,spec:read}=fixture(),entity=ir.entities[1],identity=ir.entities[0],operator=identity.managedIdentity.roles.find(r=>r.role==="operator");
 identity.account.capabilities.push("record.decide");operator.capabilities.push("record.decide");
 entity.fields.push(field("state","string",{choices:["pending","approved","declined"].map(value=>({value,label:value}))}));
 read.fields.push("state");ir.operations[1].managedContextualRead=read;
 ir.operations.push({name:"approveRecord",entity:entity.name,method:"POST",path:"/api/records/approve",capability:"record.decide",statuses:[204,400,401,403,404,409],behavior:{kind:"managedContextTransition"}});
 return {ir,spec:{entity:entity.name,operation:"approveRecord",field:"state",from:"pending",to:"approved",rules:[{capability:"record.assigned",reference:"assigned"}]}};
}

function creationFixture(){
 const {ir,spec:transition}=transitionFixture(),identity=ir.entities[0];
 ir.operations[2].managedContextualTransition=transition;
 identity.account.capabilities.push("record.request");identity.managedIdentity.roles.find(r=>r.role==="subject").capabilities.push("record.request");
 ir.operations.push({name:"requestRecord",entity:"Record",method:"POST",path:"/api/records/request",capability:"record.request",statuses:[201,400,401,403,409],behavior:{kind:"managedContextCreate"}});
 return {ir,spec:{entity:"Record",operation:"requestRecord",actor:{capability:"record.self",reference:"subject"},assignee:{capability:"record.assigned",reference:"assigned"},initial:{field:"state",value:"pending"},inputs:["summary","internalNote"]}};
}

function listingFixture(){
 const {ir,spec:create}=creationFixture();ir.operations[3].managedContextualCreate=create;
 ir.operations.push({name:"listRecords",entity:"Record",method:"POST",path:"/api/records/list",capability:"record.read",statuses:[200,400,401,403],behavior:{kind:"managedContextList"}});
 return {ir,spec:{entity:"Record",operation:"listRecords",maximum:50}};
}
test("contextual keyset list filters by live grants before limit and audits only returned keys",()=>{
 const {ir,spec}=listingFixture(),p=managedContextualListSql(ir,spec),ddl=p.schema.join("\n");
 assert.equal(p.maximum,50);assert.deepEqual(p.fields,["code","summary","state"]);
 assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
 assert.match(ddl,/\? 'record\.self' AND r\."subject"=decision->>'account'/);
 assert.match(ddl,/\? 'record\.assigned' AND r\."assigned"=decision->>'account'/);
 assert.match(ddl,/r\."code">v_after/);
 assert.match(ddl,/ORDER BY r\."code" LIMIT v_limit\+1 FOR SHARE/);
 assert.match(ddl,/IF v_count=v_limit THEN v_next:=v_last; EXIT; END IF/);
 assert.match(ddl,/v_keys:=v_keys\|\|jsonb_build_array\(row_data.opaque_key\)/);
 assert.match(ddl,/jsonb_array_length\(returned_keys\)=returned_count/);
 assert.match(ddl,/INSERT INTO public\.protocolia_context_list_event/);
 assert.match(ddl,/CREATE INDEX .* \("subject","code"\)/);
 assert.match(ddl,/CREATE INDEX .* \("assigned","code"\)/);
 assert.doesNotMatch(ddl,/internal_note|password_hash|SELECT \*|SECURITY DEFINER/);
});
test("reject unbounded pages, authority widening and generic resource discovery",()=>{
 for(const mutate of [
  (i,s)=>s.maximum=101,(i,s)=>s.maximum=0,(i,s)=>s.maximum=1.5,
  (i,s)=>s.fields=["internalNote"],(i,s)=>s.rules=[],
  (i,s)=>i.operations[4].capability="public",(i,s)=>i.operations[4].capability="record.self",
  (i,s)=>i.operations[4].path="/api/records/read",
  (i,s)=>i.operations.push({...i.operations[4],name:"generic",behavior:{kind:"listPage"}}),
  (i,s)=>i.operations=i.operations.filter(o=>o.behavior.kind!=="managedContextCreate")
 ]){const {ir,spec}=listingFixture();mutate(ir,spec);assert.throws(()=>bindManagedContextualList(ir,spec),/Unsupported/);}
});

test("page DTO preserves the exact bounded projection, cursor and optional next",()=>{
 const {ir,spec}=listingFixture(),op=ir.operations[4];op.managedContextualList=spec;
 const obj=(properties,required=Object.keys(properties))=>({type:"object",properties,required});
 const cursor={type:"string",minLength:36,maxLength:36,pattern:"^[0-9a-f-]+$"};
 const input=obj({after:cursor,limit:{type:"integer",minimum:1,maximum:50}},["limit"]);
 const output=obj({records:{type:"array",maxItems:50,items:obj({code:{type:"string",minLength:36,maxLength:36},summary:{type:"string",minLength:1,maxLength:80},state:{type:"string",enum:["pending","approved","declined"]}})},next:{...cursor}},["records"]);
 const api={paths:{[op.path]:{post:{requestBody:{required:true,content:{"application/json":{schema:input}}},responses:{"200":{content:{"application/json":{schema:output}}},"400":{},"401":{},"403":{}}}}}};
 assert.equal(bindManagedContextualDiscovery(ir).lists.length,1);
 assert.equal(assertManagedContextualListSchema(ir,op.name,api).maximum,50);
 for(const mutate of [
 (i,a)=>delete i.operations[4].managedContextualList,
 (i,a)=>i.operations[4].managedContextualList.operation="other",
 (i,a)=>i.operations[4].managedContextualCreate={},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.actor={type:"string"},
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.properties.limit.maximum=100,
 (i,a)=>a.paths[op.path].post.requestBody.content["application/json"].schema.required.push("after"),
 (i,a)=>a.paths[op.path].post.responses["200"].content["application/json"].schema.properties.records.maxItems=51,
 (i,a)=>a.paths[op.path].post.responses["200"].content["application/json"].schema.properties.records.items.properties.internalNote={type:"string"},
 (i,a)=>a.paths[op.path].post.responses["200"].content["application/json"].schema.required.push("next")
 ]){const i=JSON.parse(JSON.stringify(ir)),a=JSON.parse(JSON.stringify(api));mutate(i,a);assert.throws(()=>assertManagedContextualListSchema(i,op.name,a),/Unsupported/);}
});

test("several contextual lists filter on a declared choice field and share one audit table",()=>{
 const {ir,spec}=listingFixture();ir.operations[4].managedContextualList={...spec};
 const pending={entity:"Record",operation:"listPending",maximum:20,when:{field:"state",values:["pending"]}};
 ir.operations.push({name:"listPending",entity:"Record",method:"POST",path:"/api/records/pending",capability:"record.read",statuses:[200,400,401,403],behavior:{kind:"managedContextList"},managedContextualList:pending});
 const {lists}=bindManagedContextualDiscovery(ir);
 assert.deepEqual(lists.map(l=>[l.operation,l.when??null]),[["listRecords",null],["listPending",{field:"state",values:["pending"]}]]);
 const first=managedContextualListSql(ir,spec).schema.join("\n"),second=managedContextualListSql(ir,pending,{withTable:false}).schema.join("\n");
 assert.match(first,/CHECK\(operation IN \('listRecords','listPending'\)\)/);
 assert.match(first,/CHECK\(returned_count BETWEEN 0 AND 50\)/);
 assert.doesNotMatch(first,/"state"::text IN/);
 assert.doesNotMatch(second,/CREATE TABLE|CREATE INDEX/);
 assert.match(second,/r\."assigned"=decision->>'account'\)\) AND \(r\."state"::text IN \('pending'\)\)/);
 for(const mutate of [
  w=>w.field="summary",w=>w.field="code",w=>w.field="subject",w=>w.values=[],w=>w.values=["pending","pending"],w=>w.values=["closed"],w=>w.extra=1
 ]){const c=JSON.parse(JSON.stringify(pending));mutate(c.when);const i=JSON.parse(JSON.stringify(ir));i.operations[5].managedContextualList=c;assert.throws(()=>bindManagedContextualDiscovery(i),/Unsupported/);}
 const many=JSON.parse(JSON.stringify(ir));
 for(const n of ["a","b","c"])many.operations.push({...many.operations[5],name:"list"+n,path:"/api/records/"+n,managedContextualList:{...pending,operation:"list"+n}});
 assert.throws(()=>bindManagedContextualDiscovery(many),/Unsupported/);
});
