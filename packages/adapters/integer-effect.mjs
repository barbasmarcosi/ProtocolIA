/** Internal, backend-neutral integer assignment effect.
 * Inputs are already bound by the operation planner. No SQL, runtime grants,
 * untrusted expression text or implicit clamping in this representation.
 * Both scalar and collection updates must enforce the target interval in the
 * same transaction as the write. This is not a general transaction planner.
 */
import {integerBinaryRange,INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const max=INTEGER_EXPRESSION_LIMIT;
function interval(x){
 if(x?.type!=="int"||typeof x.lo!=="bigint"||typeof x.hi!=="bigint"||x.lo>x.hi||x.lo< -max||x.hi>max)
  throw Error("Invalid integer effect interval");
 return {min:x.lo.toString(),max:x.hi.toString()};
}
export function bindIntegerAssignment({resource,field,target,value}){
 if(!id(resource)||!id(field))throw Error("Invalid integer effect destination");
 return {kind:"assign",destination:{resource,field},type:"int",
  result:interval(value),invariant:interval(target),evaluation:"locked-state",onViolation:"reject-transaction"};
}
/** Lift the same assignment over a checked collection. Source identity,
 * unique target keys, cardinality, locking and authorization remain the
 * responsibility of the existing selection/transaction planner.
 */
export function bindIntegerAdjustment({resource,field,min,max,amountMax,direction}){
 if(![min,max,amountMax].every(Number.isInteger)||min<0||min>max||max>2147483647||amountMax<1||amountMax>2147483647||
    !["increment","decrement"].includes(direction))throw Error("Invalid integer adjustment");
 const target={type:"int",lo:BigInt(min),hi:BigInt(max)},amount={type:"int",lo:1n,hi:BigInt(amountMax)};
 const op=direction==="increment"?"add":"sub";
 const effect=bindIntegerAssignment({resource,field,target,value:integerBinaryRange(op,target,amount)});
 return {effect,expression:{op,a:{op:"current-field"},b:{op:"row-amount"}},
  // For positive amount, the opposite endpoint is preserved automatically.
  guard:op==="add"?{op:"lte",endpoint:"max",bound:effect.invariant.max}:{op:"gte",endpoint:"min",bound:effect.invariant.min}};
}
