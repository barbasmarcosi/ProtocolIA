import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {bindProtectedCollections,protectedCollectionPlans} from "../../packages/adapters/protected-collection.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:20,...extra});
const int=(name,min,max,extra={})=>({name,type:"int32",required:true,nullable:false,unique:false,min,max,...extra});
const ref=(name,target)=>text(name,{reference:{target,onDelete:"restrict"}});
function example(){
 const entities=[
  {name:"Plan",publicIdentity:"code",fields:[text("code"),text("title")]},
  {name:"Course",publicIdentity:"code",fields:[text("code"),int("credits",1,5),text("teacher"),text("room",{required:false,nullable:true})]},
  {name:"Seat",publicIdentity:"code",maxCardinality:{maximum:20,scope:"planCode"},uniqueTogether:["planCode","courseCode"],fields:[text("code"),ref("planCode","Plan"),ref("courseCode","Course"),int("slot",1,20)]},
  {name:"Event",publicIdentity:"code",maxCardinality:{maximum:20,scope:"planCode"},fields:[text("code"),ref("planCode","Plan"),int("minute",0,1439)]}];
 const operations=entities.flatMap(e=>["get","listPage","create"].map(kind=>({name:e.name+kind,entity:e.name,method:kind==="create"?"POST":"GET",
  path:"/api/"+e.name.toLowerCase()+(kind==="get"?"/{code}":""),capability:e.name.toLowerCase()+(kind==="create"?".write":".read"),behavior:{kind},
  statuses:kind==="get"?[200,400,401,403,404]:kind==="create"?[201,400,401,403,409]:[200,400,401,403]})));
 operations.push({name:"health",entity:"Plan",method:"GET",path:"/health",capability:"public",behavior:{kind:"health"},statuses:[200]});
 operations[0].responseMapping={envelope:"plan",fields:["code","title"],
  collections:[{name:"courses",child:"Seat",reference:"planCode",fields:["courseCode.credits","courseCode.room"],order:{field:"slot",direction:"asc"}}],
  aggregates:[{name:"credits",function:"sum",child:"Seat",reference:"planCode",field:"courseCode.credits"},
   {name:"events",function:"count",child:"Event",reference:"planCode"},
   {name:"teachers",function:"countDistinct",child:"Seat",reference:"planCode",field:"courseCode.teacher"}]};
 const ir={irVersion:"vnext-a0.1",namespace:"Test",entities,operations};
 bindProtectedCollections(ir);
 return ir;
}
const m=ir=>ir.operations[0].responseMapping;

