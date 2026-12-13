import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {protectedCollectionPlans,collectionIndexes} from "../../packages/adapters/protected-collection.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

async function load(dir,source){
 const temp=source===undefined?undefined:mkdtempSync(resolve("tests/vnext/.s23b-"));
 const path=temp?join(temp,"main.tsp"):resolve(dir,"contracts/main.tsp");
 if(temp)writeFileSync(path,source);
 try{
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{if(temp)rmSync(temp,{recursive:true,force:true});}
}

test("Wolf final view: two unbounded collections, distinct credits, plain GET untouched",async()=>{
 const {ir,api}=await load("examples/vnext/wolf-final-view");
 assert.ok(ir);
 const view=ir.operations.find(o=>o.name==="finalSchedule");
 assert.equal(view.behavior.kind,"view");
 assert.deepEqual(view.responseMapping.collections.map(c=>[c.name,c.mode,c.requiredRead,c.relatedReads??[]]),
  [["courses","all","scheduled-courses.read",["courses.read"]],["events","all","events.read",[]]]);
 assert.deepEqual(view.responseMapping.aggregates.map(a=>[a.name,a.function,a.requiredReads]),[["totalCredits","sumDistinct",["courses.read","scheduled-courses.read"]]]);
 assert.equal(ir.operations.find(o=>o.name==="getSchedule").responseMapping,undefined);
 const plan=protectedCollectionPlans(ir).get("finalSchedule");
 assert.deepEqual(plan.requiredReads,["courses.read","events.read","scheduled-courses.read"]);
 assert.match(plan.nest,/SUM\(d\.v\),0\)::bigint FROM \(SELECT DISTINCT "g_course_code"\."code" AS k,"g_course_code"\."credits" AS v FROM "scheduled_course" t/);
 assert.doesNotMatch(plan.nest,/LIMIT/);
 assert.ok(collectionIndexes(ir).some(s=>s.includes('ON "event" ("schedule_code","title" COLLATE "C","code" COLLATE "C")')));
 assert.equal(validateIr(ir),ir);
 const temp=mkdtempSync(resolve("tests/vnext/.s23b-gen-"));
 try{
  for(const [name,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,name));
   // An unbounded collection cannot advertise a bound it does not keep.
   const bad=structuredClone(api),schemas=bad.components.schemas;
   schemas.FinalScheduleView.properties.events.maxItems=50;
   assert.throws(()=>generate(structuredClone(ir),bad,join(temp,"bad-"+name)),/bounded collection wire shape/);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("rejects implicit unbounded scopes, ambiguous sums and misplaced modes",async()=>{
 const source=readFileSync("examples/vnext/view-playlist/contracts/main.tsp","utf8");
 for(const [from,to] of [
  ['"position","asc","all")','"position","asc")'],                                   // no maximum, no explicit "all"
  ['@readAggregate("uniqueSeconds","sumDistinct","Entry","playlistCode","trackCode.seconds")','@readAggregate("uniqueSeconds","sum","Entry","playlistCode","trackCode.seconds")'], // repeated tracks: ambiguous
  ['@readAggregate("uniqueSeconds","sumDistinct","Entry","playlistCode","trackCode.seconds")','@readAggregate("uniqueSeconds","sumDistinct","Entry","playlistCode","position")'], // nothing distinct to add
  ['"position","asc","all")','"position","asc","some")'],
  ['@capability("playlists.read")\n op playlistView','@capability("public")\n op playlistView'],
  ['op playlistView(@path code:string)','op playlistView(@path code:string,@query extra:string)']
 ]){
  assert.equal(source.split(from).length,2,from);
  const {ir,program}=await load(undefined,source.replace(from,to));
  assert.equal(ir,undefined,to);
  assert.ok(program.diagnostics.some(d=>d.severity==="error"&&(d.code?.startsWith("protocolia-")||d.code?.startsWith("@typespec/http"))),program.diagnostics.map(d=>d.code).join(","));
 }
});

test("view composes in the playlist domain on both generators",async()=>{
 const {ir,api}=await load("examples/vnext/view-playlist");
 assert.ok(ir);
 const plan=protectedCollectionPlans(ir).get("playlistView");
 assert.match(plan.nest,/'entryCount',\(SELECT count\(\*\)::integer FROM "entry" t/);
 assert.match(plan.nest,/'distinctTracks',\(SELECT count\(DISTINCT t\."track_code"\)::integer/);
 assert.match(plan.nest,/ORDER BY t\."posted" DESC,t\."code" COLLATE "C" ASC/);
 const temp=mkdtempSync(resolve("tests/vnext/.s23b-gen-"));
 try{for(const [name,generate] of [["nest",nest],["spring",spring]])generate(structuredClone(ir),structuredClone(api),join(temp,name));}
 finally{rmSync(temp,{recursive:true,force:true});}
});
