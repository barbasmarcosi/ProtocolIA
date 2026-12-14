import test from "node:test";
import assert from "node:assert/strict";
import {partitionedPendingPlan} from "../../packages/adapters/partitioned-pending-plan.mjs";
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
