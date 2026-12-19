// GEN-5: writes guarded by row ownership, executed in one transaction by both
// generators. A plan is built only from the IR and checked again here, so a
// tampered IR fails generation instead of producing a weaker runtime.
//
// - generic edit: patchFields with editFields and no single field. PATCH takes
//   a non-empty subset of the listed fields, PUT takes all of them; the row is
//   locked, the guard runs, then only the present columns are written.
// - boolean transition: flips a non-null boolean from one value to the other
//   (UPDATE ... WHERE f = from; a lost race answers 409).
// - on an owned entity (ownerIdentity with scope writes or private, no owner
//   reference) every edit, transition and delete locks the row first and
//   allows the owner, a holder of the ownerOverride capability, and for a
//   delete with parentOwner "delete" the owner of the row's parent. A refusal
//   answers 403 for scope writes and 404 for private, with no effect.
//
// F2: rows under shared access (shared-access.mjs) take the same guarded
// write, with their access level checked after the lock instead of the owner.
//
// All SQL identifiers come from the IR and are checked; values are bound.
import {sharedAccessPlan} from "./shared-access.mjs";
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const CAP=/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/;
const safe=v=>{if(typeof v!=="string"||!NAME.test(v))throw Error("Unsafe guarded write identifier "+JSON.stringify(v));return v;};
const snake=v=>safe(v).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const table=v=>'"'+snake(v)+'"',col=v=>'"'+snake(v)+'"';
const fail=(op,why)=>{throw Error("Invalid guarded write "+(op?.name??"?")+": "+why);};

export function isGenericEdit(ir,op){
  const e=ir.entities.find(x=>x.name===op?.entity);
  return op?.behavior?.kind==="patchFields"&&Array.isArray(op.editFields)&&op.behavior.field===undefined&&!e?.resourceAlias;
}
export function isBooleanTransition(ir,op){
  const e=ir.entities.find(x=>x.name===op?.entity),f=e?.fields.find(x=>x.name===op?.behavior?.field);
  return op?.behavior?.kind==="transition"&&f?.type==="boolean";
}
/** Boolean fields driven by a transition: they start at their default and only the transition changes them. */
export function transitionStates(ir,e){
  return [...new Set((ir.operations??[]).filter(o=>o.entity===e.name&&isBooleanTransition(ir,o)).map(o=>o.behavior.field))];
}
/** The owner field of an entity under GEN-5 rules (no owner reference), or undefined. */
export function ownedBy(e){
  const f=e?.fields.find(x=>x.ownerManaged);
  return f&&!f.ownerReference&&["writes","private"].includes(f.ownerScope??"private")?f:undefined;
}
/** F2: a grant, a record named by a grant, or a row reached through one. */
export function sharedEntity(ir,e){
  return !!e&&(!!e.accessGrant||!!e.accessVia||(ir.entities??[]).some(g=>g.accessGrant&&g.fields.find(f=>f.name===g.accessGrant.resource)?.reference?.target===e.name));
}
/** A required restrict reference of a "writes"-owned row that GEN-5 admits:
 * to an unowned row, or under its @parentPath to a row of another "writes" owner. */
