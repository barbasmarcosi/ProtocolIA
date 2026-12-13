import test from "node:test";
import assert from "node:assert/strict";
import {bindProtectedCollections,protectedCollectionPlans} from "../../packages/adapters/protected-collection.mjs";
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
 operations[0].responseMapping={envelope:"header",fields:["code","title"],collection:{name:"details",child:"Detail",reference:"headerCode",fields:["code","rank"],order:{field:"rank",direction:"asc"}}};
 return {irVersion:"vnext-a0.1",namespace:"Test",entities,operations};
}
const bind=()=>{const ir=example();bindProtectedCollections(ir);return ir;};
const mapping=i=>i.operations[0].responseMapping.collection;
const schema=(properties)=>({type:"object",properties,required:Object.keys(properties)});
const str={type:"string"},int={type:"integer",format:"int32"};
function api(){
 return {paths:{"/api/header/{code}":{get:{parameters:[{in:"path",name:"code",required:true,schema:str}],responses:{"200":{content:{"application/json":{schema:schema({header:schema({code:str,title:str,details:{type:"array",maxItems:3,items:schema({code:str,rank:int})}})})}}}}}}}};
}
test("binds actual child grant, one SQL statement, deterministic order, empty array and exact projection",()=>{
 const ir=bind(),plan=protectedCollectionPlans(ir).get("Headerget");
 assert.equal(mapping(ir).requiredRead,"detail.read");assert.equal(plan.requiredRead,"detail.read");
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
 i=>mapping(i).fields.push("headerCode"),
 i=>mapping(i).fields.push("missing"),
 i=>mapping(i).order.field="privateNote",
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
