import test from "node:test";
import {createIntegerBounds} from "../../packages/adapters/create-integer-bounds.mjs";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {ownedCollectionPlans,planOwnedCollectionMutation} from "../../packages/adapters/owned-collection-mutation-candidate.mjs";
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
 const lifecycle=planOwnedCollectionMutation(ir,"Recipe");
 assert.deepEqual(lifecycle.deleteEffects.steps.map(s=>[s.effect.kind,s.effect.destination.resource]),[["delete","RecipeIngredient"],["delete","Recipe"]]);
 assert.deepEqual(lifecycle.replaceEffects.steps.map(s=>[s.effect.kind,s.effect.destination.resource]),[["assign","Recipe"],["delete","RecipeIngredient"],["create","RecipeIngredient"]]);
 assert.deepEqual(lifecycle.replaceEffects.steps.map(s=>s.after),[[],["updateParent"],["deleteChildren"]]);
 assert.ok(replace.sql.indexOf('UPDATE public."recipe"')<replace.sql.indexOf('DELETE FROM public."recipe_ingredient"'));
 assert.ok(replace.sql.indexOf('DELETE FROM public."recipe_ingredient"')<replace.sql.indexOf('INSERT INTO public."recipe_ingredient"'));
 assert.equal(del.input,"codes");
 assert.deepEqual(del.authorities,["lines.read","lines.write","recipes.read","recipes.write"]);
 assert.deepEqual(replace.authorities,del.authorities);
 assert.ok(del.sql.includes('DELETE FROM public."recipe_ingredient" WHERE "recipe_code"=parent_key; DELETE FROM public."recipe" WHERE "code"=parent_key;'));
 assert.ok(replace.sql.includes('INSERT INTO public."recipe_ingredient" ("recipe_code","line_code","ingredient","units") VALUES (parent_key,'));
 assert.match(replace.sql,/LIMIT 21\) existing\)>20/);
 assert.match(del.sql,/PZ404/);assert.match(replace.sql,/RETURNS jsonb/);assert.match(replace.sql,/jsonb_build_object\('code',"code",'price',"price"\)/);
 assert.equal(validateIr(ir),ir);
 const bad=fn=>{const x=structuredClone(ir);fn(x);assert.throws(()=>ownedCollectionPlans(x));assert.throws(()=>validateIr(x));};
 bad(x=>x.operations.find(o=>o.name==="deleteRecipes").capability="recipes.read");
 bad(x=>x.operations.find(o=>o.name==="editRecipe").path="/api/recipes/{price}");
 bad(x=>x.operations.find(o=>o.name==="deleteRecipes").behavior.input="codes';");
 bad(x=>x.entities.find(e=>e.name==="RecipeIngredient").maxCardinality={maximum:3});
 const lookup=x=>x.operations.find(o=>o.name==="searchRecipeLines");
 bad(x=>lookup(x).capability="recipes.read");
 bad(x=>lookup(x).behavior.filters[0].operator="contains");
 bad(x=>lookup(x).behavior.filters[0].field="ingredient");
 bad(x=>lookup(x).behavior.sort.field="ingredient");
 bad(x=>lookup(x).method="POST");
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
 assert.deepEqual(op.createIntegerBounds,[{field:"units",min:1,max:2147483647}]);
 const wire=structuredClone(api);wire.components.schemas.IngredientInput.properties.units.maximum=100;
 assert.throws(()=>createIntegerBounds(wire,op,entity),/OpenAPI create integer bounds mismatch/);
 wire.components.schemas.IngredientInput.properties.units.minimum=0;
 wire.components.schemas.IngredientInput.properties.units.maximum=2147483647;
 assert.throws(()=>createIntegerBounds(wire,op,entity),/OpenAPI create integer bounds mismatch/);
 wire.components.schemas.IngredientInput.properties.units.minimum=2147483648;
 assert.throws(()=>createIntegerBounds(wire,op,entity),/Invalid create integer bounds/);
 const missing=structuredClone(op);delete missing.createIntegerBounds;
 assert.throws(()=>createIntegerBounds(api,missing,entity),/OpenAPI create integer bounds mismatch/);
 const invalid=mutate=>{const x=structuredClone(ir);mutate(x.operations.find(o=>o.name===op.name));assert.throws(()=>validateIr(x),/Invalid create integer bounds/);};
 invalid(o=>o.createIntegerBounds[0].min=-1);
 invalid(o=>o.createIntegerBounds[0].field="name");
 invalid(o=>o.createIntegerBounds.push({...o.createIntegerBounds[0]}));
 invalid(o=>o.createIntegerBounds[0].unknown=true);
 invalid(o=>o.createIntegerBounds[0].max=0);
 invalid(o=>o.createIntegerBounds=[]);
 const revised=compile(source.replace("model IngredientInput { @minLength(1) @maxLength(40) name:string; @minValue(1) @maxValue(2147483647) units:int32; }","model IngredientInput { @minLength(1) @maxLength(40) name:string; @minValue(2) @maxValue(100) units:int32; }"));
 const revisedOp=revised.ir.operations.find(o=>o.name===op.name);
 assert.deepEqual(revisedOp.createIntegerBounds,[{field:"units",min:2,max:100}]);
 assert.deepEqual(createIntegerBounds(revised.api,revisedOp,revised.ir.entities.find(e=>e.name==="Ingredient")),revisedOp.createIntegerBounds);
});

test("owned lookup survives the sealed portable Passport dependency review",async()=>{
 const {bundlePassport}=await import("../../packages/cli/passport-bundle.mjs");
 const {createHash}=await import("node:crypto");
 const {tmpdir}=await import("node:os");
 const out=mkdtempSync(join(tmpdir(),"owned-passport-"));
 try{
  const digest=createHash("sha256");
  for(const file of ["contracts/main.tsp","tspconfig.yaml"])
   digest.update(file).update(readFileSync(join(root,file)));
  writeFileSync(join(out,"protocolia-contract-ir.json"),JSON.stringify(compile(source).ir));
  bundlePassport(out,{project:root,contractSha256:digest.digest("hex")});
  const check=spawnSync(process.execPath,["protocolia-passport-verify.mjs","verify",
    "--ir","protocolia-contract-ir.json","--out","passport"],{cwd:out,encoding:"utf8"});
  assert.equal(check.status,0,check.stderr);
  assert.match(check.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
 }finally{rmSync(out,{recursive:true,force:true});}
});
