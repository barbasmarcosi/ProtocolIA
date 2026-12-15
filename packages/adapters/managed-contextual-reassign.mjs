/** Contextual reassignment of one identity reference: the holder of a declared relational
 * scope hands the resource to another eligible identity, with compare-and-set on the current
 * reference, an optional state precondition and a fixed lock order (identity, then resource).
 * Composes the verified edit/discovery/lifecycle surface instead of a generic PATCH.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualSurface} from "./managed-contextual-edit.mjs";
const fail=m=>{throw Error("Unsupported managed contextual reassignment: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const STATUSES="204,400,401,403,404,409";
function bindOne(ir,spec,surface){
 const keys=spec&&Object.prototype.hasOwnProperty.call(spec,"when")?"concurrency,entity,operation,reference,rules,when":"concurrency,entity,operation,reference,rules";
 if(!shape(spec,keys)||!id(spec.entity)||!id(spec.operation)||!id(spec.reference)||spec.concurrency!=="compareReference")fail("closed descriptor with explicit concurrency policy");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextReassign"||!Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!==STATUSES||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected reassignment");
 const lifecycle=surface.discovery.lifecycle,profile=lifecycle.profile,read=profile.reads[0],identity=bindManagedIdentity(ir);
 if(!identity||profile.reads.length!==1||read.entity!==spec.entity)fail("matching protected read");
 const entity=ir.entities.find(e=>e.name===spec.entity),field=entity.fields.find(f=>f.name===spec.reference);
 // The moved reference must be one that grants read access, so the recipient gains exactly that scope.
 const grant=read.rules.find(r=>r.reference===spec.reference);
 if(!field||!grant||field.reference?.target!==identity.entity||field.nullable||!field.required)fail("reference must be a relational read scope on the identity");
 if(!Array.isArray(spec.rules)||!spec.rules.length||spec.rules.length>read.rules.length||new Set(spec.rules.map(r=>r.capability)).size!==spec.rules.length||
    spec.rules.some(r=>!shape(r,"capability,reference")||!read.rules.some(x=>x.capability===r.capability&&x.reference===r.reference)))fail("reassignment scope must be an existing relational read scope");
 const otherGates=[...profile.transitions.map(p=>p.gate),...lifecycle.creates.map(p=>p.gate),...surface.edits.map(p=>p.gate)];
 if(op.capability==="public"||op.capability===identity.administration||op.capability===read.gate||read.rules.some(r=>r.capability===op.capability)||otherGates.includes(op.capability)||
    ir.operations.some(o=>o.behavior.kind==="managedLogout"&&o.capability===op.capability)||
    !spec.rules.every(r=>identity.roles.some(role=>[op.capability,read.gate,r.capability].every(g=>role.capabilities.includes(g)))))fail("separate reassignment authority held with each declared relational scope");
 const eligible=identity.roles.filter(r=>[read.gate,grant.capability].every(g=>r.capabilities.includes(g))).map(r=>r.role);
 if(!eligible.length)fail("eligible recipient roles");
 let when;
 if(spec.when!==undefined){
  if(!shape(spec.when,"field,values")||!id(spec.when.field)||!Array.isArray(spec.when.values)||!spec.when.values.length||new Set(spec.when.values).size!==spec.when.values.length)fail("closed state precondition");
  const f=entity.fields.find(x=>x.name===spec.when.field);
  if(!f||f.type!=="string"||!f.required||f.nullable||!f.choices||f.name===spec.reference||spec.when.values.some(v=>!f.choices.some(c=>c.value===v)))fail("state precondition must name declared enum values");
  when={field:f.name,values:[...spec.when.values]};
 }
 return {profile:"managed-contextual-reassign/v1",entity:entity.name,key:entity.publicIdentity,operation:op.name,gate:op.capability,readGate:read.gate,
  reference:field.name,grant:{...grant},rules:spec.rules.map(r=>({...r})),eligible,...(when?{when}:{}),concurrency:"compareReference",
  identity:{entity:identity.entity,key:identity.identity,role:identity.roleField,enabled:identity.enabledField},readiness:"candidate-only"};
}
export function bindManagedContextualRelations(ir){
 const candidates=ir.operations.filter(o=>o.behavior?.kind==="managedContextReassign"||o.managedContextualReassign!==undefined);
 if(candidates.length>4||candidates.some(o=>o.behavior?.kind!=="managedContextReassign"||o.managedContextualReassign?.operation!==o.name||
    ["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit"].some(k=>o[k]!==undefined)))fail("exact reassignment operation binding");
 const surfaceIr=candidates.length?{...ir,operations:ir.operations.filter(o=>!candidates.includes(o))}:ir;
 const surface=bindManagedContextualSurface(surfaceIr);
 const reassigns=candidates.map(o=>bindOne(ir,o.managedContextualReassign,surface));
 if(new Set(reassigns.map(p=>snake(p.operation))).size!==reassigns.length)fail("unique SQL functions");
 return {reassigns,surfaceIr,surface};
}
export function managedContextualReassignSql(ir,name,{withTable=true,auditOperations}={}){
 const relations=bindManagedContextualRelations(ir),p=relations.reassigns.find(x=>x.operation===name);
 if(!p)fail("unbound reassignment");
 const fn="pia_context_reassign_"+snake(p.operation);
 if(fn.length>63)fail("SQL identifier length");
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const table="public."+q(p.entity),key=q(p.key),ref=q(p.reference),a=p.identity,accounts="public."+q(a.entity);
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ");
 const allowed=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const auditCheck=(auditOperations??relations.reassigns.map(e=>e.operation)).map(lit).join(",");
 const schema=[
  ...(withTable?["CREATE TABLE public.protocolia_context_reassign_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+auditCheck+")), from_id text NOT NULL CHECK(from_id ~ "+lit(uuid)+"), to_id text NOT NULL CHECK(to_id ~ "+lit(uuid)+"), CHECK(from_id<>to_id));",
   "REVOKE ALL ON TABLE public.protocolia_context_reassign_event FROM PUBLIC;"]:[]),
  "CREATE FUNCTION public."+fn+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_key text; v_to text; v_expected text; v_row record; v_eligible boolean;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE(("+has(p.gate)+") AND ("+has(p.readGate)+") AND ("+allowed+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR NOT (p_input ?& ARRAY['target','expected','to']) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k) WHERE x.k NOT IN ('target','expected','to')) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT COALESCE(jsonb_typeof(p_input->'target')='string' AND jsonb_typeof(p_input->'expected')='string' AND jsonb_typeof(p_input->'to')='string' AND (p_input->>'target') ~ "+lit(uuid)+" AND (p_input->>'expected') ~ "+lit(uuid)+" AND (p_input->>'to') ~ "+lit(uuid)+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " v_key:=p_input->>'target'; v_expected:=p_input->>'expected'; v_to:=p_input->>'to';\n"+
  // Fixed lock order shared with contextual creation: recipient identity (shared), then the resource (exclusive).
  " PERFORM 1 FROM "+accounts+" WHERE "+q(a.key)+"=v_to AND "+q(a.enabled)+"=1 AND "+q(a.role)+" IN ("+p.eligible.map(lit).join(",")+") FOR SHARE;\n"+
  " v_eligible:=FOUND;\n"+
  " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+key+"=v_key AND ("+predicate+") FOR UPDATE;\n"+
  // Missing and foreign resources are indistinguishable and precede any recipient answer.
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
  (p.when?" IF v_row."+q(p.when.field)+" IS NULL OR v_row."+q(p.when.field)+"::text NOT IN ("+p.when.values.map(lit).join(",")+") THEN RETURN jsonb_build_object('status',409); END IF;\n":"")+
  " IF v_row."+ref+" IS DISTINCT FROM v_expected OR v_to=v_expected OR NOT v_eligible THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  " UPDATE "+table+" SET "+ref+"=v_to WHERE "+key+"=v_key;\n"+
  " INSERT INTO public.protocolia_context_reassign_event(at_seconds,actor_id,resource_id,operation,from_id,to_id) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',v_key,"+lit(p.operation)+",v_expected,v_to);\n"+
  " RETURN jsonb_build_object('status',204);\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn,lockOrder:["identity","resource"],pending:["source-audit-mapping"]};
}
export function managedContextualReassignsSql(ir){
 return bindManagedContextualRelations(ir).reassigns.map((p,i)=>managedContextualReassignSql(ir,p.operation,{withTable:i===0}));
}
export function assertManagedContextualReassignSchema(ir,name,api){
 const p=bindManagedContextualRelations(ir).reassigns.find(x=>x.operation===name);
 if(!p)fail("unbound reassignment");
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==STATUSES||ep.responses["204"]?.content)fail("closed reassignment HTTP schema");
 const input=resolve(ep.requestBody.content?.["application/json"]?.schema),keys=["target","expected","to"];
 if(input?.type!=="object"||!same(Object.keys(input.properties??{}),keys)||!same(input.required,keys)||input.additionalProperties!==undefined&&input.additionalProperties!==false)fail("closed reassignment DTO");
 for(const k of keys){const s=resolve(input.properties[k]);if(s?.type!=="string"||s.minLength!==36||s.maxLength!==36||s.pattern!=="^[0-9a-f-]+$"||s.enum!==undefined)fail("opaque reassignment selectors");}
 return p;
}
