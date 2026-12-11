/** Typed aggregate dataflow between already checked pre-write projections.
 * This is a bounded internal planner, not arbitrary result references or
 * a sequential post-write expression language. Runtime input guards remain
 * mandatory: an expression range need not fit its consumer's input range.
 */
import {INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";
const id=x=>typeof x==="string"&&/^[a-z][a-z0-9_]{0,30}$/.test(x);
const port=x=>typeof x==="string"&&/^[a-z][a-z0-9_]{0,31}$/.test(x)&&!["i","args","rows","__proto__","constructor","prototype"].includes(x);
const shape=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===keys;
const limit=INTEGER_EXPRESSION_LIMIT;
function integer(x){
 if(typeof x!=="string"||x.length>32||! /^(0|-?[1-9][0-9]*)$/.test(x))throw Error("Invalid projection integer");
 const n=BigInt(x);if(n.toString()!==x||n< -limit||n>limit)throw Error("Projection sum bound");
 return n;
}
export function bindProjectionSum(spec){
 if(!shape(spec,"column,max,maxRows,min,producer")||!id(spec.producer)||!port(spec.column))
  throw Error("Invalid projection sum source");
 const min=integer(spec.min),max=integer(spec.max),count=integer(spec.maxRows);
 if(min>max||count<1n||count>256n)throw Error("Invalid projection bounds");
 const lo=min<0n?min*count:0n,hi=max>0n?max*count:0n;
 if(lo< -limit||hi>limit)throw Error("Projection sum bound");
 return {producer:spec.producer,column:spec.column,type:"int",min:lo.toString(),max:hi.toString()};
}
export function planProjectionDataflow(stages){
 if(!Array.isArray(stages)||stages.length<1||stages.length>4)throw Error("Projection stage bound");
 const available=new Map(),steps=[];
 for(const stage of stages){
  if(!shape(stage,"id,outputs,reads")||!id(stage.id)||available.has(stage.id)||
     !Array.isArray(stage.outputs)||stage.outputs.length<1||stage.outputs.length>32||
     !Array.isArray(stage.reads)||stage.reads.length>256)throw Error("Invalid projection stage");
  const reads=[],seen=new Set();
  for(const read of stage.reads){
   if(!shape(read,"parameter,source")||!port(read.parameter)||!shape(read.source,"column,max,min,producer,type")||read.source.type!=="int")
    throw Error("Invalid projection read");
   const declared=available.get(read.source.producer)?.get(read.source.column);
   if(!declared)throw Error("Unknown or forward projection sum");
   const expected=bindProjectionSum(declared);
   if(expected.type!==read.source.type||expected.min!==read.source.min||expected.max!==read.source.max)
    throw Error("Projection read type or bound mismatch");
   const key=read.parameter+"."+expected.producer+"."+expected.column;
   if(seen.has(key))continue;seen.add(key);
   reads.push({parameter:read.parameter,source:{...expected}});
  }
  const outputs=new Map();
  for(const o of stage.outputs){
   if(!shape(o,"column,max,maxRows,min")||outputs.has(o.column))throw Error("Invalid projection output");
   if(!port(o.column)||integer(o.min)>integer(o.max)||integer(o.maxRows)<1n||integer(o.maxRows)>256n)throw Error("Invalid projection output bounds");
   // Only consumed sums need a bounded aggregate; a valid standalone
   // column may have a wider theoretical aggregate than the expression limit.
   outputs.set(o.column,{...o,producer:stage.id});
  }
  available.set(stage.id,outputs);
  const after=[...new Set(reads.map(r=>r.source.producer))].sort();
  steps.push({id:stage.id,after,reads,outputs:[...outputs.values()]});
 }
 return {phase:"before-writes",onViolation:"reject-transaction",steps};
}
