import {ownedLookup} from "./batch-increment.mjs";
/** Technology-neutral bounded relational selection, independent of effects.
 * The caller remains responsible for transaction locks, authorization enforcement
 * and the effect-specific graph restrictions. This plan admits only the checked
 * parent -> owned detail -> unique referenced target path.
 */
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
export const plainRelationField=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
const identity=f=>plainRelationField(f)&&f.type==="string"&&f.unique===true&&!f.reference&&Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&f.maxLength<=120&&f.minLength<=f.maxLength;
const ref=(f,e,k)=>plainRelationField(f)&&f.type==="string"&&f.unique===false&&f.reference?.target===e.name&&f.reference.onDelete==="restrict"&&f.minLength===k.minLength&&f.maxLength===k.maxLength;
export function bindRelationSelection(ir,spec){
 if(!spec||Object.getPrototypeOf(spec)!==Object.prototype||Object.keys(spec).sort().join(",")!=="parent,targetRef"||!Object.values(spec).every(id))
  throw Error("Invalid relational selection spec");
 const parent=ir.entities.find(e=>e.name===spec.parent);
 if(!parent)throw Error("Unknown related parent");
 const creators=ir.operations.filter(o=>o.entity===parent.name&&o.behavior.kind==="create"&&o.behavior.createDetails);
 if(creators.length!==1)throw Error("Missing bounded parent-detail edge");
 const d=creators[0].behavior.createDetails,child=ir.entities.find(e=>e.name===d.childEntity);
 const target=ir.entities.find(e=>e.name===child?.fields.find(f=>f.name===spec.targetRef)?.reference?.target);
 if(!child||!target||new Set([parent.name,child.name,target.name]).size!==3)throw Error("Invalid related collection entities");
 const field=(e,n)=>e.fields.find(f=>f.name===n);
 const pkey=field(parent,parent.publicIdentity),ckey=field(child,child.publicIdentity),tkey=field(target,target.publicIdentity);
 const parentRef=field(child,d.parentField),targetRef=field(child,spec.targetRef);
 if(![parent.name,child.name,target.name,pkey?.name,ckey?.name,tkey?.name,parentRef?.name,targetRef?.name].every(id)||
    !identity(pkey)||!identity(ckey)||!identity(tkey)||!ref(parentRef,parent,pkey)||!ref(targetRef,target,tkey)||
    new Set([d.parentField,spec.targetRef,child.publicIdentity]).size!==3||
    child.uniqueTogether?.length!==2||!child.uniqueTogether.includes(d.parentField)||!child.uniqueTogether.includes(spec.targetRef)||
    !Number.isInteger(d.maxRows)||d.maxRows<1||d.maxRows>100||
    ir.operations.some(o=>o.entity===child.name&&!["create","get","listPage"].includes(o.behavior.kind)&&!(o.behavior.kind==="queryPage"&&ownedLookup(ir,o))))
  throw Error("Unproven bounded relational selection");
 const requiredRead=[...new Set([parent,child,target].map(e=>{
  const reads=ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior.kind));
  if(reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||new Set(reads.map(o=>o.capability)).size!==1||typeof reads[0].capability!=="string"||reads[0].capability==="public")
   throw Error("Unproven relational read authority");
  return reads[0].capability;
 }))].sort();
 return {profile:"owned-relation-selection/v1",parent:{entity:parent.name,key:pkey.name},child:{entity:child.name,key:ckey.name,parentRef:parentRef.name,targetRef:targetRef.name},target:{entity:target.name,key:tkey.name},maxRows:d.maxRows,requiredRead};
}
