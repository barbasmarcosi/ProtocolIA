import test from "node:test";
import assert from "node:assert/strict";
import {integerBinaryRange,compileIntegerBinary,compileIntegerConditional,compileGuardedInt32Difference,INTEGER_EXPRESSION_LIMIT} from "../../packages/adapters/integer-expression.mjs";
import {compileAtomicCommand,bindAtomicCommand} from "../../packages/adapters/atomic-command.mjs";
const int=(lo,hi,sql="value")=>({type:"int",lo:BigInt(lo),hi:BigInt(hi),sql});
test("exact interval arithmetic and established numeric SQL form",()=>{
 const a=int(-2,4,"r_a.x"),b=int(3,7,"v_b");
 for(const [op,lo,hi,sql] of [
  ["add",1,11,"(r_a.x::numeric)+(v_b::numeric)"],
  ["sub",-9,1,"(r_a.x::numeric)-(v_b::numeric)"],
  ["min",-2,4,"least((r_a.x::numeric),(v_b::numeric))"],
  ["max",3,7,"greatest((r_a.x::numeric),(v_b::numeric))"]
 ])assert.deepEqual(compileIntegerBinary(op,a,b),{type:"int",lo:BigInt(lo),hi:BigInt(hi),sql});
});
test("range encloses every integer result and rejects unsupported operations",()=>{
 for(let a=-4;a<=4;a++)for(let b=a;b<=4;b++)for(let c=-4;c<=4;c++)for(let d=c;d<=4;d++){
  for(const [op,evalOp] of [["add",(x,y)=>x+y],["sub",(x,y)=>x-y],["min",Math.min],["max",Math.max]]){
   const r=integerBinaryRange(op,int(a,b),int(c,d));
   let lo=Infinity,hi=-Infinity;
   for(let x=a;x<=b;x++)for(let y=c;y<=d;y++){const z=evalOp(x,y);lo=Math.min(lo,z);hi=Math.max(hi,z);}
   assert.equal(r.lo,BigInt(lo));assert.equal(r.hi,BigInt(hi));
  }
 }
 assert.throws(()=>integerBinaryRange("div",int(1,2),int(1,2)),/Unknown expression/);
 assert.throws(()=>integerBinaryRange("add",int(INTEGER_EXPRESSION_LIMIT,INTEGER_EXPRESSION_LIMIT),int(1,1)),/Intermediate bound/);
 assert.throws(()=>integerBinaryRange("sub",int(5,1),int(1,1)),/bound/);
 assert.throws(()=>integerBinaryRange("add",{type:"text"},int(1,1)),/type/);
});
test("guarded difference preserves int32 result and closed SQL",()=>{
 for(const [min,max] of [[0,2147483647],[1,100],[2147483647,2147483647]]){
  const r=compileGuardedInt32Difference({min,max});
  assert.deepEqual(r,{type:"int",lo:0n,hi:BigInt(2147483647-min),guardSql:"supplied<parent_value",resultSql:"supplied-parent_value"});
 }
 for(const b of [{min:-1,max:1},{min:3,max:1},{min:0,max:2147483648},{min:0,max:1,sql:"unsafe"}])assert.throws(()=>compileGuardedInt32Difference(b),/Invalid guarded difference/);
});

