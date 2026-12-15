/** Account profile: one record per managed account, read and written by its owner account.
 *
 * A profile resource holds exactly one record per account, bound by a unique
 * restrictive reference to the managed identity (the owner). Two families act
 * on it, each with an explicit scope:
 *  - "self": the caller's own profile; the request names no account.
 *  - {roles:[...]}: the profile of any account whose role is listed; the
 *    request names the account. The grant is bounded by the owner's role, never
 *    by a client-supplied record key.
 * A profile read returns the declared projection. A profile upsert creates the
 * record when it is absent and no expectation is sent, or updates it when the
 * sent expectation equals the stored values; any other combination is a 409.
 * Authority, validation, locking and audit run in one database function.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";
const fail=m=>{throw Error("Unsupported managed contextual profile: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const uuidField=f=>f&&f.type==="string"&&f.required&&!f.nullable&&f.minLength===36&&f.maxLength===36&&!f.pattern&&!f.choices;
export const PROFILE_KINDS=Object.freeze({profile:"managedContextProfile",upsert:"managedContextUpsert"});
export const PROFILE_KEYS=Object.freeze({profile:"managedContextualProfile",upsert:"managedContextualUpsert"});
const STATUSES={profile:"200,400,401,403,404",upsert:"200,400,401,403,404,409"};
const isProfileOp=o=>Object.entries(PROFILE_KINDS).some(([f,k])=>o.behavior?.kind===k||o[PROFILE_KEYS[f]]!==undefined);

function bindOne(ir,family,spec){
 const keys=family==="upsert"?"concurrency,entity,fields,operation,owner,scope":"entity,fields,operation,owner,scope";
 if(!shape(spec,keys)||!id(spec.entity)||!id(spec.operation)||!id(spec.owner)||(family==="upsert"&&spec.concurrency!=="compareEdited"))fail("closed descriptor");
 const identity=bindManagedIdentity(ir);
 if(!identity)fail("managed issuer");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!==PROFILE_KINDS[family]||op[PROFILE_KEYS[family]]!==spec||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!==STATUSES[family]||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith)fail("closed protected "+family+" operation");
 const e=ir.entities.find(x=>x.name===spec.entity);
 if(!e||e.name===identity.entity||e.account||e.managedIdentity||!id(e.publicIdentity)||Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
    !Array.isArray(e.fields)||e.fields.length>32||!e.fields.every(f=>id(f.name))||new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length)fail("bounded profile resource");
 const field=n=>e.fields.find(f=>f.name===n),pk=field(e.publicIdentity),owner=field(spec.owner);
 if(!uuidField(pk)||!pk.unique||pk.reference)fail("opaque profile identity");
 if(!uuidField(owner)||owner.name===pk.name||!owner.unique||!shape(owner.reference,"onDelete,target")||owner.reference.target!==identity.entity||owner.reference.onDelete!=="restrict")fail("one unique restrictive owner reference to the managed identity");
 // Every other column is a typed scalar the owner's profile carries; there is no second relationship.
 const values=e.fields.filter(f=>f!==pk&&f!==owner).map(f=>contextualValue(f));
 if(!values.length||values.some(v=>!v))fail("closed scalar profile fields");
 if(op.capability==="public"||op.capability===identity.administration||!identity.roles.some(r=>r.capabilities.includes(op.capability)))fail("held protected authority");
 let scope;
 if(spec.scope==="self")scope="self";
 else if(shape(spec.scope,"roles")&&Array.isArray(spec.scope.roles)&&spec.scope.roles.length&&new Set(spec.scope.roles).size===spec.scope.roles.length&&
    spec.scope.roles.every(r=>identity.roles.some(x=>x.role===r)))scope={roles:[...spec.scope.roles]};
 else fail("explicit self or owner-role scope");
 if(scope!=="self"&&scope.roles.some(r=>identity.roles.find(x=>x.role===r).capabilities.includes(identity.administration)))fail("administrators' profiles are never in a role scope");
 if(!Array.isArray(spec.fields)||!spec.fields.length||spec.fields.length>16||new Set(spec.fields).size!==spec.fields.length||!spec.fields.every(id))fail("bounded field list");
 const byName=new Map(values.map(v=>[v.name,v]));
 if(spec.fields.some(n=>!byName.has(n)))fail("fields must be the profile's scalar fields");
 // An upsert creates complete records, so it writes every profile field.
 if(family==="upsert"&&!same(spec.fields,[...byName.keys()]))fail("an upsert writes every profile field");
 return {profile:"managed-contextual-"+family+"/v1",family,entity:e.name,key:e.publicIdentity,owner:owner.name,operation:op.name,gate:op.capability,scope,
  fields:spec.fields.map(n=>({...byName.get(n),...(byName.get(n).values?{values:[...byName.get(n).values]}:{})})),
  ...(family==="upsert"?{concurrency:"compareEdited"}:{}),
  identity:{entity:identity.entity,key:identity.identity,role:identity.roleField},
  eligible:scope==="self"?identity.roles.filter(r=>r.capabilities.includes(op.capability)).map(r=>r.role):[...scope.roles],readiness:"candidate-only"};
}

// Every profile operation of the contract, reads before upserts. A profile
// resource carries no record-keyed contextual operation, and each family
// declares at most one operation per scope kind on a resource.
export function bindManagedContextualProfiles(ir){
 const ops=ir.operations.filter(isProfileOp);
 const plans={profile:[],upsert:[]};
 for(const o of ops){
  const family=Object.keys(PROFILE_KINDS).find(f=>o.behavior?.kind===PROFILE_KINDS[f]);
  if(!family||Object.values(PROFILE_KEYS).filter(k=>o[k]!==undefined).length!==1||o[PROFILE_KEYS[family]]?.operation!==o.name)fail("exact profile operation binding for "+o.name);
  plans[family].push(bindOne(ir,family,o[PROFILE_KEYS[family]]));
 }
 const all=[...plans.profile,...plans.upsert];
 for(const e of new Set(all.map(p=>p.entity))){
  if(ir.operations.some(o=>o.entity===e&&!isProfileOp(o)))fail("a profile resource carries only profile operations");
  for(const f of ["profile","upsert"]){const mine=plans[f].filter(p=>p.entity===e);
   if(mine.filter(p=>p.scope==="self").length>1||mine.filter(p=>p.scope!=="self").length>1)fail("one "+f+" per scope kind on "+e);}
  if(new Set(all.filter(p=>p.entity===e).map(p=>p.owner)).size!==1)fail("one owner reference per profile resource");
 }
 if(new Set(all.map(p=>snake(p.operation))).size!==all.length)fail("unique SQL functions");
 return plans;
}
export const withoutProfiles=ir=>({...ir,operations:ir.operations.filter(o=>!isProfileOp(o))});

const has=g=>"(decision->'capabilities') ? "+lit(g);
// Resolves v_target: the caller, or a listed-role account named by p_input->'account' (locked shared, identity first).
function target(p){
 if(p.scope==="self")return " v_target:=decision->>'account';\n";
 const a=p.identity;
 return " PERFORM 1 FROM public."+q(a.entity)+" WHERE "+q(a.key)+"=p_input->>'account' AND "+q(a.role)+" IN ("+p.scope.roles.map(lit).join(",")+") FOR SHARE;\n"+
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n v_target:=p_input->>'account';\n";
}
const selector=p=>p.scope==="self"?[]:["account"];
const closedKeys=(required,optional=[])=>"p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'"+(required.length?" OR NOT (p_input ?& ARRAY["+required.map(lit).join(",")+"])":"")+
 " OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k)"+(required.length+optional.length?" WHERE x.k NOT IN ("+[...required,...optional].map(lit).join(",")+")":"")+")";
const account="jsonb_typeof(p_input->'account')='string' AND (p_input->>'account') ~ "+lit(uuid);

// audit: {withTable, operations} — the shared audit table is created once; its check names every operation of the family.
export function managedContextualProfileSql(ir,name,{withTable=true,auditOperations}={}){
 const p=bindManagedContextualProfiles(ir).profile.find(x=>x.operation===name);
 if(!p)fail("unbound profile read");
 const fn="pia_context_profile_"+snake(p.operation),audited=auditOperations??bindManagedContextualProfiles(ir).profile.map(x=>x.operation);
 if(fn.length>63)fail("SQL identifier length");
 const table="public."+q(p.entity),projection=p.fields.map(f=>lit(f.name)+",r."+q(f.name)).join(",");
 const keys=selector(p);
 const schema=[
  ...(withTable?["CREATE TABLE public.protocolia_context_profile_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), owner_id text NOT NULL CHECK(owner_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+audited.map(lit).join(",")+")));",
   "REVOKE ALL ON TABLE public.protocolia_context_profile_event FROM PUBLIC;"]:[]),
  "CREATE FUNCTION public."+fn+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_target text; v_key text; v_record jsonb;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE("+has(p.gate)+",false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF "+closedKeys(keys)+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  (keys.length?" IF NOT COALESCE("+account+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n":"")+
  target(p)+
  " SELECT r."+q(p.key)+",jsonb_build_object("+projection+") INTO v_key,v_record FROM "+table+" r WHERE r."+q(p.owner)+"=v_target FOR SHARE;\n"+
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
  " INSERT INTO public.protocolia_context_profile_event(at_seconds,actor_id,resource_id,owner_id,operation) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',v_key,v_target,"+lit(p.operation)+");\n"+
  " RETURN jsonb_build_object('status',200,'record',v_record);\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn,lockOrder:["identity","session","owner","resource"]};
}

export function managedContextualUpsertSql(ir,name,{withTable=true,auditOperations}={}){
 const p=bindManagedContextualProfiles(ir).upsert.find(x=>x.operation===name);
 if(!p)fail("unbound profile upsert");
 const fn="pia_context_upsert_"+snake(p.operation),audited=auditOperations??bindManagedContextualProfiles(ir).upsert.map(x=>x.operation);
 if(fn.length>63)fail("SQL identifier length");
 const table="public."+q(p.entity),names=p.fields.map(f=>lit(f.name)).join(",");
 const closed=o=>"jsonb_typeof(p_input->"+lit(o)+")='object' AND (p_input->"+lit(o)+") ?& ARRAY["+names+"] AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(p_input->"+lit(o)+") AS x(k) WHERE x.k NOT IN ("+names+"))";
 const typed=o=>p.fields.map(f=>contextualValueTyped(f,"p_input->"+lit(o)+"->"+lit(f.name))).join(" AND ");
 const valid=p.fields.map(f=>contextualValueBounded(f,"p_input->'values'->"+lit(f.name))).join(" AND ");
 const current=f=>contextualValueCurrent(f,"v_row."+q(f.name));
 const differs=p.fields.map(f=>current(f)+" IS DISTINCT FROM p_input->'expected'->"+lit(f.name)).join(" OR ");
 const changed=p.fields.map(f=>"CASE WHEN "+current(f)+" IS DISTINCT FROM p_input->'values'->"+lit(f.name)+" THEN jsonb_build_array("+lit(f.name)+") ELSE '[]'::jsonb END").join("||");
 const set=p.fields.map(f=>q(f.name)+"="+contextualValueStored(f,"p_input->'values'")).join(",");
 const columns=[p.key,p.owner,...p.fields.map(f=>f.name)].map(q).join(",");
 const inserted=["v_key","v_target",...p.fields.map(f=>contextualValueStored(f,"p_input->'values'"))].join(",");
 const projection=p.fields.map(f=>lit(f.name)+",r."+q(f.name)).join(",");
 const keys=[...selector(p),"values"];
 const schema=[
  ...(withTable?["CREATE TABLE public.protocolia_context_upsert_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), owner_id text NOT NULL CHECK(owner_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+audited.map(lit).join(",")+")), created boolean NOT NULL, changed_fields jsonb NOT NULL CHECK(jsonb_typeof(changed_fields)='array'));",
   "REVOKE ALL ON TABLE public.protocolia_context_upsert_event FROM PUBLIC;"]:[]),
  "CREATE FUNCTION public."+fn+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_target text; v_key text; v_changed jsonb; v_created boolean:=false; v_row record; v_record jsonb;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE("+has(p.gate)+",false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF "+closedKeys(keys,["expected"])+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  (selector(p).length?" IF NOT COALESCE("+account+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n":"")+
  " IF NOT COALESCE(("+closed("values")+") AND ("+typed("values")+") AND ("+valid+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF p_input ? 'expected' AND NOT COALESCE(("+closed("expected")+") AND ("+typed("expected")+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  target(p)+
  " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+q(p.owner)+"=v_target FOR UPDATE;\n"+
  " IF NOT FOUND THEN\n"+
  // Absent profile: only a request without expectation creates it; a concurrent creation answers 409.
  "  IF p_input ? 'expected' THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  "  v_key:=gen_random_uuid()::text;\n"+
  "  INSERT INTO "+table+"("+columns+") VALUES("+inserted+") ON CONFLICT ("+q(p.owner)+") DO NOTHING;\n"+
  "  IF NOT FOUND THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  "  v_created:=true; v_changed:=jsonb_build_array("+names+");\n"+
  " ELSE\n"+
  "  IF NOT (p_input ? 'expected') OR "+differs+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  "  v_key:=v_row."+q(p.key)+"; v_changed:="+changed+";\n"+
  "  UPDATE "+table+" SET "+set+" WHERE "+q(p.key)+"=v_key;\n"+
  " END IF;\n"+
  " INSERT INTO public.protocolia_context_upsert_event(at_seconds,actor_id,resource_id,owner_id,operation,created,changed_fields) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',v_key,v_target,"+lit(p.operation)+",v_created,v_changed);\n"+
  " SELECT jsonb_build_object("+projection+") INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=v_key;\n"+
  " RETURN jsonb_build_object('status',200,'record',v_record);\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn,lockOrder:["identity","session","owner","resource"]};
}

function assertSchema(ir,family,name,api){
 const p=bindManagedContextualProfiles(ir)[family].find(x=>x.operation===name);
 if(!p)fail("unbound "+family);
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(x,keys,required=keys)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required??[],required)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed "+family+" DTO");return s.properties??{};};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==STATUSES[family])fail("closed "+family+" HTTP schema");
 const keys=[...selector(p),...(family==="upsert"?["expected","values"]:[])];
 const input=object(ep.requestBody.content?.["application/json"]?.schema,keys,keys.filter(k=>k!=="expected"));
 if(p.scope!=="self"){const t=resolve(input.account);if(t?.type!=="string"||t.minLength!==36||t.maxLength!==36||t.pattern!=="^[0-9a-f-]+$")fail("opaque account selector");}
 const scalars=x=>{const props=object(x,p.fields.map(f=>f.name));for(const f of p.fields)if(!contextualValueSchemaMatches(f,resolve(props[f.name])))fail("exact profile field "+f.name);};
 if(family==="upsert"){scalars(input.expected);scalars(input.values);}
 scalars(ep.responses["200"]?.content?.["application/json"]?.schema);
 return p;
}
export const assertManagedContextualProfileSchema=(ir,name,api)=>assertSchema(ir,"profile",name,api);
export const assertManagedContextualUpsertSchema=(ir,name,api)=>assertSchema(ir,"upsert",name,api);
