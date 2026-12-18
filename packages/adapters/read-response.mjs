// Served HTTP verb (same as transport-wire.mjs wireMethod); inlined because this module is sealed into the Passport runtime without imports.
const wireMethod=op=>op.wire?.method??op.method;
import {isGenericEdit} from "./guarded-write.mjs";
import {protectedCollectionPlans} from "./protected-collection.mjs";
import {selectedReadPlans} from "./selected-read.mjs";
import {accountRelationshipPlans} from "./account-relationships.mjs";
import {selfOnlyAccount} from "./account-profile.mjs";
import {compileOwnerScopes,resourceTagPlans,resourceMembershipPlans,resourceChildrenPlans,resourceTagListPlans,resourceFeedPlans} from "./owner-scope.mjs";
// Closed, explicitly declared read response shape; never derives authority from wire names.
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const fail=reason=>{throw Error("Unsupported read response mapping: "+reason);};
const own=(o,k)=>Object.hasOwn(o??{},k);
function resolve(api,s){
 if(!s?.$ref)return s;
 const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref);
 if(!m||Object.keys(s).length!==1||!own(api.components?.schemas,m[1]))fail("schema reference");
 const v=api.components.schemas[m[1]];
 if(v?.$ref)fail("nested schema reference");
 return v;
}
// Closed object: exactly `keys`, all required except `optional` ones (S27:
// optional properties of external models, omitted by the server when null).
function shape(api,s,keys,optional=[]){
 const v=resolve(api,s);
 const allowed=new Set(["type","required","properties","description","title","additionalProperties"]);
 const required=keys.filter(k=>!optional.includes(k));
 if(v?.type!=="object"||Object.keys(v).some(k=>!allowed.has(k))||(v.additionalProperties!==undefined&&v.additionalProperties!==false)||
    optional.some(k=>!keys.includes(k))||(required.length?!Array.isArray(v.required):v.required!==undefined&&!Array.isArray(v.required))||
    JSON.stringify([...(v.required??[])].sort())!==JSON.stringify([...required].sort())||
    JSON.stringify(Object.keys(v.properties??{}).sort())!==JSON.stringify([...keys].sort()))fail("object shape");
 return v.properties;
}
// Bounds a published leaf may advertise: exactly those of its field (S27).
function boundsOf(f){
 if(f?.type==="int32")return [["minimum",f.min],["maximum",f.max]];
 if(f?.type==="string")return [["minLength",f.minLength],["maxLength",f.maxLength]];
 return [];
}
function withoutBounds(api,s,f){
 const v=resolve(api,s);
 if(!v||typeof v!=="object")return s;
 const bounds=boundsOf(f),present=bounds.filter(([k])=>own(v,k));
 if(!present.length)return v;
 if(present.some(([k,x])=>v[k]!==x))fail("leaf bounds");
 const copy={...v};for(const [k] of present)delete copy[k];
 return copy;
}
function scalar(api,s,type){
 const v=resolve(api,s);
 const allowed=new Set(["type","format","description","title","examples","example"]);
 if(v?.type!==type||Object.keys(v).some(k=>!allowed.has(k))||
    (v.format!==undefined&&(type!=="integer"||v.format!=="int32")))fail("scalar shape");
}
// An exact decimal travels as a string (TypeSpec may tag it format "decimal").
function decimalScalar(api,s){
 const v=resolve(api,s);
 if(v?.type!=="string"||Object.keys(v).some(k=>!["type","format","description","title","examples","example"].includes(k))||(v.format!==undefined&&v.format!=="decimal"))fail("decimal wire shape");
}
// Wire form of one projected leaf, by field type and optionality.
function leafWire(api,s,f,omitted=false){
 if(!f)fail("projected leaf");
 s=withoutBounds(api,s,f);
 // An omitted-when-null leaf is the plain type; a published null is T|null.
 const optional=(!f.required||f.nullable)&&!omitted;
 if(omitted&&f.required&&!f.nullable)fail("omitted required leaf");
 if(f.type==="utcDateTime"){
  const v=resolve(api,s),meta=["description","title","examples","example"];
  const ok=x=>x?.type==="string"&&x.format==="date-time"&&Object.keys(x).every(k=>["type","format",...meta].includes(k));
  if(ok(v)&&!optional)return;
  if(optional&&Array.isArray(v?.anyOf)&&v.anyOf.length===2&&v.anyOf.some(x=>resolve(api,x)?.type==="null")&&v.anyOf.some(x=>ok(resolve(api,x))))return;
  fail("timestamp wire shape");
 }
 if(f.type==="decimal"){if(optional)nullableScalar(api,s,"string");else decimalScalar(api,s);return;}
 if(f.type==="boolean"){if(optional)nullableScalar(api,s,"boolean");else scalar(api,s,"boolean");return;}
 if(optional)nullableScalar(api,s,f.type==="int32"?"integer":"string");else scalar(api,s,f.type==="int32"?"integer":"string");
}
// Leaf field of an aggregate or collection path ("field" or "ref.field").
function pathField(ir,child,path){
 const [a,b]=String(path).split(".");
 if(b===undefined)return child?.fields.find(f=>f.name===a);
 return ir.entities.find(e=>e.name===child?.fields.find(f=>f.name===a)?.reference?.target)?.fields.find(f=>f.name===b);
}
// An optional nested leaf is exactly a T/null union (type array or anyOf).
function nullableScalar(api,s,type){
 const v=resolve(api,s),meta=["description","title","examples","example"];
 const keysAllowed=(x,keys)=>x&&Object.keys(x).every(k=>keys.includes(k)||meta.includes(k));
 if(Array.isArray(v?.type)&&v.type.length===2&&v.type.includes(type)&&v.type.includes("null")&&keysAllowed(v,["type","format"])&&(v.format===undefined||v.format==="int32"&&type==="integer"))return;
 if(Array.isArray(v?.anyOf)&&v.anyOf.length===2&&keysAllowed(v,["anyOf"])&&v.anyOf.some(x=>x.type==="null"&&keysAllowed(x,["type"]))&&
    v.anyOf.some(x=>x.type===type&&keysAllowed(x,["type","format"])&&(x.format===undefined||x.format==="int32"&&type==="integer")))return;
 fail("nullable nested scalar");
}
// A selection criterion advertises exactly the bounds the server enforces,
// which are those of the compared root field.
function assertSelectionParameter(api,s,field){
 const v=resolve(api,s),integer=field?.type==="int32";
 // A criterion may also be advertised without bounds (S27: external
 // protocols); the server still enforces the field's own bounds (400).
 const keys=integer?["minimum","maximum"]:["minLength","maxLength"];
 if(v&&keys.every(k=>!own(v,k))&&field&&["string","int32"].includes(field.type)&&!field.nullable&&v.type===(integer?"integer":"string")&&
    Object.keys(v).every(k=>["type","format","description","title","examples","example"].includes(k))&&(integer?v.format==="int32":v.format===undefined))return;
 const allowed=new Set(["type","format","description","title","examples","example",...(integer?["minimum","maximum"]:["minLength","maxLength"])]);
 if(!field||!["string","int32"].includes(field.type)||field.nullable||v?.type!==(integer?"integer":"string")||Object.keys(v).some(k=>!allowed.has(k))||
    (integer?v.format!=="int32"||v.minimum!==field.min||v.maximum!==field.max:v.format!==undefined||v.minLength!==field.minLength||v.maxLength!==field.maxLength))
  fail("selection parameter bounds");
}
// Required nullable text must be exactly a string/null union, not an optional
// property, arbitrary union, or unconstrained schema. TypeSpec OpenAPI 3.1
// may emit a type array or an explicit two-branch anyOf.
export function assertProjectedScalar(api,s,field){
 if(field?.type==="utcDateTime"){
  const v=resolve(api,s);
  if(!field.required||field.nullable||field.unique||field.reference||v?.type!=="string"||v.format!=="date-time"||
     Object.keys(v).some(k=>!["type","format","description","title","example","examples"].includes(k)))fail("portable timestamp wire shape");
  return;
 }
 if(!field?.nullable){scalar(api,s,field?.type==="int32"?"integer":"string");return;}
 if(field.type!=="string"||!field.required||field.reference||field.unique)fail("nullable scalar profile");
 const v=resolve(api,s),meta=["description","title","examples","example"];
 const keysAllowed=(x,keys)=>x&&Object.keys(x).every(k=>keys.includes(k)||meta.includes(k));
 if(Array.isArray(v?.type)&&v.type.length===2&&v.type.includes("string")&&v.type.includes("null")&&keysAllowed(v,["type"]))return;
 if(Array.isArray(v?.anyOf)&&v.anyOf.length===2&&keysAllowed(v,["anyOf"])&&
    v.anyOf.every(x=>keysAllowed(x,["type"]))&&v.anyOf.some(x=>x.type==="string")&&v.anyOf.some(x=>x.type==="null"))return;
 if(v?.type==="string"&&v.nullable===true&&keysAllowed(v,["type","nullable"])&&String(api?.openapi??"").startsWith("3.0."))return;
 fail("required nullable string wire shape");
}
// Validate graph authority before any adapter may relax isolation. A target
// field must be independently published by both of its ordinary GETs.
export const ordinaryField=f=>(["string","int32"].includes(f.type)||f.type==="utcDateTime"&&!f.nullable&&!f.unique&&!f.reference)&&f.required&&(!f.nullable||f.type==="string"&&!f.unique&&!f.reference)&&(!f.ownerManaged||f.ownerScope==="writes")&&!f.readCapability&&
 (f.serverTimestamp===undefined||[true,"update"].includes(f.serverTimestamp)&&f.type==="utcDateTime"&&!f.nullable&&!f.unique&&!f.reference)&&
 Object.keys(f).every(k=>["name","type","required","nullable","unique","min","max","minLength","maxLength","pattern","uiLabel","uiHelp","uiPlaceholder","uiSection","reference","serverTimestamp",...(f.ownerScope==="writes"?["ownerManaged","ownerScope"]:[])].includes(k));
