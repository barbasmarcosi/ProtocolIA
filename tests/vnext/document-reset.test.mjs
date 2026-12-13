import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {resetPlans} from "../../packages/adapters/document-reset.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

async function load(source){
 const temp=mkdtempSync(resolve("tests/vnext/.s25-"));
 try{
  const path=join(temp,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
const wolf=readFileSync("examples/vnext/wolf-final-view/contracts/main.tsp","utf8");
const draft=readFileSync("examples/vnext/versioned-purchase-draft/contracts/main.tsp","utf8");

test("Wolf reset: locks the root, clears both scopes in order, assigns the default title",async()=>{
 const {ir,api}=await load(wolf);
 assert.ok(ir);
 const reset=ir.operations.find(o=>o.name==="reset");
 assert.deepEqual(reset.behavior,{kind:"reset",reset:{scopes:[{child:"Event",reference:"scheduleCode"},{child:"ScheduledCourse",reference:"scheduleCode"}],assignments:[{field:"title",value:"My Schedule"}]}});
 const plan=resetPlans(ir).get("reset");
 assert.deepEqual(plan.requiredWrites,["events.write","scheduled-courses.write","schedules.write"]);
 assert.match(plan.sql,/PERFORM 1 FROM "schedule" WHERE "code" = document_key FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ404'/);
 assert.ok(plan.sql.indexOf('DELETE FROM "event"')<plan.sql.indexOf('DELETE FROM "scheduled_course"'));
 assert.match(plan.sql,/UPDATE "schedule" SET "title"='My Schedule' WHERE "code" = document_key RETURNING jsonb_build_object\('code',"code",'title',"title"\)/);
 assert.equal(validateIr(ir),ir);
 const temp=mkdtempSync(resolve("tests/vnext/.s25-gen-"));
 try{for(const [name,generate] of [["nest",nest],["spring",spring]])generate(structuredClone(ir),structuredClone(api),join(temp,name));}
 finally{rmSync(temp,{recursive:true,force:true});}
});

test("a reset of a versioned draft requires If-Match and returns the revision",async()=>{
 const {ir}=await load(draft);
 const clear=ir.operations.find(o=>o.name==="clearDraft");
 assert.equal(clear.precondition,"ifMatch");
 assert.match(resetPlans(ir).get("clearDraft").sql,/'documentVersion',document_version/);
 const missing=await load(draft.replace('op clearDraft(@path code:string,@header("If-Match") ifMatch:string)','op clearDraft(@path code:string)'));
 assert.equal(missing.ir,undefined);
});

test("refuses resets that would grant authority or bypass field rules",async()=>{
 for(const [source,from,to] of [
  [wolf,'@resetField("title","My Schedule")','@resetField("title","'+"x".repeat(121)+'")'],                 // longer than the field
  [wolf,'@resetField("title","My Schedule")','@resetField("code","S9")'],                                    // identity
  [wolf,'@resetField("title","My Schedule")','@resetField("missing","x")'],
  [wolf,'@resetScope("Event","scheduleCode") ','@resetScope("Course","code") '],                             // not a child of the schedule
  [wolf,'@resetScope("Event","scheduleCode") ',''].map(x=>x).slice(0,2).concat(['@resetScope("Event","scheduleCode") @resetScope("Event","scheduleCode") ']),
  [wolf,' @route("/api/events/{code}") @delete @behavior("delete","Event") @capability("events.write") op removeEvent(@path code:string):{@statusCode _:204;}|Missing|Conflict|Unauthenticated|Forbidden;',''], // no real child delete
  [wolf,'@capability("schedules.write")\n op reset(','@capability("schedules.read")\n op reset('],
  [draft,'@resetField("title","Untitled draft")','@resetField("status","open")']                            // state field: transitions only
 ]){
  assert.equal(source.split(from).length,2,from.slice(0,60));
  const {ir,program}=await load(source.replace(from,to));
  assert.equal(ir,undefined,to.slice(0,80));
  assert.ok(program.diagnostics.some(d=>d.severity==="error"&&d.code?.startsWith("protocolia-")),program.diagnostics.map(d=>d.code).join(","));
 }
});