test("conditional uses exact SQL and conservative union bounds",()=>{
 const l=int(0,100,"r_stock.quantity"),r=int(11,20,"threshold"),y=int(-10,99,"difference"),n=int(81,190,"restored");
 assert.deepEqual(compileIntegerConditional("gte",l,r,y,n),{type:"int",lo:-10n,hi:190n,sql:"(CASE WHEN (r_stock.quantity::numeric) >= (threshold::numeric) THEN (difference::numeric) ELSE (restored::numeric) END)"});
 for(const op of ["eq","ne","lte"])assert.match(compileIntegerConditional(op,l,r,y,n).sql,/CASE WHEN/);
 assert.throws(()=>compileIntegerConditional("constructor",l,r,y,n),/predicate/);
 assert.throws(()=>compileIntegerConditional("gte",{type:"text",sql:"x"},r,y,n),/type/);
 assert.throws(()=>compileIntegerConditional("gte",l,r,y,{type:"int",lo:1n,hi:1n}),/Unbound/);
});
const F=(row,field)=>({op:"field",row,field}),P=name=>({op:"param",name}),I=n=>({op:"integer",value:String(n)}),B=(op,a,b)=>({op,a,b});
const condition={op:"if",condition:B("gte",F("stock","quantity"),B("add",P("ordered"),I(10))),then:B("sub",F("stock","quantity"),P("ordered")),else:B("add",B("sub",F("stock","quantity"),P("ordered")),I(91))};
const native={version:"atomic-command/v0",name:"conditional_stock",parameters:[{name:"stock_id",type:"id"},{name:"ordered",type:"int",min:"1",max:"10"}],resources:[{alias:"stock",table:"stock",key:"id",scope:"warehouse",parameter:"stock_id",fields:[{name:"quantity",type:"int",min:"0",max:"100"}]}],guards:[B("gte",P("ordered"),I(1))],effects:[{row:"stock",field:"quantity",value:condition}]};
test("native command compiles nested conditional only in effects and validates all branches",()=>{
 const plan=compileAtomicCommand(native);
 assert.match(plan.ddl,/CASE WHEN/);assert.match(plan.ddl,/EFFECT_BOUND/);
 assert.ok(plan.ddl.indexOf("FOR UPDATE")<plan.ddl.indexOf("CASE WHEN"));
 const nested=structuredClone(native);nested.effects[0].value.then={op:"if",condition:B("eq",P("ordered"),I(1)),then:I(99),else:condition.then};
 assert.equal((compileAtomicCommand(nested).ddl.match(/CASE WHEN/g)||[]).length,2);
 for(const v of [{...condition,else:F("stock","missing")},{...condition,then:{op:"text",value:"abc"}},{...condition,condition:B("or",I(0),I(1))},{...condition,sql:"unsafe"},{...condition,condition:{...condition.condition,raw:"unsafe"}}]){
  const mutant=structuredClone(native);mutant.effects[0].value=v;assert.throws(()=>compileAtomicCommand(mutant));
 }
 const bad=structuredClone(native);bad.guards.push(B("gte",condition,I(0)));assert.throws(()=>compileAtomicCommand(bad),/Conditional effect profile/);
 const deep=structuredClone(native);for(let i=0;i<22;i++)deep.effects[0].value={...condition,then:deep.effects[0].value};assert.throws(()=>compileAtomicCommand(deep),/bound/i);
});
test("logical binding lowers conditional operands from canonical IR, including unused branches",()=>{
 const key={name:"id",type:"string",required:true,nullable:false,unique:true,minLength:1,maxLength:40};
 const ref=(name,target)=>({...key,name,unique:false,reference:{target,onDelete:"restrict"}});
 const qty={name:"quantity",type:"int32",required:true,nullable:false,unique:false,min:0,max:100};
 const entities=[{name:"Warehouse",publicIdentity:"id",fields:[key]},{name:"Item",publicIdentity:"id",fields:[key,ref("warehouse","Warehouse"),{...qty,name:"price"}]},{name:"Stock",publicIdentity:"id",fields:[key,ref("warehouse","Warehouse"),ref("item","Item"),qty]}];
 const spec={version:"atomic-command/v1",name:"conditional_stock",scopeEntity:"Warehouse",parameters:[...native.parameters,{name:"item_id",type:"id"}],resources:[{alias:"stock",entity:"Stock",scope:"warehouse",parameter:"stock_id",fields:["item","quantity"]},{alias:"item",entity:"Item",scope:"warehouse",parameter:"item_id",fields:["price"]}],links:[{from:"stock",field:"item",to:"item"}],guards:native.guards,effects:native.effects};
 assert.match(bindAtomicCommand(entities,spec,"Stock").plan.ddl,/CASE WHEN/);
 const mutant=structuredClone(spec);mutant.effects[0].value.else=F("stock","not_bound");assert.throws(()=>bindAtomicCommand(entities,mutant,"Stock"),/Unknown bound field/);
});
