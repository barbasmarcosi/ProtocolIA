// F2 collaboration primitives, checked on the S33-R contract
// (examples/vnext/team-projects): a write lock on a shared record and on every
// row under it (@writeLock), a principal leaving its own grant
// (@accessGrant(..., "leave")), the caller's effective level answered on each
// record (@callerLevel), a list of accounts that must reach the row that owns
// it (@referenceList of the account + @principalAccess) and the "has" filter
// over a reference list. The HTTP behaviour on both targets is checked by
// scripts/vnext/probe-team-projects-http.mjs (docs/vnext/s33r/ACCEPTANCE.md).
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {sharedAccessPlan,sharedAccessSchema} from "../../packages/adapters/shared-access.mjs";
import {assertStructuredValues,principalAccessSchema,referenceListPlan} from "../../packages/adapters/structured-values.mjs";
import {buildQueryPlan} from "../../packages/adapters/query-plan.mjs";

const source=readFileSync("examples/vnext/team-projects/contracts/main.tsp","utf8");
async function build(text){
 const root=mkdtempSync(resolve("tests/vnext/.f2c-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,codes:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code),messages:program.diagnostics.map(d=>d.message).join("\n")};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("a lock, a leave, the caller's level and a list of accounts compose with shared access",async()=>{
 const {ir,codes}=await build(source);
 assert.deepEqual(codes,[]);
 const project=sharedAccessPlan(ir,"Project"),task=sharedAccessPlan(ir,"Task"),member=sharedAccessPlan(ir,"TeamMember"),share=sharedAccessPlan(ir,"ProjectShare");
 assert.equal(project.locked,"protocolia_locked_project");assert.equal(project.lockField,"archived");assert.equal(project.callerLevel,"level");
 assert.equal(task.locked,"protocolia_locked_task");assert.equal(task.lockField,undefined);assert.equal(task.callerLevel,"level");
 assert.equal(member.leave,"person");assert.equal(share.leave,undefined);
 // Grants are never locked: an archived project can still be shared or unshared.
 assert.equal(share.locked,undefined);
 const sql=sharedAccessSchema(ir).join("\n");
 assert.match(sql,/FUNCTION protocolia_locked_project\(k integer\)[\s\S]*bool_or\(t\."archived"\)/);
 assert.match(sql,/FUNCTION protocolia_locked_task\(k integer\)[\s\S]*protocolia_locked_project\(t\."project"\)/);
 assert.match(sql,/FUNCTION protocolia_locked_comment\(k integer\)[\s\S]*protocolia_locked_task\(t\."task"\)/);
 // Every assignee must read the task when the link is written.
 const task0=ir.entities.find(e=>e.name==="Task"),assignees=task0.fields.find(f=>f.name==="assignees");
 assert.deepEqual(referenceListPlan(ir,task0,assignees).principalAccess,"read");
 const trigger=principalAccessSchema(ir).join("\n");
 assert.match(trigger,/BEFORE INSERT OR UPDATE ON task__assignees/);
 assert.match(trigger,/IF protocolia_level_task\(NEW\.target_id, false, NEW\.owner_id\) < 1 THEN/);
 assert.match(trigger,/ERRCODE = '23514'/);
 // "has" keeps the rows whose list names the item; the list is projected from its link table.
 const plan=buildQueryPlan(ir,ir.operations.find(o=>o.name==="searchTasks"));
 const has=plan.filters.find(f=>f.name==="assignee");
 assert.equal(has.predicate,'EXISTS (SELECT 1 FROM task__assignees l WHERE l.owner_id = t0."id" AND l.target_id = ?)');
 assert.equal(has.type,"string");assert.equal(has.maxLength,30);
 assert.match(plan.projection,/json_agg\(g\.username ORDER BY l\.position\)[^)]*\) FROM task__assignees l JOIN person g ON g\.username = l\.target_id WHERE l\.owner_id = t0\."id"\) AS "assignees"/);
});

test("collaboration primitives outside their safe shape are refused",async()=>{
 const cases=[
  // A lock belongs to a shared record, is one boolean with a value, and is written alone.
  [['    done: boolean;\n    @minValue(1) @maxValue(5) priority','    @writeLock done: boolean;\n    @minValue(1) @maxValue(5) priority'],"invalid-shared-access"],
  [['@writeLock archived?: boolean = false;','@writeLock archived?: boolean | null;'],"invalid-shared-access"],
  [['@editFields("archived")','@editFields("archived,title")'],"invalid-shared-access"],
  // Only an account principal leaves its own grant; the option is named.
  [['@accessGrant("project", "team", "level")','@accessGrant("project", "team", "level", "leave")'],"invalid-shared-access"],
  [['@accessGrant("team", "person", "level", "leave")','@accessGrant("team", "person", "level", "quit")'],"invalid-shared-access"],
  // The caller's level is a required read/write/admin enum, answered on shared rows only.
  [['    @callerLevel level: ProjectLevel;\n  }\n  model ProjectInput','    @callerLevel level?: ProjectLevel;\n  }\n  model ProjectInput'],"invalid-caller-level"],
  [['    @callerLevel level: ProjectLevel;\n  }\n  model ProjectInput','    @callerLevel level: TeamLevel;\n  }\n  model ProjectInput'],"invalid-caller-level"],
  // A list of accounts states the level each must hold, names them by identity and never creates one.
  [['@referenceList("Person", "username", "existing") @principalAccess("read")','@referenceList("Person", "username", "existing")'],"invalid-structured-value"],
  [['@referenceList("Person", "username", "existing") @principalAccess("read")','@referenceList("Person", "username", "create") @principalAccess("read")'],"invalid-structured-value"],
  [['@referenceList("Person", "username", "existing") @principalAccess("read")','@referenceList("Person", "email", "existing") @principalAccess("read")'],"invalid-structured-value"],
  [['@principalAccess("read") assignees','@principalAccess("owner") assignees'],"invalid-structured-value"],
  // "has" applies to a reference list only.
  [['@queryFilter("assignees", "has")','@queryFilter("title", "has")'],"protocolia-query-filter"],
  // At most ten filters per query.
  [['@query @queryFilter("assignees", "has")','@query @queryFilter("percentDone", "gte") a1?: int32, @query @queryFilter("percentDone", "lte") a2?: int32, @query @queryFilter("title", "ne") @minLength(1) @maxLength(9) a3?: string, @query @queryFilter("assignees", "has")'],"query-shape"],
 ];
 const missed=[];
 for(const [pair,code] of cases){
  const {ir,codes,messages}=await build(variant(pair));
  if(codes.some(c=>c.endsWith(code)))continue;
  // Some shapes compile and are refused by the adapters, before any file is written.
  let refused=false;
  if(codes.length===0)try{
   assertStructuredValues(ir);
   for(const e of ir.entities)sharedAccessPlan(ir,e.name);
   for(const o of ir.operations)if(o.query)buildQueryPlan(ir,o);
  }catch{refused=true;}
  if(!refused)missed.push(pair[1]+" -> "+JSON.stringify(codes)+" "+messages.slice(0,300));
 }
 assert.deepEqual(missed,[]);
});
