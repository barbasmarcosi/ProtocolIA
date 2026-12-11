import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {planRelatedDecrement} from "../../packages/adapters/related-collection-candidate.mjs";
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
test("relational collection uses canonical bounded details and shared decrement guard",()=>{
 const {ir,api}=compile(source);
 const spec={parent:"Recipe",batchOperation:"addInventory",targetRef:"ingredient",amountField:"units"};
 const plan=planRelatedDecrement(ir,spec);
 assert.deepEqual(plan.requiredRead,["ingredients.read","lines.read","recipes.read"]);
 assert.equal(plan.requiredWrite,"ingredients.write");
 assert.equal(plan.maxRows,20);
 assert.match(plan.sql,/FROM public."recipe" WHERE "code"=parent_key FOR UPDATE/);
 assert.match(plan.sql,/FROM public."recipe_ingredient".*LIMIT 21 FOR SHARE/);
 assert.match(plan.sql,/"units"="units"-amount::integer/);
 assert.match(plan.sql,/"units">=\(0::bigint\+amount\)/);
 assert.match(batchIncrementPlans(ir,api).get("addInventory").sql,/"units"="units"\+amount::integer/);
 const bad=fn=>{const copy=structuredClone(ir);fn(copy);assert.throws(()=>planRelatedDecrement(copy,spec));};
 bad(x=>delete x.entities.find(e=>e.name==="RecipeIngredient").uniqueTogether);
 bad(x=>delete x.entities.find(e=>e.name==="RecipeIngredient").fields.find(f=>f.name==="ingredient").reference);
 bad(x=>x.entities.find(e=>e.name==="RecipeIngredient").fields.find(f=>f.name==="units").min=0);
 bad(x=>x.operations.find(o=>o.name==="createRecipe").behavior.createDetails.maxRows=21);
 bad(x=>x.operations.find(o=>o.name==="getRecipe").capability="other.read");
 assert.throws(()=>planRelatedDecrement(ir,{...spec,amountField:"lineCode"}));
});
