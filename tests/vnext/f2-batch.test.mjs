// F2: one guarded single-row write applied to many rows in one transaction
// (@batchOf). Checked at compile time and again by both generators. HTTP,
// PostgreSQL and OpenAPI on both targets: scripts/vnext/probe-errand-board-http.mjs
// (rows owned by a runner) and scripts/vnext/probe-shared-tickets-http.mjs
// (rows reached through shared desks).
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {batchPlans} from "../../packages/adapters/batch-write.mjs";

const source=readFileSync("examples/vnext/errand-board/contracts/main.tsp","utf8");
async function build(text,{emit=true,tamper}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f2b-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes,messages:program.diagnostics.map(d=>d.message).join("\n")};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,errors:{}};
  if(tamper)tamper(ir);
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=readFileSync(join(root,target,target==="nest"?"src/manifest.json":"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
const op=(ir,name)=>ir.operations.find(o=>o.name===name);

test("a batch reuses the plan of its single write on both targets",async()=>{
 const r=await build(source);
 assert.deepEqual(r.errors,{});
 assert.deepEqual(op(r.ir,"changeErrands").behavior,{kind:"batch",batch:{of:"changeErrand",ids:"ids",changes:"changes",max:20}});
 assert.deepEqual(op(r.ir,"finishErrands").behavior,{kind:"batch",batch:{of:"finishErrand",ids:"ids",max:20}});
 const plans=batchPlans(r.ir);
 assert.deepEqual(plans.get("changeErrands"),{of:"changeErrand",mode:"edit",ids:"ids",changes:"changes",max:20,identityType:"int32"});
 assert.deepEqual(plans.get("finishErrands"),{of:"finishErrand",mode:"transition",ids:"ids",max:20,identityType:"int32"});
 assert.deepEqual(plans.get("dropErrands"),{of:"dropErrand",mode:"delete",ids:"ids",max:20,identityType:"int32"});
 assert.deepEqual(JSON.parse(r.nest).operations.find(o=>o.name==="dropErrands").batch,{of:"dropErrand",mode:"delete",ids:"ids",max:20,identityType:"int32"});
 assert.match(r.spring,/new Batch\("changeErrand","edit","ids","changes",20,"int32"\)/);
});

test("batches that cannot reuse a guarded write are refused at compile time",async()=>{
 const refused=[
  ["an unknown operation",['@batchOf("finishErrand")','@batchOf("finishErrandz")']],
  ["an operation of another kind",['@batchOf("finishErrand")','@batchOf("getErrand")']],
  ["another grant",['@batchOf("finishErrand") @capability("errands.write")','@batchOf("finishErrand") @capability("errands.coordinate")']],
  ["no bound",['model ErrandIds { @minItems(1) @maxItems(20) ids: int32[]; }','model ErrandIds { @minItems(1) ids: int32[]; }']],
  ["a bound over 100",['model ErrandIds { @minItems(1) @maxItems(20) ids: int32[]; }','model ErrandIds { @minItems(1) @maxItems(101) ids: int32[]; }']],
  ["identities of another type",['model ErrandIds { @minItems(1) @maxItems(20) ids: int32[]; }','model ErrandIds { @minItems(1) @maxItems(20) ids: string[]; }']],
  ["an edit without its change model",['model ErrandBatchChange { @minItems(1) @maxItems(20) ids: int32[]; changes: ErrandChange; }','model ErrandBatchChange { @minItems(1) @maxItems(20) ids: int32[]; changes: ErrandInput; }']],
  ["changes for a transition",['op finishErrands(@body input: ErrandIds)','op finishErrands(@body input: ErrandBatchChange)']],
  ["a removal answering rows",['op dropErrands(@body input: ErrandIds): { @statusCode _: 204; }','op dropErrands(@body input: ErrandIds): Errands']],
  ["an edit answering nothing",['op changeErrands(@body input: ErrandBatchChange): Errands','op changeErrands(@body input: ErrandBatchChange): { @statusCode _: 204; }']],
  ["no conflict answer",['op finishErrands(@body input: ErrandIds): Errands | Missing | Invalid | Unauthorized | Forbidden | Conflict;','op finishErrands(@body input: ErrandIds): Errands | Missing | Invalid | Unauthorized | Forbidden;']],
  ["a key on the path",['@route("/api/errands/batch/done") @post','@route("/api/errands/batch/{id}/done") @post']],
  ["@batchOf on another kind",['@route("/api/errands/{id}") @get @behavior("get", "Errand") @capability','@route("/api/errands/{id}") @get @behavior("get", "Errand") @batchOf("finishErrand") @capability']],
  ["two batches of one write",['@batchOf("dropErrand")','@batchOf("finishErrand")']],
 ];
 for(const [label,pair] of refused){
  const r=await build(variant(pair),{emit:false});
  assert.ok(r.codes?.length,label+": accepted");
 }
});

test("a tampered batch is refused by both generators before anything is emitted",async()=>{
 const tamperings={
  "unknown operation":ir=>{op(ir,"finishErrands").behavior.batch.of="nothing";},
  "unguarded operation":ir=>{op(ir,"finishErrands").behavior.batch.of="getErrand";},
  "bound over 100":ir=>{op(ir,"finishErrands").behavior.batch.max=1000;},
  "public grant":ir=>{op(ir,"finishErrands").capability="public";},
  "changes dropped from an edit":ir=>{delete op(ir,"changeErrands").behavior.batch.changes;},
  "changes added to a removal":ir=>{op(ir,"dropErrands").behavior.batch.changes="changes";},
  "unsafe field name":ir=>{op(ir,"dropErrands").behavior.batch.ids="ids\"; DROP";},
  "extra plan key":ir=>{op(ir,"dropErrands").behavior.batch.sql="DELETE FROM errand";},
  "plan on another kind":ir=>{op(ir,"getErrand").behavior.batch={of:"dropErrand",ids:"ids",max:1};},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(source,{tamper});
  for(const t of ["nest","spring"]){
   assert.ok(r.errors[t],label+": "+t+" accepted");
   assert.doesNotMatch(r.errors[t],/ENOENT/,label+": "+t);
  }
 }
});
