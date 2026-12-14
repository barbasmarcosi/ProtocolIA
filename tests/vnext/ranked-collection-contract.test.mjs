import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {rankedAuthoredCollectionSql} from "../../packages/adapters/ranked-collection-command.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";
import {resolve,join} from "node:path";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
test("New-Order composes with Payment and both reads through TypeSpec and both generators",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/tpcc-order-composed/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 assert.equal(validateIr(ir),ir);
 for(const [name,kind] of [["payment","rankedTransaction"],["orderStatus","selectOne"],["stockLevel","windowedDistinctAggregate"],["newOrder","rankedCollectionTransaction"]])assert.equal(ir.operations.find(o=>o.name===name)?.behavior.kind,kind);
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=JSON.parse(JSON.stringify(out.document)),p=rankedAuthoredCollectionSql(ir,"newOrder",api);
 assert.deepEqual(p.serverOwnedEntities,["OrderRecord","NewOrder","OrderLine"]);
 assert.deepEqual(p.coveredEntities,["Customer","District","Item","NewOrder","OrderLine","OrderRecord","Stock","Warehouse"]);
 for(const route of ["/api/orders","/api/new-orders","/api/order-lines","/api/history"])assert.ok(!api.paths[route].post);
 const root=mkdtempSync(join(tmpdir(),"pia-ranked-collection-"));
 try{
  for(const [target,gen,path] of [["nest",nest,"src/schema.sql"],["spring",spring,"src/main/resources/db/migration/V1__contract_baseline.sql"]]){
   const dir=join(root,target);gen(structuredClone(ir),structuredClone(api),dir);
   const ddl=readFileSync(join(dir,path),"utf8");
   assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_collection_new_order"/);
   assert.match(ddl,/CREATE FUNCTION public\."pia_ranked_payment"/);
   assert.match(ddl,/WITH ORDINALITY ORDER BY ordinality/);
   assert.match(ddl,/INSERT INTO "new_order"/);
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});
