import test from "node:test";
import assert from "node:assert/strict";
import {partitionedPendingPlan,partitionedPendingEffects} from "../../packages/adapters/partitioned-pending-plan.mjs";
import {partitionedPendingJobPlan,partitionedPendingJobCapabilities,assertPartitionedPendingJobSchemas,bindPartitionedPendingJob} from "../../packages/adapters/partitioned-pending-job.mjs";
const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,minLength:1,maxLength:40,...extra});
const ref=(name,target,extra={})=>text(name,{reference:{target,onDelete:"restrict"},...extra});
const int=(name,min,max)=>({name,type:"int32",required:true,nullable:false,min,max});
const ent=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[text("code",{unique:true}),...fields],...(uniqueTogether?{uniqueTogether}:{})});
function fixture(){
 const entities=[ent("Site",[]),ent("Area",[ref("site","Site"),int("ordinal",1,10)],["site","ordinal"]),ent("Ticket",[ref("area","Area"),int("number",1,10000)],["area","number"]),ent("QueueEntry",[ref("ticket","Ticket",{unique:true})])];
 const operations=entities.map(e=>({entity:e.name,method:"GET",capability:e.name+".read",behavior:{kind:"get"}}));
 return {ir:{entities,operations},spec:{scope:{entity:"Site"},partition:{entity:"Area",scope:"site",number:"ordinal"},parent:{entity:"Ticket",partition:"area",order:"number"},pending:{entity:"QueueEntry",parent:"ticket"}}};
}
test("partitioned oldest pending uses stable locking, skips empty partitions and consumes exact selected row",()=>{
 const {ir,spec}=fixture(),p=partitionedPendingPlan(ir,spec);
 assert.equal(p.partition.maxRows,10);
 assert.deepEqual(p.requiredReads,["Area.read","QueueEntry.read","Site.read","Ticket.read"]);
 assert.match(p.partitionLoop,/WHERE "site" = v_scope_key ORDER BY "ordinal" FOR UPDATE/);
 assert.match(p.oldestSql,/JOIN "ticket" o ON p\."ticket" = o\."code"/);
 assert.match(p.oldestSql,/WHERE o\."area" = v_partition_key ORDER BY o\."number" ASC LIMIT 1 FOR UPDATE OF p,o/);
 assert.doesNotMatch(p.oldestSql,/SKIP LOCKED/);
 assert.equal(p.skipEmpty,"IF NOT FOUND THEN CONTINUE; END IF;");
 assert.match(p.deleteSql,/DELETE FROM "queue_entry" WHERE "code" = v_pending_key AND "ticket" = v_parent_key/);
 assert.equal(p.deletion.maxRows,1);assert.equal(p.transaction.onFailure,"rollback-all");
});
test("partitioned pending refuses unbounded or ambiguous ordering and write bypasses",()=>{
 for(const mutate of [
  (i,s)=>i.entities[1].fields.at(-1).max=101,
  (i,s)=>delete i.entities[1].uniqueTogether,
  (i,s)=>delete i.entities[2].uniqueTogether,
  (i,s)=>i.entities[3].fields.at(-1).unique=false,
  (i,s)=>i.entities[0].fields.push(ref("queue","QueueEntry")),
  (i,s)=>i.operations.push({entity:"QueueEntry",method:"DELETE",capability:"queue.write",behavior:{kind:"delete"}}),
  (i,s)=>i.entities[2].fields.at(-1).ownerManaged=true,
  (i,s)=>s.parent.order="area"
 ]){
  const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>partitionedPendingPlan(ir,spec),/Unsupported/);
 }
});

