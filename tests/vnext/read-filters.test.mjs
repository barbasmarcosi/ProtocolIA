import test from "node:test";
import assert from "node:assert/strict";
import {relatedReadPlans,assertProjectedFilterParameter} from "../../packages/adapters/read-response.mjs";
const field=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",...extra});
function example(){
 const entities=[{name:"Entry",publicIdentity:"code",maxCardinality:{maximum:3,scope:"authorCode"},fields:[field("code"),field("title"),field("authorCode",{reference:{target:"Author",onDelete:"restrict"}})]},{name:"Author",publicIdentity:"code",fields:[field("code"),field("displayName"),field("internalNote")]}];
 const operations=entities.flatMap(e=>["get","listPage"].map(kind=>({name:e.name+kind,entity:e.name,method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"entries",fields:[e.name==="Entry"?"title":"displayName"],...(kind==="listPage"?{count:"count"}:{}),...(e.name==="Entry"?{related:{name:"author",reference:"authorCode",fields:["displayName"]}}:{collection:{name:"items",child:"Entry",reference:"authorCode",fields:["title"]}})}})));
 return {entities,operations};
}
const filter=(parameter,path)=>({parameter,path,operator:"eq",minLength:1,maxLength:80});
function candidate(){
 const ir=example();
 ir.operations[1].responseMapping.filters=[filter("author","author.displayName"),filter("title","title")];
 ir.operations[3].responseMapping.filters=[filter("entryTitle","items.title")];
 return ir;
}
test("same filtered predicates govern page and count",()=>{
 const plans=relatedReadPlans(candidate()).plans;
 const forward=plans.get("EntrylistPage"),reverse=plans.get("AuthorlistPage");
 assert.deepEqual(forward.filters,[{parameter:"author",minLength:1,maxLength:80},{parameter:"title",minLength:1,maxLength:80}]);
 assert.equal(forward.nest.split('t."display_name" = CAST($3 AS text)').length,3);
 assert.equal(forward.nest.split('s."title" = CAST($4 AS text)').length,3);
 assert.equal(reverse.nest.split('EXISTS (SELECT 1 FROM "entry" f WHERE f."author_code" = s."code" AND f."title" = CAST($3 AS text))').length,3);
 assert.match(reverse.spring,/CAST\(:filter0 AS text\)/);
 assert.doesNotMatch(reverse.nest,/internal_note/);
});
test("reject hidden, unknown, duplicate, keyed or non-equality filters",()=>{
 for(const mutate of [
  i=>i.operations[1].responseMapping.filters[0].path="author.internalNote",
  i=>i.operations[1].responseMapping.filters[0].path="author.code",
  i=>i.operations[1].responseMapping.filters[0].operator="contains",
  i=>i.operations[1].responseMapping.filters[0].parameter="limit",
  i=>i.operations[1].responseMapping.filters[1].parameter="author",
  i=>i.operations[1].responseMapping.filters[0].maxLength=257,
  i=>i.operations[0].responseMapping.filters=[filter("title","title")],
  i=>i.operations[3].responseMapping.filters[0].path="items.authorCode"
 ]){
  const ir=candidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Unsupported read response mapping/);
 }
});

test("accept equivalent OpenAPI scalar form serialization, reject incompatible bindings",()=>{
 const f=filter("author","author.displayName"),base={name:"author",in:"query",required:false,schema:{type:"string",minLength:1,maxLength:80}};
 for(const extra of [{},{style:"form"},{style:"form",explode:true},{style:"form",explode:false}]){
  assert.doesNotThrow(()=>assertProjectedFilterParameter({}, {...base,...extra},f));
 }
 for(const extra of [{required:true},{style:"deepObject"},{explode:"true"},{allowReserved:true},{allowEmptyValue:true},{content:{}},{schema:{type:"array",items:{type:"string"},minLength:1,maxLength:80}},{schema:{...base.schema,maxLength:81}},{schema:{...base.schema,default:"Ada"}}]){
  assert.throws(()=>assertProjectedFilterParameter({}, {...base,...extra},f),/filter HTTP binding/);
 }
});