export function composedReference(ir,e,f){
  const owner=ownedBy(e),target=ir.entities.find(x=>x.name===f?.reference?.target),targetOwner=target?.fields.find(x=>x.ownerManaged);
  if(!owner||(owner.ownerScope??"private")!=="writes"||!f?.reference||f===owner||f.ownerManaged||!target||target.account||target.name===e.name||
     f.name===e.publicIdentity||f.unique||f.initial!==undefined||!f.required||f.nullable||
     // F4.C (S061): a row named under authority "write" may go with its target.
     !(f.reference.onDelete==="restrict"||(f.reference.onDelete==="cascade"&&f.reference.authority==="write")))return false;
  if(!targetOwner)return f.reference.authority===undefined;
  if(targetOwner.ownerReference||(targetOwner.ownerScope??"private")!=="writes")return false;
  // F2: naming the row needs the authority to write it (checked by namedRowPlans).
  if(f.reference.authority==="write")return true;
  // GEN-7: a row that anyone may read (a public GET of its entity) may be named
  // by any writer: naming it discloses nothing its own read does not, and the
  // restricting reference keeps its owner from deleting it while named.
  const gets=(ir.operations??[]).filter(o=>o.entity===target.name&&o.behavior?.kind==="get");
  if(gets.length===1&&gets[0].capability==="public")return true;
  return (ir.operations??[]).some(o=>o.entity===e.name&&o.wire?.parent?.field===f.name);
}
/** GEN-7: a row only its owner reads (private scope) whose edits, boolean
 * transitions or deletes take the GEN-5 guarded write; a row of another owner
 * is answered as missing. Kept to plain scalar fields with no reference,
 * parent path, query or override, so every read stays the owner-filtered one. */
export function privateComposed(ir,e){
  const owner=ownedBy(e);
  if(!owner||(owner.ownerScope??"private")!=="private"||owner.ownerOverride!==undefined||e.account||e.resourceAlias||e.resourceTags||e.resourceMembership||
     e.resourceChildren||e.assignedReviewer||e.fields.some(f=>f.readCapability||f.reference||!["string","int32","boolean"].includes(f.type)))return false;
  return (ir.operations??[]).some(o=>o.entity===e.name&&(isGenericEdit(ir,o)||isBooleanTransition(ir,o)||o.behavior?.kind==="delete"));
}
/** An entity whose writes follow GEN-5 (guarded by owner, override and parent owner). */
export function composedEntity(ir,e){
  if(sharedEntity(ir,e))return false;
  if(privateComposed(ir,e))return true;
  const owner=ownedBy(e);
  if(!owner||(owner.ownerScope??"private")!=="writes"||e.account||e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren||
     e.assignedReviewer||e.fields.some(f=>f.readCapability))return false;
  const ops=(ir.operations??[]).filter(o=>o.entity===e.name);
  return owner.ownerOverride!==undefined||ops.some(o=>isGenericEdit(ir,o)||isBooleanTransition(ir,o)||o.wire?.parent!==undefined)||
    e.fields.some(f=>f.reference&&composedReference(ir,e,f));
}
/** Read grants a writer needs to name rows through references (403 before any write). */
export function referenceReads(ir,e,names){
  const out=[];
  for(const n of names){
    const f=e.fields.find(x=>x.name===n);if(!f?.reference)continue;
    const get=(ir.operations??[]).filter(o=>o.entity===f.reference.target&&o.behavior?.kind==="get");
    if(get.length!==1||!get[0].capability)throw Error("Unproven reference read authority "+e.name+"."+n);
    if(get[0].capability!=="public")out.push({field:f.name,capability:get[0].capability});
  }
  return out;
}
/** F2: references whose named row the writer must be allowed to write.
 * The target's own write policy decides: its owner, or a holder of its
 * override. The owner column of a GEN-5 row is never written after create
 * (editableField refuses it), and the reference restricts deletion, so a
 * check made before the write stays true when the write commits. The
 * plans are built only from the IR, and every such reference must belong to
 * a GEN-5 entity, so no path writes it without the check. */