function effectFixture(){
 const {ir,spec}=fixture();
 const money=(name,min,max)=>({name,type:"decimal",required:true,nullable:false,decimal:{precision:12,scale:2,min,max}});
 ir.entities.find(e=>e.name==="Ticket").fields.push(ref("account","Account"),{...int("agent",1,10),required:false});
 ir.entities.push(ent("Detail",[ref("ticket","Ticket"),int("ordinal",1,15),money("amount","0.00","1000.00"),{name:"closedAt",type:"utcDateTime",required:false,nullable:false}],["ticket","ordinal"]),
  ent("Account",[ref("area","Area"),money("balance","-9999999999.99","9999999999.99"),int("completed",0,2147483647)]));
 for(const n of ["Detail","Account"])ir.operations.push({entity:n,method:"GET",capability:n+".read",behavior:{kind:"get"}});
 ir.operations.push({entity:"Account",method:"POST",capability:"Account.write",behavior:{kind:"create"}},
  {entity:"Ticket",name:"openTicket",method:"POST",capability:"ticket.command",behavior:{kind:"rankedCollectionTransaction",spec:{create:["Ticket","QueueEntry","Detail"].map(entity=>({entity}))}}});
 return {ir,spec:{selection:spec,details:{entity:"Detail",parent:"ticket",ordinal:"ordinal",amount:"amount",timestamp:"closedAt",minRows:5,maxRows:15},parent:{recipient:"account",assignment:{field:"agent",min:1,max:10}},recipient:{entity:"Account",partition:"area",amount:"balance",count:"completed"}}};
}
test("compose exact detail timestamp, total and recipient effects with oldest consumption",()=>{
 const {ir,spec}=effectFixture(),p=partitionedPendingEffects(ir,spec);
 assert.deepEqual(p.requiredWrites,["Account.write"]);
 assert.deepEqual(p.serverOwnedEntities,["Ticket","QueueEntry","Detail"]);
 assert.match(p.perPartitionSql,/UPDATE "ticket" SET "agent" = v_assignment/);
 assert.match(p.perPartitionSql,/UPDATE "detail" SET "closed_at" = v_effect_time/);
 assert.match(p.perPartitionSql,/RETURNING "amount"\) SELECT count\(\*\),sum\("amount"\)/);
 assert.match(p.perPartitionSql,/v_detail_count BETWEEN 5 AND 15/);
 assert.match(p.perPartitionSql,/UPDATE "account" SET "balance" = "balance" \+ v_detail_total/);
 assert.match(p.perPartitionSql,/"area" = v_partition_key/);
 assert.match(p.perPartitionSql,/"completed" < 2147483647/);
 assert.equal(p.transaction.onFailure,"rollback-all");
});
test("reject incomplete ownership, unbounded detail and cross-partition recipient",()=>{
 for(const mutate of [
  (i,s)=>i.operations.at(-1).behavior.spec.create.pop(),
  (i,s)=>s.details.maxRows=14,(i,s)=>s.parent.assignment.max=11,
  (i,s)=>i.entities.find(e=>e.name==="Detail").fields.at(-1).required=true,
  (i,s)=>i.entities.find(e=>e.name==="Account").fields.find(f=>f.name==="area").reference.target="Site",
  (i,s)=>i.entities.find(e=>e.name==="Account").fields.find(f=>f.name==="balance").decimal.scale=3,
  (i,s)=>i.operations.at(-2).capability="public",
  (i,s)=>i.operations.push({entity:"Detail",method:"PATCH",behavior:{kind:"patchFields"},capability:"Detail.write"})
 ]){
  const {ir,spec}=effectFixture();mutate(ir,spec);assert.throws(()=>partitionedPendingEffects(ir,spec),/Unsupported/);
 }
});

