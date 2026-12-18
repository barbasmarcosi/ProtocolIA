// F2: one guarded single-row write (an edit, a transition or a delete)
// applied to many rows in one transaction. The batch reuses the plan of that
// write: every row is locked in identity order and passes the same checks as
// the single write (level, owner, named rows, moves, constraints); the first
// refusal or failure rolls every row back. Nothing here is specific to a
// domain: the batch names its operation, its identity list and, for an edit,
// the change model of that operation.
import {assertGuardedWrites} from "./guarded-write.mjs";

const NAME=/^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** A guard for a tampered IR: each batch names one guarded write of its record kind. */
export function batchPlans(ir){
  const guarded=assertGuardedWrites(ir),plans=new Map(),seen=new Set();
  for(const op of ir.operations??[]){
    if(op.behavior?.kind!=="batch"){
      if(op.behavior?.batch!==undefined)throw Error("Unsupported batch "+op.name+": plan on another kind");
      continue;
    }
    const fail=m=>{throw Error("Unsupported batch "+op.name+": "+m);};
    const b=op.behavior.batch;
    if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["of","ids","changes","max"].includes(k)))fail("plan");
    const inner=(ir.operations??[]).find(o=>o.name===b.of);
    if(!inner||inner===op||inner.entity!==op.entity||!["patchFields","transition","delete"].includes(inner.behavior?.kind))fail("operation");
    if(inner.capability!==op.capability||op.capability==="public")fail("capability");
    const g=guarded.get(inner.name);
    if(!g)fail("operation is not a guarded write");
    if(g.lock.includes(":parent"))fail("parent scope");
    if(seen.has(inner.name))fail("duplicate batch of "+inner.name);
    seen.add(inner.name);
    if(op.method!=="POST"||op.wire||op.audit||op.precondition||op.respondWith||op.editFields)fail("wire");
    if(typeof b.ids!=="string"||!NAME.test(b.ids))fail("identities");
    if(!Number.isInteger(b.max)||b.max<1||b.max>100)fail("bound");
    const edit=g.mode==="edit";
    if(edit!==(b.changes!==undefined)||b.changes!==undefined&&(typeof b.changes!=="string"||!NAME.test(b.changes)||b.changes===b.ids))fail("changes");
    if(!Array.isArray(op.statuses)||!op.statuses.includes(g.mode==="delete"?204:200)||op.statuses.includes(g.mode==="delete"?200:204)||
       ![400,401,403,404,409].every(s=>op.statuses.includes(s)))fail("statuses");
    if(!["string","int32"].includes(g.identityType))fail("identity");
    plans.set(op.name,{of:inner.name,mode:g.mode,ids:b.ids,...(edit?{changes:b.changes}:{}),max:b.max,identityType:g.identityType});
  }
  return plans;
}
