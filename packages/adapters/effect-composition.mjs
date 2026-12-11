/** Deterministic scheduling of already-bound writes, not a new public command
 * grammar. All callers retain their independently checked lock, authority,
 * value and rollback guarantees. Dependencies are ordering only, not dataflow.
 */
import {bindRowCreate,bindRowDelete,bindRowAssignment} from "./row-effect.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const shape=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===keys;
function checkedEffect(e){
 if(!shape(e?.destination,"resource")||e.evaluation!=="locked-state"||e.onViolation!=="reject-transaction")
  throw Error("Invalid transaction effect policy");
 const resource=e.destination.resource;
 if(e.kind==="create"&&shape(e,"destination,evaluation,fields,kind,maxRows,onViolation,source"))
  return bindRowCreate({resource,fields:e.fields,source:e.source,maxRows:e.maxRows});
 if(e.kind==="delete"&&shape(e,"destination,evaluation,kind,maxRows,onViolation,selection")&&shape(e.selection,"field,kind"))
  return bindRowDelete({resource,field:e.selection.field,selector:e.selection.kind,maxRows:e.maxRows});
 if(e.kind==="assign"&&shape(e,"destination,evaluation,fields,kind,maxRows,onViolation,source")&&e.maxRows===1)
  return bindRowAssignment({resource,fields:e.fields,source:e.source});
 throw Error("Unknown or malformed transaction effect");
}
export function planEffectOrder(steps){
 if(!Array.isArray(steps)||steps.length<1||steps.length>32)throw Error("Transaction step bound");
 const byId=new Map();
 for(const step of steps){
  if(!shape(step,"after,effect,id")||!id(step.id)||byId.has(step.id)||!Array.isArray(step.after)||
     step.after.length>31||!step.after.every(id)||new Set(step.after).size!==step.after.length||step.after.includes(step.id))
   throw Error("Invalid transaction step");
  byId.set(step.id,{id:step.id,effect:checkedEffect(step.effect),after:[...step.after].sort()});
 }
 for(const s of byId.values())for(const dep of s.after)if(!byId.has(dep))throw Error("Unknown transaction dependency");
 const pending=new Set(byId.keys()),done=new Set(),ordered=[],ancestors=new Map();
 while(pending.size){
  const ready=[...pending].filter(k=>byId.get(k).after.every(d=>done.has(d))).sort();
  if(!ready.length)throw Error("Cyclic transaction dependency");
  const k=ready[0],s=byId.get(k),deps=new Set(s.after.flatMap(d=>[d,...ancestors.get(d)]));
  ancestors.set(k,deps);
  // Conservative conflict rule: any two writes to the same resource
  // require a dependency, even when their concrete rows could differ.
  for(const prior of ordered)if(prior.effect.destination.resource===s.effect.destination.resource&&!deps.has(prior.id))
   throw Error("Unordered transaction writes to same resource");
  ordered.push(s);pending.delete(k);done.add(k);
 }
 return {evaluation:"locked-state",onViolation:"reject-transaction",steps:ordered};
}
