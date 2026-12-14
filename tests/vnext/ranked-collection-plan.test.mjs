import test from "node:test";
import assert from "node:assert/strict";
import {rankedCollectionPlan} from "../../packages/adapters/ranked-collection-plan.mjs";
const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,minLength:1,maxLength:40,unique:name==="code",...extra});
const ref=(name,target)=>text(name,{reference:{target,onDelete:"restrict"}});
const number=(name,min,max)=>({name,type:"int32",required:true,nullable:false,min,max});
const entity=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[text("code"),...fields],...(uniqueTogether?{uniqueTogether}:{})});
export function fixture(){
 const entities=[entity("Depot",[]),entity("Product",[]),entity("Inventory",[ref("depot","Depot"),ref("product","Product"),number("quantity",0,100)],["depot","product"])];
 const operations=entities.flatMap(e=>[
  {entity:e.name,method:"GET",behavior:{kind:"get"},capability:e.name+".read"},
  {entity:e.name,method:"POST",behavior:{kind:"create"},capability:e.name+".write"}
 ]);
 return {ir:{entities,operations},spec:{rowsField:"lines",minRows:5,maxRows:15,
  parameters:[{name:"units",type:"int32",min:1,max:10}],
  selections:[{alias:"product",entity:"Product",criteria:[{parameter:"item",field:"code"}]},
   {alias:"stock",entity:"Inventory",criteria:[{parameter:"item",field:"product"},{parameter:"location",field:"depot"}]}],
  adjustments:[{role:"stock",field:"quantity",amount:"units",whenBelow:{minimum:10,add:91}}]}};
}
test("ordered compound lookups and guarded effects; structural checks do not resolve rows",()=>{
 const {ir,spec}=fixture(),p=rankedCollectionPlan(ir,spec);
 assert.deepEqual(p.requiredReads,["Inventory.read","Product.read"]);
 assert.deepEqual(p.requiredWrites,["Inventory.write"]);
 assert.equal(p.parameters.length,3);
 assert.match(p.structureSql,/BETWEEN 5 AND 15/);
 assert.doesNotMatch(p.structureSql,/FROM "inventory"|FROM "product"|UPDATE/);
 assert.match(p.loopStart,/WITH ORDINALITY ORDER BY ordinality/);
 assert.match(p.resolutionSql,/s\."product" = \(v_row->>'item'\)/);
 assert.match(p.resolutionSql,/s\."depot" = \(v_row->>'location'\)/);
 assert.match(p.updates[0].sql,/UPDATE "inventory" SET "quantity" = \(CASE WHEN/);
 assert.match(p.updates[0].sql,/BETWEEN 0 AND 100/);
 assert.match(p.updates[0].sql,/IF NOT COALESCE\(\(FOUND\)/);
 assert.deepEqual(p.updates[0].effect.invariant,{min:"0",max:"100"});
 assert.equal(p.transaction.repeatedKeys,"sequential");
 assert.equal(p.transaction.onFailure,"rollback-all");
});
test("fail closed on ambiguous selection, incompatible wire, unproven effects and authority",()=>{
 for(const mutate of [
  (i,s)=>s.selections[1].criteria.pop(),
  (i,s)=>s.selections[1].criteria[0].parameter="location",
  (i,s)=>s.parameters.push({name:"item",type:"int32",min:1,max:10}),
  (i,s)=>s.parameters.push({name:"unused",type:"int32",min:1,max:10}),
  (i,s)=>s.maxRows=101,(i,s)=>s.minRows=0,
  (i,s)=>s.adjustments[0].whenBelow.add=0,
  (i,s)=>s.adjustments[0].whenBelow.sql="unsafe",
  (i,s)=>s.adjustments[0].field="depot",
  (i,s)=>s.adjustments.push({...s.adjustments[0]}),
  (i,s)=>i.operations.find(o=>o.capability==="Inventory.write").capability="public",
  (i,s)=>i.operations.find(o=>o.capability==="Inventory.write").capability="Inventory.read",
  (i,s)=>i.entities[2].fields.find(f=>f.name==="quantity").ownerManaged=true
 ]){
  const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>rankedCollectionPlan(ir,spec),/Unsupported/);
 }
});
