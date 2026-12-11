import test from "node:test";
import assert from "node:assert/strict";
import {integerBinaryRange,compileIntegerBinary,compileGuardedInt32Difference,INTEGER_EXPRESSION_LIMIT} from "../../packages/adapters/integer-expression.mjs";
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
