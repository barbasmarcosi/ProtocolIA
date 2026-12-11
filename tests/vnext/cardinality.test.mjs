import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {cardinalitySql} from "../../packages/adapters/cardinality.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";

const root="examples/vnext/coffee-cardinality";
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
  return JSON.parse(readFileSync(join(tmp,"tsp-output/@protocolia/compiler/ir.json"),"utf8"));
 }finally{rmSync(tmp,{recursive:true,force:true});}
};
test("global and scoped cardinalities are database-maintained invariants",()=>{
 const ir=compile(source);
 const recipe=ir.entities.find(e=>e.name==="Recipe");
 assert.deepEqual(recipe.maxCardinality,{maximum:3});
 const sql=cardinalitySql(ir).join("\n");
 assert.match(sql,/used BETWEEN 0 AND 3/);
 assert.match(sql,/ON CONFLICT\(scope_key\) DO UPDATE SET used=c.used\+1 WHERE c.used<3/);
 assert.match(sql,/AFTER INSERT OR DELETE ON "recipe"/);
 assert.match(sql,/ERRCODE='PZ409'/);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_CARDINALITY_EVOLUTION/);
 const old=structuredClone(ir);delete old.entities.find(e=>e.name==="Recipe").maxCardinality;
 assert.deepEqual(cardinalitySql(old),[]);
 const scopedRoot="examples/vnext/warehouse-cardinality";
 const scoped=compile(readFileSync(join(scopedRoot,"contracts/main.tsp"),"utf8"),undefined,scopedRoot);
 assert.deepEqual(scoped.entities.find(e=>e.name==="Appointment").maxCardinality,{maximum:2,scope:"warehouseCode"});
 assert.match(cardinalitySql(scoped).join("\n"),/VALUES \(NEW\."warehouse_code",1\)/);
 const bad=(base,name,fn)=>{const copy=structuredClone(base);fn(copy,copy.entities.find(e=>e.name===name));assert.throws(()=>cardinalitySql(copy));};
 for(const maximum of [0,-1,1.5,1000001])bad(ir,"Recipe",(_,e)=>e.maxCardinality.maximum=maximum);
 bad(ir,"Recipe",(_,e)=>e.maxCardinality.extra=true);
 bad(ir,"Recipe",(x)=>x.operations.find(o=>o.name==="createRecipe").statuses=[201,400,401,403]);
 bad(ir,"Recipe",(x)=>x.operations.find(o=>o.name==="createRecipe").behavior.createDetails.versioned=true);
 bad(scoped,"Appointment",(_,e)=>e.maxCardinality.scope="title");
 bad(scoped,"Appointment",(_,e)=>e.fields.find(f=>f.name==="warehouseCode").nullable=true);
 bad(scoped,"Appointment",(x)=>x.operations.push({name:"move",entity:"Appointment",capability:"appointments.write",behavior:{kind:"patchFields",field:"warehouseCode",input:"warehouseCode"}}));
});
test("TypeSpec rejects malformed cardinality declarations",()=>{
 for(const value of ["0","-1","1000001","3,\"missing\""]){
  assert.ok(source.includes("@maxCardinality(3)"));
  compile(source.replace("@maxCardinality(3)","@maxCardinality("+value+")"),/protocolia-invalid-max-cardinality/);
 }
});