const ordinaryEntity=e=>e&&Object.keys(e).every(k=>["name","publicIdentity","fields","maxCardinality","resourceAlias","resourceTags","resourceMembership","resourceChildren"].includes(k))&&e.fields.every(ordinaryField);
const reads=(ir,e)=>ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior?.kind));
const pair=ops=>ops.length===2&&new Set(ops.map(o=>o.behavior.kind)).size===2&&ops.every(o=>o.capability==="public"&&o.method==="GET"&&o.responseMapping);
const ident=v=>{if(!safe(v))fail("SQL identifier");return '"'+v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const literal=v=>{if(!safe(v))fail("JSON key");return "'"+v+"'";};
const objectSql=(fields,alias,entity)=>"jsonb_build_object("+fields.flatMap(k=>{
 const column=alias+"."+ident(k);
 return [literal(k),entity?.fields.find(f=>f.name===k)?.type==="utcDateTime"?
  "to_char("+column+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')":column];
}).join(",")+")";
// SQL default is evaluated by PostgreSQL, once per statement clock instant.
export function serverTimestampDefault(f){return [true,"update"].includes(f.serverTimestamp)?" DEFAULT date_trunc('milliseconds',statement_timestamp())":"";}
// Only explicit paired public publication opts into the portable time profile.
export function portableTimestampFields(ir,e){
 return e.fields.filter(f=>f.type==="utcDateTime"&&reads(ir,e).some(o=>o.capability==="public"&&o.responseMapping?.fields?.includes(f.name)));
}
// This is the only additional mutation admitted into the public read profile.
export function clockPatchAllowed(ir,o){
 const e=ir.entities.find(x=>x.name===o.entity),b=o.behavior;
 if(!e||b?.kind!=="patchFields")return false;
 const clock=e.fields.filter(f=>f.serverTimestamp!==undefined),f=e.fields.find(f=>f.name===b.field),create=ir.operations.find(x=>x.entity===e.name&&x.behavior?.kind==="create");
 const getPair=reads(ir,e);
 return clock.length===2&&clock.filter(f=>f.serverTimestamp===true).length===1&&clock.filter(f=>f.serverTimestamp==="update").length===1&&
  ir.operations.filter(x=>x.entity===e.name&&x.behavior?.kind==="patchFields").length===1&&ordinaryEntity(e)&&
  Object.keys(b).sort().join(",")==="field,input,kind"&&!!f&&f.type==="string"&&f.required&&(!f.nullable||(f.minLength===undefined&&f.maxLength===undefined))&&!f.unique&&!f.reference&&!f.pattern&&!f.ownerManaged&&!f.readCapability&&f.name!==e.publicIdentity&&b.input===f.name&&
  pair(getPair)&&getPair.every(x=>x.responseMapping.fields.includes(f.name))&&
  o.path===getPair.find(x=>x.behavior.kind==="get")?.path&&o.method==="PATCH"&&o.capability!=="public"&&o.capability===create?.capability&&
  [200,400,401,403,404].every(n=>o.statuses?.includes(n));
}
// S26: account sign-in/current account and owner-only edits of rows whose
// owner is public ("writes") do not change what a public read exposes.
// S25 relate/unrelate change only the subject's own junction rows and answer
// with an existing GET.
const checkedLocalAccountOperation=(ir,o)=>{
 const e=ir.entities.find(x=>x.name===o.entity);
 if(o.behavior?.kind==="updateAccount")return !!e?.account&&e.account.identityMode==="generated"&&selfOnlyAccount(ir,e);
 return ["accountProfile","accountRelate","accountUnrelate"].includes(o.behavior?.kind)&&accountRelationshipPlans(ir).plans.has(o.name);
};
const accountOrOwnerEdit=(ir,o)=>o.behavior?.kind==="resourceFeed"&&resourceFeedPlans(ir).has(o.name)||o.behavior?.kind==="resourceTagList"&&resourceTagListPlans(ir).has(o.name)||["resourceChildCreate","resourceChildList","resourceChildDelete"].includes(o.behavior?.kind)&&resourceChildrenPlans(ir).plans.has(o.entity)||["resourceRelate","resourceUnrelate"].includes(o.behavior?.kind)&&resourceMembershipPlans(ir).plans.has(o.entity)||checkedLocalAccountOperation(ir,o)||["login","currentAccount"].includes(o.behavior?.kind)&&Object.keys(o.behavior).every(k=>k==="kind")||
 ["relate","unrelate"].includes(o.behavior?.kind)&&Object.keys(o.behavior).every(k=>k==="kind"||k==="field")||
 o.behavior?.kind==="patchFields"&&ir.entities.find(e=>e.name===o.entity)?.fields.some(f=>f.ownerManaged&&f.ownerScope==="writes");
export const ordinaryReadOperation=(ir,o)=>clockPatchAllowed(ir,o)||accountOrOwnerEdit(ir,o)||["get","listPage","create","delete","health"].includes(o.behavior?.kind)&&Object.keys(o.behavior).every(k=>k==="kind");

// Row lock and BEFORE UPDATE make the data and its clock one transaction.
// A no-op preserves the timestamp. The clock is nondecreasing even if the
// wall clock moves backwards or a competing request waited on the row.
export function clockUpdateSql(ir){
 const result=[];
 for(const [i,e] of [...ir.entities].sort((a,b)=>a.name.localeCompare(b.name)).entries()){
  const field=e.fields.find(f=>f.serverTimestamp==="update");
  if(!field)continue;
  const owned=e.resourceAlias?compileOwnerScopes(ir).get(e.name)?.resourceAlias:undefined;
  const patch=ir.operations.find(o=>o.entity===e.name&&(owned?o.behavior.kind==="patchFields"&&o.respondWith:clockPatchAllowed(ir,o)));
  if(!patch)fail("unbound update clock");
  const create=e.fields.find(f=>f.serverTimestamp===true);
  const name="pia_clock_update_"+i,col=ident(field.name),immutable=ident(create.name);
  const names=(owned?patch.editFields??[patch.behavior.field]:[patch.behavior.field]).filter(n=>!(owned?.tagEdits&&n===e.resourceTags.name));
  const changes=[...names.map(n=>{const c=ident(n);return "NEW."+c+" IS DISTINCT FROM OLD."+c;}),...(owned?.tagEdits?["NEW.pia_tag_revision IS DISTINCT FROM OLD.pia_tag_revision"]:[])].join(" OR ");
  result.push("CREATE FUNCTION public."+name+"() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ BEGIN "+
   "NEW."+immutable+" := OLD."+immutable+"; "+
   "IF "+changes+" THEN NEW."+col+" := GREATEST(OLD."+col+",date_trunc('milliseconds',clock_timestamp())); "+
   "ELSE NEW."+col+" := OLD."+col+"; END IF; RETURN NEW; END; $pia$;");
  result.push("CREATE TRIGGER "+name+" BEFORE UPDATE ON "+ident(e.name)+" FOR EACH ROW EXECUTE FUNCTION public."+name+"();");
 }
 return result;
}
function validateTimestampProfile(ir,e){
 const temporal=portableTimestampFields(ir,e),generated=e.fields.filter(f=>f.serverTimestamp!==undefined);
 if(generated.length&&e.resourceAlias){
  if(!compileOwnerScopes(ir).get(e.name)?.resourceAlias)fail("resource clock ownership");
 }else if(generated.length){
  const create=ir.operations.filter(o=>o.entity===e.name&&o.behavior?.kind==="create");
  const permitted=["name","type","required","nullable","unique","serverTimestamp","uiLabel","uiHelp","uiSection","uiPlaceholder"];
  if(generated.length>2||generated.some(f=>![true,"update"].includes(f.serverTimestamp)||!ordinaryField(f)||f.name===e.publicIdentity||!temporal.includes(f)||Object.keys(f).some(k=>!permitted.includes(k)))||
     Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
     !pair(reads(ir,e))||create.length!==1||create[0].method!=="POST"||create[0].capability==="public"||
     ir.operations.some(o=>!ordinaryReadOperation(ir,o))||(generated.some(f=>f.serverTimestamp==="update")&&!ir.operations.some(o=>o.entity===e.name&&clockPatchAllowed(ir,o))))fail("server timestamp lifecycle");
 }
 if(!temporal.length)return;
 if(!ordinaryEntity(e)||!pair(reads(ir,e))||temporal.some(f=>!ordinaryField(f)||!reads(ir,e).every(o=>o.responseMapping.fields.includes(f.name))))fail("portable timestamp publication");
}

// Public equality filters bind only already published projection fields.
// Each predicate is optional and every request value is a bound parameter.
const scalarJunction=c=>c?.mode==="scalar"||c?.mode==="scalarAll";
function filterPlan(m,root,target,relation={},collection,forward,resource){
 if(m.filters===undefined)return [];
 if(!Array.isArray(m.filters)||m.filters.length<1||m.filters.length>8||
    new Set(m.filters.map(f=>f?.parameter)).size!==m.filters.length)fail("filter cardinality");
 const result=[];
 for(const f of m.filters){
  if(!f||Object.keys(f).sort().join(",")!=="maxLength,minLength,operator,parameter,path"||
     !safe(f.parameter)||["limit","offset"].includes(f.parameter)||f.operator!=="eq"||typeof f.path!=="string"||
     !Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength)||f.minLength<1||f.maxLength>256||f.minLength>f.maxLength)fail("filter binding");
  const keys=f.path.split(".");
  // Virtual tag/membership paths are bound only to the declared plans, never
  // to an arbitrary table or a private account field supplied by the caller.
  if(resource?.tags&&keys.length===1&&keys[0]===resource.tags.name){
   if(f.maxLength>resource.tags.maxLength)fail("resource tag filter bounds");
   result.push({...f,tagLink:resource.tags.link});continue;
  }
  if(resource?.membership&&keys.length===2&&keys[0]===resource.membership.relation){
   const lookup=resource.accountLookup,field=target?.fields.find(x=>x.name===lookup);
   if(keys[1]!==lookup||!field||!relation.fields.includes(lookup)||!field.required||field.nullable||!field.unique||field.type!=="string"||f.maxLength>(field.maxLength??255))fail("resource membership filter lookup");
   result.push({...f,memberLink:resource.membership.table,accountTable:target.name,accountKey:target.publicIdentity,accountLookup:lookup});continue;
  }
  const local=keys.length===1&&m.fields.includes(keys[0]);
  const scalarMembership=scalarJunction(relation);
  const nested=scalarMembership?keys.length===1&&relation.name===keys[0]:keys.length===2&&relation.name===keys[0]&&relation.fields.includes(keys[1]);
  const forwardMatch=!!forward&&keys.length===2&&forward.relation.name===keys[0]&&forward.relation.fields.includes(keys[1]);
  const field=(local?root:nested?target:forwardMatch?forward.target:undefined)?.fields.find(x=>x.name===(!local&&nested&&scalarMembership?relation.fields[0]:keys.at(-1)));
  if(!field||field.type!=="string"||field.reference||field.readCapability||!field.required||field.nullable)fail("unpublished filter field");
  result.push({...f,field:field.name,nested:nested||forwardMatch,collection:nested&&!!collection});
 }
 return result;
}
function pagePlan(m,projection,from,key,filters,child,reference,through,fixedPredicate){
 const predicates=param=>filters.map((f,i)=>{
  const bind="CAST("+param(i)+" AS text)",eq=(alias)=>alias+"."+ident(f.field)+" = "+bind;
  const match=f.tagLink?"EXISTS (SELECT 1 FROM "+ident(f.tagLink)+" j WHERE j.resource_id = s."+key+" AND j.tag = "+bind+")":f.memberLink?"EXISTS (SELECT 1 FROM "+ident(f.memberLink)+" j JOIN "+ident(f.accountTable)+" a ON j.source_id = a."+ident(f.accountKey)+" WHERE j.target_id = s."+key+" AND a."+ident(f.accountLookup)+" = "+bind+")":f.nested?(f.collection?(through?
   "EXISTS (SELECT 1 FROM "+ident(through.link)+" j JOIN "+ident(child.name)+" f ON j."+ident(through.targetReference)+" = f."+ident(child.publicIdentity)+" WHERE j."+ident(through.sourceReference)+" = s."+key+" AND "+eq("f")+")":
   "EXISTS (SELECT 1 FROM "+ident(child.name)+" f WHERE f."+ident(reference)+" = s."+key+" AND "+eq("f")+")"):eq("t")):eq("s");
  return "("+bind+" IS NULL OR "+match+")";
 });
 // Apply identical ordering to the page slice and its JSON aggregation.
 const sort=m.sort,dir=sort?.direction==="desc"?" DESC":" ASC";
 const extra=sort?",s."+ident(sort.field)+" AS sort_value":"";
 const order=sort?"s."+ident(sort.field)+dir+", ":"";
 const aggregate=sort?"sort_value"+dir+", ":"";
 const sql=(limit,offset,param)=>{
  const conditions=[...predicates(param),...(fixedPredicate?[fixedPredicate]:[])],where=conditions.length?" WHERE "+conditions.join(" AND "):"";
  // A single statement gives a shared snapshot; only the selected page builds
  // nested JSON. Count uses the same predicates, never the page cardinality.
  return "WITH page AS (SELECT s."+key+" AS identity"+extra+","+projection+" AS item"+from+where+" ORDER BY "+order+"s."+key+" LIMIT "+limit+" OFFSET "+offset+") SELECT jsonb_build_object("+literal(m.envelope)+",COALESCE((SELECT jsonb_agg(item ORDER BY "+aggregate+"identity) FROM page),'[]'::jsonb),"+literal(m.count)+",(SELECT count(*)::integer"+from+where+"))::text AS result";
 };
 return {nest:sql("$1","$2",i=>"$"+(i+3)),spring:sql(":limit",":offset",i=>":filter"+i),filters:filters.map(({parameter,minLength,maxLength})=>({parameter,minLength,maxLength}))};
}
export function relatedReadPlans(ir){
 if(ir.entities.some(e=>e.resourceAlias!==undefined||e.resourceTags!==undefined))compileOwnerScopes(ir);
 const tagPlans=resourceTagPlans(ir),memberships=resourceMembershipPlans(ir).plans,children=resourceChildrenPlans(ir).plans;
 const plans=new Map(),edges=[],boundedChildren=new Set(),forwardPlans=new Map(),countProjections=new Map(),principalIssuers=new Set(),principalExpressions=new Map(),operationIssuers=new Map();
 const accountPlans=accountRelationshipPlans(ir).plans,feeds=resourceFeedPlans(ir);
 for(const [name,t] of resourceTagListPlans(ir)){
  const sql="SELECT jsonb_build_object("+literal(t.field)+",COALESCE(jsonb_agg(v.tag ORDER BY v.tag COLLATE \"C\"),'[]'::jsonb))::text AS result FROM (SELECT DISTINCT tag FROM "+ident(t.link)+") v";
  plans.set(name,{nest:sql,spring:sql,tagCatalog:t});
 }
 // Child reads use the same declared account projection as the parent but
 // select the child's author. One list statement distinguishes empty/missing.
 for(const op of ir.operations.filter(o=>["resourceChildCreate","resourceChildList","resourceChildDelete"].includes(o.behavior.kind))){
  const e=ir.entities.find(x=>x.name===op.entity),c=children.get(e.name),r=c.related,account=ir.entities.find(x=>x.name===e.fields.find(f=>f.name===r.reference).reference.target);
  const profiles=ir.operations.filter(x=>x.entity===account.name&&x.behavior.kind==="accountProfile"&&x.accountProjection?.membership===r.principalField);
  const profile=profiles.length===1?accountPlans.get(profiles[0].name):undefined;
  if(!profile||r.fields.some(n=>!profile.fields.includes(n)))fail("resource children author");
  const time=col=>"to_char(c."+col+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";
  const item=subject=>"jsonb_build_object("+[literal(c.identity),"c.child_id",literal(c.body),"c.body",literal(c.created),time("created_at"),literal(c.updated),time("updated_at"),literal(c.author),"("+objectSql(r.fields,"a",account)+" || jsonb_build_object("+literal(r.principalField)+",EXISTS (SELECT 1 FROM "+ident(profile.table)+" f WHERE f.source_id=CAST("+subject+" AS text) AND f.target_id=a."+ident(account.publicIdentity)+")))"].join(",")+")";
  const join=" FROM "+ident(c.table)+" c JOIN "+ident(account.name)+" a ON c.author_id=a."+ident(account.publicIdentity);
  const list=(key,subject)=>"SELECT jsonb_build_object("+literal(c.many)+",COALESCE((SELECT jsonb_agg("+item(subject)+" ORDER BY c.child_id)"+join+" WHERE c.parent_id=s."+ident(e.publicIdentity)+"),'[]'::jsonb))::text AS result FROM "+ident(e.name)+" s WHERE s."+ident(e.resourceAlias.field)+"="+key;
  const detail=(key,id,subject)=>"SELECT jsonb_build_object("+literal(c.single)+","+item(subject)+")::text AS result"+join+" WHERE c.parent_id="+key+" AND c.child_id="+id;
  const listing=op.behavior.kind==="resourceChildList";
  plans.set(op.name,{nest:listing?list("$1","$2"):detail("$1","$2","$3"),spring:listing?list(":key",":principal"):detail(":key",":child",":principal"),principalIssuer:"local-account",authoredChildren:c});
 }
 for(const op of ir.operations){
  const m=op.responseMapping;
  if(!m||(!own(m,"sort")&&!own(m,"filters")))continue;
  const e=ir.entities.find(x=>x.name===op.entity);
  if(!e||op.behavior?.kind!=="listPage"||op.method!=="GET"||op.capability!=="public"||
     !pair(reads(ir,e))||!Array.isArray(m.fields))fail("public page query");
  if(!own(m,"sort"))continue;
  const sort=m.sort,column=e.fields.find(f=>f.name===sort?.field);
  if(!sort||Object.keys(sort).sort().join(",")!=="direction,field"||
     !["asc","desc"].includes(sort.direction)||!safe(sort.field)||!m.fields.includes(sort.field)||
     !column||!ordinaryField(column)||column.nullable||column.reference)fail("public page order");
 }
 // A count explicitly declassifies only aggregate membership, not link rows or
 // target identities. Bound the exact int32 result using the existing DB invariant.
 for(const op of ir.operations){
  const m=op.responseMapping,c=m?.countRelation;
  if(c===undefined)continue;
  const e=ir.entities.find(x=>x.name===op.entity),link=ir.entities.find(x=>x.name===c?.link);
  const a=link?.fields.find(f=>f.name===c?.sourceReference),b=link?.fields.find(f=>f.name===c?.targetReference);
  const target=ir.entities.find(x=>x.name===b?.reference?.target),rule=link?.maxCardinality;
  const fk=f=>f&&ordinaryField(f)&&!f.nullable&&f.type==="string"&&f.unique===false&&f.reference?.onDelete==="restrict";
  const sig=x=>JSON.stringify([x?.name,x?.link,x?.sourceReference,x?.targetReference]);
  const privateCrud=x=>{const ops=ir.operations.filter(o=>o.entity===x.name);return ops.length===4&&new Set(ops.map(o=>o.behavior?.kind)).size===4&&ops.every(o=>["get","listPage","create","delete"].includes(o.behavior?.kind)&&typeof o.capability==="string"&&o.capability!=="public"&&!o.responseMapping&&Object.keys(o.behavior).length===1);};
  if(!c||typeof c!=="object"||Array.isArray(c)||Object.keys(c).sort().join(",")!=="link,name,sourceReference,targetReference"||
     ![c.name,c.link,c.sourceReference,c.targetReference].every(safe)||!ordinaryEntity(e)||e.maxCardinality!==undefined||
     !Array.isArray(m.fields)||m.fields.includes(c.name)||[m.related?.name,m.collection?.name,m.through?.name].includes(c.name)||
     [m.collection?.child,m.through?.link].includes(c.link)||!link||!ordinaryEntity(target)||target.maxCardinality!==undefined||target.fields.some(f=>f.reference)||
     e===target||link===e||link===target||!fk(a)||!fk(b)||a===b||a.reference.target!==e.name||
     Object.keys(link).some(k=>!["name","publicIdentity","fields","uniqueTogether","maxCardinality"].includes(k))||
     link.fields.length!==3||link.fields.some(f=>!ordinaryField(f)||f.nullable||f.type==="utcDateTime")||!link.fields.some(f=>f.name===link.publicIdentity&&f.unique&&!f.reference&&f.type==="string")||
     !Array.isArray(link.uniqueTogether)||link.uniqueTogether.length!==2||!link.uniqueTogether.includes(a.name)||!link.uniqueTogether.includes(b.name)||
     !rule||Object.keys(rule).sort().join(",")!=="maximum,scope"||rule.scope!==a.name||!Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>1000000||
     ir.entities.some(x=>x.fields.some(f=>f.reference?.target===link.name))||
     !pair(reads(ir,e))||!reads(ir,e).every(o=>sig(o.responseMapping.countRelation)===sig(c))||
     !privateCrud(link)||!privateCrud(target))fail("count authority or cardinality");
  if(op.capability!=="public"||!["get","listPage"].includes(op.behavior.kind)||!safe(m.envelope)||
     m.fields.length<1||m.fields.length>32||m.fields.some(n=>!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference))||
     (op.behavior.kind==="listPage"?(!safe(m.count)||m.count===m.envelope):m.count!==undefined))fail("count response binding");
  const sql="(SELECT count(*)::integer FROM "+ident(link.name)+" q WHERE q."+ident(a.name)+" = s."+ident(e.publicIdentity)+")";
  let projection=" || jsonb_build_object("+literal(c.name)+","+sql+")";
  const p=m.principalMembership;
  if(p!==undefined){
   if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).sort().join(",")!=="issuer,name"||
      !safe(p.name)||typeof p.issuer!=="string"||p.issuer.length>300||
      !/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[A-Za-z0-9_.~/-]*)?$/.test(p.issuer)||
      m.fields.includes(p.name)||[m.related?.name,m.collection?.name,m.through?.name,c.name].includes(p.name)||
      !reads(ir,e).every(o=>o.responseMapping.principalMembership?.issuer===p.issuer&&o.responseMapping.principalMembership?.name===p.name))
    fail("principal membership binding");
   principalIssuers.add(p.issuer);
   const expression=alias=>"EXISTS (SELECT 1 FROM "+ident(link.name)+" q WHERE q."+ident(a.name)+" = "+alias+"."+ident(e.publicIdentity)+" AND q."+ident(b.name)+" = CAST(__PIA_VERIFIED_PRINCIPAL__ AS text))";
   principalExpressions.set(op.name,{name:p.name,issuer:p.issuer,subjectEntity:target.name,expression});
   operationIssuers.set(op.name,p.issuer);
   projection+=" || jsonb_build_object("+literal(p.name)+","+expression("s")+")";
  }else if(reads(ir,e).some(o=>o.responseMapping.principalMembership!==undefined))fail("principal membership pair");
  countProjections.set(op.name,projection);
  edges.push({source:link.name,field:a.name,target:e.name});
 }
 const baseProjection=(op)=>{
   const e=ir.entities.find(e=>e.name===op.entity),t=tagPlans.get(e.name),m=memberships.get(e.name);
   return objectSql(op.responseMapping.fields,"s",e)+(countProjections.get(op.name)??"")+(t?" || jsonb_build_object("+literal(t.name)+",(SELECT COALESCE(jsonb_agg(j.tag ORDER BY j.position),'[]'::jsonb) FROM "+ident(t.link)+" j WHERE j.resource_id=s."+ident(e.publicIdentity)+"))":"")+(m?" || jsonb_build_object("+literal(m.member)+",EXISTS (SELECT 1 FROM "+ident(m.table)+" j WHERE j.target_id=s."+ident(e.publicIdentity)+" AND j.source_id=CAST(__PIA_VERIFIED_PRINCIPAL__ AS text)),"+literal(m.count)+",(SELECT COUNT(*)::integer FROM "+ident(m.table)+" j WHERE j.target_id=s."+ident(e.publicIdentity)+"))":"");
 };
 for(const op of ir.operations){
  const m=op.responseMapping,r=m?.related;
  if(r===undefined)continue;
  const e=ir.entities.find(x=>x.name===op.entity),fk=e?.fields.find(f=>f.name===r?.reference),target=ir.entities.find(x=>x.name===fk?.reference?.target);
  // A generated account exposes only its independently checked profile, not a CRUD directory.
  const localProfiles=target?.account?.identityMode==="generated"?ir.operations.filter(o=>o.entity===target.name&&o.behavior.kind==="accountProfile"&&accountPlans.has(o.name)&&o.accountProjection.membership===r?.principalField):[];
  const local=localProfiles.length===1?accountPlans.get(localProfiles[0].name):undefined;
  if(!r||typeof r!=="object"||Array.isArray(r)||!["fields,name,reference","fields,name,principalField,reference"].includes(Object.keys(r).sort().join(","))||
     (own(r,"principalField")&&(!safe(r.principalField)||r.fields?.includes(r.principalField)))||
     !safe(r.name)||!safe(r.reference)||!Array.isArray(r.fields)||r.fields.length<1||r.fields.length>16||
     new Set(r.fields).size!==r.fields.length||!Array.isArray(m.fields)||m.fields.includes(r.name)||
     !ordinaryEntity(e)||(!local&&!ordinaryEntity(target))||e===target||!fk||fk.nullable||fk.type!=="string"||fk.reference?.onDelete!=="restrict"||
     e.fields.filter(f=>f.reference).length!==1||target.fields.some(f=>f.reference)||
     !pair(reads(ir,e))||!reads(ir,e).every(o=>o.responseMapping.related?.reference===r.reference)||
     (local?(!selfOnlyAccount(ir,target)||!reads(ir,e).every(o=>o.responseMapping.related?.principalField===r.principalField)||r.fields.some(n=>!safe(n)||!local.fields.includes(n))):
      (!pair(reads(ir,target))||reads(ir,target).some(o=>o.responseMapping.related!==undefined||!Array.isArray(o.responseMapping.fields))||
       r.fields.some(n=>!safe(n)||!target.fields.some(f=>f.name===n&&!f.reference)||!reads(ir,target).every(o=>o.responseMapping.fields.includes(n))))))fail("related authority or graph");
  if(op.capability!=="public"||!["get","listPage"].includes(op.behavior.kind)||!safe(m.envelope)||
     m.fields.length<1||m.fields.length>32||m.fields.some(n=>!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference))||
     (op.behavior.kind==="listPage"?!safe(m.count)||m.count===m.envelope:m.count!==undefined))fail("related response binding");
  const source=ident(e.name),destination=ident(target.name),key=ident(e.publicIdentity);
  let nested=objectSql(r.fields,"t",target);
  if(local){
   if(principalExpressions.has(op.name))fail("mixed principal namespace");
   principalIssuers.add("local-account");operationIssuers.set(op.name,"local-account");
   const membership="EXISTS (SELECT 1 FROM "+ident(local.table)+" q WHERE q.source_id = CAST(__PIA_VERIFIED_PRINCIPAL__ AS text) AND q.target_id = t."+ident(target.publicIdentity)+")";
   nested="("+nested+" || jsonb_build_object("+literal(local.membership)+","+membership+"))";
  }else if(r.principalField!==undefined){
   const targetReads=reads(ir,target),bindings=targetReads.map(o=>principalExpressions.get(o.name));
   if(!reads(ir,e).every(o=>o.responseMapping.related?.principalField===r.principalField)||
      bindings.some(b=>!b||b.name!==r.principalField)||
      !bindings.every(b=>b.issuer===bindings[0].issuer&&b.subjectEntity===bindings[0].subjectEntity))
    fail("related principal publication");
   const binding=bindings[0],rootBinding=principalExpressions.get(op.name);
   if(rootBinding&&(rootBinding.issuer!==binding.issuer||rootBinding.subjectEntity!==binding.subjectEntity))fail("mixed principal namespace");
   operationIssuers.set(op.name,binding.issuer);
   nested="("+nested+" || jsonb_build_object("+literal(binding.name)+","+binding.expression("t")+"))";
  }else if(reads(ir,e).some(o=>o.responseMapping.related?.principalField!==undefined))fail("related principal pair");
  const projection=baseProjection(op)+" || jsonb_build_object("+literal(r.name)+","+nested+")";
  const join=" FROM "+source+" s JOIN "+destination+" t ON s."+ident(fk.name)+" = t."+ident(target.publicIdentity);
  const detail="SELECT jsonb_build_object("+literal(m.envelope)+","+projection+")::text AS result"+join+" WHERE s."+ident(e.resourceAlias?.field??e.publicIdentity)+" = ";
  if(m.filters!==undefined&&op.behavior.kind!=="listPage")fail("filters on keyed read");
  if(m.through!==undefined){
   if(m.collection!==undefined||m.through?.name===r.name||e.maxCardinality!==undefined)fail("mixed projection shape");
   forwardPlans.set(op.name,{projection,join,relation:r,target});
  }else{
   const resource=local&&e.resourceAlias?{tags:tagPlans.get(e.name),membership:memberships.get(e.name),accountLookup:local.lookup}:undefined;
   const filters=filterPlan(m,e,target,r,false,undefined,resource);
   plans.set(op.name,op.behavior.kind==="get"?{nest:detail+"$1",spring:detail+":key"}:pagePlan(m,projection,join,key,filters));
   for(const [name,feed] of feeds)if(feed.source===op.name){
    if(!local||!e.resourceAlias||op.behavior.kind!=="listPage")fail("feed projection");
    const predicate="EXISTS (SELECT 1 FROM "+ident(local.table)+" q WHERE q.source_id=CAST(__PIA_VERIFIED_PRINCIPAL__ AS text) AND q.target_id=t."+ident(target.publicIdentity)+")";
    const plan=pagePlan(m,projection,join,key,[],undefined,undefined,undefined,predicate);
    plans.set(name,{...plan,nest:plan.nest.replaceAll("__PIA_VERIFIED_PRINCIPAL__","$3"),spring:plan.spring.replaceAll("__PIA_VERIFIED_PRINCIPAL__",":principal"),principalIssuer:"local-account",feed});
   }
  }
  edges.push({source:e.name,field:fk.name,target:target.name});
 }
 // Protected keyed collections have a separate closed authority profile.
 for(const [name,plan] of protectedCollectionPlans(ir)){
  plans.set(name,plan);for(const edge of plan.edges){edges.push(edge);boundedChildren.add(edge.source);}
 }
 // Selected roots (selectOne) keep their own plans; only their edges join the graph.
 for(const [,plan] of selectedReadPlans(ir))for(const edge of plan.edges){edges.push(edge);boundedChildren.add(edge.source);}
 // Reverse collections reuse a previously validated forward edge. The
 // maximum is a database invariant, not a response truncation limit.
 for(const op of ir.operations){
  const m=op.responseMapping,c=m?.collection;
  if(c===undefined)continue;
  const e=ir.entities.find(x=>x.name===op.entity),child=ir.entities.find(x=>x.name===c?.child),fk=child?.fields.find(f=>f.name===c?.reference),rule=child?.maxCardinality;
  if(!c||typeof c!=="object"||Array.isArray(c)||Object.keys(c).sort().join(",")!=="child,fields,name,reference"||
     !safe(c.name)||!safe(c.child)||!safe(c.reference)||!Array.isArray(c.fields)||c.fields.length<1||c.fields.length>16||
     new Set(c.fields).size!==c.fields.length||m.related!==undefined||!Array.isArray(m.fields)||m.fields.includes(c.name)||
     !ordinaryEntity(e)||!ordinaryEntity(child)||e===child||e.maxCardinality!==undefined||e.fields.some(f=>f.reference)||
     !fk||fk.nullable||fk.type!=="string"||fk.unique||fk.reference?.target!==e.name||fk.reference.onDelete!=="restrict"||
     !rule||Object.keys(rule).sort().join(",")!=="maximum,scope"||rule.scope!==c.reference||!Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>50||
     !edges.some(x=>x.source===child.name&&x.field===fk.name&&x.target===e.name)||
     !pair(reads(ir,e))||!reads(ir,e).every(o=>o.responseMapping.collection?.child===child.name&&o.responseMapping.collection?.reference===fk.name)||
     !pair(reads(ir,child))||reads(ir,child).some(o=>o.responseMapping.collection!==undefined||!Array.isArray(o.responseMapping.fields))||
     c.fields.some(n=>!safe(n)||!child.fields.some(f=>f.name===n&&!f.reference&&!f.nullable&&f.type!=="utcDateTime")||!reads(ir,child).every(o=>o.responseMapping.fields.includes(n))))fail("collection authority or cardinality");
  if(op.capability!=="public"||!["get","listPage"].includes(op.behavior.kind)||!safe(m.envelope)||
     m.fields.length<1||m.fields.length>32||m.fields.some(n=>!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference))||
     (op.behavior.kind==="listPage"?(!safe(m.count)||m.count===m.envelope):m.count!==undefined))fail("collection response binding");
  boundedChildren.add(child.name);
  const source=ident(e.name),destination=ident(child.name),key=ident(e.publicIdentity),childKey=ident(child.publicIdentity);
  const nested="(SELECT COALESCE(jsonb_agg("+objectSql(c.fields,"t")+" ORDER BY t."+childKey+"),'[]'::jsonb) FROM "+destination+" t WHERE t."+ident(fk.name)+" = s."+key+")";
  const projection=baseProjection(op)+" || jsonb_build_object("+literal(c.name)+","+nested+")";
  const from=" FROM "+source+" s";
  const detail="SELECT jsonb_build_object("+literal(m.envelope)+","+projection+")::text AS result"+from+" WHERE s."+key+" = ";
  if(m.filters!==undefined&&op.behavior.kind!=="listPage")fail("filters on keyed read");
  const filters=filterPlan(m,e,child,c,true);
  plans.set(op.name,op.behavior.kind==="get"?{nest:detail+"$1",spring:detail+":key"}:pagePlan(m,projection,from,key,filters,child,fk.name));
 }
 // Explicit junction publishes membership, never the private junction row.
 for(const op of ir.operations){
  const m=op.responseMapping,c=m?.through;
  if(c===undefined)continue;
  const e=ir.entities.find(x=>x.name===op.entity),link=ir.entities.find(x=>x.name===c?.link);
  const a=link?.fields.find(f=>f.name===c?.sourceReference),b=link?.fields.find(f=>f.name===c?.targetReference);
  const target=ir.entities.find(x=>x.name===b?.reference?.target),rule=link?.maxCardinality;
  const fk=f=>f&&ordinaryField(f)&&!f.nullable&&f.type==="string"&&f.unique===false&&f.reference?.onDelete==="restrict";
  const signature=x=>JSON.stringify([x?.link,x?.sourceReference,x?.targetReference,x?.mode??null,...(scalarJunction(x)?x.fields??[]:[])]);
  const leaf=x=>ordinaryEntity(x)&&x.maxCardinality===undefined&&x.fields.every(f=>!f.reference);
  const forward=forwardPlans.get(op.name);
  const composed=!!forward&&ordinaryEntity(e)&&e.maxCardinality===undefined&&e.fields.filter(f=>f.reference).length===1&&forward.target!==target;
  if(!c||typeof c!=="object"||Array.isArray(c)||![ "fields,link,name,sourceReference,targetReference","fields,link,mode,name,sourceReference,targetReference"].includes(Object.keys(c).sort().join(","))||
     (Object.hasOwn(c,"mode")&&(!scalarJunction(c)||c.fields?.length!==1))||
     ![c.name,c.link,c.sourceReference,c.targetReference].every(safe)||!Array.isArray(c.fields)||c.fields.length<1||c.fields.length>16||
     new Set(c.fields).size!==c.fields.length||(m.related!==undefined&&!composed)||m.collection!==undefined||!Array.isArray(m.fields)||m.fields.includes(c.name)||
     !(composed||leaf(e))||!leaf(target)||e===target||!link||link===e||link===target||!fk(a)||!fk(b)||a===b||a.reference.target!==e.name||
     Object.keys(link).some(k=>!["name","publicIdentity","fields","uniqueTogether","maxCardinality"].includes(k))||
     link.fields.length!==3||link.fields.some(f=>!ordinaryField(f)||f.nullable||f.type==="utcDateTime")||!link.fields.some(f=>f.name===link.publicIdentity&&f.unique&&!f.reference&&f.type==="string")||
     !Array.isArray(link.uniqueTogether)||link.uniqueTogether.length!==2||!link.uniqueTogether.includes(a.name)||!link.uniqueTogether.includes(b.name)||
     (c.mode==="scalarAll"?
       rule!==undefined||link.uniqueTogether[0]!==a.name:
       !rule||Object.keys(rule).sort().join(",")!=="maximum,scope"||rule.scope!==a.name||!Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>50)||
     ir.entities.some(x=>x.fields.some(f=>f.reference?.target===link.name))||
     !pair(reads(ir,e))||!reads(ir,e).every(o=>signature(o.responseMapping.through)===signature(c)&&!!o.responseMapping.related===!!forward)||
     !pair(reads(ir,target))||reads(ir,target).some(o=>o.responseMapping.related!==undefined||o.responseMapping.collection!==undefined||o.responseMapping.through!==undefined||!Array.isArray(o.responseMapping.fields))||
     reads(ir,link).length!==2||new Set(reads(ir,link).map(o=>o.behavior.kind)).size!==2||
     reads(ir,link).some(o=>o.capability==="public"||o.responseMapping!==undefined)||
     ir.operations.some(o=>o.entity===link.name&&(!["get","listPage","create","delete"].includes(o.behavior?.kind)||o.capability==="public"))||
     c.fields.some(n=>!safe(n)||!target.fields.some(f=>f.name===n&&!f.reference&&!f.nullable&&f.type!=="utcDateTime")||!reads(ir,target).every(o=>o.responseMapping.fields.includes(n))))fail("junction authority or cardinality");
  if(op.capability!=="public"||!["get","listPage"].includes(op.behavior.kind)||!safe(m.envelope)||
     m.fields.length<1||m.fields.length>32||m.fields.some(n=>!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference))||
     (op.behavior.kind==="listPage"?(!safe(m.count)||m.count===m.envelope):m.count!==undefined))fail("junction response binding");
  const source=ident(e.name),destination=ident(target.name),key=ident(e.publicIdentity),targetKey=ident(target.publicIdentity);
  const item=scalarJunction(c)?"t."+ident(c.fields[0]):objectSql(c.fields,"t");
  const nested="(SELECT COALESCE(jsonb_agg("+item+" ORDER BY t."+targetKey+"),'[]'::jsonb) FROM "+ident(link.name)+" j JOIN "+destination+" t ON j."+ident(b.name)+" = t."+targetKey+" WHERE j."+ident(a.name)+" = s."+key+")";
  const projection=(forward?.projection??baseProjection(op))+" || jsonb_build_object("+literal(c.name)+","+nested+")";
  const from=forward?.join??(" FROM "+source+" s");
  const detail="SELECT jsonb_build_object("+literal(m.envelope)+","+projection+")::text AS result"+from+" WHERE s."+key+" = ";
  if(m.filters!==undefined&&op.behavior.kind!=="listPage")fail("filters on keyed read");
  const filters=filterPlan(m,e,target,c,true,forward);
  plans.set(op.name,op.behavior.kind==="get"?{nest:detail+"$1",spring:detail+":key"}:pagePlan(m,projection,from,key,filters,target,undefined,c));
  edges.push({source:link.name,field:a.name,target:e.name},{source:link.name,field:b.name,target:target.name});
 }
 // Standalone mapped pages share the relational planner for ordering,
 // equality predicates, temporal formatting and contextual counts.
 for(const e of ir.entities)validateTimestampProfile(ir,e);
 for(const op of ir.operations.filter(o=>o.responseMapping&&!plans.has(o.name))){
  const e=ir.entities.find(x=>x.name===op.entity),m=op.responseMapping;
  if(!e)fail("unbound projection");
  if(!m.countRelation&&!m.sort&&!m.filters&&!portableTimestampFields(ir,e).length)continue;
  if(op.capability!=="public"||m.related||m.collection||m.through||e.fields.some(f=>f.reference))fail("unbound standalone projection");
  const from=" FROM "+ident(e.name)+" s",key=ident(e.publicIdentity),projection=baseProjection(op);
  const detail="SELECT jsonb_build_object("+literal(m.envelope)+","+projection+")::text AS result"+from+" WHERE s."+key+" = ";
  plans.set(op.name,op.behavior.kind==="get"?{nest:detail+"$1",spring:detail+":key"}:pagePlan(m,projection,from,key,filterPlan(m,e)));
 }
 for(const name of feeds.keys())if(!plans.get(name)?.feed)fail("unbound contextual feed");
 // A cardinality exception is admitted only for a checked collection child.
 for(const op of ir.operations.filter(o=>o.responseMapping)){
  const e=ir.entities.find(x=>x.name===op.entity);
  if(e?.maxCardinality!==undefined&&!boundedChildren.has(e.name))fail("unbound collection cardinality");
 }
 if(principalIssuers.size>1)fail("mixed principal issuers");
 for(const op of ir.operations.filter(o=>o.responseMapping?.principalMembership!==undefined||o.responseMapping?.related?.principalField!==undefined)){
  const plan=plans.get(op.name),issuer=operationIssuers.get(op.name);
  if(!issuer||!plan||!plan.nest.includes("__PIA_VERIFIED_PRINCIPAL__")||!plan.spring.includes("__PIA_VERIFIED_PRINCIPAL__"))fail("unbound principal membership");
  if(op.responseMapping.principalMembership!==undefined&&!op.responseMapping.countRelation)fail("unbound root principal membership");
  const n=op.behavior.kind==="get"?2:3+(plan.filters?.length??0);
  plans.set(op.name,{...plan,nest:plan.nest.replaceAll("__PIA_VERIFIED_PRINCIPAL__","$"+n),spring:plan.spring.replaceAll("__PIA_VERIFIED_PRINCIPAL__",":principal"),principalIssuer:issuer});
 }
 // Reuse the independently validated public GET projection, but select by the
 // immutable identity of the row returned by INSERT/UPDATE, not by its alias.
 for(const op of ir.operations.filter(o=>o.respondWith!==undefined&&!["relate","unrelate"].includes(o.behavior.kind)||o.editFields!==undefined&&!isGenericEdit(ir,o))){
  const e=ir.entities.find(x=>x.name===op.entity),target=ir.operations.find(o=>o.name===op.respondWith),plan=plans.get(target?.name);
  if(!e?.resourceAlias||!["create","patchFields","resourceRelate","resourceUnrelate"].includes(op.behavior.kind)||target?.entity!==e.name||target.behavior.kind!=="get"||target.capability!=="public"||plan?.principalIssuer!=="local-account"||target.responseMapping?.through||target.responseMapping?.collection||target.responseMapping?.countRelation||target.responseMapping?.principalMembership)fail("projected resource mutation");
  const from=" WHERE s."+ident(e.resourceAlias.field)+" = ",to=" WHERE s."+ident(e.publicIdentity)+" = ";
  if(!plan.nest.endsWith(from+"$1")||!plan.spring.endsWith(from+":key"))fail("mutation identity selector");
  plans.set(op.name,{nest:plan.nest.slice(0,-(from+"$1").length)+to+"$1",spring:plan.spring.slice(0,-(from+":key").length)+to+":key",principalIssuer:"local-account",mutation:true,...(["resourceRelate","resourceUnrelate"].includes(op.behavior.kind)?{membership:memberships.get(e.name)}:{})});
 }
 return {plans,edges,boundedChildren};
}
export function graphReferenceAllowed(graph,source,field,target){
 return graph.edges.some(e=>e.source===source&&e.field===field&&e.target===target);
}
// OpenAPI form is the default query serialization. Explicit form and either
// explode value are equivalent for a scalar string (not arrays or objects).
export function assertProjectedFilterParameter(api,param,f){
 const schema=resolve(api,param?.schema);
 if(!param||param.name!==f.parameter||param.in!=="query"||
    (param.required!==undefined&&param.required!==false)||
    (param.style!==undefined&&param.style!=="form")||
    (param.explode!==undefined&&typeof param.explode!=="boolean")||
    (param.allowReserved!==undefined&&param.allowReserved!==false)||
    (param.allowEmptyValue!==undefined&&param.allowEmptyValue!==false)||
    param.content!==undefined||!schema||schema.type!=="string"||
    schema.minLength!==f.minLength||schema.maxLength!==f.maxLength||
    Object.keys(schema).some(k=>!["type","minLength","maxLength","description","title"].includes(k))){
  // Contract metadata only, never request values. Keep the rejection actionable.
  fail("filter HTTP binding for "+f.parameter+": "+JSON.stringify({
   required:param?.required,style:param?.style,explode:param?.explode,
   allowReserved:param?.allowReserved,allowEmptyValue:param?.allowEmptyValue,
   schemaKeys:Object.keys(schema??{}),type:schema?.type,
   minLength:schema?.minLength,maxLength:schema?.maxLength
  }));
 }
}
function assertResourceTagWire(api,s,t){
 const v=resolve(api,s);
 if(v?.type!=="array"||v.maxItems!==t.maximum||Object.keys(v).some(k=>!["type","items","maxItems","minItems","description","title"].includes(k))||(v.minItems??0)!==0)fail("resource tags wire shape");
 scalar(api,v.items,"string");
}
// GEN-3: a declared scalar projection is the closed {<envelope>:{<fields>}}
// (or {<envelope>:[...],<count>:n} for a page) of the row an ordinary get,
// listPage, create, edit or transition already reads or writes. It publishes
// no more than the canonical body of that operation, so it needs none of the
// whole-contract profile of the public related reads.
const PROJECTED_KINDS=new Set(["get","listPage","create","patchFields","patchTogether","transition"]);
const WRITE_KINDS=new Set(["create","patchFields","patchTogether","transition"]);
const ordinaryProjectionDomain=(ir,graph,op,e)=>
 !(Object.keys(e).some(k=>!["name","publicIdentity","fields","resourceAlias","resourceTags","resourceMembership","resourceChildren",...(graph.boundedChildren.has(e.name)?["maxCardinality"]:[])].includes(k))||
   ir.operations.some(x=>!ordinaryReadOperation(ir,x)||/\.(tenant|checked)$/.test(x.capability??""))||
   e.fields.some(f=>!ordinaryField(f)||((f.nullable||f.type==="utcDateTime")&&op.capability!=="public")||(f.reference&&!graphReferenceAllowed(graph,e.name,f.name,f.reference.target)))||
   ir.entities.some(x=>x.fields.some(f=>f.reference?.target===e.name&&!graphReferenceAllowed(graph,x.name,f.name,e.name))));
