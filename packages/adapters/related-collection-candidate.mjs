/** Experimental relational source binding. Not exposed by TypeSpec, HTTP or Passport.
 * Resolve a bounded canonical child set from an existing checked createDetails edge.
 * Reuse the same integer effect as the caller-supplied collection. */
import {batchIncrementPlans,integerCollectionBody} from "./batch-increment.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const q=x=>{if(!id(x))throw Error("Unsafe relational identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const plain=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
const identity=f=>plain(f)&&f.type==="string"&&f.unique===true&&!f.reference&&Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&f.maxLength<=120&&f.minLength<=f.maxLength;
const ref=(f,e,k)=>plain(f)&&f.type==="string"&&f.unique===false&&f.reference?.target===e.name&&f.reference.onDelete==="restrict"&&f.minLength===k.minLength&&f.maxLength===k.maxLength;
export function planRelatedDecrement(ir,spec){
 if(!spec||Object.getPrototypeOf(spec)!==Object.prototype||Object.keys(spec).sort().join(",")!=="amountField,batchOperation,parent,targetRef"||!Object.values(spec).every(id))throw Error("Invalid relational collection spec");
 const plans=batchIncrementPlans(ir);
 const batch=ir.operations.find(o=>o.name===spec.batchOperation),parent=ir.entities.find(e=>e.name===spec.parent);
 if(!parent||!batch||!plans.has(batch.name))throw Error("Missing checked collection effect");
 const target=ir.entities.find(e=>e.name===batch.entity),wire=batch.behavior.batchIncrement;
 const creators=ir.operations.filter(o=>o.entity===parent.name&&o.behavior.kind==="create"&&o.behavior.createDetails);
 if(creators.length!==1)throw Error("Missing bounded parent-detail edge");
 const d=creators[0].behavior.createDetails,child=ir.entities.find(e=>e.name===d.childEntity);
 if(!child||new Set([parent.name,child.name,target.name]).size!==3)throw Error("Invalid related collection entities");
 const field=(e,n)=>e.fields.find(f=>f.name===n);
 const pkey=field(parent,parent.publicIdentity),ckey=field(child,child.publicIdentity),tkey=field(target,target.publicIdentity),value=field(target,batch.behavior.field);
 const parentRef=field(child,d.parentField),targetRef=field(child,spec.targetRef),amount=field(child,spec.amountField);
 if(!identity(pkey)||!identity(ckey)||!identity(tkey)||!ref(parentRef,parent,pkey)||!ref(targetRef,target,tkey)||
    new Set([d.parentField,spec.targetRef,spec.amountField,child.publicIdentity]).size!==4||
    child.uniqueTogether?.length!==2||!child.uniqueTogether.includes(d.parentField)||!child.uniqueTogether.includes(spec.targetRef)||
    !plain(amount)||amount.type!=="int32"||amount.reference||amount.unique!==false||
    !Number.isInteger(amount.min)||amount.min<1||!Number.isInteger(amount.max)||amount.max>wire.amountMax||
    d.maxRows<1||d.maxRows>wire.maxRows||
    ir.operations.some(o=>o.entity===child.name&&!["create","get","listPage"].includes(o.behavior.kind)))
   throw Error("Unproven bounded relational collection");
 const requiredRead=[...new Set([parent,child,target].map(e=>{
  const reads=ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior.kind));
  if(reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||new Set(reads.map(o=>o.capability)).size!==1||reads[0].capability==="public")
    throw Error("Unproven relational read authority");
  return reads[0].capability;
 }))].sort();
 const sourceLimit=d.maxRows;
 const conflict="RAISE EXCEPTION USING ERRCODE='PZ409',MESSAGE='Related collection unavailable or unbounded';";
 const sql="CREATE FUNCTION public.pia_related_decrement_candidate(parent_key text) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; entries jsonb; n integer; amount numeric; BEGIN "+
  "IF parent_key IS NULL OR length(btrim(parent_key))=0 OR length(parent_key) NOT BETWEEN "+pkey.minLength+" AND "+pkey.maxLength+" THEN RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid parent identity'; END IF; "+
  "PERFORM 1 FROM public."+q(parent.name)+" WHERE "+q(pkey.name)+"=parent_key FOR UPDATE; IF NOT FOUND THEN "+conflict+" END IF; "+
  "SELECT jsonb_agg(jsonb_build_object('"+wire.key+"',src.target_key,'"+wire.amount+"',src.quantity)) INTO entries FROM (SELECT "+q(targetRef.name)+" AS target_key,"+q(amount.name)+" AS quantity FROM public."+q(child.name)+" WHERE "+q(parentRef.name)+"=parent_key ORDER BY "+q(ckey.name)+" COLLATE \"C\" LIMIT "+(sourceLimit+1)+" FOR SHARE) src; "+
  "IF entries IS NULL OR jsonb_array_length(entries)>"+sourceLimit+" THEN "+conflict+" END IF; "+
  integerCollectionBody({entity:target,key:tkey,value,wire:{...wire,maxRows:sourceLimit},direction:"decrement"})+" END; $pia$;";
 return {functionName:"pia_related_decrement_candidate",sql,requiredRead,requiredWrite:batch.capability,maxRows:sourceLimit};
}
