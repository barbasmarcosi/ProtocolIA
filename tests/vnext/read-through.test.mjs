import test from "node:test";
import assert from "node:assert/strict";
import {relatedReadPlans} from "../../packages/adapters/read-response.mjs";
import {cardinalitySql} from "../../packages/adapters/cardinality.mjs";
import {uniqueTogetherSql} from "../../packages/adapters/composite-uniqueness.mjs";
const field=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:40,...extra});
const fk=(name,target)=>field(name,{reference:{target,onDelete:"restrict"}});
function candidate(){
 const entities=[
  {name:"Entry",publicIdentity:"code",fields:[field("code"),field("title")]},
  {name:"Link",publicIdentity:"code",maxCardinality:{maximum:3,scope:"entryCode"},uniqueTogether:["entryCode","tagCode"],fields:[field("code"),fk("entryCode","Entry"),fk("tagCode","Tag")]},
  {name:"Tag",publicIdentity:"code",fields:[field("code"),field("label"),field("internalNote")]}
 ];
 const operations=entities.flatMap(e=>["get","listPage","create","delete"].map(kind=>{
  const read=["get","listPage"].includes(kind),capability=read&&e.name!=="Link"?"public":e.name.toLowerCase()+(read?".read":".write");
  return {name:e.name+kind,entity:e.name,method:kind==="create"?"POST":kind==="delete"?"DELETE":"GET",capability,behavior:{kind},statuses:kind==="create"?[201,400,401,403,409]:[200,400,401,403,404],...(read&&e.name!=="Link"?{responseMapping:{envelope:"items",fields:[e.name==="Entry"?"title":"label"],...(kind==="listPage"?{count:"count"}:{}),...(e.name==="Entry"?{through:{name:"tags",link:"Link",sourceReference:"entryCode",targetReference:"tagCode",fields:["label"]},...(kind==="listPage"?{filters:[{parameter:"tag",path:"tags.label",operator:"eq",minLength:1,maxLength:40}]}:{})}:{})}}:{})};
 }));
 return {entities,operations};
}
test("junction composes unique pair, cardinality and complete projected membership",()=>{
 const ir=candidate(),p=relatedReadPlans(ir),sql=p.plans.get("EntrylistPage").nest;
 assert.equal(p.plans.size,2);
 assert.equal(p.edges.length,4); // same two edges admitted by get and list
 assert.match(sql,/JOIN "tag" t ON j\."tag_code" = t\."code"/);
 assert.equal(sql.split('EXISTS (SELECT 1 FROM "link" j JOIN "tag" f ON j."tag_code" = f."code" WHERE j."entry_code" = s."code" AND f."label" = CAST($3 AS text))').length,3);
 assert.doesNotMatch(sql,/internal_note/);
 assert.match(uniqueTogetherSql(ir.entities[1]).join(" "),/UNIQUE \(entry_code,tag_code\)/);
 assert.match(cardinalitySql(ir).join("\n"),/NEW\."tag_code" IS DISTINCT FROM OLD\."tag_code"/);
});
test("reject hidden destinations, public junction rows, missing uniqueness or cardinality and mismatched graph",()=>{
 for(const mutate of [
  i=>delete i.entities[1].uniqueTogether,
  i=>delete i.entities[1].maxCardinality,
  i=>i.entities[1].maxCardinality.maximum=51,
  i=>i.operations[4].capability="public",
  i=>i.operations[0].responseMapping.through.fields=["internalNote"],
  i=>i.operations[1].responseMapping.through.sourceReference="tagCode",
  i=>i.operations[8].responseMapping.fields=["code"],
  i=>i.operations[1].responseMapping.filters[0].path="tags.internalNote"
 ]){
  const ir=candidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Unsupported read response mapping/);
 }
});

test("scalar junction membership projects the value and filters on its public wire name",()=>{
 const ir=candidate();
 for(const o of ir.operations.filter(o=>o.responseMapping?.through)){
  o.responseMapping.through.mode="scalar";o.responseMapping.through.name="tagList";
  if(o.responseMapping.filters)o.responseMapping.filters[0].path="tagList";
 }
 const p=relatedReadPlans(ir).plans.get("EntrylistPage").nest;
 assert.match(p,/jsonb_agg\(t\."label" ORDER BY t\."code"\)/);
 assert.equal(p.split('f."label" = CAST($3 AS text)').length,3);
 assert.doesNotMatch(p,/jsonb_build_object\('label'/);
 for(const mutate of [
  i=>i.operations[0].responseMapping.through.mode="unknown",
  i=>i.operations[0].responseMapping.through.fields=["label","internalNote"],
  i=>delete i.operations[0].responseMapping.through.mode,
  i=>i.operations[1].responseMapping.filters[0].path="tagList.label",
  i=>i.operations[0].responseMapping.through.fields=["internalNote"]
 ]){
  const copy=structuredClone(ir);mutate(copy);assert.throws(()=>relatedReadPlans(copy),/Unsupported read response mapping/);
 }
});

test("compose independently authorized to-one and junction predicates in one root plan",()=>{
 const ir=candidate();
 ir.entities.push({name:"Author",publicIdentity:"code",fields:[field("code"),field("displayName"),field("internalNote")]});
 ir.entities[0].fields.push(fk("authorCode","Author"));
 for(const kind of ["get","listPage"])ir.operations.push({name:"Author"+kind,entity:"Author",method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"authors",fields:["displayName"],...(kind==="listPage"?{count:"count"}:{})}});
 for(const o of ir.operations.filter(o=>o.responseMapping?.through)){
  o.responseMapping.related={name:"author",reference:"authorCode",fields:["displayName"]};
  o.responseMapping.through.mode="scalar";o.responseMapping.through.name="tagList";
  if(o.responseMapping.filters){o.responseMapping.filters[0].path="tagList";o.responseMapping.filters.push({parameter:"author",path:"author.displayName",operator:"eq",minLength:1,maxLength:40});}
 }
 const p=relatedReadPlans(ir).plans.get("EntrylistPage").nest;
 assert.match(p,/JOIN "author" t ON s\."author_code" = t\."code"/);
 assert.match(p,/jsonb_agg\(t\."label" ORDER BY t\."code"\)/);
 assert.equal(p.split('f."label" = CAST($3 AS text)').length,3);
 assert.equal(p.split('t."display_name" = CAST($4 AS text)').length,3);
 assert.doesNotMatch(p,/internal_note/);
 for(const mutate of [
  i=>i.operations[0].responseMapping.related.name="tagList",
  i=>delete i.operations[0].responseMapping.related,
  i=>i.operations[1].responseMapping.related.fields=["internalNote"],
  i=>i.operations[1].responseMapping.filters[1].path="author.internalNote",
  i=>i.operations[1].responseMapping.filters[1].path="tagList.label"
 ]){
  const copy=structuredClone(ir);mutate(copy);assert.throws(()=>relatedReadPlans(copy),/Unsupported read response mapping/);
 }
});
