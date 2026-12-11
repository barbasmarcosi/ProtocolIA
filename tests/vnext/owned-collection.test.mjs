import test from "node:test";
import {createIntegerBounds} from "../../packages/adapters/create-integer-bounds.mjs";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {ownedCollectionPlans} from "../../packages/adapters/owned-collection-mutation-candidate.mjs";
import {relatedDecrementPlans} from "../../packages/adapters/related-collection-candidate.mjs";
import {diffContracts} from "../../packages/cli/regeneration.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const root="examples/vnext/coffee-round1";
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
test("contract lifecycle retains bounded source shape and original authority",()=>{
 const {ir,api}=compile(source),plans=ownedCollectionPlans(ir,api);
 const del=plans.get("deleteRecipes"),replace=plans.get("editRecipe");
 assert.equal(del.input,"codes");
 assert.deepEqual(del.authorities,["lines.read","lines.write","recipes.read","recipes.write"]);
 assert.deepEqual(replace.authorities,del.authorities);
 assert.match(del.sql,/PZ404/);assert.match(replace.sql,/RETURNS jsonb/);assert.match(replace.sql,/jsonb_build_object\('code',"code",'price',"price"\)/);
 assert.equal(validateIr(ir),ir);
 const bad=fn=>{const x=structuredClone(ir);fn(x);assert.throws(()=>ownedCollectionPlans(x));assert.throws(()=>validateIr(x));};
 bad(x=>x.operations.find(o=>o.name==="deleteRecipes").capability="recipes.read");
 bad(x=>x.operations.find(o=>o.name==="editRecipe").path="/api/recipes/{price}");
 bad(x=>x.operations.find(o=>o.name==="deleteRecipes").behavior.input="codes';");
 bad(x=>x.entities.find(e=>e.name==="RecipeIngredient").maxCardinality={maximum:3});
 const wire=structuredClone(api);wire.components.schemas.RecipeEdit.properties.price.minimum=0;
 assert.throws(()=>ownedCollectionPlans(ir,wire),/OpenAPI mismatch/);
 assert.throws(()=>diffContracts(ir,ir),/UNSUPPORTED_BATCH_INCREMENT_EVOLUTION/);
});
test("source rejects unbounded deletion and replacement with mismatched fields",()=>{
 for(const [a,b] of [
 ['@maxItems(20) codes:string[]','@maxItems(21) codes:string[]'],
 ['model RecipeEdit { @minValue(1)','model RecipeEdit { @minValue(0)'],
 ['@behavior("ownedCollectionDelete","Recipe","codes")','@behavior("ownedCollectionDelete","Recipe","unknown")'],
 ['@behavior("ownedCollectionReplace","Recipe") @capability("recipes.write")','@behavior("ownedCollectionReplace","Recipe") @capability("recipes.read")']
 ]){assert.ok(source.includes(a));compile(source.replace(a,b),/protocolia-invalid-owned-collection/);}
});

test("create request integer bounds remain distinct from persisted entity bounds",()=>{
 const {ir,api}=compile(source);
 const op=ir.operations.find(o=>o.name==="createIngredient"),entity=ir.entities.find(e=>e.name==="Ingredient");
 assert.equal(entity.fields.find(f=>f.name==="units").min,0);
 assert.deepEqual(createIntegerBounds(api,op,entity),[{field:"units",min:1,max:2147483647}]);
 const wire=structuredClone(api);wire.components.schemas.IngredientInput.properties.units.maximum=100;
 assert.deepEqual(createIntegerBounds(wire,op,entity),[{field:"units",min:1,max:100}]);
 wire.components.schemas.IngredientInput.properties.units.minimum=0;
 wire.components.schemas.IngredientInput.properties.units.maximum=2147483647;
 assert.deepEqual(createIntegerBounds(wire,op,entity),[]);
 wire.components.schemas.IngredientInput.properties.units.minimum=2147483648;
 assert.throws(()=>createIntegerBounds(wire,op,entity),/Invalid create integer bounds/);
});
