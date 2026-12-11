import test from "node:test";
import assert from "node:assert/strict";
import {bindIntegerAssignment,bindIntegerAdjustment} from "../../packages/adapters/integer-effect.mjs";
import {integerBinaryRange} from "../../packages/adapters/integer-expression.mjs";
import {bindRowCreate,bindRowDelete} from "../../packages/adapters/row-effect.mjs";
import {integerCollectionBody} from "../../packages/adapters/batch-increment.mjs";
const int=(lo,hi)=>({type:"int",lo:BigInt(lo),hi:BigInt(hi)});
test("scalar and collection integer effects share one serializable assignment representation",()=>{
 const target=int(0,100),amount=int(1,20);
 for(const [direction,op,guard] of [["increment","add",{op:"lte",endpoint:"max",bound:"100"}],["decrement","sub",{op:"gte",endpoint:"min",bound:"0"}]]){
  const delta=bindIntegerAdjustment({resource:"Stock",field:"units",min:0,max:100,amountMax:20,direction});
  assert.deepEqual(delta.effect,bindIntegerAssignment({resource:"Stock",field:"units",target,value:integerBinaryRange(op,target,amount)}));
  assert.deepEqual(delta.guard,guard);
  assert.deepEqual(delta.expression,{op,a:{op:"current-field"},b:{op:"row-amount"}});
  assert.deepEqual(JSON.parse(JSON.stringify(delta.effect)),delta.effect);
  assert.equal(delta.effect.onViolation,"reject-transaction");
  assert.equal(delta.effect.evaluation,"locked-state");
 }
});
test("guarded positive adjustment exactly matches target invariant, without clamping",()=>{
 for(let min=0;min<=4;min++)for(let max=min;max<=8;max++){
  for(const direction of ["increment","decrement"]){
   const p=bindIntegerAdjustment({resource:"Item",field:"quantity",min,max,amountMax:8,direction});
   for(let old=min;old<=max;old++)for(let amount=1;amount<=8;amount++){
    const next=direction==="increment"?old+amount:old-amount;
    const allowed=p.guard.op==="lte"?old<=Number(p.guard.bound)-amount:old>=Number(p.guard.bound)+amount;
    assert.equal(allowed,next>=min&&next<=max);
    assert.ok(BigInt(next)>=BigInt(p.effect.result.min)&&BigInt(next)<=BigInt(p.effect.result.max));
   }
  }
 }
 const big=bindIntegerAdjustment({resource:"Part",field:"qty",min:0,max:2147483647,amountMax:2147483647,direction:"increment"});
 assert.equal(big.effect.result.max,"4294967294");assert.equal(big.guard.bound,"2147483647");
 for(const b of [{min:-1},{max:2147483648},{min:101},{amountMax:0},{direction:"overwrite"},{field:"x;drop"}]){
  assert.throws(()=>bindIntegerAdjustment({resource:"Stock",field:"units",min:0,max:100,amountMax:20,direction:"increment",...b}));
 }
 assert.throws(()=>bindIntegerAssignment({resource:"Stock",field:"units",target:int(0,100),value:{type:"text"}}));
});
test("existing SQL lowering uses the same bound destination and directional guard",()=>{
 const key={name:"code",type:"string",unique:true,required:true,nullable:false,minLength:1,maxLength:40};
 const value={name:"units",type:"int32",unique:false,required:true,nullable:false,min:3,max:100};
 const wire={key:"key",amount:"delta",maxRows:20,amountMax:10};
 const sql=direction=>integerCollectionBody({entity:{name:"Stock"},key,value,wire,direction});
 assert.ok(sql("increment").includes('UPDATE public."stock" SET "units"="units"+amount::integer WHERE "code"=item->>\'key\' AND "units"<=(100::bigint-amount)'));
 assert.ok(sql("decrement").includes('UPDATE public."stock" SET "units"="units"-amount::integer WHERE "code"=item->>\'key\' AND "units">=(3::bigint+amount)'));
});

test("row existence effects have closed destinations, sources and cardinality",()=>{
 const single={resource:"Asset",fields:["id","scope","value"],source:"bound-values",maxRows:1};
 const many={resource:"Part",fields:["assetId","id","units"],source:"input-rows",maxRows:20};
 const del={resource:"Part",field:"assetId",selector:"owned-reference",maxRows:20};
 assert.deepEqual(bindRowCreate(single),{kind:"create",destination:{resource:"Asset"},fields:single.fields,source:"bound-values",maxRows:1,evaluation:"locked-state",onViolation:"reject-transaction"});
 assert.deepEqual(bindRowDelete(del),{kind:"delete",destination:{resource:"Part"},selection:{kind:"owned-reference",field:"assetId"},maxRows:20,evaluation:"locked-state",onViolation:"reject-transaction"});
 assert.equal(bindRowCreate(many).maxRows,20);
 assert.equal(bindRowDelete({resource:"Asset",field:"id",selector:"identity",maxRows:1}).maxRows,1);
 const bound=bindRowCreate(many);many.fields.push("extra");assert.equal(bound.fields.length,3);
 for(const bad of [{...single,maxRows:2},{...single,fields:["id","id"]},{...single,fields:["bad;drop"]},{...single,source:"sql"},{...single,sql:"select 1"},{...many,maxRows:101}])assert.throws(()=>bindRowCreate(bad));
 for(const bad of [{...del,selector:"all"},{...del,selector:"identity"},{...del,maxRows:0},{...del,field:"id;drop"},{...del,where:"true"}])assert.throws(()=>bindRowDelete(bad));
});
