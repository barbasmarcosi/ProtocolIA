import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {batchIncrementPlans} from "../../packages/adapters/batch-increment.mjs";
import {planOwnedCollectionMutation} from "../../packages/adapters/owned-collection-mutation-candidate.mjs";
import {relatedDecrementPlans} from "../../packages/adapters/related-collection-candidate.mjs";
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
test("native collection lifecycle derives authority and locks from the checked creation edge",()=>{
 const {ir}=compile(source),p=planOwnedCollectionMutation(ir,"Recipe");
 assert.deepEqual(p.authorities,["lines.read","lines.write","recipes.read","recipes.write"]);
 assert.match(p.deleteSql,/ORDER BY value COLLATE "C" LOOP PERFORM 1 FROM public."recipe".*FOR UPDATE/);
 assert.match(p.deleteSql,/DELETE FROM public."recipe_ingredient".*DELETE FROM public."recipe"/);
 assert.match(p.replaceSql,/UPDATE public."recipe" SET "price"=/);
 assert.match(p.replaceSql,/INSERT INTO public."recipe_ingredient"/);
 assert.match(p.replaceSql,/LIMIT 21/);
 const bad=fn=>{const x=structuredClone(ir);fn(x);assert.throws(()=>planOwnedCollectionMutation(x,"Recipe"));};
 bad(x=>x.operations.find(o=>o.name==="createRecipe").behavior.createDetails.versioned=true);
 bad(x=>x.entities.find(e=>e.name==="RecipeIngredient").maxCardinality={maximum:2});
 bad(x=>x.entities.find(e=>e.name==="Ingredient").fields.push({name:"recipe",type:"string",required:true,nullable:false,reference:{target:"Recipe",onDelete:"restrict"}}));
 bad(x=>x.entities.find(e=>e.name==="Recipe").fields.find(f=>f.name==="price").min=undefined);
 bad(x=>x.operations.find(o=>o.name==="getRecipe").capability="other.read");
});
