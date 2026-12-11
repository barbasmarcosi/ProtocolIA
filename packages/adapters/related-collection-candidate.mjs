/** Experimental relational source binding. Not exposed by TypeSpec, HTTP or Passport.
 * Resolve a bounded canonical child set from an existing checked createDetails edge.
 * Reuse the same integer effect as the caller-supplied collection. */
import {assertIntegerCollectionGraph,batchIncrementPlans,integerCollectionBody} from "./batch-increment.mjs";
import {bindRelationSelection,plainRelationField as plain} from "./relation-selection.mjs";
import {compileGuardedInt32Difference} from "./integer-expression.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const q=x=>{if(!id(x))throw Error("Unsafe relational identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};

export function planRelatedDecrement(ir,spec){
 if(!spec||Object.getPrototypeOf(spec)!==Object.prototype||Object.keys(spec).sort().join(",")!=="amountField,batchOperation,parent,targetRef"||!Object.values(spec).every(id))throw Error("Invalid relational collection spec");
 const plans=batchIncrementPlans(ir);
 const batch=ir.operations.find(o=>o.name===spec.batchOperation),parent=ir.entities.find(e=>e.name===spec.parent);
 if(!parent||!batch||!plans.has(batch.name))throw Error("Missing checked collection effect");
 const plan=bindRelated(ir,{parent:parent.name,targetRef:spec.targetRef,amountField:spec.amountField,targetField:batch.behavior.field},batch.behavior.batchIncrement,"pia_related_decrement_candidate");
 if(plan.target!==batch.entity||plan.requiredWrite!==batch.capability)throw Error("Mismatched related target");
 const {target,...result}=plan;return result;
}
function bindRelated(ir,spec,wire,fn){
 assertIntegerCollectionGraph(ir);
 const selection=bindRelationSelection(ir,{parent:spec.parent,targetRef:spec.targetRef});
 const parent=ir.entities.find(e=>e.name===selection.parent.entity);
 const child=ir.entities.find(e=>e.name===selection.child.entity);
 const target=ir.entities.find(e=>e.name===selection.target.entity);
 const field=(e,n)=>e.fields.find(f=>f.name===n);
 const pkey=field(parent,selection.parent.key),tkey=field(target,selection.target.key),value=field(target,spec.targetField);
 const amount=field(child,spec.amountField);
 const targetCreate=ir.operations.filter(o=>o.entity===target.name&&o.behavior.kind==="create");
 const targetWrite=targetCreate[0]?.capability;
 if(!wire)wire={key:"key",amount:"delta",maxRows:selection.maxRows,amountMax:amount?.max};
 if(targetCreate.length!==1||targetCreate[0].method!=="POST"||![201,400,401,403,409].every(n=>targetCreate[0].statuses?.includes(n))||typeof targetWrite!=="string"||targetWrite==="public"||
    ir.operations.some(o=>o.behavior.createDetails?.childEntity===target.name)||
    target.uniqueTogether?.includes(spec.targetField)||target.fields.some(f=>f.greaterThanField===spec.targetField||f.computedSum?.includes(spec.targetField)||f.computedProduct?.includes(spec.targetField)||f.computedRoundedProduct||f.computedDiscountedTotal)||
    new Set([selection.child.parentRef,selection.child.targetRef,spec.amountField,selection.child.key]).size!==4||
    !plain(amount)||amount.type!=="int32"||amount.reference||amount.unique!==false||
    !Number.isInteger(amount.min)||amount.min<1||!Number.isInteger(amount.max)||amount.max<amount.min||amount.max>wire.amountMax||
    selection.maxRows>wire.maxRows)
   throw Error("Unproven bounded relational collection");
 const requiredRead=selection.requiredRead;
 const diff=spec.difference,compare=diff?field(parent,diff.compareField):undefined;
 if(diff&&(!plain(compare)||compare.type!=="int32"||compare.reference||compare.unique!==false||!Number.isInteger(compare.min)||compare.min<0||!Number.isInteger(compare.max)||compare.max<compare.min||compare.max>2147483647))throw Error("Related comparison requires a bounded nonnegative persisted integer");
 const difference=diff?{min:compare.min,max:compare.max}:undefined;
 const differencePlan=diff?compileGuardedInt32Difference(difference):undefined;
 const sourceLimit=selection.maxRows;
 const conflict="RAISE EXCEPTION USING ERRCODE='PZ409',MESSAGE='Related collection unavailable or unbounded';";
 const sql="CREATE FUNCTION public."+fn+"(parent_key text"+(diff?", supplied integer":"")+") RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; entries jsonb; n integer; amount numeric; "+(diff?"parent_value integer; ":"")+"BEGIN "+
  "IF parent_key IS NULL OR length(btrim(parent_key))=0 OR length(parent_key) NOT BETWEEN "+pkey.minLength+" AND "+pkey.maxLength+" THEN RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid parent identity'; END IF; "+
  (diff?"IF supplied IS NULL OR supplied<0 THEN RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid supplied integer'; END IF; SELECT "+q(compare.name)+" INTO parent_value":"PERFORM 1")+" FROM public."+q(parent.name)+" WHERE "+q(pkey.name)+"=parent_key FOR UPDATE; IF NOT FOUND THEN "+conflict+" END IF; "+
  (diff?"IF "+differencePlan.guardSql+" THEN "+conflict+" END IF; ":"")+
  "SELECT jsonb_agg(jsonb_build_object('"+wire.key+"',src.target_key,'"+wire.amount+"',src.quantity)) INTO entries FROM (SELECT "+q(selection.child.targetRef)+" AS target_key,"+q(amount.name)+" AS quantity FROM public."+q(selection.child.entity)+" WHERE "+q(selection.child.parentRef)+"=parent_key ORDER BY "+q(selection.child.key)+" COLLATE \"C\" LIMIT "+(sourceLimit+1)+" FOR SHARE) src; "+
  "IF entries IS NULL OR jsonb_array_length(entries)>"+sourceLimit+" THEN "+conflict+" END IF; "+
  integerCollectionBody({entity:target,key:tkey,value,wire:{...wire,maxRows:sourceLimit},direction:"decrement",result:diff?"difference":"count",difference})+" END; $pia$;";
 return {functionName:fn,sql,requiredRead,requiredWrite:targetWrite,maxRows:sourceLimit,target:target.name};
}

