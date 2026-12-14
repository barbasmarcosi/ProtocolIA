import test from "node:test";
import assert from "node:assert/strict";
import {rankedTransactionPlan,exactMinorUnits} from "../../packages/adapters/ranked-transaction-plan.mjs";
const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:40,...extra});
const ref=(name,target)=>text(name,{reference:{target,onDelete:"restrict"}});
const int=(name,min,max)=>({name,type:"int32",required:true,nullable:false,min,max});
const decimal=(name,min="0.00",max="999999.99")=>({name,type:"decimal",required:true,nullable:false,decimal:{precision:8,scale:2,min,max}});
const entity=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[text("code"),...fields],...(uniqueTogether?{uniqueTogether}:{})});
export function fixture(){
 const entities=[entity("Warehouse",[decimal("ytd")]),entity("District",[ref("warehouse","Warehouse"),int("number",1,10),decimal("ytd")],["warehouse","number"]),
 entity("Customer",[ref("district","District"),int("number",1,3000),text("first"),text("last"),decimal("balance","-999999.99"),decimal("paid"),int("count",0,2147483647)],["district","number"])];
 const ir={entities,operations:entities.map(e=>({entity:e.name,method:"GET",behavior:{kind:"get"},capability:e.name.toLowerCase()+".read"}))};
 const select=(criteria,field,position)=>({source:"body",criteria:criteria.map(([parameter,field])=>({parameter,field})),order:{field,direction:"asc"},position});
 const common=[["warehouse","district.warehouse"],["district","district.number"]];
 const spec={roles:[{alias:"payingDistrict",entity:"District",alternatives:[select([["warehouse","warehouse"],["district","number"]],"number","only")]},
 {alias:"payingWarehouse",entity:"Warehouse",from:{role:"payingDistrict",field:"warehouse"}},
 {alias:"customer",entity:"Customer",alternatives:[select([...common,["number","number"]],"number","only"),select([...common,["last","last"]],"first","lowerMedian")]},
 {alias:"customerDistrict",entity:"District",from:{role:"customer",field:"district"}},
 {alias:"customerWarehouse",entity:"Warehouse",from:{role:"customerDistrict",field:"warehouse"}}],
 parameters:[{name:"amount",precision:6,scale:2,min:"1.00",max:"5000.00"}],
 effects:[...[[ "payingWarehouse","ytd","add"],["payingDistrict","ytd","add"],["customer","balance","sub"],["customer","paid","add"]].map(([role,field,direction])=>({role,field,direction,amount:{parameter:"amount"}})),{role:"customer",field:"count",direction:"add",amount:{one:true}}]};
 return {ir,spec};
}
test("independent paying and customer roles, exact effects, physical lock deduplication",()=>{
 const {ir,spec}=fixture(),p=rankedTransactionPlan(ir,spec);
 assert.deepEqual(p.requiredReads,["customer.read","district.read","warehouse.read"]);
 assert.deepEqual(p.locks.map(l=>[l.entity,l.roles]),[["Customer",["customer"]],["District",["payingDistrict","customerDistrict"]],["Warehouse",["payingWarehouse","customerWarehouse"]]]);
 assert.equal(p.roles[2].alternatives[1].position,"lowerMedian");
 assert.match(p.roles[1].resolveSql.nest,/SELECT "warehouse" AS identity FROM "district" WHERE "code" = \$1/);
 assert.match(p.locks[1].nest,/COLLATE "C" FOR UPDATE/);
 const c=p.updates.find(x=>x.role==="customer");
 assert.match(c.nest,/"balance" = "balance" - \$2::numeric/);
 assert.match(c.nest,/\* 100 BETWEEN -99999999 AND 99999999/);
 assert.equal(c.fields[0].effect.result.min,"-100499999");
 assert.equal(c.fields[2].effect.invariant.max,"2147483647");
 assert.equal(p.transaction.isolation,"serializable");
 assert.ok(p.pending.includes("command-write-authority"));
 assert.equal(exactMinorUnits("0.01",6,2),1n);
 assert.equal(exactMinorUnits("-5000.00",6,2),-500000n);
 for(const v of [0.1,"1e2","1.001","01.00","10000.00"])assert.throws(()=>exactMinorUnits(v,6,2),/Unsupported/);
 for(const mutate of [
  (i,s)=>s.roles[1].from.field="number",
  (i,s)=>s.roles[0].alternatives[0].criteria.pop(),
  (i,s)=>s.roles[2].alternatives.push(s.roles[2].alternatives[0]),
  (i,s)=>s.effects.push({...s.effects[1],role:"customerDistrict"}),
  (i,s)=>s.effects[0].amount={one:true},
  (i,s)=>s.parameters[0].min="0.00",
  (i,s)=>i.entities[2].fields[1].readCapability="private.read"
 ]){const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>rankedTransactionPlan(ir,spec),/Unsupported/);}
});
