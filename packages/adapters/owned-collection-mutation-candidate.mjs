/** Native candidate: lifecycle of a bounded parent/detail collection.
 * Not a public operation or generated schema until separately admitted. */
import {assertCreateDetails} from "./create-details.mjs";
import {assertIntegerCollectionGraph} from "./batch-increment.mjs";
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
 if(f.type==="string")return "IF jsonb_typeof("+v+") IS DISTINCT FROM 'string' THEN "+invalid+" END IF; IF length("+t+") NOT BETWEEN "+f.minLength+" AND "+f.maxLength+" THEN "+invalid+" END IF; ";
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
    ir.operations.some(o=>o.entity===child.name&&!["create","get","listPage"].includes(o.behavior.kind))||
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
 const pt="public."+q(parent.name),ct="public."+q(child.name),pk=q(pkey.name),rel=q(d.parentField);
 const lock="PERFORM 1 FROM "+pt+" WHERE "+pk+"=parent_key FOR UPDATE; IF NOT FOUND THEN "+conflict+" END IF; ";
 const boundedExisting="IF (SELECT count(*) FROM (SELECT 1 FROM "+ct+" WHERE "+rel+"=parent_key LIMIT 21) existing)>20 THEN "+conflict+" END IF; ";
 const keyCheck="IF parent_key IS NULL OR length(btrim(parent_key))=0 OR length(parent_key) NOT BETWEEN "+pkey.minLength+" AND "+pkey.maxLength+" THEN "+invalid+" END IF; ";
 const deleteName="pia_owned_delete_candidate",replaceName="pia_owned_replace_candidate";
 const deleteSql="CREATE FUNCTION public."+deleteName+"(payload jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; parent_key text; n integer; BEGIN "+
  "IF jsonb_typeof(payload) IS DISTINCT FROM 'array' THEN "+invalid+" END IF; n:=jsonb_array_length(payload); IF n<1 OR n>20 THEN "+invalid+" END IF; "+
  "FOR item IN SELECT value FROM jsonb_array_elements(payload) LOOP IF jsonb_typeof(item) IS DISTINCT FROM 'string' THEN "+invalid+" END IF; parent_key:=item#>>'{}'; "+keyCheck+" END LOOP; "+
  "IF (SELECT count(DISTINCT value) FROM jsonb_array_elements_text(payload))<>n THEN "+invalid+" END IF; "+
  "FOR parent_key IN SELECT value FROM jsonb_array_elements_text(payload) ORDER BY value COLLATE \"C\" LOOP "+lock+boundedExisting+" END LOOP; "+
  "FOR parent_key IN SELECT value FROM jsonb_array_elements_text(payload) ORDER BY value COLLATE \"C\" LOOP DELETE FROM "+ct+" WHERE "+rel+"=parent_key; DELETE FROM "+pt+" WHERE "+pk+"=parent_key; IF NOT FOUND THEN "+conflict+" END IF; END LOOP; RETURN n; END; $pia$;";
 const rows="payload->"+lit(d.rowsField);
 const replaceSql="CREATE FUNCTION public."+replaceName+"(parent_key text,payload jsonb) RETURNS integer LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE item jsonb; entries jsonb; n integer; number_value numeric; BEGIN "+
  keyCheck+"IF jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; IF (SELECT count(*) FROM jsonb_object_keys(payload))<>"+(parentFields.length+1)+" THEN "+invalid+" END IF; "+
  parentFields.map(f=>validate("payload",f)).join("")+"entries:="+rows+"; IF jsonb_typeof(entries) IS DISTINCT FROM 'array' THEN "+invalid+" END IF; n:=jsonb_array_length(entries); IF n<1 OR n>20 THEN "+invalid+" END IF; "+
  "FOR item IN SELECT value FROM jsonb_array_elements(entries) LOOP IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN "+invalid+" END IF; IF (SELECT count(*) FROM jsonb_object_keys(item))<>"+childFields.length+" THEN "+invalid+" END IF; "+childFields.map(f=>validate("item",f)).join("")+" END LOOP; "+
  lock+boundedExisting+"UPDATE "+pt+" SET "+parentFields.map(f=>q(f.name)+"="+scalar("payload",f)).join(",")+" WHERE "+pk+"=parent_key; "+
  "DELETE FROM "+ct+" WHERE "+rel+"=parent_key; FOR item IN SELECT value FROM jsonb_array_elements(entries) ORDER BY (value->>"+lit(ckey.name)+") COLLATE \"C\" LOOP INSERT INTO "+ct+" ("+[rel,...childFields.map(f=>q(f.name))].join(",")+") VALUES (parent_key,"+childFields.map(f=>scalar("item",f)).join(",")+"); END LOOP; RETURN n; END; $pia$;";
 return {deleteName,replaceName,deleteSql,replaceSql,authorities,maxRows:20,semantics:"locked-unversioned-whole-collection"};
}