/** Native operation binding: no dependency on a caller-supplied increment operation. */
export function relatedDecrementPlans(ir,api){
 const ops=ir.operations.filter(o=>o.behavior?.kind==="atomicRelatedDecrement"||o.behavior?.relatedEffect!==undefined);
 const result=new Map();
 if(!ops.length)return result;
 const seen=new Set();
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z][A-Za-z0-9_]*)$/.exec(x.$ref);return m?api.components?.schemas?.[m[1]]:undefined;};
 const object=(s,keys)=>s?.type==="object"&&s.properties&&Object.keys(s.properties).sort().join(",")===keys.slice().sort().join(",")&&Array.isArray(s.required)&&s.required.slice().sort().join(",")===keys.slice().sort().join(",")&&!s.allOf&&!s.oneOf&&!s.anyOf;
 const boundedInt=(s,min,max)=>s?.type==="integer"&&s.minimum===min&&s.maximum===max;
 for(const [i,o] of ops.entries()){
  const b=o.behavior,m=b.relatedEffect,entity=ir.entities.find(e=>e.name===o.entity),diff=m?.difference;
  if(b.kind!=="atomicRelatedDecrement"||Object.keys(b).sort().join(",")!=="kind,relatedEffect"||
     !m||Object.getPrototypeOf(m)!==Object.prototype||Object.keys(m).sort().join(",")!==(diff?"amountField,difference,input,targetField,targetRef":"amountField,input,targetField,targetRef")||
     ![o.name,o.entity,m.targetRef,m.amountField,m.targetField,m.input].every(id)||
     (diff&&(!diff||Object.getPrototypeOf(diff)!==Object.prototype||Object.keys(diff).sort().join(",")!=="compareField,resultField,suppliedField"||!Object.values(diff).every(id)||diff.suppliedField===m.input))||!entity||seen.has(o.entity)||result.has(o.name)||
     o.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(o.path)||o.path.startsWith("/api/_protocolia")||o.path.startsWith("/api/auth")||
     o.statuses?.join(",")!=="200,400,401,403,409")throw Error("Invalid related decrement operation");
  seen.add(o.entity);
  const plan=bindRelated(ir,{parent:o.entity,targetRef:m.targetRef,amountField:m.amountField,targetField:m.targetField,difference:diff},undefined,"pia_related_decrement_"+i);
  if(o.capability!==plan.requiredWrite)throw Error("Related decrement requires target write authority");
  const key=entity.fields.find(f=>f.name===entity.publicIdentity);
  if(api){
   const ep=api.paths?.[o.path]?.post,body=ep?.requestBody,dto=resolve(body?.content?.["application/json"]?.schema),k=resolve(dto?.properties?.[m.input]);
   const out=resolve(ep?.responses?.["200"]?.content?.["application/json"]?.schema),updated=resolve(out?.properties?.[diff?diff.resultField:"updated"]);
   const supplied=resolve(dto?.properties?.[diff?.suppliedField]);
   const refundSchema=status=>resolve(ep?.responses?.[status]?.content?.["application/json"]?.schema);
   const refundOk=status=>{const s=refundSchema(status);return s?.type==="object"&&s.properties&&Object.keys(s.properties).sort().join(",")==="message,refund"&&s.required?.join(",")==="message"&&resolve(s.properties.message)?.type==="string"&&resolve(s.properties.refund)?.type==="number";};
   if(!body?.required||ep.parameters?.length||!object(dto,diff?[m.input,diff.suppliedField]:[m.input])||k?.type!=="string"||k.minLength!==key.minLength||k.maxLength!==key.maxLength||k.pattern!==undefined||
      !object(out,[diff?diff.resultField:"updated"])||!boundedInt(updated,diff?0:1,diff?2147483647:plan.maxRows)||
      (diff&&(!boundedInt(supplied,0,2147483647)||!refundOk("400")||!refundOk("409")))||Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401,403,409")
    throw Error("Related decrement OpenAPI mismatch");
  }
  result.set(o.name,{...plan,input:m.input,...(diff?{difference:{suppliedField:diff.suppliedField,resultField:diff.resultField}}:{})});
 }
 return result;
}
