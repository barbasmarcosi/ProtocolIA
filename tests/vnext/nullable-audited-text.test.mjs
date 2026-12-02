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