test("binds every grant and plans independent subqueries without joining relations",()=>{
 const ir=example(),plan=protectedCollectionPlans(ir).get("Planget");
 assert.equal(m(ir).collections[0].requiredRead,"seat.read");
 assert.deepEqual(m(ir).collections[0].relatedReads,["course.read"]);
 assert.deepEqual(m(ir).aggregates.map(a=>a.requiredReads),[["course.read","seat.read"],["event.read"],["course.read","seat.read"]]);
 assert.deepEqual(plan.requiredReads,["course.read","event.read","seat.read"]);
 assert.match(plan.nest,/'credits',\(SELECT COALESCE\(SUM\("g_course_code"\."credits"\),0\)::bigint FROM "seat" t JOIN "course" "g_course_code" ON "g_course_code"\."code" = t\."course_code" WHERE t\."plan_code" = s\."code"\)/);
 assert.match(plan.nest,/'events',\(SELECT count\(\*\)::integer FROM "event" t WHERE t\."plan_code" = s\."code"\)/);
 assert.match(plan.nest,/'teachers',\(SELECT count\(DISTINCT "g_course_code"\."teacher"\)::integer/);
 assert.match(plan.nest,/'room',"g_course_code"\."room"/);
 // No statement joins the seat and event scopes together.
 assert.doesNotMatch(plan.nest,/"seat" t[^)]*"event"/);
 assert.doesNotThrow(()=>validateIr(ir));
 // A count needs no bound: the event scope may lose its declared maximum.
 const unbounded=example();delete unbounded.entities[3].maxCardinality;
 assert.match(protectedCollectionPlans(unbounded).get("Planget").nest,/'events',\(SELECT count\(\*\)::integer FROM "event" t/);
});

test("rejects ambiguous sums, unsafe paths, drift and hidden visibility",()=>{
 for(const mutate of [
  i=>{i.entities[2].uniqueTogether=["planCode","slot"];},
  i=>m(i).aggregates[0].function="avg",
  i=>m(i).aggregates[1].field="minute",
  i=>{delete m(i).aggregates[2].field;},
  i=>m(i).aggregates[0].name="title",
  i=>m(i).aggregates[2].name="credits",
  i=>m(i).aggregates[0].field="courseCode.missing",
  i=>m(i).aggregates[0].field="planCode.title",
  i=>m(i).aggregates[0].field="courseCode.credits.more",
  i=>m(i).aggregates[0].requiredReads=["seat.read"],
  i=>m(i).collections[0].relatedReads=[],
  i=>m(i).collections[0].fields.push("planCode"),
  i=>m(i).collections[0].fields.push("courseCode.room"),
  i=>i.entities[1].fields.push(text("secret",{readCapability:"course.secret"})),
  i=>i.entities[1].fields.push(text("owner",{ownerManaged:true})),
  i=>{i.entities[1].fields[1].max=2147483647;i.entities[2].maxCardinality.maximum=1000000;i.entities[2].maxCardinality.maximum=5000000;},
  i=>{delete i.entities[2].maxCardinality;},
  i=>i.operations.find(o=>o.name==="Courseget").capability="other.read"
 ]){
  const ir=example();mutate(ir);
  assert.throws(()=>protectedCollectionPlans(ir),/Unsupported protected collection/);
 }
});

for(const domain of ["course-plan","invoices"]){
 test("S23 source compiles to both generated targets: "+domain,async()=>{
  const program=await compile(NodeHost,resolve("examples/vnext/aggregate-"+domain,"contracts/main.tsp"),{noEmit:true});
  const ir=compileDomain(program);
  assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  assert.deepEqual(result.diagnostics.filter(d=>d.severity==="error"),[]);
  assert.equal(validateIr(ir),ir);
  const temp=mkdtempSync(resolve("tests/vnext/.s23-"));
  try{
   for(const [name,generate] of [["nest",nest],["spring",spring]]){
    generate(structuredClone(ir),structuredClone(result.document),join(temp,name));
    // OpenAPI cannot turn an aggregate into text or an optional leaf into a plain string.
    const op=ir.operations.find(o=>o.responseMapping?.aggregates&&o.behavior.kind==="get");
    const api=structuredClone(result.document);
    const env=api.components.schemas[api.paths[op.path].get.responses["200"].content["application/json"].schema.$ref.split("/").pop()];
    const inner=api.components.schemas[env.properties[op.responseMapping.envelope].$ref.split("/").pop()];
    inner.properties[op.responseMapping.aggregates[0].name]={type:"string"};
    assert.throws(()=>generate(structuredClone(ir),api,join(temp,"bad-"+name)),/Unsupported read response mapping/);
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
}

test("S23 compiler rejects invalid aggregates before emitting IR",async()=>{
 const source=readFileSync("examples/vnext/aggregate-course-plan/contracts/main.tsp","utf8");
 const temp=mkdtempSync(resolve("tests/vnext/.s23-negative-"));
 try{
  for(const [from,to] of [
   ['@readAggregate("eventCount","count","Event","planCode")','@readAggregate("eventCount","average","Event","planCode")'],
   ['@readAggregate("eventCount","count","Event","planCode")','@readAggregate("totalCredits","count","Event","planCode")'],
   ['@uniqueTogether("planCode,courseCode")',''],
   ['@capability("plans.read")\n op planSummary','@capability("public")\n op planSummary']
  ]){
   assert.equal(source.split(from).length,2,from);
   const path=join(temp,"main.tsp");writeFileSync(path,source.replace(from,to));
   const program=await compile(NodeHost,path,{noEmit:true});
   assert.equal(compileDomain(program),undefined,to);
   assert.ok(program.diagnostics.some(d=>d.severity==="error"&&d.code?.startsWith("protocolia-")),program.diagnostics.map(d=>d.code).join(","));
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});
