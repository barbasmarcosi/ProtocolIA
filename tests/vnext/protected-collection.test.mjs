import test from "node:test";
import assert from "node:assert/strict";
import {bindProtectedCollections,protectedCollectionPlans,collectionIndexes} from "../../packages/adapters/protected-collection.mjs";
import {relatedReadPlans,assertReadResponseMappings} from "../../packages/adapters/read-response.mjs";
import {cardinalitySql} from "../../packages/adapters/cardinality.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";
const field=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",...extra});
function example(){
 const entities=[
 {name:"Header",publicIdentity:"code",fields:[field("code"),field("title"),field("privateNote")]},
 {name:"Detail",publicIdentity:"code",maxCardinality:{maximum:3,scope:"headerCode"},fields:[field("code"),field("headerCode",{reference:{target:"Header",onDelete:"restrict"}}),field("rank",{type:"int32",min:0,max:20}),field("privateNote")]}];
 for(const e of entities)for(const f of e.fields)if(f.type==="string"){f.minLength=1;f.maxLength=40;}
 const operations=entities.flatMap(e=>["get","listPage","create"].map(kind=>({
 name:e.name+kind,entity:e.name,method:kind==="create"?"POST":"GET",
 path:"/api/"+e.name.toLowerCase()+(kind==="get"?"/{code}":""),capability:e.name.toLowerCase()+(kind==="create"?".write":".read"),behavior:{kind},
 statuses:kind==="get"?[200,400,401,403,404]:kind==="create"?[201,400,401,403,409]:[200,400,401,403]})));
 operations.push({name:"health",entity:"Header",method:"GET",path:"/health",capability:"public",behavior:{kind:"health"},statuses:[200]});
 operations[0].responseMapping={envelope:"header",fields:["code","title"],collections:[{name:"details",child:"Detail",reference:"headerCode",fields:["code","rank"],order:{field:"rank",direction:"asc"}}]};
 return {irVersion:"vnext-a0.1",namespace:"Test",entities,operations};
}
const bind=()=>{const ir=example();bindProtectedCollections(ir);return ir;};
const mapping=i=>i.operations[0].responseMapping.collections[0];
const schema=(properties)=>({type:"object",properties,required:Object.keys(properties)});
const str={type:"string"},int={type:"integer",format:"int32"};
function api(){
 return {paths:{"/api/header/{code}":{get:{parameters:[{in:"path",name:"code",required:true,schema:str}],responses:{"200":{content:{"application/json":{schema:schema({header:schema({code:str,title:str,details:{type:"array",maxItems:3,items:schema({code:str,rank:int})}})})}}}}}}}};
}
test("binds actual child grant, one SQL statement, deterministic order, empty array and exact projection",()=>{
 const ir=bind(),plan=protectedCollectionPlans(ir).get("Headerget");
 assert.equal(mapping(ir).requiredRead,"detail.read");assert.deepEqual(plan.requiredReads,["detail.read"]);
 assert.match(plan.nest,/ORDER BY t\."rank" ASC,t\."code" COLLATE "C" ASC/);
 assert.match(plan.nest,/WHERE t\."header_code" = s\."code"/);
 assert.match(plan.nest,/'\[\]'::jsonb/);
 assert.ok(plan.nest.endsWith(' = $1'));assert.ok(plan.spring.endsWith(' = :key'));
 assert.doesNotMatch(plan.nest,/private_note|LIMIT|OFFSET|;/);
 assert.equal(relatedReadPlans(ir).plans.get("Headerget").nest,plan.nest);
 assert.ok(cardinalitySql(ir).some(s=>s.includes("Cardinality limit reached")));
 assert.doesNotThrow(()=>assertReadResponseMappings(ir,api()));
 assert.doesNotThrow(()=>validateIr(ir));
});
test("rejects stale grants and unsupported protected IR before generating",()=>{
 for(const mutate of [
 i=>mapping(i).requiredRead="public",
 i=>delete mapping(i).requiredRead,
 i=>{delete mapping(i).requiredRead;delete mapping(i).order;},
 i=>mapping(i).reference="privateNote",
 i=>mapping(i).fields.push("missing"),
 i=>mapping(i).order.field="missingField",
 i=>mapping(i).order.direction="sideways",
 i=>i.entities[1].maxCardinality.maximum=51,
 i=>i.entities[1].maxCardinality.scope="code",
 i=>i.entities[1].fields[3].readCapability="restricted.read",
 i=>i.operations[3].capability="public",
 i=>i.operations[4].capability="different.read",
 i=>i.operations[0].capability="public",
 i=>i.operations[0].behavior.kind="listPage",
 i=>i.operations[0].statuses=[200],
 i=>i.operations[3].responseMapping={envelope:"detail",fields:["code"]}
 ]){
 const ir=bind();mutate(ir);
 assert.throws(()=>protectedCollectionPlans(ir),/Unsupported protected collection/);
 assert.throws(()=>relatedReadPlans(ir));
 }
});
// S27: a row may publish its scope reference. It only repeats the parent's
// key, which the parent read already returned, and external models (TPC-C
// order lines) carry it in every row; the grants are unchanged.
test("a collection may publish its scope reference without new grants",()=>{
 const ir=bind(),before=protectedCollectionPlans(ir);
 mapping(ir).fields.push("headerCode");
 const after=protectedCollectionPlans(ir);
 assert.deepEqual([...after].map(([n,p])=>[n,p.requiredReads]),[...before].map(([n,p])=>[n,p.requiredReads]));
});
test("OpenAPI cannot silently widen array bounds, projection or element types",()=>{
 for(const mutate of [
 a=>a.details.maxItems=4,
 a=>a.details.items.properties.rank={type:"string"},
 a=>{a.details.items.properties.privateNote=str;a.details.items.required.push("privateNote");},
 a=>delete a.details.maxItems
 ]){
 const a=api(),props=a.paths["/api/header/{code}"].get.responses["200"].content["application/json"].schema.properties.header.properties;
 mutate(props);
 assert.throws(()=>assertReadResponseMappings(bind(),a),/Unsupported read response mapping/);
 }
});
// Composition: the profile depends on the root/child read authority and the
// visibility of every referenced entity, not on unrelated operations.
function composed(){
 const ir=example();
 const plainEntity=(name,extra=[])=>({name,publicIdentity:"code",fields:[{...field("code"),minLength:1,maxLength:40},...extra]});
 const ref=(name,target)=>({...field(name,{reference:{target,onDelete:"restrict"}}),minLength:1,maxLength:40});
 ir.entities.push(plainEntity("Customer"),plainEntity("Item"),plainEntity("Delivery",[ref("headerCode","Header")]));
 ir.entities[0].fields.push(ref("customerCode","Customer"));
 ir.entities[0].maxCardinality={maximum:10,scope:"customerCode"};
 ir.entities[1].fields.push(ref("itemCode","Item"));
 for(const e of ["Customer","Item","Delivery"])ir.operations.push({name:e+"create",entity:e,method:"POST",path:"/api/"+e.toLowerCase(),capability:e.toLowerCase()+".write",behavior:{kind:"create"},statuses:[201,400,401,403,409]});
 ir.operations.push({name:"searchDetail",entity:"Detail",method:"GET",path:"/api/search",capability:"detail.read",behavior:{kind:"queryPage"},
  responseMapping:{envelope:"items",fields:["code","rank"],sort:{field:"rank",direction:"asc"}},statuses:[200,400,401,403]});
 return ir;
}
test("composes with other entities, references and protected queries",()=>{
 const ir=composed();bindProtectedCollections(ir);
 const plan=protectedCollectionPlans(ir).get("Headerget");
 assert.deepEqual(plan.requiredReads,["detail.read"]);
 assert.match(plan.nest,/WHERE t\."header_code" = s\."code"/);
 // One grant may legitimately cover root and child rows.
 const same=example();same.operations[3].capability=same.operations[4].capability="header.read";
 bindProtectedCollections(same);assert.equal(mapping(same).requiredRead,"header.read");
 // Text order is byte order, independent of the database locale.
 const text=example();text.operations[0].responseMapping.collections=[{...mapping(text),fields:["code","privateNote"],order:{field:"privateNote",direction:"desc"}}];
 bindProtectedCollections(text);
 assert.match(protectedCollectionPlans(text).get("Headerget").nest,/ORDER BY t\."private_note" COLLATE "C" DESC,t\."code" COLLATE "C" ASC/);
});
test("rejects inherited, tenant and contextual visibility around the collection",()=>{
 for(const mutate of [
  i=>i.entities.find(e=>e.name==="Item").fields.push({...field("owner"),ownerManaged:true}),
  i=>i.entities.find(e=>e.name==="Customer").fields.push({...field("secret"),readCapability:"customer.secret"}),
  i=>i.entities[1].fields.push({...field("reviewer"),assignedReviewer:true}),
  i=>i.entities[0].futurePolicy=true,
  i=>i.entities[1].fields[0].futureVisibility="x",
  i=>i.operations.find(o=>o.name==="Detailcreate").capability="detail.write.tenant",
  i=>i.operations.push({name:"cmd",entity:"Customer",method:"POST",path:"/api/cmd",capability:"cmd.run",behavior:{kind:"atomicCommand",atomicCommand:{}},statuses:[200]}),
  i=>i.operations.find(o=>o.name==="searchDetail").capability="search.read",
  i=>i.operations.find(o=>o.name==="searchDetail").responseMapping.collections=[{...mapping(i)}]
 ]){
  const ir=composed();bindProtectedCollections(ir);mutate(ir);
  assert.throws(()=>protectedCollectionPlans(ir),/Unsupported protected collection/);
 }
});
test("indexes the child scope in the declared collection order",()=>{
 const ir=bind(),ddl=collectionIndexes(ir);
 assert.deepEqual(ddl,['CREATE INDEX pia_scope_0 ON "detail" ("header_code","rank","code" COLLATE "C");']);
});
