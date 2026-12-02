import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,cpSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
const source="examples/vnext/odin-inventory-location";
test("nullable text editing requires explicit matching expected and new values",()=>{
 const dir=mkdtempSync("examples/vnext/.nullable-patch-");
 try{
  cpSync(source+"/contracts",dir+"/contracts",{recursive:true});
  cpSync(source+"/tspconfig.yaml",dir+"/tspconfig.yaml");
  const file=join(dir,"contracts/main.tsp"),original=readFileSync(file,"utf8");
  const compile=()=>spawnSync("node_modules/.bin/tsp",["compile",dir],{encoding:"utf8",timeout:90000});
  let run=compile();assert.equal(run.status,0,run.stdout+run.stderr);
  for(const [before,after] of [
   ["expected:string | null; @maxLength(120) storageLocation:string | null", "expected?:string | null; @maxLength(120) storageLocation:string | null"],
   ["expected:string | null; @maxLength(120) storageLocation:string | null", "expected:string; @maxLength(120) storageLocation:string | null"],
   ["expected:string | null; @maxLength(120) storageLocation:string | null", "expected:string | null; @maxLength(120) storageLocation?:string | null"],
   ["expected:string | null; @maxLength(120) storageLocation:string | null", "expected:string | null; @maxLength(121) storageLocation:string | null"]]){
   const changed=original.replace(before,after);assert.notEqual(changed,original);
   writeFileSync(file,changed);run=compile();assert.notEqual(run.status,0);
   assert.match(run.stdout+run.stderr,/invalid-audited-patch/);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

import {diffContracts,validateOpenApiEvolution} from "../../packages/cli/regeneration.mjs";
test("evolution admits only existing-authority audited nullable editing with matching OpenAPI",()=>{
 const load=(root,file)=>JSON.parse(readFileSync(root+"/tsp-output/"+file,"utf8"));
 const oldRoot="examples/vnext/odin-inventory";
 const compiled=spawnSync("node_modules/.bin/tsp",["compile",oldRoot],{encoding:"utf8"});
 assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
 const compiledNext=spawnSync("node_modules/.bin/tsp",["compile",source],{encoding:"utf8"});
 assert.equal(compiledNext.status,0,compiledNext.stdout+compiledNext.stderr);
 const oldIr=load(oldRoot,"@protocolia/compiler/ir.json"),nextIr=load(source,"@protocolia/compiler/ir.json");
 const oldApi=load(oldRoot,"@typespec/openapi3/openapi.json"),nextApi=load(source,"@typespec/openapi3/openapi.json");
 const plan=diffContracts(oldIr,nextIr);assert.equal(plan.compatible,true,JSON.stringify(plan));
 assert.deepEqual(validateOpenApiEvolution(oldApi,nextApi,oldIr,nextIr,plan),[]);
 for(const mutate of [op=>op.capability="new.write",op=>op.behavior.audit=[],op=>op.behavior.field="sku",op=>op.method="POST"]){
  const bad=structuredClone(nextIr);mutate(bad.operations.find(x=>x.name==="changeItemLocation"));
  assert.equal(diffContracts(oldIr,bad).compatible,false);
 }
 for(const mutate of [api=>api.components.schemas.ItemLocationChange.properties.expected.maxLength=121,
  api=>api.components.schemas.ItemLocationChange.required=["storageLocation"],
  api=>api.paths["/api/items/{sku}/location"].patch.parameters[0].name="other"]){
  const bad=structuredClone(nextApi);mutate(bad);
  assert.ok(validateOpenApiEvolution(oldApi,bad,oldIr,nextIr,plan).length>0);
 }
});
