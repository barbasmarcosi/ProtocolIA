/** Managed catalog: administered reference records of a managed application.
 *
 * A catalog resource holds records that do not belong to an account (for
 * example hospitals or drug codes). It has an opaque generated identity, one
 * unique natural key and closed typed scalar fields, and no reference. Five
 * families act on it, each bound to one operation and one held capability:
 *  - create {values}                     -> 201 record; a natural key clash is 409
 *  - view   {target}                     -> 200 record, or 404
 *  - list   {limit, after?}              -> 200 page by identity, at most `maximum`
 *  - edit   {target, expected, values}   -> 200 record; a stale expectation or key clash is 409
 *  - delete {target, expected}           -> 204; a stale expectation or a referencing record is 409
 * Authority, validation, locking and audit run in one database function per
 * operation, and every call that succeeds is written to the family's audit
 * table, which the transaction log may read.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";
const fail=m=>{throw Error("Unsupported managed catalog: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const uuidField=f=>f&&f.type==="string"&&f.required&&!f.nullable&&f.minLength===36&&f.maxLength===36&&!f.pattern&&!f.choices;
export const CATALOG_KEY="managedCatalog";
export const CATALOG_KINDS=Object.freeze({catalog_create:"managedCatalogCreate",catalog_view:"managedCatalogView",catalog_list:"managedCatalogList",catalog_edit:"managedCatalogEdit",catalog_delete:"managedCatalogDelete"});
export const CATALOG_STATUSES=Object.freeze({catalog_create:[201,400,401,403,409],catalog_view:[200,400,401,403,404],catalog_list:[200,400,401,403],catalog_edit:[200,400,401,403,404,409],catalog_delete:[204,400,401,403,404,409]});
const PREFIX={catalog_create:"pia_catalog_create_",catalog_view:"pia_catalog_view_",catalog_list:"pia_catalog_list_",catalog_edit:"pia_catalog_edit_",catalog_delete:"pia_catalog_delete_"};
export const CATALOG_FUNCTION_PATTERNS=Object.freeze(Object.fromEntries(Object.entries(PREFIX).map(([f,p])=>[f,"^"+p+"[a-z][a-z0-9_]*$"])));
const familyOf=o=>Object.keys(CATALOG_KINDS).find(f=>CATALOG_KINDS[f]===o.behavior?.kind);
export const isCatalogOp=o=>familyOf(o)!==undefined||o[CATALOG_KEY]!==undefined;
export const CATALOG_MAXIMUM=100;
// Stored text bound for catalog values: reference descriptions (iTrust2 drugs allow 1024).
export const CATALOG_TEXT_MAXIMUM=1024;

// The record shape of a catalog entity: identity, natural key and scalar values.
function catalogEntity(ir,name,identity){
 const e=ir.entities.find(x=>x.name===name);
 if(!e||e.name===identity.entity||e.account||e.managedIdentity||!id(e.publicIdentity)||Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
    !Array.isArray(e.fields)||e.fields.length<2||e.fields.length>32||!e.fields.every(f=>id(f.name))||new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length)fail("bounded catalog resource");
 const pk=e.fields.find(f=>f.name===e.publicIdentity);
 if(!uuidField(pk)||!pk.unique||pk.reference)fail("opaque catalog identity");
 const others=e.fields.filter(f=>f!==pk);
 if(others.some(f=>f.reference))fail("a catalog record references nothing");
 const keys=others.filter(f=>f.unique);
 if(keys.length!==1)fail("exactly one unique natural key");
 const values=others.map(f=>contextualValue(f.unique?{...f,unique:false}:f,CATALOG_TEXT_MAXIMUM));
 if(values.some(v=>!v))fail("closed scalar catalog fields");
 return {entity:e.name,key:e.publicIdentity,natural:keys[0].name,fields:values};
}

function bindOne(ir,family,spec,identity){
 const keys=family==="catalog_list"?"entity,maximum,operation":"entity,operation";
 if(!shape(spec,keys)||!id(spec.entity)||!id(spec.operation))fail("closed descriptor");
 if(family==="catalog_list"&&(!Number.isInteger(spec.maximum)||spec.maximum<1||spec.maximum>CATALOG_MAXIMUM))fail("bounded list maximum");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!==CATALOG_KINDS[family]||op[CATALOG_KEY]!==spec||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!==CATALOG_STATUSES[family].join(",")||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith)fail("closed protected "+family+" operation");
 if(op.capability==="public"||!identity.roles.some(r=>r.capabilities.includes(op.capability)))fail("held protected authority for "+op.name);
 const record=catalogEntity(ir,spec.entity,identity);
 return {profile:"managed-"+family.replace("_","-")+"/v1",family,operation:op.name,gate:op.capability,...record,
  ...(family==="catalog_list"?{maximum:spec.maximum}:{}),
  eligible:identity.roles.filter(r=>r.capabilities.includes(op.capability)).map(r=>r.role),readiness:"candidate-only"};
}

// Every catalog operation of the contract, by family. A catalog resource
// carries only catalog operations and at most one operation per family.
export function bindManagedCatalogs(ir){
 const plans=Object.fromEntries(Object.keys(CATALOG_KINDS).map(f=>[f,[]]));
 const ops=ir.operations.filter(isCatalogOp);
 if(!ops.length)return plans;
 const identity=bindManagedIdentity(ir);
 if(!identity)fail("managed issuer");
 for(const o of ops){
  const family=familyOf(o);
  if(!family||o[CATALOG_KEY]?.operation!==o.name)fail("exact catalog operation binding for "+o.name);
  plans[family].push(bindOne(ir,family,o[CATALOG_KEY],identity));
 }
 const all=Object.values(plans).flat();
 for(const e of new Set(all.map(p=>p.entity))){
  if(ir.operations.some(o=>o.entity===e&&!isCatalogOp(o)))fail("a catalog resource carries only catalog operations");
  for(const f of Object.keys(plans))if(plans[f].filter(p=>p.entity===e).length>1)fail("one "+f+" operation on "+e);
  if(!plans.catalog_create.some(p=>p.entity===e))fail("a catalog resource is created through its own operation");
 }
 if(new Set(all.map(p=>snake(p.operation))).size!==all.length)fail("unique SQL functions");
 return plans;
}
export const withoutCatalogs=ir=>({...ir,operations:ir.operations.filter(o=>!isCatalogOp(o))});

const has=g=>"(decision->'capabilities') ? "+lit(g);
const closedKeys=(required,optional=[])=>"p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'"+(required.length?" OR NOT (p_input ?& ARRAY["+required.map(lit).join(",")+"])":"")+
 " OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k)"+(required.length+optional.length?" WHERE x.k NOT IN ("+[...required,...optional].map(lit).join(",")+")":"")+")";
const target="jsonb_typeof(p_input->'target')='string' AND (p_input->>'target') ~ "+lit(uuid);
const now="floor(extract(epoch FROM clock_timestamp()))::bigint";
const head=(p,declare)=>"CREATE FUNCTION public."+fn(p)+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
 "DECLARE decision jsonb;"+declare+"\nBEGIN\n"+
 " decision:=public.pia_managed_access(p_digest,false);\n"+
 " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
 " IF NOT COALESCE("+has(p.gate)+",false) THEN RETURN jsonb_build_object('status',403); END IF;\n";
const fn=p=>PREFIX[p.family]+snake(p.operation);
const projection=(p,row="r")=>"jsonb_build_object("+[p.key,...p.fields.map(f=>f.name)].map(n=>lit(n)+","+row+"."+q(n)).join(",")+")";
const names=p=>p.fields.map(f=>lit(f.name)).join(",");
const closedObject=(p,o)=>"jsonb_typeof(p_input->"+lit(o)+")='object' AND (p_input->"+lit(o)+") ?& ARRAY["+names(p)+"] AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(p_input->"+lit(o)+") AS x(k) WHERE x.k NOT IN ("+names(p)+"))";
const typedObject=(p,o)=>p.fields.map(f=>contextualValueTyped(f,"p_input->"+lit(o)+"->"+lit(f.name))).join(" AND ");
const validValues=p=>p.fields.map(f=>contextualValueBounded(f,"p_input->'values'->"+lit(f.name))).join(" AND ");
const stale=p=>p.fields.map(f=>contextualValueCurrent(f,"v_row."+q(f.name))+" IS DISTINCT FROM p_input->'expected'->"+lit(f.name)).join(" OR ");
const audit=(p,resource)=>" INSERT INTO public.protocolia_context_"+p.family+"_event(at_seconds,actor_id,resource_id,operation) VALUES("+now+",decision->>'account',"+resource+","+lit(p.operation)+");\n";
const check=(p,o)=>" IF NOT COALESCE(("+closedObject(p,o)+") AND ("+typedObject(p,o)+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n";

function body(p){
 const table="public."+q(p.entity);
 switch(p.family){
  case "catalog_create":return head(p," v_key text; v_record jsonb;")+
   " IF "+closedKeys(["values"])+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+check(p,"values")+
   " IF NOT COALESCE("+validValues(p)+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " v_key:=gen_random_uuid()::text;\n"+
   " INSERT INTO "+table+"("+[p.key,...p.fields.map(f=>f.name)].map(q).join(",")+") VALUES(v_key,"+p.fields.map(f=>contextualValueStored(f,"p_input->'values'")).join(",")+") ON CONFLICT ("+q(p.natural)+") DO NOTHING;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',409); END IF;\n"+
   audit(p,"v_key")+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=v_key;\n"+
   " RETURN jsonb_build_object('status',201,'record',v_record);\n";
  case "catalog_view":return head(p," v_record jsonb;")+
   " IF "+closedKeys(["target"])+" OR NOT COALESCE("+target+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target' FOR SHARE;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
   audit(p,"p_input->>'target'")+
   " RETURN jsonb_build_object('status',200,'record',v_record);\n";
  case "catalog_list":return head(p," v_limit integer; v_records jsonb; v_next text;")+
   " IF "+closedKeys(["limit"],["after"])+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " IF NOT COALESCE(jsonb_typeof(p_input->'limit')='number' AND (p_input->'limit')::text ~ '^[0-9]{1,3}$',false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " v_limit:=(p_input->>'limit')::integer;\n"+
   " IF v_limit<1 OR v_limit>"+p.maximum+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " IF p_input ? 'after' AND NOT COALESCE(jsonb_typeof(p_input->'after')='string' AND (p_input->>'after') ~ "+lit(uuid)+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " SELECT COALESCE(jsonb_agg(x.record ORDER BY x.k),'[]'::jsonb) INTO v_records FROM (SELECT r."+q(p.key)+" AS k,"+projection(p)+" AS record FROM "+table+" r WHERE NOT (p_input ? 'after') OR r."+q(p.key)+" COLLATE \"C\" > (p_input->>'after') COLLATE \"C\" ORDER BY r."+q(p.key)+" COLLATE \"C\" LIMIT v_limit+1) x;\n"+
   " IF jsonb_array_length(v_records)>v_limit THEN v_records:=v_records-v_limit; v_next:=v_records->(v_limit-1)->>"+lit(p.key)+"; END IF;\n"+
   audit(p,"NULL")+
   " RETURN jsonb_build_object('status',200,'record',jsonb_build_object('records',v_records)||CASE WHEN v_next IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('next',v_next) END);\n";
  case "catalog_edit":return head(p," v_row record; v_record jsonb;")+
   " IF "+closedKeys(["target","expected","values"])+" OR NOT COALESCE("+target+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   check(p,"values")+check(p,"expected")+
   " IF NOT COALESCE("+validValues(p)+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target' FOR UPDATE;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
   " IF "+stale(p)+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+
   " BEGIN\n  UPDATE "+table+" SET "+p.fields.map(f=>q(f.name)+"="+contextualValueStored(f,"p_input->'values'")).join(",")+" WHERE "+q(p.key)+"=p_input->>'target';\n"+
   " EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object('status',409);\n END;\n"+
   audit(p,"p_input->>'target'")+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target';\n"+
   " RETURN jsonb_build_object('status',200,'record',v_record);\n";
  case "catalog_delete":return head(p," v_row record;")+
   " IF "+closedKeys(["target","expected"])+" OR NOT COALESCE("+target+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   check(p,"expected")+
   " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target' FOR UPDATE;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
   " IF "+stale(p)+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+
   // A record another record still references is kept: the restrictive reference decides, not the caller.
   " BEGIN\n  DELETE FROM "+table+" WHERE "+q(p.key)+"=p_input->>'target';\n"+
   " EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object('status',409);\n END;\n"+
   audit(p,"p_input->>'target'")+
   " RETURN jsonb_build_object('status',204);\n";
 }
}

// SQL for one catalog operation. Each family owns one audit table, created by
// its first operation, whose closed check names every operation of the family.
export function managedCatalogSql(ir,family,name,{withTable=true,auditOperations}={}){
 const p=bindManagedCatalogs(ir)[family]?.find(x=>x.operation===name);
 if(!p)fail("unbound "+family);
 const audited=auditOperations??bindManagedCatalogs(ir)[family].map(x=>x.operation);
 if(fn(p).length>63)fail("SQL identifier length");
 const events="public.protocolia_context_"+p.family+"_event";
 const schema=[
  ...(withTable?["CREATE TABLE "+events+" (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+audited.map(lit).join(",")+")));",
   "REVOKE ALL ON TABLE "+events+" FROM PUBLIC;"]:[]),
  ...(p.family==="catalog_create"?["CREATE INDEX pia_catalog_order_"+snake(p.entity)+" ON public."+q(p.entity)+" ("+q(p.key)+" COLLATE \"C\");"]:[]),
  body(p)+"END; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn(p)+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn(p),lockOrder:["identity","session","resource"]};
}

// Exact OpenAPI shape of each family, checked before any SQL is emitted.
function assertSchema(ir,family,name,api){
 const p=bindManagedCatalogs(ir)[family]?.find(x=>x.operation===name);
 if(!p)fail("unbound "+family);
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(x,keys,required=keys)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required??[],required)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed "+family+" DTO");return s.properties??{};};
 const statuses=CATALOG_STATUSES[family].map(String).sort().join(",");
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==statuses)fail("closed "+family+" HTTP schema");
 const opaque=(x,what)=>{const t=resolve(x);if(t?.type!=="string"||t.minLength!==36||t.maxLength!==36||t.pattern!=="^[0-9a-f-]+$")fail("opaque "+what);};
 const values=x=>{const props=object(x,p.fields.map(f=>f.name));for(const f of p.fields)if(!contextualValueSchemaMatches(f,resolve(props[f.name])))fail("exact catalog field "+f.name);};
 const record=x=>{const props=object(x,[p.key,...p.fields.map(f=>f.name)]);opaque(props[p.key],"catalog identity");for(const f of p.fields)if(!contextualValueSchemaMatches(f,resolve(props[f.name])))fail("exact catalog field "+f.name);};
 const input=ep.requestBody.content?.["application/json"]?.schema;
 const success=String(CATALOG_STATUSES[family][0]);
 switch(family){
  case "catalog_create":{const i=object(input,["values"]);values(i.values);record(ep.responses[success]?.content?.["application/json"]?.schema);break;}
  case "catalog_view":{const i=object(input,["target"]);opaque(i.target,"catalog selector");record(ep.responses[success]?.content?.["application/json"]?.schema);break;}
  case "catalog_list":{
   const i=object(input,["after","limit"],["limit"]);opaque(i.after,"list cursor");
   const l=resolve(i.limit);if(l?.type!=="integer"||l.minimum!==1||l.maximum!==p.maximum)fail("bounded list window");
   const page=object(ep.responses[success]?.content?.["application/json"]?.schema,["records","next"],["records"]);
   const rs=resolve(page.records);if(rs?.type!=="array"||rs.maxItems!==p.maximum)fail("bounded catalog page");
   record(rs.items);opaque(page.next,"list cursor");break;}
  case "catalog_edit":{const i=object(input,["target","expected","values"]);opaque(i.target,"catalog selector");values(i.expected);values(i.values);record(ep.responses[success]?.content?.["application/json"]?.schema);break;}
  case "catalog_delete":{const i=object(input,["target","expected"]);opaque(i.target,"catalog selector");values(i.expected);if(ep.responses["204"]?.content)fail("empty delete answer");break;}
 }
 return p;
}
export const assertManagedCatalogSchema=(family)=>(ir,name,api)=>assertSchema(ir,family,name,api);
