import test from "node:test";
import assert from "node:assert/strict";
import {windowedDistinctAggregatePlan} from "../../packages/adapters/windowed-distinct-aggregate.mjs";
const id={name:"code",type:"string",required:true,nullable:false,unique:true,minLength:1,maxLength:40};
const ref=(name,target)=>({name,type:"string",required:true,nullable:false,unique:false,minLength:1,maxLength:40,reference:{target,onDelete:"restrict"}});
const int=(name,min=0,max=2147483647)=>({name,type:"int32",required:true,nullable:false,unique:false,min,max});
const ent=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[{...id},...fields],...(uniqueTogether?{uniqueTogether}:{})});
const entities=[ent("Warehouse",[]),ent("Item",[]),ent("District",[ref("warehouse","Warehouse"),int("number",1,10),int("nextOrder",1)],["warehouse","number"]),ent("OrderRecord",[ref("district","District"),int("number",1)],["district","number"]),ent("OrderLine",[ref("order","OrderRecord"),ref("item","Item")]),ent("Stock",[ref("warehouse","Warehouse"),ref("item","Item"),int("quantity")],["warehouse","item"])];
const reads=entities.map(e=>({name:"get"+e.name,entity:e.name,method:"GET",behavior:{kind:"get"},capability:e.name+".read"}));
const ir={entities,operations:reads};
const op={entity:"District",method:"POST",request:"Input",path:"/api/stock-level",statuses:[200,400,401,403,404,409],capability:"District.read"};
const spec={rootScope:"warehouse",criteria:[{field:"warehouse",parameter:"warehouse"},{field:"number",parameter:"district"}],anchor:"nextOrder",sequence:{entity:"OrderRecord",rootRef:"district",number:"number"},detail:{entity:"OrderLine",sequenceRef:"order",key:"item"},lookup:{entity:"Stock",scope:"warehouse",key:"item",measure:"quantity"},threshold:{parameter:"threshold",min:10,max:20},window:20,result:"lowStock"};

test("windowed count validates relationship graph and emits one snapshot with bound inputs",()=>{
 const p=windowedDistinctAggregatePlan(ir,op,spec);
 assert.deepEqual(p.requiredReads,["Item.read","OrderLine.read","OrderRecord.read","Stock.read","Warehouse.read"]);
 assert.match(p.nest,/SELECT DISTINCT d\."item"/);
 assert.match(p.nest,/o\."number"::bigint >= s\."next_order"::bigint - 20 AND o\."number"::bigint < s\."next_order"::bigint/);
 assert.match(p.nest,/k\."warehouse" = s\."warehouse"/);
 assert.match(p.nest,/k\."quantity" < \$3/);
 assert.match(p.spring,/k\."quantity" < :threshold/);
 assert.match(p.nest,/CASE WHEN a\.missing_count = 0/);
 assert.equal(p.missingLookupStatus,409);
 for(const mutate of [s=>s.window=0,s=>s.lookup.scope="item",s=>s.threshold.min=21,s=>s.criteria[1].parameter="warehouse",s=>s.result="x'); DROP TABLE x;--"]){
  const bad=structuredClone(spec);mutate(bad);assert.throws(()=>windowedDistinctAggregatePlan(ir,op,bad),/Unsupported windowed distinct aggregate/);
 }
 const bad=structuredClone(ir);delete bad.entities.find(e=>e.name==="Stock").uniqueTogether;
 assert.throws(()=>windowedDistinctAggregatePlan(bad,op,spec),/uniqueness/);
 const hidden=structuredClone(ir);hidden.entities.find(e=>e.name==="Stock").fields.find(f=>f.name==="quantity").readCapability="private";
 assert.throws(()=>windowedDistinctAggregatePlan(hidden,op,spec),/Unsupported/);
 assert.throws(()=>windowedDistinctAggregatePlan(ir,{...op,capability:"wrong"},spec),/root grant/);
});