function jobFixture(){
 const {ir,spec}=effectFixture();
 ir.entities.push(ent("BatchJob",[ref("site","Site"),int("agent",1,10),text("state",{initial:"queued",choices:["queued","done","failed"].map(value=>({value}))}),{...int("attempts",0,3),required:false},text("outcome",{required:false,maxLength:5000})]));
 ir.operations.push({entity:"BatchJob",method:"GET",capability:"BatchJob.read",behavior:{kind:"get"}});
 return {ir,spec:{effect:spec,job:{entity:"BatchJob",scope:"site",assignment:"agent",state:"state",attempts:"attempts",outcome:"outcome",maxAttempts:3}}};
}
test("persistent enqueue and whole-transaction worker bind exact guarded effects and atomic settlement",()=>{
 const {ir,spec}=jobFixture(),p=partitionedPendingJobPlan(ir,spec,2);
 assert.equal(p.successStatus,202);assert.equal(p.functionName,"pia_jobs_step_2");
 assert.deepEqual(p.clientDenied,["code","state","attempts","outcome"]);
 assert.match(p.enqueueSql,/gen_random_uuid\(\)::text/);
 assert.match(p.enqueueSql,/RETURN jsonb_build_object\('job',v_job\)/);
 assert.match(p.workerSql,/current_setting\('transaction_isolation'\) = 'serializable'/);
 assert.match(p.workerSql,/LIMIT 1 FOR UPDATE SKIP LOCKED/);
 assert.match(p.workerSql,/ORDER BY o\."number" ASC LIMIT 1 FOR UPDATE OF p,o/);
 assert.match(p.workerSql,/EXCEPTION WHEN serialization_failure OR deadlock_detected THEN RAISE/);
 assert.match(p.workerSql,/"state"='done'/);
 assert.match(p.workerSql,/THEN 'failed' ELSE 'queued' END/);
 assert.match(p.workerSql,/REVOKE ALL ON FUNCTION/);
 assert.equal(p.retry.mode,"next-poll-whole-transaction");
 const caps=partitionedPendingJobCapabilities(p,"batch.command");
 assert.equal(caps.includes("Account.write"),true);
 assert.equal(caps.includes("BatchJob.read"),true);
 assert.throws(()=>partitionedPendingJobCapabilities(p,"Account.write"),/Unsupported/);
});
test("durable job rejects direct writes, bad bounds, foreign state and mismatched assignment",()=>{
 for(const mutate of [
  (i,s)=>s.job.maxAttempts=4,(i,s)=>s.job.assignment="attempts",
  (i,s)=>i.entities.at(-1).fields.find(f=>f.name==="outcome").maxLength=20,
  (i,s)=>i.entities.at(-1).fields.find(f=>f.name==="state").initial="done",
  (i,s)=>i.entities.at(-1).fields.find(f=>f.name==="site").reference.target="Area",
  (i,s)=>i.operations.push({entity:"BatchJob",method:"POST",capability:"BatchJob.write",behavior:{kind:"create"}})
 ]){
  const {ir,spec}=jobFixture();mutate(ir,spec);assert.throws(()=>partitionedPendingJobPlan(ir,spec),/Unsupported/);
 }
});

test("enqueue schemas forbid extra state or drift and synthetic ownership cannot authorize public jobs",()=>{
 const {ir,spec}=jobFixture(),p=partitionedPendingJobPlan(ir,spec);
 const object=properties=>({type:"object",properties,required:Object.keys(properties)});
 assert.equal(assertPartitionedPendingJobSchemas(p,object(p.request),object(p.response)),p);
 assert.throws(()=>assertPartitionedPendingJobSchemas(p,object({...p.request,state:{type:"string"}}),object(p.response)),/Unsupported/);
 assert.throws(()=>assertPartitionedPendingJobSchemas(p,object({...p.request,agent:{...p.request.agent,maximum:11}}),object(p.response)),/Unsupported/);
 assert.throws(()=>assertPartitionedPendingJobSchemas(p,object(p.request),object({job:{type:"string"}})),/Unsupported/);
 ir.operations.push({name:"processBatch",entity:"BatchJob",method:"POST",path:"/api/batch",request:"BatchInput",capability:"batch.command",statuses:[202,400,401,403,409],behavior:{kind:"partitionedPendingJob",spec}});
 assert.throws(()=>bindPartitionedPendingJob(ir,"processBatch"),/Unsupported/);
});