export function declaredProjection(ir,graph,op){
 const m=op.responseMapping,e=ir.entities.find(x=>x.name===op.entity),kind=op.behavior?.kind;
 if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).some(k=>!["envelope","fields","count"].includes(k))||!e||!PROJECTED_KINDS.has(kind)||
    e.account||e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren)return false;
 return WRITE_KINDS.has(kind)||!ordinaryProjectionDomain(ir,graph,op,e);
}
function assertDeclaredProjection(api,ir,op){
 const m=op.responseMapping,e=ir.entities.find(x=>x.name===op.entity),kind=op.behavior.kind,page=kind==="listPage",status=kind==="create"?201:200;
 if(Object.keys(op.behavior).some(k=>!["kind","field","fields","input","from","to","filters","order"].includes(k))||
    op.requestEnvelope!==undefined||op.responseEnvelope!==undefined||op.respondWith!==undefined||op.wire?.page||op.precondition||op.audit?.length||
    !op.statuses?.includes(status)||!safe(m.envelope)||!Array.isArray(m.fields)||m.fields.length<1||m.fields.length>32||new Set(m.fields).size!==m.fields.length||
    (page?!safe(m.count)||m.count===m.envelope:m.count!==undefined)||
    m.fields.some(n=>!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference&&!f.readCapability&&!f.ownerManaged&&!f.serverDerived)))fail("declared projection profile");
 const ep=api?.paths?.[op.path]?.[String(wireMethod(op)).toLowerCase()];
 const result=ep?.responses?.[String(status)]?.content?.["application/json"]?.schema;
 if(!result)fail("declared projection response");
 const top=shape(api,result,page?[m.envelope,m.count]:[m.envelope]);
 let record=top[m.envelope];
 if(page){
  scalar(api,top[m.count],"integer");
  const arr=resolve(api,record);
  if(arr?.type!=="array"||Object.keys(arr).some(k=>!["type","items","description","title"].includes(k)))fail("declared projection array");
  record=arr.items;
 }
 const leaves=shape(api,record,m.fields);
 for(const n of m.fields)leafWire(api,leaves[n],e.fields.find(f=>f.name===n));
}
export function assertReadResponseMappings(ir,api){
 const graph=relatedReadPlans(ir);
 for(const op of ir.operations.filter(o=>graph.plans.get(o.name)?.feed)){
  const feed=graph.plans.get(op.name).feed,source=ir.operations.find(x=>x.name===feed.source);
  const ep=api?.paths?.[op.path]?.get,original=api?.paths?.[source.path]?.get,params=ep?.parameters??[];
  const response=x=>resolve(api,x?.responses?.["200"]?.content?.["application/json"]?.schema);
  if(!ep||ep.requestBody||!response(ep)||JSON.stringify(response(ep))!==JSON.stringify(response(original))||params.length!==2||new Set(params.map(p=>p.name)).size!==2)fail("feed wire binding");
  for(const [name,min,max] of [["limit",1,50],["offset",0,1000000]]){
   const p=params.find(x=>x.name===name),s=resolve(api,p?.schema);
   if(!p||p.in!=="query"||p.required===true||s?.type!=="integer"||s.minimum!==min||s.maximum!==max||!Number.isInteger(s.default)||s.default<min||s.default>max)fail("feed page bounds");
  }
 }
 for(const op of ir.operations.filter(o=>graph.plans.get(o.name)?.tagCatalog)){
  const t=graph.plans.get(op.name).tagCatalog,ep=api?.paths?.[op.path]?.get;
  if(!ep||ep.requestBody||(ep.parameters??[]).length)fail("active tag catalog HTTP binding");
  const root=shape(api,ep.responses?.["200"]?.content?.["application/json"]?.schema,[t.field]),arr=resolve(api,root[t.field]);
  if(arr?.type!=="array"||Object.keys(arr).some(k=>!["type","items","description","title"].includes(k)))fail("active tag catalog array");
  scalar(api,arr.items,"string");
 }
 for(const op of ir.operations.filter(o=>graph.plans.get(o.name)?.authoredChildren)){
  const c=graph.plans.get(op.name).authoredChildren,e=ir.entities.find(x=>x.name===op.entity),r=c.related,listing=op.behavior.kind==="resourceChildList",creating=op.behavior.kind==="resourceChildCreate";
  const endpoint=api?.paths?.[op.path]?.[wireMethod(op).toLowerCase()],params=endpoint?.parameters??[];
  const keys=creating||listing?[e.resourceAlias.field]:[e.resourceAlias.field,c.identity];
  if(params.length!==keys.length||params.some(p=>p.in!=="path"||p.required!==true||!keys.includes(p.name))||new Set(params.map(p=>p.name)).size!==keys.length)fail("resource children path");
  for(const p of params)scalar(api,p.schema,p.name===c.identity?"integer":"string");
  if(creating){
   const request=endpoint?.requestBody;
   if(request?.required!==true)fail("resource children create body");
   const outer=shape(api,request.content?.["application/json"]?.schema,[c.single]);
   const body=resolve(api,shape(api,outer[c.single],[c.body])[c.body]);
   if(body?.type!=="string"||body.minLength!==1||body.maxLength!==c.maxLength||Object.keys(body).some(k=>!["type","minLength","maxLength","description","title"].includes(k)))fail("resource children body bounds");
  }else if(endpoint?.requestBody)fail("resource children unexpected body");
  if(!creating&&!listing){if(endpoint?.responses?.["204"]?.content)fail("resource children delete body");continue;}
  const result=endpoint?.responses?.[creating?String(c.createStatus):"200"]?.content?.["application/json"]?.schema,root=shape(api,result,[listing?c.many:c.single]);
  const arr=listing?resolve(api,root[c.many]):undefined;
  if(listing&&(arr?.type!=="array"||Object.keys(arr).some(k=>!["type","items","description","title"].includes(k))))fail("resource children list shape");
  const item=shape(api,listing?arr.items:root[c.single],[c.identity,c.body,c.created,c.updated,c.author]);
  scalar(api,item[c.identity],"integer");scalar(api,item[c.body],"string");
  for(const n of [c.created,c.updated])assertProjectedScalar(api,item[n],{type:"utcDateTime",required:true,nullable:false,unique:false});
  const account=ir.entities.find(x=>x.name===e.fields.find(f=>f.name===r.reference).reference.target),author=shape(api,item[c.author],[...r.fields,r.principalField]);
  for(const n of r.fields)leafWire(api,author[n],account.fields.find(f=>f.name===n));
  scalar(api,author[r.principalField],"boolean");
 }
 for(const op of ir.operations.filter(o=>clockPatchAllowed(ir,o))){
  const e=ir.entities.find(x=>x.name===op.entity),f=e.fields.find(x=>x.name===op.behavior.field);
  const ep=api?.paths?.[op.path]?.patch,body=ep?.requestBody;
  const props=shape(api,body?.content?.["application/json"]?.schema,[f.name]),v=resolve(api,props[f.name]);
  if(body?.required!==true)fail("clock patch body required");
  if(f.nullable)assertProjectedScalar(api,props[f.name],f);
  else if(v?.type!=="string"||v.minLength!==f.minLength||v.maxLength!==f.maxLength||
     Object.keys(v).some(k=>!["type","minLength","maxLength","description","title"].includes(k)))fail("clock patch wire input");
  const params=ep.parameters??[];
  if(params.length!==1||params[0].in!=="path"||params[0].name!==e.publicIdentity||params[0].required!==true)fail("clock patch path");
  const result=shape(api,ep.responses?.["200"]?.content?.["application/json"]?.schema,e.fields.map(f=>f.name));
  for(const field of e.fields){
   if(field.nullable||field.type==="utcDateTime"){assertProjectedScalar(api,result[field.name],field);continue;}
   const wire=resolve(api,result[field.name]);
   if(wire?.type!==(field.type==="int32"?"integer":"string")||wire.nullable||wire.anyOf||wire.oneOf||wire.allOf)fail("clock patch response field");
  }
 }
 for(const e of ir.entities){
  const temporal=portableTimestampFields(ir,e);
  if(!temporal.length)continue;
  const creates=ir.operations.filter(o=>o.entity===e.name&&o.behavior?.kind==="create");
  if(creates.length!==1||creates[0].capability==="public"||creates[0].method!=="POST")fail("portable timestamp create authority");
  const body=api?.paths?.[creates[0].path]?.post?.requestBody;
  let schema=resolve(api,body?.content?.["application/json"]?.schema);
  if(e.resourceAlias&&creates[0].requestEnvelope)schema=resolve(api,shape(api,schema,[creates[0].requestEnvelope])[creates[0].requestEnvelope]);
  if(!body?.required||schema?.type!=="object"||!Array.isArray(schema.required))fail("portable timestamp create wire shape");
  for(const f of temporal){
   if([true,"update"].includes(f.serverTimestamp)){
    if(schema.required.includes(f.name)||own(schema.properties,f.name))fail("server timestamp must be omitted from create input");
   }else{
    if(!schema.required.includes(f.name))fail("portable timestamp required create field");
    assertProjectedScalar(api,schema.properties?.[f.name],f);
   }
  }
 }
 for(const op of ir.operations){
  if(op.responseMapping===undefined)continue;
  const m=op.responseMapping,e=ir.entities.find(x=>x.name===op.entity),page=op.behavior?.kind==="listPage";
  if(declaredProjection(ir,graph,op)){assertDeclaredProjection(api,ir,op);continue;}
  // A protected keyed collection was validated by its own visibility profile
  // (protected-collection.mjs) when the graph was built; only the public
  // projection profile requires an entirely ordinary contract.
  const selected=op.behavior?.kind==="selectOne"&&op.capability!=="public"?selectedReadPlans(ir).get(op.name):undefined;
  const guarded=op.capability!=="public"&&(selected!==undefined||(m?.collections!==undefined||m?.aggregates!==undefined||m?.nested!==undefined)&&graph.plans.get(op.name)?.requiredReads!==undefined);
  if(!m||typeof m!=="object"||Array.isArray(m)||Object.keys(m).some(k=>!["envelope","fields","count","related","collection","through","filters","sort","countRelation","principalMembership",...(guarded?["aggregates","collections","nested","root","omitWhenNull"]:[])].includes(k))||
     op.method!==(selected?.source==="body"?"POST":"GET")||!["get","listPage",...(selected?["selectOne"]:[]),...(guarded?["view"]:[])].includes(op.behavior?.kind)||(selected?.source==="body"?typeof op.request!=="string":op.request!==undefined)||
     !op.statuses?.includes(200)||!safe(m.envelope)||!Array.isArray(m.fields)||m.fields.length<1||m.fields.length>32||
     new Set(m.fields).size!==m.fields.length||(page?(!safe(m.count)||m.count===m.envelope):m.count!==undefined)||
     !e||(!guarded&&(Object.keys(e).some(k=>!["name","publicIdentity","fields","resourceAlias","resourceTags","resourceMembership","resourceChildren",...(graph.boundedChildren.has(e.name)?["maxCardinality"]:[])].includes(k))||
     ir.operations.some(x=>!ordinaryReadOperation(ir,x)||/\.(tenant|checked)$/.test(x.capability??""))||
     e.fields.some(f=>!ordinaryField(f)||((f.nullable||f.type==="utcDateTime")&&op.capability!=="public")||(f.reference&&!graphReferenceAllowed(graph,e.name,f.name,f.reference.target)))||
     ir.entities.some(x=>x.fields.some(f=>f.reference?.target===e.name&&!graphReferenceAllowed(graph,x.name,f.name,e.name))))))fail("operation or entity profile");
  for(const n of m.fields)if(!safe(n)||!e.fields.some(f=>f.name===n&&!f.reference))fail("unbound field");
  const bodySelection=selected?.source==="body";
  const ep=api?.paths?.[op.path]?.[bodySelection?"post":"get"], result=ep?.responses?.["200"]?.content?.["application/json"]?.schema;
  if(!result||(bodySelection?!ep.requestBody:ep.requestBody))fail("missing GET response");
  const params=ep.parameters??[],filters=graph.plans.get(op.name)?.filters??[];
  if(m.filters!==undefined&&(!page||!filters.length||op.capability!=="public"||!(op.statuses.includes(400)||e.resourceAlias&&op.statuses.includes(422))))fail("filter operation");
  const allowed=["limit","offset",...filters.map(f=>f.parameter)];
  // Every criterion of every alternative, once per parameter name.
  const criteria=selected?[...new Map((op.behavior.alternatives??[op.behavior.select]).flatMap(x=>x.criteria).map(c=>[c.parameter,c])).values()]:[];
  if(bodySelection){
   // Criteria are the properties of the JSON body: required when every
   // alternative uses them, optional otherwise (S27 alternatives).
   const names=selected.parameters.map(x=>x.name);
   const body=resolve(api,ep.requestBody?.content?.["application/json"]?.schema);
   if(params.length||ep.requestBody.required!==true||body?.type!=="object"||Object.keys(body.properties??{}).sort().join()!==[...names].sort().join()||
      [...(body.required??[])].sort().join()!==[...selected.shared].sort().join())fail("selection body");
   for(const c of criteria)assertSelectionParameter(api,body.properties[c.parameter],pathField(ir,e,c.field));
  }else if(selected){
   // Criteria are query parameters typed like their root fields, required
   // when every alternative uses them.
   const names=selected.parameters.map(x=>x.name);
   if(params.length!==names.length||new Set(params.map(p=>p.name)).size!==names.length||
      params.some(p=>p.in!=="query"||p.required!==selected.shared.includes(p.name)&&!(p.required===undefined&&!selected.shared.includes(p.name))||!names.includes(p.name)))fail("selection parameters");
   for(const p of params)assertSelectionParameter(api,p.schema,pathField(ir,e,criteria.find(c=>c.parameter===p.name)?.field));
  }else if(page?(params.length!==allowed.length||params.some(p=>p.in!=="query"||!allowed.includes(p.name))||new Set(params.map(p=>p.name)).size!==allowed.length):
      (params.length!==1||params[0].in!=="path"||params[0].name!==(e.resourceAlias?.field??e.publicIdentity)||params[0].required!==true))fail("parameters");
  for(const f of filters)assertProjectedFilterParameter(api,params.find(p=>p.name===f.parameter),f);
  const omitKeys=prefix=>(m.omitWhenNull??[]).filter(k=>k.startsWith(prefix)&&!k.slice(prefix.length).includes(".")).map(k=>k.slice(prefix.length));
  if(m.root!==undefined){
   // S27: {<root>: nested leaves, <collections>: [...], <aggregates>: n}.
   const n=(m.nested??[]).find(x=>x.name===m.root);
   if(!guarded||!n||(m.nested??[]).length!==1||m.collections!==undefined||m.aggregates!==undefined||m.fields.length!==1||m.fields[0]!==e.publicIdentity)fail("read root");
   const child=ir.entities.find(x=>x.name===n.child);
   const leaves=n.fields.map(path=>[path.split(".").at(-1),pathField(ir,child,path)]);
   const top=shape(api,result,[m.root,...(n.collections??[]).map(c=>c.name),...(n.aggregates??[]).map(a=>a.name)]);
   const rootOmit=omitKeys(n.name+".");
   const object=shape(api,top[m.root],leaves.map(([k])=>k),rootOmit);
   for(const [k,f] of leaves){if(!f)fail("nested path");leafWire(api,object[k],f,rootOmit.includes(k));}
   for(const a of n.aggregates??[]){
    const leaf=a.field===undefined?undefined:pathField(ir,ir.entities.find(x=>x.name===a.child),a.field);
    if(["sum","sumDistinct"].includes(a.function)&&leaf?.type==="decimal")decimalScalar(api,top[a.name]);else scalar(api,top[a.name],"integer");
   }
   for(const c of n.collections??[]){
    const arr=resolve(api,top[c.name]),inner=ir.entities.find(x=>x.name===c.child);
    if(arr?.type!=="array"||(c.mode!=="all"?arr.maxItems!==inner.maxCardinality?.maximum:own(arr,"maxItems")))fail("nested collection wire shape");
    const items=c.fields.map(path=>[path.split(".").at(-1),pathField(ir,inner,path)]),skip=omitKeys(n.name+"."+c.name+".");
    const item=shape(api,arr.items,items.map(([k])=>k),skip);
    for(const [k,f] of items)leafWire(api,item[k],f,skip.includes(k));
   }
   continue;
  }
  const envelope=shape(api,result,page?[m.envelope,m.count]:[m.envelope]);
  let record=envelope[m.envelope];
  if(page){
   scalar(api,envelope[m.count],"integer");
   const arr=resolve(api,record);
   if(arr?.type!=="array"||Object.keys(arr).some(k=>!["type","items","description","title"].includes(k)))fail("array shape");
   record=arr.items;
  }
  const fields=shape(api,record,[...m.fields,...(e.resourceTags?[e.resourceTags.name]:[]),...(e.resourceMembership?[e.resourceMembership.member,e.resourceMembership.count]:[]),...(m.aggregates??[]).map(a=>a.name),...(m.collections??[]).map(c=>c.name),...(m.nested??[]).map(x=>x.name),...(m.related?[m.related.name]:[]),...(m.collection?[m.collection.name]:[]),...(m.through?[m.through.name]:[]),...(m.countRelation?[m.countRelation.name]:[]),...(m.principalMembership?[m.principalMembership.name]:[])]);
  if(e.resourceTags)assertResourceTagWire(api,fields[e.resourceTags.name],e.resourceTags);
  if(e.resourceMembership){scalar(api,fields[e.resourceMembership.member],"boolean");scalar(api,fields[e.resourceMembership.count],"integer");}
  if(m.principalMembership)scalar(api,fields[m.principalMembership.name],"boolean");
  if(m.countRelation)scalar(api,fields[m.countRelation.name],"integer");
  for(const n of m.fields){
   const f=e.fields.find(x=>x.name===n);
   // Protected projections use the typed leaf rules; public ones keep theirs.
   if(guarded)leafWire(api,fields[n],f);else assertProjectedScalar(api,fields[n],f);
  }
  if(m.related){
   const target=ir.entities.find(x=>x.name===e.fields.find(f=>f.name===m.related.reference).reference.target);
   const nested=shape(api,fields[m.related.name],[...m.related.fields,...(m.related.principalField?[m.related.principalField]:[])]);
   if(m.related.principalField)scalar(api,nested[m.related.principalField],"boolean");
   if(graph.plans.get(op.name)?.principalIssuer==="local-account"){
    accountRelationshipPlans(ir,api);
    for(const n of m.related.fields)leafWire(api,nested[n],target.fields.find(f=>f.name===n));
   }else for(const n of m.related.fields)assertProjectedScalar(api,nested[n],target.fields.find(f=>f.name===n));
  }
  // Public S13 collection: bounded, plain fields.
  if(m.collection){
   const c=m.collection,child=ir.entities.find(x=>x.name===c.child),arr=resolve(api,fields[c.name]);
   if(arr?.type!=="array"||arr.maxItems!==child.maxCardinality.maximum||Object.keys(arr).some(k=>!["type","items","maxItems","description","title"].includes(k)))fail("bounded collection wire shape");
   const item=shape(api,arr.items,c.fields);
   for(const n of c.fields)scalar(api,item[n],child.fields.find(f=>f.name===n).type==="int32"?"integer":"string");
  }
  // A nested selected row is an object or null with its leaves and collections.
  for(const n of m.nested??[]){
   const child=ir.entities.find(x=>x.name===n.child),v=resolve(api,fields[n.name]);
   const branch=Array.isArray(v?.anyOf)&&v.anyOf.length===2&&v.anyOf.some(x=>resolve(api,x)?.type==="null")?v.anyOf.find(x=>resolve(api,x)?.type!=="null"):undefined;
   if(!branch)fail("nested object or null");
   const leaves=n.fields.map(path=>[path.split(".").at(-1),pathField(ir,child,path)]),ownOmit=omitKeys(n.name+".");
   const object=shape(api,branch,[...leaves.map(([k])=>k),...(n.collections??[]).map(c=>c.name),...(n.aggregates??[]).map(a=>a.name)],ownOmit);
   for(const a of n.aggregates??[]){
    const leaf=a.field===undefined?undefined:pathField(ir,ir.entities.find(x=>x.name===a.child),a.field);
    if(["sum","sumDistinct"].includes(a.function)&&leaf?.type==="decimal")decimalScalar(api,object[a.name]);else scalar(api,object[a.name],"integer");
   }
   for(const [k,f] of leaves){
    if(!f)fail("nested path");
    leafWire(api,object[k],f,ownOmit.includes(k));
   }
   for(const c of n.collections??[]){
    const arr=resolve(api,object[c.name]),inner=ir.entities.find(x=>x.name===c.child);
    if(arr?.type!=="array"||(c.mode!=="all"?arr.maxItems!==inner.maxCardinality?.maximum:own(arr,"maxItems")))fail("nested collection wire shape");
    const items=c.fields.map(path=>[path.split(".").at(-1),pathField(ir,inner,path)]),skip=omitKeys(n.name+"."+c.name+".");
    const item=shape(api,arr.items,items.map(([k])=>k),skip);
    for(const [k,f] of items)leafWire(api,item[k],f,skip.includes(k));
   }
  }
  // Protected collections: bounded by the child's maximum, or explicitly unbounded.
  for(const c of m.collections??[]){
   const child=ir.entities.find(x=>x.name===c.child),arr=resolve(api,fields[c.name]);
   const bounded=c.mode!=="all";
   if(arr?.type!=="array"||(bounded?arr.maxItems!==child.maxCardinality?.maximum:own(arr,"maxItems"))||Object.keys(arr).some(k=>!["type","items","maxItems","description","title"].includes(k)))fail("bounded collection wire shape");
   // Wire keys are the last path segment; a path reads through one reference.
   const leaves=c.fields.map(n=>{const [a,b]=n.split(".");const target=b===undefined?child:ir.entities.find(e=>e.name===child.fields.find(f=>f.name===a)?.reference?.target);return [b??a,target?.fields.find(f=>f.name===(b??a))];});
   const item=shape(api,arr.items,leaves.map(([k])=>k));
   for(const [k,f] of leaves){
    if(!f)fail("collection path");
    leafWire(api,item[k],f);
   }
  }
  for(const a of m.aggregates??[]){
   const leaf=a.field===undefined?undefined:pathField(ir,ir.entities.find(x=>x.name===a.child),a.field);
   if(["sum","sumDistinct"].includes(a.function)&&leaf?.type==="decimal")decimalScalar(api,fields[a.name]);
   else scalar(api,fields[a.name],"integer");
  }
  if(m.through){
   const c=m.through,link=ir.entities.find(x=>x.name===c.link),target=ir.entities.find(x=>x.name===link.fields.find(f=>f.name===c.targetReference).reference.target),arr=resolve(api,fields[c.name]);
   const full=c.mode==="scalarAll";
   if(arr?.type!=="array"||(full?own(arr,"maxItems"):arr.maxItems!==link.maxCardinality.maximum)||
      Object.keys(arr).some(k=>!["type","items","maxItems","description","title"].includes(k)))fail("junction cardinality wire shape");
   if(scalarJunction(c))scalar(api,arr.items,target.fields.find(f=>f.name===c.fields[0]).type==="int32"?"integer":"string");
   else{
    const item=shape(api,arr.items,c.fields);
    for(const n of c.fields)scalar(api,item[n],target.fields.find(f=>f.name===n).type==="int32"?"integer":"string");
   }
  }
 }
 for(const op of ir.operations.filter(o=>graph.plans.get(o.name)?.mutation)){
  const e=ir.entities.find(x=>x.name===op.entity),target=ir.operations.find(o=>o.name===op.respondWith),m=target.responseMapping;
  const endpoint=api?.paths?.[op.path]?.[wireMethod(op).toLowerCase()];
  const response=endpoint?.responses?.[op.behavior.kind==="create"?"201":"200"]?.content?.["application/json"]?.schema;
  const root=shape(api,response,[m.envelope]);
  const props=shape(api,root[m.envelope],[...m.fields,m.related.name,...(e.resourceTags?[e.resourceTags.name]:[]),...(e.resourceMembership?[e.resourceMembership.member,e.resourceMembership.count]:[])]);
  if(e.resourceTags)assertResourceTagWire(api,props[e.resourceTags.name],e.resourceTags);
  if(e.resourceMembership){scalar(api,props[e.resourceMembership.member],"boolean");scalar(api,props[e.resourceMembership.count],"integer");}
  for(const n of m.fields)assertProjectedScalar(api,props[n],e.fields.find(f=>f.name===n));
  const account=ir.entities.find(x=>x.name===e.fields.find(f=>f.name===m.related.reference).reference.target);
  const nested=shape(api,props[m.related.name],[...m.related.fields,m.related.principalField]);
  for(const n of m.related.fields)leafWire(api,nested[n],account.fields.find(f=>f.name===n));
  scalar(api,nested[m.related.principalField],"boolean");
  if(graph.plans.get(op.name).membership){
    const params=endpoint?.parameters??[];
    if(endpoint?.requestBody||params.length!==1||params[0].in!=="path"||params[0].name!==e.resourceAlias.field||params[0].required!==true||resolve(api,params[0].schema)?.type!=="string")fail("resource membership wire input");
    continue;
  }
  let body=endpoint?.requestBody?.content?.["application/json"]?.schema;
  if(endpoint?.requestBody?.required!==true)fail("mutation body required");
  if(op.requestEnvelope)body=shape(api,body,[op.requestEnvelope])[op.requestEnvelope];
  const tags=op.behavior.kind==="create"||e.resourceTags&&op.editFields?.includes(e.resourceTags.name)?e.resourceTags:undefined;
  const names=op.behavior.kind==="create"?e.fields.filter(f=>!f.ownerManaged&&!f.serverTimestamp&&f.name!==e.publicIdentity&&f.name!==e.resourceAlias.field).map(f=>f.name):(op.editFields??[op.behavior.field]).filter(n=>n!==tags?.name);
  const input=shape(api,body,[...names,...(tags?[tags.name]:[])],op.editFields??(tags?[tags.name]:[]));
  if(tags)assertResourceTagWire(api,input[tags.name],tags);
  for(const n of names){const f=e.fields.find(x=>x.name===n),v=resolve(api,input[n]);if(v?.type!=="string"||v.minLength!==f.minLength||v.maxLength!==f.maxLength||v.nullable||v.anyOf||v.oneOf||v.allOf||v.pattern||v.enum)fail("mutation input bounds");}
 }
 return graph;
}
