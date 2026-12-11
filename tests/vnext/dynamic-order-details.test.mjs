import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,cpSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {assertCreateDetails} from "../../packages/adapters/create-details.mjs";
const root="examples/vnext/dynamic-order-details";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
function compile(where){return spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),
 ["compile",where],{encoding:"utf8",timeout:90000});}
test("B12 TypeSpec compiles typed relational collection into canonical IR",()=>{
 const c=compile(root);assert.equal(c.status,0,(c.stdout??"")+(c.stderr??""));
 const ir=JSON.parse(readFileSync(join(root,"tsp-output","@protocolia","compiler","ir.json"),"utf8"));
 const op=ir.operations.find(x=>x.name==="createPurchaseOrder");
 assert.deepEqual(op.behavior.createDetails,{
   childEntity:"OrderLine",parentField:"orderCode",rowsField:"lines",maxRows:20
 });
 const plan=assertCreateDetails(ir,ir.entities.find(x=>x.name==="PurchaseOrder"),op);
 assert.equal(plan.fields.length,3);
 assert.equal(plan.childWriteCapability,"lines.write");
 const throws=ir.operations.find(x=>x.name==="createPurchaseOrder");
 assert.throws(()=>assertCreateDetails({...ir,operations:[
   ...ir.operations,{...throws,name:"another",path:"/api/extra"}
 ]},ir.entities.find(x=>x.name==="PurchaseOrder"),throws));
 assert.throws(()=>assertCreateDetails(ir,ir.entities.find(x=>x.name==="PurchaseOrder"),{
   ...throws,behavior:{...throws.behavior,createDetails:{...throws.behavior.createDetails,parentField:"lineCode"}}
 }));
});
function negative(name,change){
 const tmp=mkdtempSync(join("examples/vnext",".details-negative-"));
 try{
   cpSync(join(root,"contracts"),join(tmp,"contracts"),{recursive:true});
   cpSync(join(root,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
   const result=change(source);assert.notEqual(result,source,name);
   writeFileSync(join(tmp,"contracts/main.tsp"),result);
   const run=compile(tmp);
   assert.notEqual(run.status,0,name);
   assert.match((run.stdout??"")+(run.stderr??""),
     /protocolia-invalid-create-details/,name);
 }finally{rmSync(tmp,{recursive:true,force:true});}
}
test("B12 fails closed for unbounded, missing FK, wrong row DTO, or weakened amounts",()=>{
 negative("no maximum",s=>s.replace('@minItems(1) @maxItems(20) lines:',
   '@minItems(1) lines:'));
 negative("no minimum",s=>s.replace('@minItems(1) @maxItems(20) lines:',
   '@maxItems(20) lines:'));
 negative("no FK",s=>s.replace('@reference("PurchaseOrder","restrict") @minLength(1) @maxLength(40) orderCode:string;',
   '@minLength(1) @maxLength(40) orderCode:string;'));
 negative("parent leaked",s=>s.replace(
   '  model OrderLineInput {\n',
   '  model OrderLineInput {\n    @minLength(1) @maxLength(40) orderCode:string;\n'));
 negative("wrong child quantity",s=>s.replace(
   '    @minValue(1) @maxValue(100) units:int32;\n  }\n  model PurchaseOrderRequest',
   '    @minValue(0) @maxValue(100) units:int32;\n  }\n  model PurchaseOrderRequest'));
});

test("bounded shared catalog reference: original CoffeeMaker contract and fail-closed mutations",()=>{
 const example="examples/vnext/coffee-holdout-partial";
 const result=compile(example);assert.equal(result.status,0,result.stdout+result.stderr);
 const ir=JSON.parse(readFileSync(join(example,"tsp-output","@protocolia","compiler","ir.json"),"utf8"));
 const parent=ir.entities.find(x=>x.name==="Recipe"),op=ir.operations.find(x=>x.name==="createRecipe");
 assert.ok(parent&&op);
 const plan=assertCreateDetails(ir,parent,op);
 assert.equal(plan.fields.find(f=>f.name==="ingredient").reference.target,"Ingredient");
 const source=readFileSync(join(example,"contracts/main.tsp"),"utf8");
 const bad=(change)=>{
  const tmp=mkdtempSync(join("examples/vnext",".details-catalog-negative-"));
  try{
   cpSync(join(example,"contracts"),join(tmp,"contracts"),{recursive:true});
   cpSync(join(example,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
   const modified=change(source);assert.notEqual(modified,source);
   writeFileSync(join(tmp,"contracts/main.tsp"),modified);
   const c=compile(tmp);assert.notEqual(c.status,0,c.stdout+c.stderr);
   assert.match(c.stdout+c.stderr,/protocolia-invalid-create-details|protocolia-owner-|protocolia-invalid-reference/);
  }finally{rmSync(tmp,{recursive:true,force:true});}
 };
 bad(s=>s.replace('@reference("Ingredient","restrict")','@reference("RecipeIngredient","restrict")'));
 bad(s=>s.replace('@reference("Ingredient","restrict")','@reference("Recipe","restrict")'));
 for(const mutate of [
  x=>{x.entities.find(e=>e.name==="Ingredient").fields.push({name:"owner",type:"string",ownerManaged:true,required:true,nullable:false});},
  x=>{x.entities.find(e=>e.name==="Ingredient").fields.find(f=>f.name==="units").readCapability="ingredients.private.read";},
  x=>{x.operations.find(o=>o.name==="getIngredient").capability="ingredient.read.tenant";},
  x=>{x.operations.find(o=>o.name==="createRecipe").behavior.createDetails.versioned=true;},
  x=>{x.entities.find(e=>e.name==="RecipeIngredient").fields.find(f=>f.name==="ingredient").reference.onDelete="cascade";}
 ]){
  const copy=structuredClone(ir);mutate(copy);
  assert.throws(()=>assertCreateDetails(copy,copy.entities.find(e=>e.name==="Recipe"),copy.operations.find(o=>o.name==="createRecipe")),/Unsafe bounded relational header\/detail contract/);
 }
});
