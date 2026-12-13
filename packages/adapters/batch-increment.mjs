/** Bounded collection lift of scalar increment; one shared SQL transaction. */
import {compileGuardedInt32Difference} from "./integer-expression.mjs";
import {bindIntegerAdjustment} from "./integer-effect.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const snake=x=>{if(!id(x))throw Error("Invalid batch identifier");return x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=x=>'"'+snake(x)+'"';
const lit=x=>{if(!id(x))throw Error("Invalid batch field");return "'"+x+"'";};
const shape=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===k;
const clean=f=>f&&f.required===true&&f.nullable===false&&!f.reference&&!f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&!f.choices&&!f.pattern&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
// Admit only the deterministic parent-key lookup for an owned replacement.
export function ownedLookup(ir,o){
 const b=o.behavior,child=ir.entities.find(e=>e.name===o.entity);
 const creators=ir.operations.filter(x=>x.behavior?.kind==="create"&&x.behavior.createDetails?.childEntity===o.entity);
 const d=creators[0]?.behavior.createDetails;
 const f=b.filters?.[0];
 return typeof o.capability==="string"&&o.capability!=="public"&&!o.capability.endsWith(".tenant")&&!o.capability.endsWith(".decide.checked")&&
   child&&creators.length===1&&o.method==="GET"&&!o.responseMapping&&
   o.statuses?.join(",")==="200,400,401,403"&&
   ir.operations.some(x=>x.entity===creators[0].entity&&x.behavior?.kind==="ownedCollectionReplace")&&
   ir.operations.some(x=>x.entity===o.entity&&x.behavior?.kind==="get"&&x.capability===o.capability)&&
   ir.operations.filter(x=>x.entity===o.entity&&x.behavior?.kind==="queryPage").length===1&&
   shape(b,"filters,kind,sort")&&shape(b.sort,"direction,field")&&
   b.sort.field===child.publicIdentity&&b.sort.direction==="asc"&&
   Array.isArray(b.filters)&&b.filters.length===1&&shape(f,"field,operator,parameter,type")&&
   f.field===d.parentField&&f.parameter===f.field&&f.type==="string"&&f.operator==="eq";
}
export function assertIntegerCollectionGraph(ir){
 if(ir.entities.some(e=>e.nonOverlapping||e.referenceTogether||e.uniqueWhen||e.recipientIdentity||e.overdueAlert||e.fields.some(f=>f.ownerManaged||f.readCapability))||
    ir.operations.some(o=>o.behavior?.kind==="queryPage"?!ownedLookup(ir,o):!["create","get","listPage","delete","health","atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace"].includes(o.behavior?.kind)||
      Object.keys(o.behavior).some(k=>!(o.behavior.kind==="ownedCollectionDelete"?["kind","input"]:o.behavior.kind==="atomicRelatedDecrement"?["kind","relatedEffect"]:o.behavior.kind==="atomicBatchIncrement"?["kind","field","input","batchIncrement"]:o.behavior.kind==="create"?["kind","createDetails"]:["kind"]).includes(k))||
      typeof o.capability!=="string"||(o.behavior.kind!=="health"&&o.capability==="public")||o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")||
      (o.behavior.createDetails!==undefined&&(!o.behavior.createDetails||Object.keys(o.behavior.createDetails).some(k=>!["childEntity","parentField","rowsField","maxRows"].includes(k))||o.behavior.createDetails.maxRows!==20))))
  throw Error("Unsupported mixed collection write/authorization profile");
}
export function batchIncrementPlans(ir,api){
 const commands=ir.operations.filter(o=>o.behavior?.kind==="atomicBatchIncrement"||o.behavior?.batchIncrement!==undefined);
 if(!commands.length)return new Map();
 assertIntegerCollectionGraph(ir);
 const result=new Map(),seen=new Set();
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z][A-Za-z0-9_]*)$/.exec(x.$ref);return m?api.components?.schemas?.[m[1]]:undefined;};
 const object=(s,keys)=>s?.type==="object"&&s.properties&&Object.keys(s.properties).sort().join(",")===keys.slice().sort().join(",")&&Array.isArray(s.required)&&s.required.slice().sort().join(",")===keys.slice().sort().join(",")&&!s.allOf&&!s.oneOf&&!s.anyOf;
 for(const [i,o] of commands.entries()){
  const b=o.behavior,m=b.batchIncrement,e=ir.entities.find(x=>x.name===o.entity);
  const key=e?.fields.find(f=>f.name===e.publicIdentity),value=e?.fields.find(f=>f.name===b.field);
  const creator=ir.operations.filter(x=>x.entity===e?.name&&x.behavior.kind==="create");
  if(b.kind!=="atomicBatchIncrement"||!shape(b,"batchIncrement,field,input,kind")||!shape(m,"amount,amountMax,key,maxRows")||
     ![o.name,b.field,b.input,m.key,m.amount].every(id)||m.key===m.amount||!Number.isInteger(m.maxRows)||m.maxRows<1||m.maxRows>100||
     !Number.isInteger(m.amountMax)||m.amountMax<1||m.amountMax>2147483647||
     !clean(key)||key.type!=="string"||key.unique!==true||!Number.isInteger(key.minLength)||key.minLength<1||!Number.isInteger(key.maxLength)||key.maxLength>120||key.minLength>key.maxLength||
     !clean(value)||value.type!=="int32"||value.unique!==false||!Number.isInteger(value.min)||value.min<0||!Number.isInteger(value.max)||value.max>2147483647||value.min>value.max||
     e.uniqueTogether?.includes(value.name)||e.fields.some(f=>f.greaterThanField===value.name||f.computedSum?.includes(value.name))||
     creator.length!==1||creator[0].capability!==o.capability||ir.operations.some(x=>x.behavior.createDetails?.childEntity===e.name)||
     o.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(o.path)||o.path.startsWith("/api/_protocolia")||o.path.startsWith("/api/auth")||
     o.statuses.join(",")!=="200,400,401,403,409"||seen.has(e.name)||result.has(o.name))
   throw Error("Invalid bound collection increment");
  seen.add(e.name);
  if(api){
   const ep=api.paths?.[o.path]?.post,body=ep?.requestBody,dto=resolve(body?.content?.["application/json"]?.schema);
   const rows=resolve(dto?.properties?.[b.input]),row=resolve(rows?.items),k=resolve(row?.properties?.[m.key]),a=resolve(row?.properties?.[m.amount]);
   const out=resolve(ep?.responses?.["200"]?.content?.["application/json"]?.schema),updated=resolve(out?.properties?.updated);
   if(!body?.required||ep.parameters?.length||!object(dto,[b.input])||rows?.type!=="array"||rows.minItems!==1||rows.maxItems!==m.maxRows||
     !object(row,[m.key,m.amount])||k?.type!=="string"||k.minLength!==key.minLength||k.maxLength!==key.maxLength||k.pattern!==undefined||
     a?.type!=="integer"||a.minimum!==1||a.maximum!==m.amountMax||!object(out,["updated"])||updated?.type!=="integer"||updated.minimum!==1||updated.maximum!==m.maxRows||
     Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401,403,409")
    throw Error("Collection increment OpenAPI mismatch");
  }
  const fn="pia_batch_increment_"+i,rows=lit(b.input);
  const invalid="RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid batch input';";
  const sql="CREATE FUNCTION public."+fn+"(payload jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; entries jsonb; n integer; amount numeric; BEGIN "+
   "IF jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; IF (SELECT count(*) FROM jsonb_object_keys(payload))<>1 THEN "+invalid+" END IF; entries:=payload->"+rows+"; "+
   integerCollectionBody({entity:e,key,value,wire:m,direction:"increment"})+" END; $pia$;";
  result.set(o.name,{functionName:fn,sql});
 }
 return result;
}

