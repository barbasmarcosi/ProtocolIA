/** Native candidate: lifecycle of a bounded parent/detail collection.
 * Not a public operation or generated schema until separately admitted. */
import {assertCreateDetails} from "./create-details.mjs";
import {assertIntegerCollectionGraph} from "./batch-increment.mjs";
import {bindRowCreate,bindRowDelete,bindRowAssignment} from "./row-effect.mjs";
import {planEffectOrder} from "./effect-composition.mjs";
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const snake=x=>{if(!id(x))throw Error("Unsafe collection lifecycle identifier");return x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=x=>'"'+snake(x)+'"';
const lit=x=>{if(!id(x))throw Error("Unsafe collection lifecycle field");return "'"+x+"'";};
const plain=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
const bounded=f=>plain(f)&&(f.type==="string"?
 Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&f.maxLength<=120&&f.minLength<=f.maxLength:
 f.type==="int32"&&Number.isInteger(f.min)&&Number.isInteger(f.max)&&f.min>=-2147483648&&f.max<=2147483647&&f.min<=f.max&&!f.reference);
const invalid="RAISE EXCEPTION USING ERRCODE='PZ400',MESSAGE='Invalid collection lifecycle input';";
const conflict="RAISE EXCEPTION USING ERRCODE='PZ409',MESSAGE='Collection lifecycle conflict';";
const validate=(obj,f)=>{
 const key=lit(f.name),v=obj+"->"+key,t=obj+"->>"+key;
 if(f.type==="string")return "IF jsonb_typeof("+v+") IS DISTINCT FROM 'string' THEN "+invalid+" END IF; IF length(btrim("+t+"))=0 OR length("+t+") NOT BETWEEN "+f.minLength+" AND "+f.maxLength+" THEN "+invalid+" END IF; ";
 return "IF jsonb_typeof("+v+") IS DISTINCT FROM 'number' THEN "+invalid+" END IF; number_value:=("+t+")::numeric; IF number_value<>trunc(number_value) OR number_value<"+f.min+" OR number_value>"+f.max+" THEN "+invalid+" END IF; ";
};
const scalar=(obj,f)=>f.type==="int32"?"("+obj+"->>"+lit(f.name)+")::numeric::integer":obj+"->>"+lit(f.name);
export function planOwnedCollectionMutation(ir,parentName){
 assertIntegerCollectionGraph(ir);
 const parent=ir.entities.find(e=>e.name===parentName);
 const creators=ir.operations.filter(o=>o.entity===parentName&&o.behavior.kind==="create"&&o.behavior.createDetails);
 if(!parent||creators.length!==1)throw Error("Missing parent collection creation");
 const creator=creators[0],d=creator.behavior.createDetails,child=ir.entities.find(e=>e.name===d.childEntity);
 const checked=assertCreateDetails(ir,parent,creator);
 if(!child||checked.maxRows!==20||child.maxCardinality!==undefined)throw Error("Unsupported collection lifecycle edge");
 const pkey=parent.fields.find(f=>f.name===parent.publicIdentity),ckey=child.fields.find(f=>f.name===child.publicIdentity);
 const parentFields=parent.fields.filter(f=>f.name!==pkey?.name),childFields=child.fields.filter(f=>f.name!==d.parentField);
 if(!bounded(pkey)||pkey.type!=="string"||pkey.unique!==true||pkey.reference||!bounded(ckey)||ckey.type!=="string"||ckey.unique!==true||ckey.reference||
    parentFields.length<1||parentFields.length>8||childFields.length<1||childFields.length>12||
    parent.fields.some(f=>!bounded(f)||f.reference)||child.fields.some(f=>!bounded(f))||
    parentFields.some(f=>f.unique||f.name===d.rowsField)||!id(d.rowsField)||
    ir.entities.some(e=>e.fields.some(f=>f.reference&&(f.reference.target===child.name||f.reference.target===parent.name&&!(e.name===child.name&&f.name===d.parentField))))||
    ir.operations.some(o=>o.entity===child.name&&!["create","get","listPage","queryPage"].includes(o.behavior.kind))||
    ir.entities.some(e=>new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length)||new Set(ir.entities.map(e=>snake(e.name))).size!==ir.entities.length)
  throw Error("Unproven exclusive bounded collection lifecycle");
 const relation=child.fields.find(f=>f.name===d.parentField);
 if(relation.minLength!==pkey.minLength||relation.maxLength!==pkey.maxLength||relation.unique!==false)throw Error("Mismatched parent relation");
 for(const f of childFields.filter(f=>f.reference)){
  const e=ir.entities.find(e=>e.name===f.reference.target),k=e?.fields.find(x=>x.name===e.publicIdentity);
  if(!bounded(k)||k.type!=="string"||k.unique!==true||f.type!=="string"||f.reference.onDelete!=="restrict"||f.minLength!==k.minLength||f.maxLength!==k.maxLength)
   throw Error("Unproven detail reference");
 }
 const parentRead=ir.operations.filter(o=>o.entity===parentName&&["get","listPage"].includes(o.behavior.kind)),childRead=ir.operations.filter(o=>o.entity===child.name&&["get","listPage"].includes(o.behavior.kind));
 for(const reads of [parentRead,childRead])if(reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||new Set(reads.map(o=>o.capability)).size!==1)
  throw Error("Unproven collection read authority");
 const authorities=[...new Set([creator.capability,checked.childWriteCapability,parentRead[0].capability,childRead[0].capability])].sort();
 const deleteChildren=bindRowDelete({resource:child.name,field:d.parentField,selector:"owned-reference",maxRows:checked.maxRows});
 const deleteParent=bindRowDelete({resource:parent.name,field:pkey.name,selector:"identity",maxRows:1});
 const createChildren=bindRowCreate({resource:child.name,fields:[d.parentField,...childFields.map(f=>f.name)],source:"input-rows",maxRows:checked.maxRows});
 const updateParent=bindRowAssignment({resource:parent.name,fields:parentFields.map(f=>f.name),source:"input-fields"});
 const deleteEffects=planEffectOrder([
  {id:"deleteParent",effect:deleteParent,after:["deleteChildren"]},
  {id:"deleteChildren",effect:deleteChildren,after:[]}
 ]);
 const replaceEffects=planEffectOrder([
  {id:"createChildren",effect:createChildren,after:["deleteChildren"]},
  {id:"deleteChildren",effect:deleteChildren,after:["updateParent"]},
  {id:"updateParent",effect:updateParent,after:[]}
 ]);
 const pt="public."+q(deleteParent.destination.resource),ct="public."+q(deleteChildren.destination.resource),pk=q(deleteParent.selection.field),rel=q(deleteChildren.selection.field);
 const remove=e=>"DELETE FROM public."+q(e.destination.resource)+" WHERE "+q(e.selection.field)+"=parent_key; ";
 const lower=step=>{
  const e=step.effect;
  if(e.kind==="delete")return remove(e);
  if(e.kind==="assign")return "UPDATE public."+q(e.destination.resource)+" SET "+e.fields.map(n=>q(n)+"="+scalar("payload",parentFields.find(f=>f.name===n))).join(",")+" WHERE "+pk+"=parent_key; ";
  if(e.kind==="create")return "FOR item IN SELECT value FROM jsonb_array_elements(entries) ORDER BY (value->>"+lit(ckey.name)+") COLLATE \"C\" LOOP INSERT INTO public."+q(e.destination.resource)+" ("+e.fields.map(q).join(",")+") VALUES (parent_key,"+childFields.map(f=>scalar("item",f)).join(",")+"); END LOOP; ";
  throw Error("Unsupported owned lifecycle effect");
 };
 const deleteBody=deleteEffects.steps.map(lower).join(""),replaceBody=replaceEffects.steps.map(lower).join("");
 const lock="PERFORM 1 FROM "+pt+" WHERE "+pk+"=parent_key FOR UPDATE; IF NOT FOUND THEN "+conflict+" END IF; ";
 const boundedExisting="IF (SELECT count(*) FROM (SELECT 1 FROM "+ct+" WHERE "+rel+"=parent_key LIMIT "+(deleteChildren.maxRows+1)+") existing)>"+deleteChildren.maxRows+" THEN "+conflict+" END IF; ";
 const keyCheck="IF parent_key IS NULL OR length(btrim(parent_key))=0 OR length(parent_key) NOT BETWEEN "+pkey.minLength+" AND "+pkey.maxLength+" THEN "+invalid+" END IF; ";
 const deleteName="pia_owned_delete_candidate",replaceName="pia_owned_replace_candidate";
 const deleteSql="CREATE FUNCTION public."+deleteName+"(payload jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; parent_key text; n integer; BEGIN "+
  "IF jsonb_typeof(payload) IS DISTINCT FROM 'array' THEN "+invalid+" END IF; n:=jsonb_array_length(payload); IF n<1 OR n>20 THEN "+invalid+" END IF; "+
  "FOR item IN SELECT value FROM jsonb_array_elements(payload) LOOP IF jsonb_typeof(item) IS DISTINCT FROM 'string' THEN "+invalid+" END IF; parent_key:=item#>>'{}'; "+keyCheck+" END LOOP; "+
  "IF (SELECT count(DISTINCT value) FROM jsonb_array_elements_text(payload))<>n THEN "+invalid+" END IF; "+
  "FOR parent_key IN SELECT value FROM jsonb_array_elements_text(payload) ORDER BY value COLLATE \"C\" LOOP "+lock+boundedExisting+" END LOOP; "+
  "FOR parent_key IN SELECT value FROM jsonb_array_elements_text(payload) ORDER BY value COLLATE \"C\" LOOP "+deleteBody+"IF NOT FOUND THEN "+conflict+" END IF; END LOOP; RETURN n; END; $pia$;";
 const rows="payload->"+lit(d.rowsField);
 const replaceSql="CREATE FUNCTION public."+replaceName+"(parent_key text,payload jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; entries jsonb; n integer; number_value numeric; BEGIN "+
  keyCheck+"IF jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; IF (SELECT count(*) FROM jsonb_object_keys(payload))<>"+(parentFields.length+1)+" THEN "+invalid+" END IF; "+
  parentFields.map(f=>validate("payload",f)).join("")+"entries:="+rows+"; IF jsonb_typeof(entries) IS DISTINCT FROM 'array' THEN "+invalid+" END IF; n:=jsonb_array_length(entries); IF n<1 OR n>"+createChildren.maxRows+" THEN "+invalid+" END IF; "+
  "FOR item IN SELECT value FROM jsonb_array_elements(entries) LOOP IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; IF (SELECT count(*) FROM jsonb_object_keys(item))<>"+childFields.length+" THEN "+invalid+" END IF; "+childFields.map(f=>validate("item",f)).join("")+" END LOOP; "+
  lock+boundedExisting+replaceBody+"RETURN n; END; $pia$;";
 return {deleteName,replaceName,deleteSql,replaceSql,deleteEffects,replaceEffects,authorities,maxRows:20,semantics:"locked-unversioned-whole-collection"};
}

/** Bind only declared lifecycle commands; native functions remain test-only. */
export function ownedCollectionPlans(ir,api){
 const ops=ir.operations.filter(o=>["ownedCollectionDelete","ownedCollectionReplace"].includes(o.behavior?.kind));
 const result=new Map(),seen=new Set();
 if(!ops.length)return result;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z][A-Za-z0-9_]*)$/.exec(x.$ref);return m?api.components?.schemas?.[m[1]]:undefined;};
 const object=(s,keys)=>s?.type==="object"&&s.properties&&Object.keys(s.properties).sort().join(",")===keys.slice().sort().join(",")&&Array.isArray(s.required)&&s.required.slice().sort().join(",")===keys.slice().sort().join(",")&&!s.allOf&&!s.oneOf&&!s.anyOf;
 const scalar=(s,f)=>s&&!s.oneOf&&!s.anyOf&&!s.allOf&&!s.pattern&&!s.enum&&(f.type==="string"?s.type==="string"&&s.minLength===f.minLength&&s.maxLength===f.maxLength:s.type==="integer"&&s.minimum===f.min&&s.maximum===f.max);
 for(const [i,o] of ops.entries()){
  const deleting=o.behavior.kind==="ownedCollectionDelete",key=o.entity+":"+o.behavior.kind;
  const parent=ir.entities.find(e=>e.name===o.entity),creator=ir.operations.find(x=>x.entity===o.entity&&x.behavior.kind==="create"&&x.behavior.createDetails);
  if(!parent||!creator||!id(o.name)||!id(o.entity)||seen.has(key)||result.has(o.name)||o.capability!==creator.capability||
     Object.keys(o.behavior).sort().join(",")!==(deleting?"input,kind":"kind")||(deleting&&!id(o.behavior.input))||
     o.method!==(deleting?"POST":"PUT")||o.statuses?.join(",")!==(deleting?"204,400,401,403,404,409":"200,400,401,403,404,409")||
     !/^\/api\/[A-Za-z0-9_/{}/-]+$/.test(o.path)||o.path.startsWith("/api/_protocolia")||o.path.startsWith("/api/auth"))
   throw Error("Invalid owned collection operation");
  const tokens=[...o.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
  if(deleting?tokens.length!==0:tokens.length!==1||tokens[0]!==parent.publicIdentity)throw Error("Invalid lifecycle identity route");
  const p=planOwnedCollectionMutation(ir,parent.name),d=creator.behavior.createDetails,child=ir.entities.find(e=>e.name===d.childEntity);
  if(api){
   const ep=api.paths?.[o.path]?.[deleting?"post":"put"],body=ep?.requestBody,dto=resolve(body?.content?.["application/json"]?.schema);
   if(!body?.required||Object.keys(ep.responses??{}).sort().join(",")!==o.statuses.join(","))throw Error("Lifecycle OpenAPI mismatch");
   if(deleting){
    const rows=resolve(dto?.properties?.[o.behavior.input]),item=resolve(rows?.items);
    if(ep.parameters?.length||!object(dto,[o.behavior.input])||rows?.type!=="array"||rows.minItems!==1||rows.maxItems!==20||item?.type!=="string"||item.pattern||item.enum||ep.responses["204"].content)throw Error("Lifecycle OpenAPI mismatch");
   }else{
    const header=parent.fields.filter(f=>f.name!==parent.publicIdentity),details=child.fields.filter(f=>f.name!==d.parentField);
    const rows=resolve(dto?.properties?.[d.rowsField]),item=resolve(rows?.items),out=resolve(ep.responses["200"]?.content?.["application/json"]?.schema);
    if(ep.parameters?.length!==1||ep.parameters[0].name!==parent.publicIdentity||ep.parameters[0].in!=="path"||ep.parameters[0].required!==true||
       !object(dto,[...header.map(f=>f.name),d.rowsField])||header.some(f=>!scalar(resolve(dto.properties[f.name]),f))||
       rows?.type!=="array"||rows.minItems!==1||rows.maxItems!==20||!object(item,details.map(f=>f.name))||details.some(f=>!scalar(resolve(item.properties[f.name]),f))||
       !object(out,parent.fields.map(f=>f.name))||parent.fields.some(f=>!scalar(resolve(out.properties[f.name]),f)))throw Error("Lifecycle OpenAPI mismatch");
   }
  }
  seen.add(key);
  const functionName="pia_owned_"+(deleting?"delete_":"replace_")+i;
  let sql=(deleting?p.deleteSql:p.replaceSql).replace(deleting?p.deleteName:p.replaceName,functionName)
    .replace("IF NOT FOUND THEN "+conflict,"IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ404',MESSAGE='Collection parent missing';");
  if(!deleting){
   const pairs=parent.fields.flatMap(f=>[lit(f.name),q(f.name)]).join(",");
   sql=sql.replace("RETURNS integer","RETURNS jsonb").replace("RETURN n; END;","RETURN (SELECT jsonb_build_object("+pairs+") FROM public."+q(parent.name)+" WHERE "+q(parent.publicIdentity)+"=parent_key); END;");
  }
  result.set(o.name,{functionName,sql,authorities:p.authorities,...(deleting?{input:o.behavior.input,maxRows:p.maxRows}:{})});
 }
 return result;
}
