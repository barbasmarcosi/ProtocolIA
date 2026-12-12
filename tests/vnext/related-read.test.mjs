import test from "node:test";
import assert from "node:assert/strict";
import {relatedReadPlans,graphReferenceAllowed} from "../../packages/adapters/read-response.mjs";
const field=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",...extra});
function example(){
 const entities=[{name:"Entry",publicIdentity:"code",fields:[field("code"),field("title"),field("authorCode",{reference:{target:"Author",onDelete:"restrict"}})]},{name:"Author",publicIdentity:"code",fields:[field("code"),field("displayName"),field("internalNote")]}];
 const operations=entities.flatMap(e=>["get","listPage"].map(kind=>({name:e.name+kind,entity:e.name,method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"entries",fields:[e.name==="Entry"?"title":"displayName"],...(kind==="listPage"?{count:"count"}:{}),...(e.name==="Entry"?{related:{name:"author",reference:"authorCode",fields:["displayName"]}}:{})}})));
 return {entities,operations};
}
test("one-hop public projection compiles a parameterized snapshot page",()=>{
 const ir=example(),g=relatedReadPlans(ir);assert.equal(g.plans.size,2);assert.ok(graphReferenceAllowed(g,"Entry","authorCode","Author"));
 const p=g.plans.get("EntrylistPage");assert.match(p.nest,/LIMIT \$1 OFFSET \$2/);assert.match(p.spring,/LIMIT :limit OFFSET :offset/);assert.match(p.nest,/count\(\*\)::integer/);assert.doesNotMatch(p.nest,/internal_note/);
});
test("private, undeclared, recursive, or unrelated fields fail closed",()=>{
 for(const mutate of [i=>i.operations[2].capability="author.read",i=>i.operations[0].responseMapping.related.fields=["internalNote"],i=>i.operations[3].responseMapping.fields=["code"],i=>i.operations[1].responseMapping.related.reference="title",i=>i.entities[1].fields[1].readCapability="secret.read",i=>i.operations[0].responseMapping.related.name="title",i=>i.entities[1].fields.push(field("other",{reference:{target:"Entry",onDelete:"restrict"}}))]){
  const ir=example();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Unsupported read response mapping/);
 }
});
