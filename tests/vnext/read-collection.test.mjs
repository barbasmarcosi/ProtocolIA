import test from "node:test";
import assert from "node:assert/strict";
import {relatedReadPlans} from "../../packages/adapters/read-response.mjs";
const field=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",...extra});
function example(){
 const entities=[{name:"Entry",publicIdentity:"code",maxCardinality:{maximum:3,scope:"authorCode"},fields:[field("code"),field("title"),field("authorCode",{reference:{target:"Author",onDelete:"restrict"}})]},{name:"Author",publicIdentity:"code",fields:[field("code"),field("displayName"),field("internalNote")]}];
 const operations=entities.flatMap(e=>["get","listPage"].map(kind=>({name:e.name+kind,entity:e.name,method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"entries",fields:[e.name==="Entry"?"title":"displayName"],...(kind==="listPage"?{count:"count"}:{}),...(e.name==="Entry"?{related:{name:"author",reference:"authorCode",fields:["displayName"]}}:{collection:{name:"items",child:"Entry",reference:"authorCode",fields:["title"]}})}})));
 return {entities,operations};
}
test("complete bounded collections use correlated ordered aggregation and preserve root count",()=>{
 const ir=example(),g=relatedReadPlans(ir);assert.equal(g.plans.size,4);assert.ok(g.boundedChildren.has("Entry"));
 const p=g.plans.get("AuthorlistPage");assert.match(p.nest,/jsonb_agg/);assert.match(p.nest,/WHERE t\."author_code" = s\."code"/);assert.match(p.nest,/LIMIT \$1 OFFSET \$2/);assert.doesNotMatch(p.nest,/internal_note/);
});
test("reject unbounded, unauthorized, ambiguous or excessive collection mappings",()=>{
 for(const mutate of [i=>delete i.entities[0].maxCardinality,i=>i.entities[0].maxCardinality.maximum=51,i=>i.entities[0].maxCardinality.scope="title",i=>i.operations[2].responseMapping.collection.fields=["code"],i=>i.operations[3].responseMapping.collection.reference="title",i=>i.operations[0].capability="entry.read",i=>i.operations[2].responseMapping.collection.name="displayName"]){
  const ir=example();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Unsupported read response mapping/);
 }
});
