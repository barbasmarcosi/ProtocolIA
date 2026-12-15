/** Bounded contextual state graph. Explicit source/target states,
 * live managed identity and restrictive relation scopes. Generated candidate,
 * not native acceptance.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualReads} from "./managed-contextual-read.mjs";
const fail=m=>{throw Error("Unsupported managed contextual transition: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+s.replaceAll("'","''")+"'";
const state=s=>typeof s==="string"&&/^[a-z][a-z0-9_-]{0,39}$/.test(s);
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
function bindOne(ir,spec,readIr){
 if(!shape(spec,"entity,field,from,operation,rules,to")||![spec.entity,spec.field,spec.operation].every(id)||!state(spec.from)||!state(spec.to)||spec.from===spec.to)fail("closed descriptor");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextTransition"||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="204,400,401,403,404,409"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected transition");
 // The composite binder removes only explicitly declared candidates and
 // validates each one independently. Generic resource routes remain visible.
 const plans=bindManagedContextualReads(readIr);
 if(plans.length!==1||plans[0].entity!==spec.entity)fail("matching protected read");
 const read=plans[0],identity=bindManagedIdentity(ir),entity=ir.entities.find(e=>e.name===spec.entity);
 const field=entity.fields.find(f=>f.name===spec.field);
 if(!field||field.name===entity.publicIdentity||field.type!=="string"||!field.required||field.nullable||field.unique||field.reference||!Array.isArray(field.choices)||
    !field.choices.some(x=>x.value===spec.from)||!field.choices.some(x=>x.value===spec.to)||!read.fields.includes(field.name))fail("explicit observable enum state");
 if(!identity||op.capability===identity.administration||op.capability===read.gate||op.capability==="public"||read.rules.some(r=>r.capability===op.capability)||ir.operations.some(o=>o.behavior.kind==="managedLogout"&&o.capability===op.capability)||
    !Array.isArray(spec.rules)||!spec.rules.length||spec.rules.length>read.rules.length||
    new Set(spec.rules.map(r=>r.capability)).size!==spec.rules.length||
    spec.rules.some(r=>!shape(r,"capability,reference")||!read.rules.some(x=>x.capability===r.capability&&x.reference===r.reference)||
      !identity.roles.some(role=>[op.capability,read.gate,r.capability].every(g=>role.capabilities.includes(g)))))fail("separate write grant and existing relational scope");
 return {profile:"managed-contextual-transition-candidate/v1",entity:entity.name,key:entity.publicIdentity,operation:op.name,gate:op.capability,readGate:read.gate,
    field:field.name,from:spec.from,to:spec.to,rules:spec.rules.map(r=>({...r})),readiness:"candidate-only"};
}
export function bindManagedContextualTransition(ir,spec){
 // Internal standalone single-edge helper retained for isolated unit witnesses.
 // The production profile always requires descriptors on every operation.
 const ops=ir.operations.filter(o=>o.behavior?.kind==="managedContextTransition"||o.managedContextualTransition!==undefined);
 if(ops.length===1&&ops[0].managedContextualTransition===undefined&&ops[0].name===spec?.operation)
  return bindOne(ir,spec,{...ir,operations:ir.operations.filter(o=>o!==ops[0])});
 const p=bindManagedContextualProfile(ir).transitions.find(x=>x.operation===spec?.operation);
 const authored=ops.find(o=>o.name===spec?.operation)?.managedContextualTransition;
 if(!p||JSON.stringify(authored)!==JSON.stringify(spec))fail("unbound transition descriptor");
 return p;
}
export function managedContextualTransitionSql(ir,spec,{auditEdges}={}){
 const p=bindManagedContextualTransition(ir,spec),table="public."+q(p.entity),key=q(p.key),field=q(p.field);
 const bound=ir.operations.find(o=>o.name===p.operation).managedContextualTransition!==undefined;
 const edges=auditEdges??(bound?bindManagedContextualProfile(ir).transitions:[p]);
 const auditCheck=edges.map(e=>"(operation="+lit(e.operation)+" AND previous_state="+lit(e.from)+" AND next_state="+lit(e.to)+")").join(" OR ");
 const name="pia_context_transition_"+snake(p.operation);
 if(name.length>63)fail("SQL identifier length");
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ");
 const allowed=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const schema=[
  "CREATE TABLE public.protocolia_context_transition_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL, previous_state text NOT NULL, next_state text NOT NULL, CHECK ("+auditCheck+"));",
  "REVOKE ALL ON TABLE public.protocolia_context_transition_event FROM PUBLIC;",
  "CREATE FUNCTION public."+name+"(p_digest text,p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; previous text;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE(("+has(p.gate)+") AND ("+has(p.readGate)+") AND ("+allowed+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF p_key IS NULL OR p_key !~ "+lit(uuid)+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " SELECT r."+field+" INTO previous FROM "+table+" r WHERE r."+key+"=p_key AND ("+predicate+") FOR UPDATE;\n"+
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
  " IF previous IS DISTINCT FROM "+lit(p.from)+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  " UPDATE "+table+" SET "+field+"="+lit(p.to)+" WHERE "+key+"=p_key AND "+field+"="+lit(p.from)+";\n"+
  " IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Contextual state changed'; END IF;\n"+
  " INSERT INTO public.protocolia_context_transition_event(at_seconds,actor_id,resource_id,operation,previous_state,next_state) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',p_key,"+lit(p.operation)+",previous,"+lit(p.to)+");\n"+
  " RETURN jsonb_build_object('status',204);\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+name+"(text,text) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:name,lockOrder:["identity","session","resource"],pending:["native-concurrency-and-rollback","source-audit-mapping"]};
}

export function bindManagedContextualProfile(ir){
 const candidates=ir.operations.filter(o=>o.behavior?.kind==="managedContextTransition"||o.managedContextualTransition!==undefined);
 if(candidates.length>8||candidates.some(o=>o.behavior?.kind!=="managedContextTransition"||o.managedContextualTransition?.operation!==o.name||o.managedContextualRead!==undefined))fail("exact transition operation binding");
 const readIr=candidates.length?{...ir,operations:ir.operations.filter(o=>!candidates.includes(o))}:ir;
 const transitions=candidates.map(o=>bindOne(ir,o.managedContextualTransition,readIr));
 if(transitions.length&&(new Set(transitions.map(p=>p.entity+"."+p.field)).size!==1||
    new Set(transitions.map(p=>p.from+"->"+p.to)).size!==transitions.length||
    new Set(transitions.map(p=>snake(p.operation))).size!==transitions.length))fail("one state field, unique edges and SQL functions");
 return {reads:bindManagedContextualReads(readIr),transitions,readIr};
}
export function assertManagedContextualTransitionSchema(ir,name,api){
 const p=bindManagedContextualProfile(ir).transitions.find(x=>x.operation===name);
 if(!p)fail("unbound transition");
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="204,400,401,403,404,409"||Object.keys(ep.responses["204"]?.content??{}).length)fail("closed transition HTTP response");
 const s=resolve(ep.requestBody.content?.["application/json"]?.schema);
 if(s?.type!=="object"||Object.keys(s.properties??{}).join(",")!=="target"||!Array.isArray(s.required)||s.required.join(",")!=="target"||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed transition selector");
 const t=resolve(s.properties.target);
 if(t?.type!=="string"||t.minLength!==36||t.maxLength!==36||t.pattern!=="^[0-9a-f-]+$")fail("opaque transition selector");
 return p;
}
