import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {relatedDecrementPlans} from "../../packages/adapters/related-collection-candidate.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const root="examples/vnext/coffee-guarded-purchase";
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
test("bounded relational difference uses canonical locked comparison and shared effects",()=>{
 const {ir,api}=compile(source);
 const op=ir.operations.find(o=>o.name==="purchase");
 assert.deepEqual(op.behavior.relatedEffect.difference,{compareField:"price",suppliedField:"payment",resultField:"change"});
 const plan=relatedDecrementPlans(ir,api).get("purchase");
 assert.deepEqual(plan.difference,{suppliedField:"payment",resultField:"change"});
 assert.match(plan.sql,/SELECT "price" INTO parent_value FROM public."recipe" WHERE "code"=parent_key FOR UPDATE/);
 assert.ok(plan.sql.indexOf("IF supplied<parent_value")<plan.sql.indexOf('UPDATE public."ingredient"'));
 assert.match(plan.sql,/RETURN supplied-parent_value;/);
 assert.equal(validateIr(ir),ir);
 const bad=fn=>{const x=structuredClone(ir);fn(x,x.operations.find(o=>o.name==="purchase"));assert.throws(()=>relatedDecrementPlans(x));assert.throws(()=>validateIr(x));};
 bad((x,o)=>o.behavior.relatedEffect.difference.compareField="code");
 bad((x,o)=>o.behavior.relatedEffect.difference.suppliedField="recipe");
 bad((x,o)=>delete o.behavior.relatedEffect.difference.resultField);
 bad(x=>x.entities.find(e=>e.name==="Recipe").fields.find(f=>f.name==="price").min=-1);
 bad((x,o)=>o.behavior.relatedEffect.difference=null);
 const wireBad=fn=>{const w=structuredClone(api);fn(w);assert.throws(()=>relatedDecrementPlans(ir,w),/OpenAPI mismatch/);};
 wireBad(w=>w.components.schemas.PurchaseRequest.properties.payment.minimum=-1);
 wireBad(w=>w.components.schemas.PurchaseResult.properties.change.maximum=20);
 wireBad(w=>delete w.components.schemas.PurchaseConflict.properties.refund);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_BATCH_INCREMENT_EVOLUTION/);
});
test("TypeSpec rejects incomplete comparison, malformed inputs and results",()=>{
 for(const [a,b] of [
  ['"price","payment","change"','"price","payment"'],
  ['"price","payment","change"','"code","payment","change"'],
  ['@minValue(0) @maxValue(2147483647) payment:int32','@minValue(-1) @maxValue(2147483647) payment:int32'],
  ['@minValue(0) @maxValue(2147483647) change:int32','@minValue(1) @maxValue(2147483647) change:int32']
 ]){
  assert.ok(source.includes(a));compile(source.replace(a,b),/protocolia-invalid-related-decrement/);
 }
});
