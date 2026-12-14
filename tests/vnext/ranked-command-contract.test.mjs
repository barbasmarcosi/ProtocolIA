import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {bindRankedCommandWire} from "../../packages/adapters/ranked-command-wire.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";
import {resolve,join} from "node:path";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
test("three TPC-C operations compose in the candidate IR, with original nested payment wire",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/tpcc-payment-composed/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 assert.equal(validateIr(ir),ir);
 assert.ok(ir.operations.some(o=>o.name==="orderStatus"&&o.behavior.kind==="selectOne"));
 assert.ok(ir.operations.some(o=>o.name==="stockLevel"&&o.behavior.kind==="windowedDistinctAggregate"));
 const op=ir.operations.find(o=>o.name==="payment");
 assert.deepEqual([op.method,op.path,op.request,op.behavior.kind],["POST","/api/payment","PaymentInput","rankedTransaction"]);
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 // Match the CLI boundary: emitted JSON, not the emitter\u0027s internal objects.
 const api=JSON.parse(JSON.stringify(out.document));
 const w=bindRankedCommandWire(ir,"payment",api);
 assert.equal(w.plan.updates.length,3);
 assert.equal(w.plan.create.entity,"History");
 assert.equal(w.plan.create.serverOwned,true);
 assert.equal(w.plan.textUpdates.length,1);
 assert.ok(!ir.operations.some(o=>o.entity==="History"&&o.behavior.kind==="create"));
 assert.ok(!api.paths["/api/history"].post);
 assert.deepEqual(w.plan.result.fields,["code","district","customerNumber","firstName","lastName","balance"]);
 const root=mkdtempSync(join(tmpdir(),"pia-ranked-"));
 try{
  for(const [target,gen,path] of [["nest",nest,"src/schema.sql"],["spring",spring,"src/main/resources/db/migration/V1__contract_baseline.sql"]]){
   const dir=join(root,target);gen(structuredClone(ir),structuredClone(api),dir);
   const ddl=readFileSync(join(dir,path),"utf8");assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_payment"/);
   assert.match(ddl,/SECURITY INVOKER/);
   assert.match(ddl,/CASE WHEN "credit" = 'BC' THEN left\(/);
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});
