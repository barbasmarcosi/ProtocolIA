import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {intervalExclusionSql} from "../../packages/adapters/interval-exclusion.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";

const root="examples/vnext/partitioned-interval";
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
test("partitioned intervals compile to a database-level exclusion, not a preflight query",()=>{
 const ir=compile(source);
 const event=ir.entities.find(e=>e.name==="Event");
 assert.deepEqual(event.nonOverlapping,{partition:["scheduleCode","meetingDays"],start:"startMinute",endExclusive:"endExclusive"});
 assert.deepEqual(intervalExclusionSql(ir),[
  "CREATE EXTENSION IF NOT EXISTS btree_gist;",
  "ALTER TABLE event ADD CONSTRAINT ex_event_interval EXCLUDE USING gist (schedule_code WITH =,meeting_days WITH =,int4range(start_minute,end_exclusive,'[)') WITH &&);"
 ]);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_INTERVAL_EVOLUTION/);
 const clone=structuredClone(ir);delete clone.entities.find(e=>e.name==="Event").nonOverlapping;
 assert.deepEqual(intervalExclusionSql(clone),[]);
 const bad=fn=>{const copy=structuredClone(ir);fn(copy,copy.entities.find(e=>e.name==="Event"));assert.throws(()=>intervalExclusionSql(copy));};
 bad((_,e)=>e.nonOverlapping.partition=["scheduleCode","scheduleCode"]);
 bad((_,e)=>e.nonOverlapping.partition=["scheduleCode","missing"]);
 bad((_,e)=>e.fields.find(f=>f.name==="startMinute").nullable=true);
 bad((_,e)=>delete e.fields.find(f=>f.name==="endExclusive").greaterThanField);
 bad((_,e)=>e.nonOverlapping.start="startMinute); DROP TABLE event");
 bad((x)=>x.operations.find(o=>o.name==="createEvent").statuses=[201,400,401,403]);
 bad((x)=>x.operations.find(o=>o.name==="createEvent").capability="public");
 bad((x)=>x.operations.find(o=>o.name==="createEvent").behavior.reserve={});
});
test("TypeSpec rejects malformed interval declarations",()=>{
 for(const [from,to] of [
  ['@nonOverlapping("scheduleCode,meetingDays"','@nonOverlapping("scheduleCode,unknown"'],
  ['@nonOverlapping("scheduleCode,meetingDays"','@nonOverlapping("scheduleCode,scheduleCode"'],
  ['"startMinute","endExclusive")','"endExclusive","startMinute")']
 ]){
  assert.ok(source.includes(from));
  compile(source.replace(from,to),/protocolia-invalid-non-overlapping/);
 }
});