export function namedRowPlans(ir,e){
  const out=[];
  // F2: a row under shared access names records by level (sharedAccessPlan).
  if(sharedEntity(ir,e))return out;
  for(const f of e?.fields??[]){
    if(f.reference?.authority===undefined)continue;
    const why=w=>{throw Error("Invalid reference authority "+e.name+"."+f.name+": "+w);};
    if(f.reference.authority!=="write")why("authority");
    if(!composedEntity(ir,e)||!composedReference(ir,e,f))why("the row is not written under GEN-5 ownership");
    const target=ir.entities.find(x=>x.name===f.reference.target),owner=ownedBy(target),key=target?.fields.find(x=>x.name===target.publicIdentity);
    if(!owner||(owner.ownerScope??"private")!=="writes"||!key||!["string","int32"].includes(key.type))why("target owner");
    // Nothing may move the target's owner: no operation names the owner field.
    if((ir.operations??[]).some(o=>o.entity===target.name&&(o.behavior?.field===owner.name||o.editFields?.includes(owner.name))))why("target owner may change");
    const ov=owner.ownerOverride?.capability;
    if(ov!==undefined&&(!CAP.test(ov)||ov.length>128))why("override");
    out.push({field:f.name,column:snake(f.name),
      lock:"SELECT t."+col(owner.name)+' AS "o" FROM '+table(target.name)+" t WHERE t."+col(key.name)+" = :value FOR SHARE",
      ...(ov?{override:ov}:{})});
  }
  return out;
}
/** Every reference with an authority is checked on every path that writes it. */
export function assertNamedRows(ir){
  for(const e of ir.entities??[])namedRowPlans(ir,e);
}
function editableField(ir,e,name,op){
  const f=e.fields.find(x=>x.name===name);
  if(!f)fail(op,"unknown field "+name);
  // A child's parent comes from the path on create and never moves (GEN-4).
  if((ir.operations??[]).some(o=>o.entity===e.name&&o.wire?.parent?.field===name)||f.name===e.publicIdentity||f.ownerManaged||f.serverIdentity||f.serverTimestamp||f.stampedWhen!==undefined||f.computed||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.readCapability||
     f.initial!==undefined||f.fixedInitial!==undefined||!["string","int32","boolean","utcDateTime","decimal","object","list"].includes(f.type))fail(op,"field "+name+" is not editable");
  return f;
}
/** Runtime plan of a guarded write, or undefined when the operation keeps its existing path. */
export function guardedWritePlan(ir,op){
  const e=ir.entities.find(x=>x.name===op.entity),kind=op.behavior?.kind,owner=ownedBy(e);
  const generic=isGenericEdit(ir,op),bool=isBooleanTransition(ir,op);
  const ownedKind=!!owner&&!e.resourceAlias&&!e.account&&(kind==="transition"&&!e.assignedReviewer||kind==="delete"||kind==="patchFields");
  const shared=sharedEntity(ir,e)?sharedAccessPlan(ir,e.name):undefined;
  const routed=generic||bool||ownedKind&&composedEntity(ir,e)||!!shared&&["transition","delete","patchFields"].includes(kind);
  if(!routed)return undefined;
  if(!e||e.account||e.resourceAlias||op.audit||op.precondition||op.respondWith||op.capability==="public")fail(op,"unsupported shape");
  const id=e.fields.find(x=>x.name===e.publicIdentity);
  if(!id||!["string","int32"].includes(id.type))fail(op,"identity");
  const plan={entity:e.name,table:snake(e.name),identity:snake(id.name),identityType:id.type,mode:kind==="delete"?"delete":kind==="transition"?"transition":"edit"};
  if(plan.mode==="edit"){
    const names=generic?op.editFields:[op.behavior.field];
    if(!Array.isArray(names)||names.length<1||names.length>16||new Set(names).size!==names.length)fail(op,"edit fields");
    plan.fields=names.map(n=>{const f=editableField(ir,e,n,op);return {name:f.name,column:snake(f.name),type:f.type,
      ...(f.reference?{reference:{target:f.reference.target}}:{})};});
    plan.replace=generic&&op.method==="PUT";
    plan.referenceReads=referenceReads(ir,e,names);
    const named=(shared?shared.named:namedRowPlans(ir,e)).filter(r=>names.includes(r.field));
    if(named.length)plan.namedRows=named;
  }else if(plan.mode==="transition"){
    const f=e.fields.find(x=>x.name===op.behavior.field);
    if(!f||f.nullable||f.type==="boolean"&&(f.required||typeof f.default!=="boolean"))fail(op,"transition field");
    plan.field=snake(f.name);plan.fieldType=f.type;
    const parse=v=>f.type==="boolean"?(v==="true"?true:v==="false"?false:fail(op,"boolean value")):v;
    plan.from=parse(op.behavior.from);plan.to=parse(op.behavior.to);
    if(plan.from===plan.to)fail(op,"transition values");
  }
  if(shared){
    // The level on the row decides; a reached row with an author is changed
    // and removed by its author only (who must still read it).
    // F4: an operation's own level (@accessLevel) raises what it needs.
    const own={write:2,admin:3}[op.accessLevel]??0;
    // A writer who may not read the row (the level its get needs) finds it missing.
    const read={write:2,admin:3}[(ir.operations??[]).find(o=>o.entity===e.name&&o.behavior?.kind==="get")?.accessLevel]??1;
    plan.access={function:shared.function,need:Math.max(own,plan.mode==="delete"?shared.remove:shared.write),...(read>1?{read}:{}),...(shared.override?{override:shared.override}:{})};
    if(shared.author)plan.owner={column:shared.author,denial:403};
  }else if(owner){
    const ov=owner.ownerOverride;
    if(ov!==undefined&&(typeof ov!=="object"||Object.keys(ov).some(k=>!["capability","parentOwner"].includes(k))||!CAP.test(ov.capability??"")||ov.capability.length>128||
       ov.parentOwner!==undefined&&ov.parentOwner!=="delete"||(owner.ownerScope??"private")!=="writes"))fail(op,"owner override");
    plan.owner={column:snake(owner.name),denial:(owner.ownerScope??"private")==="private"?404:403,
      ...(ov?{override:ov.capability}:{})};
    if(ov?.parentOwner==="delete"&&plan.mode==="delete"){
      const refs=e.fields.filter(f=>f.reference&&ownedBy(ir.entities.find(x=>x.name===f.reference.target)));
      if(refs.length!==1||refs[0].nullable||!refs[0].required)fail(op,"parent owner reference");
      const parent=ir.entities.find(x=>x.name===refs[0].reference.target),pid=parent.fields.find(x=>x.name===parent.publicIdentity);
      plan.owner.parent={sql:"(SELECT p."+col(ownedBy(parent).name)+" FROM "+table(parent.name)+" p WHERE p."+col(pid.name)+" = t."+col(refs[0].name)+")"};
    }
  }
  const scope=op.wire?.parent;
  const parentCol=scope?snake(scope.field):undefined;
  // F2: a write under a locked record answers "k" (refused); clearing the
  // lock alone and removing the locked record itself are not. A grant that
  // its principal may leave answers that principal as "p".
  const unlocking=!!shared?.lockField&&(plan.mode==="edit"&&plan.fields.length===1&&plan.fields[0].name===shared.lockField||plan.mode==="delete");
  const extra=(shared?.locked&&!unlocking?", "+shared.locked+"(t."+col(id.name)+') AS "k"':"")+(shared?.leave&&plan.mode==="delete"?", t."+'"'+shared.leave+'" AS "p"':"");
  plan.lock="SELECT "+(plan.owner?"t."+col(owner.name):"1")+' AS "o"'+(plan.owner?.parent?", "+plan.owner.parent.sql+' AS "po"':"")+extra+
    " FROM "+table(e.name)+" t WHERE t."+col(id.name)+" = :id"+(parentCol?' AND t."'+parentCol+'" = :parent':"")+" FOR UPDATE";
  if(plan.mode==="transition")plan.write="UPDATE "+table(e.name)+" SET "+col(op.behavior.field)+" = :to WHERE "+col(id.name)+" = :id AND "+col(op.behavior.field)+" = :from";
  else if(plan.mode==="delete")plan.write="DELETE FROM "+table(e.name)+" WHERE "+col(id.name)+" = :id";
  return plan;
}
/** A guard for a tampered IR: each operation that needs a guarded write gets a valid plan. */
export function assertGuardedWrites(ir){
  assertNamedRows(ir);
  const plans=new Map();
  for(const op of ir.operations??[]){const p=guardedWritePlan(ir,op);if(p)plans.set(op.name,p);}
  return plans;
}
