/** Contextual attribute edit: explicit editable fields, relational write scope,
 * optional state precondition and compare-and-set concurrency on the edited values.
 * Composes the verified contextual discovery/lifecycle profile instead of a generic PATCH.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualDiscovery} from "./managed-contextual-list.mjs";
const fail=m=>{throw Error("Unsupported managed contextual edit: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const STATUSES="200,400,401,403,404,409";
function editable(entity,f,reserved){
 if(!f||reserved.includes(f.name)||f.reference||f.unique||f.nullable||!f.required||f.pattern||f.ownerManaged||f.readCapability)return null;
 if(f.type==="string"&&f.choices?.length)return {name:f.name,type:"enum",values:f.choices.map(c=>c.value)};
 if(f.type==="string"&&Number.isInteger(f.minLength)&&Number.isInteger(f.maxLength)&&f.minLength>=0&&f.maxLength>=f.minLength&&f.maxLength<=500)return {name:f.name,type:"string",min:f.minLength,max:f.maxLength};
 if(f.type==="int32"&&Number.isInteger(f.min)&&Number.isInteger(f.max)&&f.min<=f.max&&f.min>=-2147483648&&f.max<=2147483647)return {name:f.name,type:"int32",min:f.min,max:f.max};
 return null;
}
function bindOne(ir,spec,discovery){
 const keys=spec&&Object.prototype.hasOwnProperty.call(spec,"when")?"concurrency,entity,fields,operation,rules,when":"concurrency,entity,fields,operation,rules";
 if(!shape(spec,keys)||!id(spec.entity)||!id(spec.operation)||spec.concurrency!=="compareEdited")fail("closed descriptor with explicit concurrency policy");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextEdit"||!Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!==STATUSES||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected edit");
 const profile=discovery.lifecycle.profile,read=profile.reads[0],identity=bindManagedIdentity(ir);
 if(!identity||profile.reads.length!==1||read.entity!==spec.entity)fail("matching protected read");
 const entity=ir.entities.find(e=>e.name===spec.entity);
 if(!Array.isArray(spec.rules)||!spec.rules.length||spec.rules.length>read.rules.length||new Set(spec.rules.map(r=>r.capability)).size!==spec.rules.length||
    spec.rules.some(r=>!shape(r,"capability,reference")||!read.rules.some(x=>x.capability===r.capability&&x.reference===r.reference)))fail("edit scope must be an existing relational read scope");
 const otherGates=[...profile.transitions.map(p=>p.gate),...discovery.lifecycle.creates.map(p=>p.gate)];
 if(op.capability==="public"||op.capability===identity.administration||op.capability===read.gate||read.rules.some(r=>r.capability===op.capability)||otherGates.includes(op.capability)||
    ir.operations.some(o=>o.behavior.kind==="managedLogout"&&o.capability===op.capability)||
    !spec.rules.every(r=>identity.roles.some(role=>[op.capability,read.gate,r.capability].every(g=>role.capabilities.includes(g)))))fail("separate edit authority held with each declared relational scope");
 // Identity, relationships and the state graph are never editable through a generic edit.
 const stateFields=[...new Set(profile.transitions.map(p=>p.field))];
 const reserved=[entity.publicIdentity,...read.rules.map(r=>r.reference),...entity.fields.filter(f=>f.reference).map(f=>f.name),...stateFields,...(spec.when?[spec.when.field]:[])];
 if(!Array.isArray(spec.fields)||!spec.fields.length||spec.fields.length>8||!spec.fields.every(id)||new Set(spec.fields).size!==spec.fields.length)fail("bounded explicit field list");
 const fields=spec.fields.map(n=>{const f=editable(entity,entity.fields.find(x=>x.name===n),reserved);if(!f||!read.fields.includes(n))fail("field "+n+" is not an observable, non-identity, non-relationship scalar");return f;});
 let when;
 if(spec.when!==undefined){
  if(!shape(spec.when,"field,values")||!id(spec.when.field)||!Array.isArray(spec.when.values)||!spec.when.values.length||new Set(spec.when.values).size!==spec.when.values.length)fail("closed state precondition");
  const f=entity.fields.find(x=>x.name===spec.when.field);
  if(!f||f.type!=="string"||!f.required||f.nullable||!f.choices||spec.when.values.some(v=>!f.choices.some(c=>c.value===v)))fail("state precondition must name declared enum values");
  when={field:f.name,values:[...spec.when.values]};
 }
 return {profile:"managed-contextual-edit/v1",entity:entity.name,key:entity.publicIdentity,operation:op.name,gate:op.capability,readGate:read.gate,
  rules:spec.rules.map(r=>({...r})),fields,...(when?{when}:{}),concurrency:"compareEdited",projection:[...read.fields],readiness:"candidate-only"};
}
export function bindManagedContextualSurface(ir){
 const candidates=ir.operations.filter(o=>o.behavior?.kind==="managedContextEdit"||o.managedContextualEdit!==undefined);
 if(candidates.length>4||candidates.some(o=>o.behavior?.kind!=="managedContextEdit"||o.managedContextualEdit?.operation!==o.name||
    ["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList"].some(k=>o[k]!==undefined)))fail("exact edit operation binding");
 const discoveryIr=candidates.length?{...ir,operations:ir.operations.filter(o=>!candidates.includes(o))}:ir;
 const discovery=bindManagedContextualDiscovery(discoveryIr);
 const edits=candidates.map(o=>bindOne(ir,o.managedContextualEdit,discovery));
 if(new Set(edits.map(p=>snake(p.operation))).size!==edits.length)fail("unique SQL functions");
 return {edits,discoveryIr,discovery};
}
const jsonValue=(f,path)=>f.type==="int32"
 ?"(jsonb_typeof("+path+")='number' AND ("+path+")::text ~ '^-?[0-9]{1,10}$')"
 :"jsonb_typeof("+path+")='string'";
const bounded=(f,path)=>f.type==="int32"?"(("+path+")::text)::numeric BETWEEN "+f.min+" AND "+f.max
 :f.type==="enum"?"("+path+"#>>'{}') IN ("+f.values.map(lit).join(",")+")"
 :"char_length("+path+"#>>'{}') BETWEEN "+f.min+" AND "+f.max;
export function managedContextualEditSql(ir,name,{withTable=true}={}){
 const surface=bindManagedContextualSurface(ir),p=surface.edits.find(x=>x.operation===name);
 if(!p)fail("unbound edit");
 const fn="pia_context_edit_"+snake(p.operation);
 if(fn.length>63)fail("SQL identifier length");
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const table="public."+q(p.entity),key=q(p.key);
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ");
 const allowed=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const names=p.fields.map(f=>lit(f.name)).join(",");
 const closed=o=>"jsonb_typeof(p_input->"+lit(o)+")='object' AND (p_input->"+lit(o)+") ?& ARRAY["+names+"] AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(p_input->"+lit(o)+") AS x(k) WHERE x.k NOT IN ("+names+"))";
 const typed=o=>p.fields.map(f=>jsonValue(f,"p_input->"+lit(o)+"->"+lit(f.name))).join(" AND ");
 const valid=p.fields.map(f=>bounded(f,"p_input->'values'->"+lit(f.name))).join(" AND ");
 const current=f=>f.type==="int32"?"to_jsonb(v_row."+q(f.name)+")":"to_jsonb(v_row."+q(f.name)+"::text)";
 const differs=p.fields.map(f=>current(f)+" IS DISTINCT FROM p_input->'expected'->"+lit(f.name)).join(" OR ");
 const changed=p.fields.map(f=>"CASE WHEN "+current(f)+" IS DISTINCT FROM p_input->'values'->"+lit(f.name)+" THEN jsonb_build_array("+lit(f.name)+") ELSE '[]'::jsonb END").join("||");
 const set=p.fields.map(f=>q(f.name)+"="+(f.type==="int32"?"(p_input->'values'->>"+lit(f.name)+")::integer":"p_input->'values'->>"+lit(f.name))).join(",");
 const projection=p.projection.map(n=>lit(n)+",r."+q(n)).join(",");
 const auditCheck=surface.edits.map(e=>lit(e.operation)).join(",");
 const schema=[
  ...(withTable?["CREATE TABLE public.protocolia_context_edit_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+auditCheck+")), changed_fields jsonb NOT NULL CHECK(jsonb_typeof(changed_fields)='array'));",
   "REVOKE ALL ON TABLE public.protocolia_context_edit_event FROM PUBLIC;"]:[]),
  "CREATE FUNCTION public."+fn+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_key text; v_changed jsonb; v_row record; v_record jsonb;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE(("+has(p.gate)+") AND ("+has(p.readGate)+") AND ("+allowed+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR NOT (p_input ?& ARRAY['target','expected','values']) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k) WHERE x.k NOT IN ('target','expected','values')) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF jsonb_typeof(p_input->'target') IS DISTINCT FROM 'string' OR (p_input->>'target') !~ "+lit(uuid)+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT COALESCE(("+closed("expected")+") AND ("+closed("values")+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT COALESCE(("+typed("expected")+") AND ("+typed("values")+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT COALESCE(("+valid+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " v_key:=p_input->>'target';\n"+
  // Authorization and preconditions are evaluated on the locked row in this transaction.
  " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+key+"=v_key AND ("+predicate+") FOR UPDATE;\n"+
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
  (p.when?" IF v_row."+q(p.when.field)+" IS NULL OR v_row."+q(p.when.field)+"::text NOT IN ("+p.when.values.map(lit).join(",")+") THEN RETURN jsonb_build_object('status',409); END IF;\n":"")+
  " IF "+differs+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  " v_changed:="+changed+";\n"+
  " UPDATE "+table+" SET "+set+" WHERE "+key+"=v_key;\n"+
  " INSERT INTO public.protocolia_context_edit_event(at_seconds,actor_id,resource_id,operation,changed_fields) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',v_key,"+lit(p.operation)+",v_changed);\n"+
  " SELECT jsonb_build_object("+projection+") INTO v_record FROM "+table+" r WHERE r."+key+"=v_key;\n"+
  " RETURN jsonb_build_object('status',200,'record',v_record);\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn,lockOrder:["identity","session","resource"],pending:["source-audit-mapping"]};
}
export function managedContextualEditsSql(ir){
 return bindManagedContextualSurface(ir).edits.map((p,i)=>managedContextualEditSql(ir,p.operation,{withTable:i===0}));
}
export function assertManagedContextualEditSchema(ir,name,api){
 const p=bindManagedContextualSurface(ir).edits.find(x=>x.operation===name);
 if(!p)fail("unbound edit");
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post,entity=ir.entities.find(e=>e.name===p.entity);
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
 const object=(x,keys)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required,keys)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed edit DTO");return s.properties;};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==STATUSES)fail("closed edit HTTP schema");
 const input=object(ep.requestBody.content?.["application/json"]?.schema,["target","expected","values"]);
 const t=resolve(input.target);
 if(t?.type!=="string"||t.minLength!==36||t.maxLength!==36||t.pattern!=="^[0-9a-f-]+$")fail("opaque edit selector");
 const scalar=(s,f)=>{s=resolve(s);
  if(f.type==="int32"?s?.type!=="integer"||s.minimum!==f.min||s.maximum!==f.max:f.type==="enum"?s?.type!=="string"||!same(s.enum,f.values):s?.type!=="string"||s.minLength!==f.min||s.maxLength!==f.max||s.pattern!==undefined||s.enum!==undefined)fail("exact editable field "+f.name);};
 for(const part of ["expected","values"]){const props=object(input[part],p.fields.map(f=>f.name));for(const f of p.fields)scalar(props[f.name],f);}
 const out=object(ep.responses["200"]?.content?.["application/json"]?.schema,p.projection);
 for(const n of p.projection){const f=entity.fields.find(x=>x.name===n),s=resolve(out[n]);
  if(!s||s.type!==(f.type==="int32"?"integer":"string")||(f.choices?!same(s.enum,f.choices.map(c=>c.value)):s.enum!==undefined))fail("exact read projection");}
 return p;
}
