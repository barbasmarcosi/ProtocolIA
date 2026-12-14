import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {rankedAuthoredCollectionSql} from "../../packages/adapters/ranked-collection-command.mjs";
import {partitionedPendingJobSql} from "../../packages/adapters/partitioned-pending-job.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";
import {resolve,join} from "node:path";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
test("all five logical TPC-C operations compile and generate a persistent serializable worker",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/tpcc-delivery-composed/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 assert.equal(validateIr(ir),ir);
 for(const [name,kind] of [["payment","rankedTransaction"],["orderStatus","selectOne"],["stockLevel","windowedDistinctAggregate"],["newOrder","rankedCollectionTransaction"],["delivery","partitionedPendingJob"]])assert.equal(ir.operations.find(o=>o.name===name)?.behavior.kind,kind);
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=JSON.parse(JSON.stringify(out.document)),p=rankedAuthoredCollectionSql(ir,"newOrder",api);
 const job=partitionedPendingJobSql(ir,"delivery",api);
 assert.equal(job.successStatus,202);assert.equal(job.ownerOperation,"newOrder");assert.equal(job.stateField,"state");
 assert.equal(job.requiredCapabilities.includes("customers.write"),true);
 assert.equal(job.requiredCapabilities.includes("delivery-jobs.read"),true);
 assert.deepEqual(p.serverOwnedEntities,["OrderRecord","NewOrder","OrderLine"]);
 assert.deepEqual(p.coveredEntities,["Customer","District","Item","NewOrder","OrderLine","OrderRecord","Stock","Warehouse"]);
 for(const route of ["/api/orders","/api/new-orders","/api/order-lines","/api/history","/api/delivery-jobs"])assert.ok(!api.paths[route].post);
 const root=mkdtempSync(join(tmpdir(),"pia-ranked-collection-"));
 try{
  for(const [target,gen,path] of [["nest",nest,"src/schema.sql"],["spring",spring,"src/main/resources/db/migration/V1__contract_baseline.sql"]]){
   const dir=join(root,target);gen(structuredClone(ir),structuredClone(api),dir);
   const ddl=readFileSync(join(dir,path),"utf8");
   assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_collection_new_order"/);
   assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_payment"/);
   assert.match(ddl,/WITH ORDINALITY ORDER BY ordinality/);
   assert.match(ddl,/INSERT INTO "new_order"/);
   assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_enqueue_delivery_job"/);
   assert.match(ddl,/CREATE FUNCTION public\."pia_jobs_step_0"/);
   assert.match(ddl,/LIMIT 1 FOR UPDATE SKIP LOCKED/);
   assert.match(ddl,/state IN \('done','failed','queued'\)/);
   assert.match(ddl,/serialization_failure OR deadlock_detected THEN RAISE/);
   assert.match(ddl,/"delivery_count" = "delivery_count" \+ 1/);
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});
