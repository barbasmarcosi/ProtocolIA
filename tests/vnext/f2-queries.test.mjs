// F2: composable queries on the existing queryPage. Operators eq, ne, gte,
// lte, contains, in (a list of values) and isNull; filters joined by AND,
// or by OR inside a named group; a caller-chosen order among declared fields
// with the identity as tie-break; shared rows filtered by the caller's level
// in the page and the total. Checked at compile time and again by both
// generators. HTTP, PostgreSQL and OpenAPI on both targets:
// scripts/vnext/probe-shared-tickets-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {buildQueryPlan,assertQueryOpenApi} from "../../packages/adapters/query-plan.mjs";

const source=readFileSync("examples/vnext/shared-tickets/contracts/main.tsp","utf8");
async function build(text,{emit=true,tamper}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f2q-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes,messages:program.diagnostics.map(d=>d.message).join("\n")};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,openapi:result.document,errors:{}};
  if(tamper)tamper(ir,result.document);
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=readFileSync(join(root,target,target==="nest"?"src/manifest.json":"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
const search=ir=>ir.operations.find(o=>o.name==="searchTickets");

test("operators, groups, caller order and shared access are planned the same way on both targets",async()=>{
 const r=await build(source);
 assert.deepEqual(r.errors,{});
 const op=search(r.ir);
 assert.deepEqual(op.behavior.sortable,{parameter:"sort",fields:["title","priority","dueAt","status"]});
 assert.deepEqual(op.behavior.filters.map(f=>[f.parameter,f.operator,f.group??null]),[
  ["q","contains","text"],["inNotes","contains","text"],["desk","eq",null],["status","in",null],["urgent","eq",null],
  ["priorityFrom","gte",null],["dueBefore","lte","due"],["dueUnset","isNull","due"],["watcher","has",null]]);
 const plan=buildQueryPlan(r.ir,op);
 assert.equal(plan.access.function,"protocolia_level_ticket");
 assert.deepEqual(plan.sortable.fields,{title:'t0."title"',priority:'t0."priority"',dueAt:'t0."due_at"',status:'t0."status"'});
 assert.equal(plan.sortable.max,3);assert.match(plan.sortable.tie,/ASC$/);
 const byName=Object.fromEntries(plan.filters.map(f=>[f.name,f]));
 assert.equal(byName.status.comparator,"IN");assert.deepEqual(byName.status.choices,["open","waiting","closed"]);
 assert.equal(byName.dueUnset.comparator,"ISNULL");assert.equal(byName.dueUnset.type,"boolean");
 assert.equal(byName.urgent.type,"boolean");
 // Text, boolean and null checks are not indexed; ranges and lists are.
 assert.ok(plan.ddl.every(d=>!/\(title\)|\(urgent\)|\(notes\)/.test(d)));
 assertQueryOpenApi(r.openapi,op);
 for(const t of ["nest","spring"]){
  assert.match(r[t],/protocolia_level_ticket/,t);
  assert.match(r[t],/ISNULL/,t);
 }
});

test("queries that cannot be answered safely are refused at compile time",async()=>{
 const refused=[
  ["a group with a single filter",['@queryFilter("notes", "contains", "text")','@queryFilter("notes", "contains", "other")']],
  ["isNull on a required field",['@queryFilter("dueAt", "isNull", "due") dueUnset?: boolean','@queryFilter("urgent", "isNull", "due") dueUnset?: boolean']],
  ["isNull bound to a value that is not a boolean",['@queryFilter("dueAt", "isNull", "due") dueUnset?: boolean','@queryFilter("dueAt", "isNull", "due") dueUnset?: string']],
  ["in without a list",['status?: TicketStatus[]','status?: TicketStatus']],
  ["in on a boolean",['@queryFilter("urgent", "eq") urgent?: boolean','@queryFilter("urgent", "in") urgent?: boolean[]']],
  ["range on text",['@queryFilter("priority", "gte") @minValue(1) @maxValue(5) priorityFrom?: int32','@queryFilter("title", "gte") priorityFrom?: string']],
  ["unknown operator",['@queryFilter("desk", "eq") desk?: int32','@queryFilter("desk", "like") desk?: int32']],
  ["malformed group name",['@queryFilter("dueAt", "lte", "due")','@queryFilter("dueAt", "lte", "due date")']],
  ["sort over an unknown field",['@querySort("title,priority,dueAt,status")','@querySort("title,secret")']],
  ["sort naming a field twice",['@querySort("title,priority,dueAt,status")','@querySort("title,title")']],
  ["sort that is required",['@querySort("title,priority,dueAt,status") sort?: string','@querySort("title,priority,dueAt,status") sort: string']],
  ["sort outside a query",['op dropTicket(','op dropTicket(@query @querySort("title") sort?: string, ']],
 ];
 for(const [label,pair] of refused){
  const r=await build(variant(pair),{emit:false});
  assert.ok(r.codes?.length,label+": accepted");
 }
});

test("a tampered query plan is refused by both generators before anything is emitted",async()=>{
 const tamperings={
  "lone group member":ir=>{search(ir).behavior.filters.find(f=>f.parameter==="inNotes").group="alone";},
  "group on a link filter":ir=>{const f=search(ir).behavior.filters.find(f=>f.parameter==="desk");f.group="text";f.path=["desk"];},
  "isNull on a required field":ir=>{const f=search(ir).behavior.filters.find(f=>f.parameter==="dueUnset");f.field="title";f.type="string";},
  "unknown operator":ir=>{search(ir).behavior.filters.find(f=>f.parameter==="desk").operator="like";},
  "sort over a hidden column":ir=>{search(ir).behavior.sortable.fields.push("secret\"; DROP");},
  "sort naming a field twice":ir=>{search(ir).behavior.sortable.fields=["title","title"];},
  "sort colliding with paging":ir=>{search(ir).behavior.sortable.parameter="limit";},
  "too many sort fields":ir=>{search(ir).behavior.sortable.fields=Array(9).fill(0).map((_,i)=>"f"+i);},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(source,{tamper});
  for(const t of ["nest","spring"]){
   assert.ok(r.errors[t],label+": "+t+" accepted");
   assert.doesNotMatch(r.errors[t],/ENOENT/,label+": "+t);
  }
 }
});

test("the OpenAPI document must carry the list and the order as declared",async()=>{
 const r=await build(source,{emit:false});
 const op=search(r.ir);
 const path=Object.values(r.openapi.paths).find(p=>p.get?.operationId==="searchTickets"||p.get?.operationId?.endsWith("searchTickets"));
 const params=path.get.parameters.map(p=>p.$ref?r.openapi.components.parameters[p.$ref.split("/").pop()]:p);
 const status=params.find(p=>p.name==="status");
 const broken=structuredClone(r.openapi);
 const bp=Object.values(broken.paths).find(p=>p.get?.operationId===path.get.operationId);
 const bs=bp.get.parameters.map(p=>p.$ref?broken.components.parameters[p.$ref.split("/").pop()]:p).find(p=>p.name==="status");
 assert.equal(status.explode,false);
 bs.explode=true;
 assert.throws(()=>assertQueryOpenApi(broken,op));
 const broken2=structuredClone(r.openapi);
 const bp2=Object.values(broken2.paths).find(p=>p.get?.operationId===path.get.operationId);
 bp2.get.parameters=bp2.get.parameters.filter(p=>(p.$ref?broken2.components.parameters[p.$ref.split("/").pop()]:p).name!=="sort");
 assert.throws(()=>assertQueryOpenApi(broken2,op));
});
