import test from "node:test";
import assert from "node:assert/strict";
import {orderedCollectionPlan,validateOrderedRows,orderedResolvedKeys,mergeOrderedLockGroups} from "../../packages/adapters/ordered-collection-plan.mjs";
const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:40,...extra});
const ref=(name,target)=>text(name,{reference:{target,onDelete:"restrict"}});
const int=(name,min,max)=>({name,type:"int32",required:true,nullable:false,min,max});
const entity=(name,fields,uniqueTogether)=>({name,publicIdentity:"code",fields:[text("code"),...fields],...(uniqueTogether?{uniqueTogether}:{})});
export function fixture(){
 const entities=[entity("Warehouse",[]),entity("Item",[]),entity("Stock",[ref("warehouse","Warehouse"),ref("item","Item"),int("quantity",0,100),int("sold",0,2147483647)],["warehouse","item"])];
 const ir={entities,operations:entities.map(e=>({entity:e.name,method:"GET",behavior:{kind:"get"},capability:e.name.toLowerCase()+".read"}))};
 const current={op:"field",field:"quantity"},ordered={op:"input",name:"quantity"},n=value=>({op:"integer",value}),add=(a,b)=>({op:"add",a,b}),sub=(a,b)=>({op:"sub",a,b});
 const spec={entity:"Stock",minRows:5,maxRows:15,selectors:[{input:"supplyingWarehouse",field:"warehouse"},{input:"item",field:"item"}],values:[{name:"quantity",min:1,max:10}],
 effects:[{field:"quantity",value:{op:"if",predicate:"gte",a:current,b:add(ordered,n(10)),then:sub(current,ordered),else:add(sub(current,ordered),n(91))}},{field:"sold",value:add({op:"field",field:"sold"},ordered)}]};
 return {ir,spec};
}
test("ordered input rows resolve composite references without collapsing duplicates",()=>{
 const {ir,spec}=fixture(),p=orderedCollectionPlan(ir,spec);
 assert.deepEqual(p.requiredReads,["item.read","stock.read","warehouse.read"]);
 assert.match(p.resolve,/WITH ORDINALITY/);
 assert.match(p.resolve,/s."warehouse" = \(r.value->>'supplyingWarehouse'\) AND s."item" = \(r.value->>'item'\)/);
 assert.match(p.update.nest,/CASE WHEN/);
 assert.match(p.update.nest,/BETWEEN 0 AND 100/);
 assert.equal(p.transaction.duplicateTargets,"sequential");
 assert.deepEqual(p.locks.map(x=>x.entity),["Item","Stock","Warehouse"]);
 const input=validateOrderedRows(p,[{supplyingWarehouse:"W1",item:"I1",quantity:10},{supplyingWarehouse:"W2",item:"I1",quantity:3},{supplyingWarehouse:"W1",item:"I1",quantity:5},{supplyingWarehouse:"W1",item:"I2",quantity:1},{supplyingWarehouse:"W1",item:"I1",quantity:2}]);
 const rows=input.map((r,i)=>({ordinal:i+1,target_key:r.supplyingWarehouse+r.item,ref_0:r.supplyingWarehouse,ref_1:r.item})).reverse();
 const result=orderedResolvedKeys(p,input,rows);
 assert.deepEqual(result.occurrences.map(x=>[x.identity,...x.inputs]),[["W1I1",10],["W2I1",3],["W1I1",5],["W1I2",1],["W1I1",2]]);
 assert.deepEqual(result.locks.map(x=>[x.entity,x.identities]),[["Item",["I1","I2"]],["Stock",["W1I1","W2I1","W1I2"]],["Warehouse",["W1","W2"]]]);
 assert.throws(()=>orderedResolvedKeys(p,input,rows.slice(1)),/unresolved occurrence/);
 assert.throws(()=>orderedResolvedKeys(p,input,[rows[0],...rows.slice(0,4)]),/invalid resolved occurrence/);
 assert.throws(()=>validateOrderedRows(p,input.slice(1)),/row count/);
 for(const mutate of [r=>r.quantity=0,r=>r.quantity="1",r=>r.item="",r=>r.extra=1]){const bad=input.map(x=>({...x}));mutate(bad[0]);assert.throws(()=>validateOrderedRows(p,bad),/Unsupported/);}
});
test("reject unproved uniqueness, authority, arbitrary expressions and unsafe writes",()=>{
 for(const mutate of [
  (i,s)=>delete i.entities[2].uniqueTogether,
  (i,s)=>i.operations.pop(),
  (i,s)=>s.effects[0].field="item",
  (i,s)=>s.effects[0].value={op:"sql",value:"x"},
  (i,s)=>s.effects.push(s.effects[0]),
  (i,s)=>i.entities[2].fields.find(x=>x.name==="quantity").unique=true,
  (i,s)=>s.selectors[0].input="item",
  (i,s)=>s.maxRows=101
 ]){const {ir,spec}=fixture();mutate(ir,spec);assert.throws(()=>orderedCollectionPlan(ir,spec),/Unsupported|Unsupported protected/);}
});

test("root and collection identities share one physical lock order",()=>{
 const {ir}=fixture();
 const groups=[{entity:"Warehouse",key:"code",identities:["W1"]},{entity:"Stock",key:"code",identities:["S2","S1","S1"]},{entity:"Warehouse",key:"code",identities:["W2","W1"]},{entity:"Item",key:"code",identities:["I1"]}];
 const locks=mergeOrderedLockGroups(ir,groups);
 assert.deepEqual(locks.map(x=>[x.entity,x.identities]),[["Item",["I1"]],["Stock",["S2","S1"]],["Warehouse",["W1","W2"]]]);
 assert.match(locks[1].nest,/ORDER BY "code" COLLATE "C" FOR UPDATE/);
 assert.throws(()=>mergeOrderedLockGroups(ir,[{entity:"Stock",key:"quantity",identities:["S1"]}]),/lock identity/);
 assert.throws(()=>mergeOrderedLockGroups(ir,[{entity:"Stock",key:"code",identities:[""]}]),/lock key bounds/);
});
