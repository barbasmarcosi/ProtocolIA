import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {compoundReferenceSql,derivedReferencePlans} from "../../packages/adapters/compound-reference.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
const root="examples/vnext/wolf-derived-reference";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
function compile(src,diagnostic){
 const tmp=mkdtempSync(join("examples/vnext",".compound-ref-"));
 try{
  cpSync(join(root,"contracts"),join(tmp,"contracts"),{recursive:true});
  cpSync(join(root,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
  writeFileSync(join(tmp,"contracts/main.tsp"),src);
  const r=spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),["compile",tmp],{encoding:"utf8",timeout:90000});
  const log=(r.stdout??"")+(r.stderr??"");
  if(diagnostic){assert.notEqual(r.status,0,log);assert.match(log,diagnostic);return;}
  assert.equal(r.status,0,log);
  return {ir:JSON.parse(readFileSync(join(tmp,"tsp-output/@protocolia/compiler/ir.json"),"utf8")),api:JSON.parse(readFileSync(join(tmp,"tsp-output/@typespec/openapi3/openapi.json"),"utf8"))};
 }finally{rmSync(tmp,{recursive:true,force:true});}
}
test("derive mode binds target authority and omits copied fields from HTTP input",()=>{
 const {ir,api}=compile(source);
 const child=ir.entities.find(e=>e.name==="ScheduledCourse");
 assert.equal(child.referenceTogether.mode,"derive");
 assert.equal(compoundReferenceSql(ir).length,2);
 assert.deepEqual(derivedReferencePlans(ir,api).get(child.name),{
  key:"courseCode",table:"course",identity:"code",readCapability:"courses.read",
  fields:["courseName"],columns:["course_name"]
 });
 const dto=api.components.schemas.ScheduledCourseInput;
 assert.deepEqual(Object.keys(dto.properties).sort(),["code","courseCode","scheduleCode"]);
 const invalid=structuredClone(api);invalid.components.schemas.ScheduledCourseInput.properties.courseName={type:"string"};
 assert.throws(()=>derivedReferencePlans(ir,invalid),/request wire/);
 const wrong=structuredClone(ir);wrong.operations.find(o=>o.name==="getScheduledCourse").capability="scheduled-courses.read";
 assert.throws(()=>compoundReferenceSql(wrong),/target read authority/);
 const mode=structuredClone(ir);mode.entities.find(e=>e.name===child.name).referenceTogether.mode="unchecked";
 assert.throws(()=>compoundReferenceSql(mode),/shape/);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_COMPOUND_REFERENCE_EVOLUTION/);
});
test("compiler rejects caller copy, unknown mode and weaker read authority",()=>{
 const marker="model ScheduledCourseInput {";
 assert.ok(source.includes(marker));
 compile(source.replace(marker,marker+" @minLength(5) @maxLength(8) courseName:string;"),/protocolia-derived-reference-request/);
 compile(source.replace('"code,courseName","derive"','"code,courseName","unknown"'),/protocolia-invalid-reference-together/);
 compile(source.replace('@capability("courses.read") op getScheduledCourse','@capability("scheduled-courses.read") op getScheduledCourse'),/protocolia-invalid-reference-together/);
});
