import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {intervalExclusionSql} from "../../packages/adapters/interval-exclusion.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";

const root="examples/vnext/wolf-shared-interval";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
const compile=(src,diagnostic)=>{
 const tmp=mkdtempSync(join("examples/vnext",".interval-"));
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
};
test("shared intervals compose direct and one-hop sources into one exclusion domain",()=>{
 const ir=compile(source);
 const course=ir.entities.find(e=>e.name==="ScheduledCourse");
 assert.deepEqual(course.nonOverlapping,{partition:["scheduleCode","courseCode.meetingDays"],start:"courseCode.startMinute",endExclusive:"courseCode.endExclusive",group:"occupancy",members:"MTWHFSU"});
 const sql=intervalExclusionSql(ir);
 assert.equal(sql.filter(s=>s.startsWith("CREATE EXTENSION")).length,1);
 assert.equal(sql.filter(s=>s.startsWith("CREATE TABLE public.pia_interval_occupancy")).length,1);
 assert.equal(sql.filter(s=>s.includes(" AFTER INSERT OR DELETE ")).length,2);
 assert.match(sql.join("\n"),/FROM public."course" WHERE "code"=NEW."course_code" FOR SHARE/);
 assert.match(sql.join("\n"),/pg_advisory_xact_lock/);
 assert.match(sql.join("\n"),/EXCLUDE USING gist\(scope_key WITH =,member WITH =,slot WITH &&\)/);
 const bad=fn=>{const copy=structuredClone(ir);fn(copy,copy.entities.find(e=>e.name==="ScheduledCourse"));assert.throws(()=>intervalExclusionSql(copy));};
 bad((_,e)=>e.nonOverlapping.endExclusive="courseCode.missing");
 bad((_,e)=>e.nonOverlapping.start="scheduleCode.startMinute");
 bad((_,e)=>e.nonOverlapping.members="MM");
 bad((_,e)=>e.nonOverlapping.group="different");
 bad((_,e)=>e.nonOverlapping.partition[0]="courseCode");
 bad((x)=>x.operations.find(o=>o.name==="createEvent").capability="events.write");
 bad((x)=>x.operations.push({entity:"Course",name:"patchTime",behavior:{kind:"patchFields",field:"startMinute",input:"startMinute"},capability:"courses.write"}));
 bad((x)=>x.entities.find(e=>e.name==="Course").fields.find(f=>f.name==="meetingDays").nullable=true);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_INTERVAL_EVOLUTION|UNSUPPORTED_COMPOUND_REFERENCE_EVOLUTION/);
});
test("TypeSpec rejects incompatible grouped invariants",()=>{
 for(const [a,b] of [
  ['"courseCode.startMinute","courseCode.endExclusive"','"courseCode.startMinute","scheduleCode.endExclusive"'],
  ['"occupancy","MTWHFSU"','"occupancy","MM"'],
  [',courseCode.meetingDays"',',courseCode.unknown"']
 ]){
  assert.ok(source.includes(a));compile(source.replace(a,b),/protocolia-invalid-non-overlapping/);
 }
});

test("optional referenced intervals compose with source import, protected view and document reset",()=>{
 const candidate=readFileSync("examples/vnext/wolf-composed/contracts/main.tsp","utf8");
 const ir=compile(candidate);
 const entity=ir.entities.find(e=>e.name==="ScheduledCourse");
 assert.equal(entity.nonOverlapping.absentMember,"A");
 assert.equal(entity.referenceTogether.mode,"derive");
 assert.ok(["importRecords","exportRecords","reset","view"].every(kind=>ir.operations.some(o=>o.behavior.kind===kind)));
 assert.equal(ir.operations.find(o=>o.name==="importCatalog").textRecords.fields.find(f=>f.name==="endExclusive").codec,"hhmmInclusiveEnd");
 assert.ok(ir.operations.find(o=>o.name==="exportSchedule").textExport.every(section=>section.fields.some(f=>f.codec==="hhmmInclusiveEnd")));
 const sql=intervalExclusionSql(ir).join("\n");
 assert.match(sql,/"meeting_days"='A' AND "start_minute" IS NULL AND "end_exclusive" IS NULL/);
 assert.match(sql,/"start_minute" IS NOT NULL AND "end_exclusive" IS NOT NULL/);
 assert.match(sql,/IF v_members='A' THEN RETURN NEW/);
 assert.match(sql,/Unexpected absent interval projection/);
 const invalid=structuredClone(ir);
 invalid.entities.find(e=>e.name==="ScheduledCourse").nonOverlapping.absentMember="M";
 assert.throws(()=>intervalExclusionSql(invalid),/Invalid absent interval member/);
 const unsafe=structuredClone(ir);
 unsafe.operations.find(o=>o.behavior.kind==="reset").entity="Course";
 unsafe.operations.find(o=>o.behavior.kind==="reset").behavior.reset.assignments=[{field:"meetingDays",value:"A"}];
 assert.throws(()=>intervalExclusionSql(unsafe),/Reset cannot modify shared interval source fields/);
});
