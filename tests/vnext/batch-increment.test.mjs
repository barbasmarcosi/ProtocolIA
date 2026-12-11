import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const root="examples/vnext/coffee-batch-increment";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
const compile=(src,diagnostic,fixture=root)=>{
 const tmp=mkdtempSync(join("examples/vnext",".interval-"));
 try{
  cpSync(join(fixture,"contracts"),join(tmp,"contracts"),{recursive:true});
  cpSync(join(fixture,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
  writeFileSync(join(tmp,"contracts/main.tsp"),src);
  const r=spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),["compile",tmp],{encoding:"utf8",timeout:90000});
  const log=(r.stdout??"")+(r.stderr??"");
  if(diagnostic){assert.notEqual(r.status,0,log);assert.match(log,diagnostic);return;}
  assert.equal(r.status,0,log);
  return {ir:JSON.parse(readFileSync(join(tmp,"tsp-output/@protocolia/compiler/ir.json"),"utf8")),api:JSON.parse(readFileSync(join(tmp,"tsp-output/@typespec/openapi3/openapi.json"),"utf8"))};
 }finally{rmSync(tmp,{recursive:true,force:true});}
};
test("bounded batch increment validates source, IR and OpenAPI independently",()=>{
 const {ir,api}=compile(source);
 const op=ir.operations.find(o=>o.name==="addInventory");
 assert.deepEqual(op.behavior,{kind:"atomicBatchIncrement",field:"units",input:"additions",batchIncrement:{key:"ingredient",amount:"units",maxRows:20,amountMax:2147483647}});
 assert.equal(validateIr(ir),ir,"portable Passport must accept the same checked IR");
 const plan=batchIncrementPlans(ir,api).get(op.name);
 assert.equal(plan.functionName,"pia_batch_increment_0");
 assert.match(plan.sql,/ORDER BY .*COLLATE "C"/);
 assert.match(plan.sql,/UPDATE public."ingredient"/);
 assert.match(plan.sql,/ERRCODE='PZ409'/);
 const bad=fn=>{const copy=structuredClone(ir);fn(copy,copy.operations.find(o=>o.name==="addInventory"));assert.throws(()=>batchIncrementPlans(copy));assert.throws(()=>validateIr(copy));};
 bad((_,o)=>o.behavior.batchIncrement.maxRows=0);
 bad((_,o)=>o.behavior.field="name");
 bad((_,o)=>o.capability="ingredients.read");
 bad((_,o)=>o.behavior.batchIncrement.key="units");
 bad((x)=>x.operations.push({name:"rogue",entity:"Ingredient",behavior:{kind:"patchFields",field:"units",input:"units"},capability:"ingredients.write"}));
 const wire=structuredClone(api);wire.components.schemas.InventoryUpdate.properties.additions.maxItems=21;
 assert.throws(()=>batchIncrementPlans(ir,wire),/OpenAPI mismatch/);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_BATCH_INCREMENT_EVOLUTION/);
});
test("TypeSpec rejects unbounded and ambiguous collection requests",()=>{
 for(const [from,to] of [
  ['@minItems(1) @maxItems(20) additions','@minItems(0) @maxItems(20) additions'],
  ['@maxItems(20) additions','@maxItems(101) additions'],
  ['@minValue(1) @maxValue(20) updated','@minValue(0) @maxValue(20) updated'],
  ['ingredient:string; @minValue(1) @maxValue(2147483647) units:int32; }','ingredient:string; @minValue(0) @maxValue(2147483647) units:int32; }']
 ]){
  assert.ok(source.includes(from));compile(source.replace(from,to),/protocolia-invalid-batch-increment/);
 }
});
