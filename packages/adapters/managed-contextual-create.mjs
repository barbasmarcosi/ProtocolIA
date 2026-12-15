/** Bounded contextual creation candidate. Generated through the closed lifecycle profile;
 * native acceptance pending.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualProfile} from "./managed-contextual-transition.mjs";
import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";
const fail=m=>{throw Error("Unsupported managed contextual create: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+s.replaceAll("'","''")+"'";
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
export function bindManagedContextualCreate(ir,spec){
 if(!shape(spec,"actor,assignee,entity,initial,inputs,operation")||!id(spec.entity)||!id(spec.operation)||
    !shape(spec.actor,"capability,reference")||!shape(spec.assignee,"capability,reference")||!shape(spec.initial,"field,value")||
    ![spec.actor.reference,spec.assignee.reference,spec.initial.field].every(id)||
    spec.actor.reference===spec.assignee.reference||spec.actor.capability===spec.assignee.capability)fail("closed descriptor");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextCreate"||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="201,400,401,403,409"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.filter(o=>o.behavior?.kind==="managedContextCreate"||o.managedContextualCreate!==undefined).length!==1||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected create");
 const rest={...ir,operations:ir.operations.filter(o=>o!==op)},profile=bindManagedContextualProfile(rest),read=profile.reads[0],identity=bindManagedIdentity(ir);
 if(!identity||profile.reads.length!==1||read.entity!==spec.entity||!profile.transitions.length||
    [spec.actor,spec.assignee].some(rule=>!read.rules.some(r=>r.capability===rule.capability&&r.reference===rule.reference)))fail("matching relational lifecycle");
 if(op.capability==="public"||op.capability===identity.administration||op.capability===read.gate||read.rules.some(r=>r.capability===op.capability)||profile.transitions.some(p=>p.gate===op.capability)||
    ir.operations.some(o=>o.behavior.kind==="managedLogout"&&o.capability===op.capability)||
    !identity.roles.some(r=>[read.gate,spec.actor.capability,op.capability].every(g=>r.capabilities.includes(g))))fail("separate create authority");
 const eligible=identity.roles.filter(r=>[read.gate,spec.assignee.capability].every(g=>r.capabilities.includes(g))).map(r=>r.role);
 if(!eligible.length)fail("eligible recipient roles");
 const entity=ir.entities.find(e=>e.name===spec.entity),field=entity.fields.find(f=>f.name===spec.initial.field);
 if(!field?.choices?.some(c=>c.value===spec.initial.value)||!profile.transitions.some(p=>p.field===field.name&&p.from===spec.initial.value)||profile.transitions.some(p=>p.field!==field.name||p.to===spec.initial.value))fail("initial state must be an entry to the declared graph");
 if(!Array.isArray(spec.inputs)||!spec.inputs.length||spec.inputs.length>6||!spec.inputs.every(id)||new Set(spec.inputs).size!==spec.inputs.length)fail("bounded input fields");
 const reserved=[entity.publicIdentity,spec.actor.reference,spec.assignee.reference,field.name];
 // Inputs are typed scalars (bounded or patterned text, bounded int32, declared enum); every other column is server-owned.
 const fields=spec.inputs.map(n=>reserved.includes(n)?null:contextualValue(entity.fields.find(f=>f.name===n)));
 if(fields.some(f=>!f)||entity.fields.length!==reserved.length+fields.length||new Set([...reserved,...spec.inputs]).size!==entity.fields.length)fail("complete closed creation field mapping");
 return {profile:"managed-contextual-create-candidate/v1",entity:entity.name,key:entity.publicIdentity,operation:op.name,gate:op.capability,readGate:read.gate,
   actor:{...spec.actor},assignee:{...spec.assignee},initial:{...spec.initial},inputs:fields.map(f=>({...f,...(f.values?{values:[...f.values]}:{})})),identity:{entity:identity.entity,key:identity.identity,role:identity.roleField,enabled:identity.enabledField},eligible,readiness:"candidate-only"};
}
export function managedContextualCreateSql(ir,spec,{withTable=true,auditOperations}={}){
 const p=bindManagedContextualCreate(ir,spec),audited=auditOperations??[p.operation],name="pia_context_create_"+snake(p.operation);
 if(name.length>63)fail("SQL identifier length");
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const table="public."+q(p.entity),key=q(p.key),a=p.identity,accounts="public."+q(a.entity);
 const inputKeys=p.inputs.map(x=>lit(x.name)).concat(lit(p.assignee.reference));
 const typed=p.inputs.map(x=>contextualValueTyped(x,"p_input->"+lit(x.name))).join(" AND ");
 const bounded=p.inputs.map(x=>contextualValueBounded(x,"p_input->"+lit(x.name))).join(" AND ");
 const columns=[p.key,p.actor.reference,p.assignee.reference,p.initial.field,...p.inputs.map(x=>x.name)].map(q).join(",");
 const values=["v_key","decision->>'account'","v_assignee",lit(p.initial.value),...p.inputs.map(x=>contextualValueStored(x,"p_input"))].join(",");
 const schema=[
 ...(withTable?["CREATE TABLE public.protocolia_context_create_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), assignee_id text NOT NULL CHECK(assignee_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation"+(audited.length===1?"="+lit(audited[0]):" IN ("+audited.map(lit).join(",")+")")+"));",
 "REVOKE ALL ON TABLE public.protocolia_context_create_event FROM PUBLIC;"]:[]),
 "CREATE FUNCTION public."+name+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
 "DECLARE decision jsonb; v_key text; v_assignee text;\nBEGIN\n"+
 " decision:=public.pia_managed_access(p_digest,false);\n"+
 " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
 " IF NOT COALESCE(("+has(p.gate)+") AND ("+has(p.readGate)+") AND ("+has(p.actor.capability)+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
 " IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 " IF NOT (p_input ?& ARRAY["+inputKeys.join(",")+"]) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k) WHERE x.k NOT IN ("+inputKeys.join(",")+")) OR jsonb_typeof(p_input->"+lit(p.assignee.reference)+") IS DISTINCT FROM 'string' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 // Types are checked before bounds so that no cast is attempted on a value of another JSON type.
 " IF NOT COALESCE(("+typed+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 " IF NOT COALESCE(("+bounded+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 " v_assignee:=p_input->>"+lit(p.assignee.reference)+";\n"+
 " IF v_assignee !~ "+lit(uuid)+" OR v_assignee=decision->>'account' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 " PERFORM 1 FROM "+accounts+" WHERE "+q(a.key)+"=v_assignee AND "+q(a.enabled)+"=1 AND "+q(a.role)+" IN ("+p.eligible.map(lit).join(",")+") FOR SHARE;\n"+
 " IF NOT FOUND THEN RETURN jsonb_build_object('status',409); END IF;\n"+
 " v_key:=gen_random_uuid()::text;\n"+
 " INSERT INTO "+table+"("+columns+") VALUES("+values+");\n"+
 " INSERT INTO public.protocolia_context_create_event(at_seconds,actor_id,resource_id,assignee_id,operation) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',v_key,v_assignee,"+lit(p.operation)+");\n"+
 " RETURN jsonb_build_object('status',201,'record',jsonb_build_object("+lit(p.key)+",v_key));\nEND; $pia$;",
 "REVOKE ALL ON FUNCTION public."+name+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:name,pending:["native-concurrency-and-lock-order","native-rollback","source-audit-mapping"]};
}

export function bindManagedContextualLifecycle(ir){
 const candidates=ir.operations.filter(o=>o.behavior?.kind==="managedContextCreate"||o.managedContextualCreate!==undefined);
 if(candidates.length>1||candidates.some(o=>o.behavior?.kind!=="managedContextCreate"||o.managedContextualCreate?.operation!==o.name||o.managedContextualRead!==undefined||o.managedContextualTransition!==undefined))fail("exact create operation binding");
 const creates=candidates.map(o=>bindManagedContextualCreate(ir,o.managedContextualCreate));
 const transitionIr=candidates.length?{...ir,operations:ir.operations.filter(o=>!candidates.includes(o))}:ir;
 return {creates,transitionIr,profile:bindManagedContextualProfile(transitionIr)};
}
export function assertManagedContextualCreateSchema(ir,name,api){
 const p=bindManagedContextualLifecycle(ir).creates.find(x=>x.operation===name);
 if(!p)fail("unbound creation");
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(x,keys)=>{const s=resolve(x);if(s?.type!=="object"||Object.keys(s.properties??{}).sort().join(",")!==[...keys].sort().join(",")||!Array.isArray(s.required)||[...s.required].sort().join(",")!==[...keys].sort().join(",")||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed wire object");return s.properties;};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="201,400,401,403,409")fail("closed creation HTTP schema");
 const inputs=object(ep.requestBody.content?.["application/json"]?.schema,[p.assignee.reference,...p.inputs.map(x=>x.name)]);
 const selector=resolve(inputs[p.assignee.reference]);
 if(selector?.type!=="string"||selector.minLength!==36||selector.maxLength!==36||selector.pattern!=="^[0-9a-f-]+$")fail("opaque recipient selector");
 for(const x of p.inputs)if(!contextualValueSchemaMatches(x,resolve(inputs[x.name])))fail("exact input bounds");
 const receipt=resolve(object(ep.responses["201"]?.content?.["application/json"]?.schema,[p.key])[p.key]);
 if(receipt?.type!=="string"||receipt.minLength!==36||receipt.maxLength!==36||receipt.pattern!==undefined||receipt.enum!==undefined)fail("opaque key-only receipt");
 return p;
}
