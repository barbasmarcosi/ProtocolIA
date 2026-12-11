import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {relatedDecrementPlans} from "../../packages/adapters/related-collection-candidate.mjs";
import {bindRelationSelection} from "../../packages/adapters/relation-selection.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const root="examples/vnext/coffee-related-decrement";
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
test("native relational effects bind exact source, target and authority without requiring batch increment",()=>{
 const {ir,api}=compile(source);
 const op=ir.operations.find(o=>o.name==="consume");
 assert.deepEqual(op.behavior,{kind:"atomicRelatedDecrement",relatedEffect:{targetRef:"ingredient",amountField:"units",targetField:"units",input:"recipe"}});
 const p=relatedDecrementPlans(ir,api).get("consume");
 assert.deepEqual(p.requiredRead,["ingredients.read","lines.read","recipes.read"]);
 assert.equal(p.requiredWrite,"ingredients.write");assert.equal(p.target,"Ingredient");
 assert.match(p.sql,/CREATE FUNCTION public.pia_related_decrement_0/);
 assert.match(p.sql,/"units"="units"-amount::integer/);
 assert.equal(validateIr(ir),ir);
 const independent=source.replace(/  @route\("\/api\/inventory"\).*\n  op addInventory[^\n]+\n/,"");
 assert.notEqual(independent,source);
 const noIncrement=compile(independent);
 assert.equal(batchIncrementPlans(noIncrement.ir,noIncrement.api).size,0);
 assert.deepEqual(relatedDecrementPlans(noIncrement.ir,noIncrement.api).get("consume"),p);
 const bad=fn=>{const x=structuredClone(ir);fn(x,x.operations.find(o=>o.name==="consume"));assert.throws(()=>relatedDecrementPlans(x));assert.throws(()=>validateIr(x));};
 bad((x,o)=>o.capability="recipes.write");
 bad((x,o)=>o.behavior.relatedEffect.targetField="name");
 bad((x,o)=>o.behavior.relatedEffect.targetRef="recipeCode");
 bad((x,o)=>o.behavior.relatedEffect.amountField="lineCode");
 bad(x=>delete x.entities.find(e=>e.name==="RecipeIngredient").uniqueTogether);
 bad(x=>x.operations.find(o=>o.name==="getRecipe").capability="other.read");
 const wire=structuredClone(api);wire.components.schemas.ConsumeRequest.properties.recipe.maxLength=41;
 assert.throws(()=>relatedDecrementPlans(ir,wire),/OpenAPI mismatch/);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_BATCH_INCREMENT_EVOLUTION/);
});
test("invalid source declaration and request types fail closed",()=>{
 for(const [a,b] of [
  ['@relatedEffect("ingredient","units","units")','@relatedEffect("ingredient","units","name")'],
  ['@relatedEffect("ingredient","units","units")','@relatedEffect("recipeCode","units","units")'],
  ['@maxLength(40) recipe:string','@maxLength(41) recipe:string'],
  ['@behavior("atomicRelatedDecrement","Recipe")','@behavior("create","Recipe")']
 ]){
  assert.ok(source.includes(a));compile(source.replace(a,b),/protocolia-invalid-related-decrement/);
 }
});


test("bounded relation selection is independent of effect, with stable SQL lowering",()=>{
 const {ir,api}=compile(source);
 const plan=bindRelationSelection(ir,{parent:"Recipe",targetRef:"ingredient"});
 assert.deepEqual(plan,{profile:"owned-relation-selection/v1",parent:{entity:"Recipe",key:"code"},child:{entity:"RecipeIngredient",key:"lineCode",parentRef:"recipeCode",targetRef:"ingredient"},target:{entity:"Ingredient",key:"name"},maxRows:20,requiredRead:["ingredients.read","lines.read","recipes.read"]});
 const pure=structuredClone(ir);pure.operations=pure.operations.filter(o=>!["atomicRelatedDecrement","atomicBatchIncrement"].includes(o.behavior.kind));
 assert.deepEqual(bindRelationSelection(pure,{parent:"Recipe",targetRef:"ingredient"}),plan);
 assert.ok(relatedDecrementPlans(ir,api).get("consume").sql.includes('SELECT "ingredient" AS target_key,"units" AS quantity FROM public."recipe_ingredient" WHERE "recipe_code"=parent_key ORDER BY "line_code" COLLATE "C" LIMIT 21 FOR SHARE'));
 const bad=fn=>{const x=structuredClone(ir);fn(x);assert.throws(()=>bindRelationSelection(x,{parent:"Recipe",targetRef:"ingredient"}));};
 bad(x=>delete x.entities.find(e=>e.name==="RecipeIngredient").uniqueTogether);
 bad(x=>x.entities.find(e=>e.name==="RecipeIngredient").fields.find(f=>f.name==="ingredient").nullable=true);
 bad(x=>x.operations.find(o=>o.name==="getRecipe").capability="other.read");
 bad(x=>x.operations.find(o=>o.name==="createRecipe").behavior.createDetails.maxRows=0);
 assert.throws(()=>bindRelationSelection(ir,{parent:"Recipe",targetRef:"recipeCode"}));
 assert.throws(()=>bindRelationSelection(ir,{parent:"Recipe",targetRef:"ingredient",sql:"SELECT 1"}));
 // Structural transfer: rename the same bounded graph without an effect or domain name.
 const names={Recipe:"Assembly",RecipeIngredient:"PartAllocation",Ingredient:"Component"};
 const renamed=structuredClone(pure);
 for(const e of renamed.entities){e.name=names[e.name]??e.name;for(const f of e.fields)if(f.reference)f.reference.target=names[f.reference.target]??f.reference.target;}
 for(const o of renamed.operations){o.entity=names[o.entity]??o.entity;if(o.behavior.createDetails)o.behavior.createDetails.childEntity=names[o.behavior.createDetails.childEntity]??o.behavior.createDetails.childEntity;}
 const transferred=bindRelationSelection(renamed,{parent:"Assembly",targetRef:"ingredient"});
 assert.equal(transferred.parent.entity,"Assembly");assert.equal(transferred.child.entity,"PartAllocation");assert.equal(transferred.target.entity,"Component");
});