/** Shared bounded integer collection effect. Internal SQL fragment; callers must bind IR first. */
export function integerCollectionBody({entity,key,value,wire:m,direction,result="count",difference}){
 if(!["count","difference"].includes(result)||(result==="count"&&difference!==undefined))throw Error("Unknown collection result");
 const resultSql=result==="difference"?compileGuardedInt32Difference(difference).resultSql:"n";
 if(!["increment","decrement"].includes(direction)||!clean(key)||key.type!=="string"||key.unique!==true||
    !Number.isInteger(key.minLength)||key.minLength<1||!Number.isInteger(key.maxLength)||key.maxLength>120||
    !clean(value)||value.type!=="int32"||value.unique!==false||!Number.isInteger(value.min)||value.min<0||
    !Number.isInteger(value.max)||value.max>2147483647||value.min>value.max||
    !Number.isInteger(m.maxRows)||m.maxRows<1||m.maxRows>100||!Number.isInteger(m.amountMax)||m.amountMax<1||m.amountMax>2147483647||m.key===m.amount)
   throw Error("Invalid bound integer effect");
 const mutation=bindIntegerAdjustment({resource:entity.name,field:value.name,min:value.min,max:value.max,amountMax:m.amountMax,direction});
 const k=lit(m.key),a=lit(m.amount),table=q(mutation.effect.destination.resource),col=q(mutation.effect.destination.field),keyCol=q(key.name);
 const sign=mutation.expression.op==="add"?"+":"-";
 const bound=mutation.guard.op==="lte"?"<=("+mutation.guard.bound+"::bigint-amount)":">=("+mutation.guard.bound+"::bigint+amount)";
 const invalid="RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid batch input';";
 const conflict="RAISE EXCEPTION USING ERRCODE='PZ409',MESSAGE='Batch conflicts with current state';";
 return "IF jsonb_typeof(entries) IS DISTINCT FROM 'array' THEN "+invalid+" END IF; n:=jsonb_array_length(entries); IF n<1 OR n>"+m.maxRows+" THEN "+invalid+" END IF; "+
   "FOR item IN SELECT value FROM jsonb_array_elements(entries) LOOP IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; "+
   "IF (SELECT count(*) FROM jsonb_object_keys(item))<>2 OR jsonb_typeof(item->"+k+") IS DISTINCT FROM 'string' OR jsonb_typeof(item->"+a+") IS DISTINCT FROM 'number' THEN "+invalid+" END IF; "+
   "IF length(btrim(item->>"+k+"))=0 OR length(item->>"+k+") NOT BETWEEN "+key.minLength+" AND "+key.maxLength+" THEN "+invalid+" END IF; "+
   "amount:=(item->>"+a+")::numeric; IF amount<>trunc(amount) OR amount<1 OR amount>"+m.amountMax+" THEN "+invalid+" END IF; END LOOP; "+
   "IF (SELECT count(DISTINCT value->>"+k+") FROM jsonb_array_elements(entries))<>n THEN "+invalid+" END IF; "+
   "FOR item IN SELECT value FROM jsonb_array_elements(entries) ORDER BY (value->>"+k+") COLLATE \"C\" LOOP amount:=(item->>"+a+")::numeric; "+
   "UPDATE public."+table+" SET "+col+"="+col+sign+"amount::integer WHERE "+keyCol+"=item->>"+k+" AND "+col+bound+"; IF NOT FOUND THEN "+conflict+" END IF; END LOOP; RETURN "+resultSql+";";
}
