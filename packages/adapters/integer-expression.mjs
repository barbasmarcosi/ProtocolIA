/** Bounded, exact integer expression semantics shared by command planners.
 * SQL operands are internal, previously bound compiler values, never raw user
 * expressions. Arithmetic ranges use BigInt, not JavaScript Number.
 */
export const INTEGER_EXPRESSION_LIMIT=10n**30n;
const limit=INTEGER_EXPRESSION_LIMIT;
const min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
function range(x){
 if(x?.type!=="int"||typeof x.lo!=="bigint"||typeof x.hi!=="bigint"||x.lo>x.hi||x.lo< -limit||x.hi>limit)
  throw Error("Numeric expression type or bound");
 return x;
}
export function integerBinaryRange(op,left,right){
 const a=range(left),b=range(right);
 let lo,hi;
 switch(op){
  case "add":lo=a.lo+b.lo;hi=a.hi+b.hi;break;
  case "sub":lo=a.lo-b.hi;hi=a.hi-b.lo;break;
  case "min":lo=min(a.lo,b.lo);hi=min(a.hi,b.hi);break;
  case "max":lo=max(a.lo,b.lo);hi=max(a.hi,b.hi);break;
  default:throw Error("Unknown expression");
 }
 if(lo< -limit||hi>limit)throw Error("Intermediate bound");
 return {type:"int",lo,hi};
}
export function compileIntegerBinary(op,a,b){
 const bounds=integerBinaryRange(op,a,b);
 if(typeof a.sql!=="string"||!a.sql||typeof b.sql!=="string"||!b.sql)throw Error("Unbound expression operand");
 const A="("+a.sql+"::numeric)",B="("+b.sql+"::numeric)";
 const sql=op==="add"?A+"+"+B:op==="sub"?A+"-"+B:op==="min"?"least("+A+","+B+")":"greatest("+A+","+B+")";
 return {...bounds,sql};
}
/** Exact integer conditional; both branches are validated, even unreachable.
 * Conservative union bounds; destination checks remain transactional.
 */
export function compileIntegerConditional(op,left,right,whenTrue,whenFalse){
 const args=[left,right,whenTrue,whenFalse].map(range);
 if(args.some(x=>typeof x.sql!=="string"||!x.sql))throw Error("Unbound conditional operand");
 const comparison={eq:"=",ne:"<>",gte:">=",lte:"<="};
 if(!Object.hasOwn(comparison,op))throw Error("Unknown conditional predicate");
 const [l,r,y,n]=args,sql=x=>"("+x.sql+"::numeric)";
 return {type:"int",lo:min(y.lo,n.lo),hi:max(y.hi,n.hi),
  sql:"(CASE WHEN "+sql(l)+" "+comparison[op]+" "+sql(r)+" THEN "+sql(y)+" ELSE "+sql(n)+" END)"};
}
/** Existing guarded collection result: only these bound int32 locals.
 * The lower bound is refined by the mandatory supplied >= parent_value
 * precondition; a successful result is nonnegative and fits int32.
 * Keep the established SQL byte form rather than widening the wire result.
 */
export function compileGuardedInt32Difference(bounds){
 const maxInt=2147483647;
 if(!bounds||Object.getPrototypeOf(bounds)!==Object.prototype||Object.keys(bounds).sort().join(",")!=="max,min"||
    !Number.isInteger(bounds.min)||!Number.isInteger(bounds.max)||bounds.min<0||bounds.max>maxInt||bounds.min>bounds.max)
  throw Error("Invalid guarded difference bounds");
 const raw=integerBinaryRange("sub",{type:"int",lo:0n,hi:BigInt(maxInt)},{type:"int",lo:BigInt(bounds.min),hi:BigInt(bounds.max)});
 return {type:"int",lo:max(0n,raw.lo),hi:raw.hi,guardSql:"supplied<parent_value",resultSql:"supplied-parent_value"};
}
