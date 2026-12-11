import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {compoundReferenceSql} from "../../packages/adapters/compound-reference.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
const root="examples/vnext/wolf-compound-reference";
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
  return JSON.parse(readFileSync(join(tmp,"tsp-output/@protocolia/compiler/ir.json"),"utf8"));
 }finally{rmSync(tmp,{recursive:true,force:true});}
}
test("identity-anchored required tuple compiles to database-enforced referential integrity",()=>{
 const ir=compile(source);
 const child=ir.entities.find(e=>e.name==="ScheduledCourse");
 assert.deepEqual(child.referenceTogether,{local:["courseCode","courseName"],target:"Course",remote:["code","courseName"]});
 assert.deepEqual(compoundReferenceSql(ir),[
  'ALTER TABLE "course" ADD CONSTRAINT "uq_course_ref_0" UNIQUE ("code","course_name");',
  'ALTER TABLE "scheduled_course" ADD CONSTRAINT "fk_scheduled_course_tuple" FOREIGN KEY ("course_code","course_name") REFERENCES "course" ("code","course_name") ON UPDATE RESTRICT ON DELETE RESTRICT;'
 ]);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_COMPOUND_REFERENCE_EVOLUTION/);
 const old=structuredClone(ir);delete old.entities.find(e=>e.name==="ScheduledCourse").referenceTogether;
 assert.deepEqual(compoundReferenceSql(old),[]);
 const bad=fn=>{const copy=structuredClone(ir);fn(copy,copy.entities.find(e=>e.name==="ScheduledCourse"));assert.throws(()=>compoundReferenceSql(copy));};
 bad((_,e)=>e.referenceTogether.remote=["courseName","code"]);
 bad((_,e)=>e.referenceTogether.local=["courseCode","courseCode"]);
 bad((_,e)=>e.fields.find(f=>f.name==="courseName").nullable=true);
 bad((_,e)=>delete e.fields.find(f=>f.name==="courseCode").reference);
 bad((_,e)=>e.referenceTogether.target="Schedule");
 bad((_,e)=>e.fields.find(f=>f.name==="courseName").maxLength=9);
 bad((x)=>x.operations.find(o=>o.name==="createScheduledCourse").capability="public");
 bad((x)=>x.operations.push({entity:"Course",name:"mutateName",behavior:{kind:"patchFields",field:"courseName",input:"courseName"},capability:"courses.write"}));
 // Same primitive, unrelated domain and names, no special-case entity recognition.
 const generic=structuredClone(ir);
 const parent=generic.entities.find(e=>e.name==="Course");
 parent.name="CatalogEntry";
 const line=generic.entities.find(e=>e.name==="ScheduledCourse");
 line.name="OrderItem";line.referenceTogether.target=parent.name;
 for(const e of generic.entities)for(const f of e.fields)if(f.reference?.target==="Course")f.reference.target=parent.name;
 for(const op of generic.operations){if(op.entity==="Course")op.entity=parent.name;else if(op.entity==="ScheduledCourse")op.entity=line.name;}
 assert.match(compoundReferenceSql(generic).join("\n"),/REFERENCES "catalog_entry"/);
});
test("compiler fails closed on malformed compound reference",()=>{
 for(const [from,to] of [
  ['"courseCode,courseName","Course","code,courseName"','"courseCode,missing","Course","code,courseName"'],
  ['"courseCode,courseName","Course","code,courseName"','"courseCode,courseName","Schedule","code,courseName"'],
  ['"courseCode,courseName","Course","code,courseName"','"courseCode,courseCode","Course","code,courseName"']
 ]){
  assert.ok(source.includes(from));compile(source.replace(from,to),/protocolia-invalid-reference-together/);
 }
});
