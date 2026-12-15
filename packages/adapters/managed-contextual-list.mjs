/** Internal candidate: relationship-scoped discovery with bounded keyset pages.
 * Reuses the closed create/read/transition profile and its exact projection.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualLifecycle} from "./managed-contextual-create.mjs";
const fail=m=>{throw Error("Unsupported managed contextual list: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+s.replaceAll("'","''")+"'";
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const MAX_LISTS=4;
const isList=o=>o.behavior?.kind==="managedContextList"||o.managedContextualList!==undefined;
export function bindManagedContextualList(ir,spec){
 if(!(shape(spec,"entity,maximum,operation")||shape(spec,"entity,maximum,operation,when"))||![spec.entity,spec.operation].every(id)||!Number.isInteger(spec.maximum)||spec.maximum<1||spec.maximum>100)fail("bounded descriptor");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextList"||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401,403"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.filter(isList).length>MAX_LISTS||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected list");
 const rest={...ir,operations:ir.operations.filter(o=>!isList(o))},lifecycle=bindManagedContextualLifecycle(rest),read=lifecycle.profile.reads[0],identity=bindManagedIdentity(ir);
 if(!identity||lifecycle.profile.reads.length!==1||read.entity!==spec.entity||!lifecycle.creates.length)fail("matching protected lifecycle");
 if(op.capability==="public"||op.capability===identity.administration||op.capability!==read.gate)fail("same read authority, no independent listing bypass");
 // An optional server-side filter on a declared choice field (for example the state of the request graph).
 let when;
 if(spec.when!==undefined){
  const entity=ir.entities.find(e=>e.name===read.entity),field=entity?.fields.find(f=>f.name===spec.when?.field);
  if(!shape(spec.when,"field,values")||!id(spec.when.field)||!field?.choices?.length||field.name===read.key||field.reference||field.nullable||!field.required||
     !Array.isArray(spec.when.values)||!spec.when.values.length||spec.when.values.length>8||new Set(spec.when.values).size!==spec.when.values.length||
     !spec.when.values.every(v=>typeof v==="string"&&field.choices.some(c=>c.value===v)))fail("declared choice filter");
  when={field:field.name,values:[...spec.when.values]};
 }
 return {profile:"managed-contextual-list-candidate/v1",entity:read.entity,key:read.key,operation:op.name,gate:read.gate,
   rules:read.rules.map(r=>({...r})),fields:[...read.fields],maximum:spec.maximum,...(when?{when}:{}),readiness:"candidate-only"};
}
// withTable creates the shared audit table once; withIndexes the resource indexes once per resource. The operation check names every list of the contract.
export function managedContextualListSql(ir,spec,{withTable=true,withIndexes=withTable,auditOperations,auditMaximum}={}){
 const p=bindManagedContextualList(ir,spec),name="pia_context_list_"+snake(p.operation);
 const operations=auditOperations??ir.operations.filter(isList).map(o=>o.name);
 if(name.length>63)fail("SQL identifier length");
 const table="public."+q(p.entity),key=q(p.key),has=g=>"(decision->'capabilities') ? "+lit(g);
 const grant=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ")+(p.when?") AND (r."+q(p.when.field)+"::text IN ("+p.when.values.map(lit).join(",")+")":"");
 const projection=p.fields.map(n=>lit(n)+",r."+q(n)).join(",");
 const table_=[
  ...(withIndexes?[...new Set(p.rules.map(r=>r.reference))].map((r,i)=>"CREATE INDEX "+q("pia_ctx_list_"+snake(p.entity)+"_"+i)+" ON "+table+" ("+q(r)+","+key+");"):[]),
  ...(withTable?[
  "CREATE TABLE public.protocolia_context_list_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation"+(operations.length===1?"="+lit(operations[0]):" IN ("+operations.map(lit).join(",")+")")+"), returned_count integer NOT NULL CHECK(returned_count BETWEEN 0 AND "+(auditMaximum??Math.max(...operations.map(n=>ir.operations.find(o=>o.name===n).managedContextualList?.maximum??p.maximum)))+"), returned_keys jsonb NOT NULL CHECK(jsonb_typeof(returned_keys)='array' AND jsonb_array_length(returned_keys)=returned_count));",
  "REVOKE ALL ON TABLE public.protocolia_context_list_event FROM PUBLIC;"]:[])];
 const schema=[...table_,
  "CREATE FUNCTION public."+name+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_after text; v_limit integer; v_count integer:=0; v_next text; v_last text; v_records jsonb:='[]'::jsonb; v_keys jsonb:='[]'::jsonb; row_data record;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE(("+has(p.gate)+") AND ("+grant+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT (p_input ? 'limit') OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k) WHERE x.k NOT IN ('after','limit')) OR jsonb_typeof(p_input->'limit') IS DISTINCT FROM 'number' OR (p_input->>'limit') !~ '^[1-9][0-9]{0,2}$' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " v_limit:=(p_input->>'limit')::integer;\n"+
  " IF v_limit>"+p.maximum+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF p_input ? 'after' THEN IF jsonb_typeof(p_input->'after') IS DISTINCT FROM 'string' OR (p_input->>'after') !~ "+lit(uuid)+" THEN RETURN jsonb_build_object('status',400); END IF; v_after:=p_input->>'after'; END IF;\n"+
  " FOR row_data IN SELECT r."+key+" AS opaque_key,jsonb_build_object("+projection+") AS item FROM "+table+" r WHERE (v_after IS NULL OR r."+key+">v_after) AND ("+predicate+") ORDER BY r."+key+" LIMIT v_limit+1 FOR SHARE LOOP\n"+
  "   IF v_count=v_limit THEN v_next:=v_last; EXIT; END IF;\n"+
  "   v_count:=v_count+1; v_last:=row_data.opaque_key; v_records:=v_records||jsonb_build_array(row_data.item); v_keys:=v_keys||jsonb_build_array(row_data.opaque_key);\n"+
  " END LOOP;\n"+
  " INSERT INTO public.protocolia_context_list_event(at_seconds,actor_id,operation,returned_count,returned_keys) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',"+lit(p.operation)+",v_count,v_keys);\n"+
  " RETURN jsonb_build_object('status',200,'record',jsonb_strip_nulls(jsonb_build_object('records',v_records,'next',v_next)));\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+name+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:name,pending:["source-audit-mapping"]};
}

export function bindManagedContextualDiscovery(ir){
 const candidates=ir.operations.filter(o=>o.behavior?.kind==="managedContextList"||o.managedContextualList!==undefined);
 if(candidates.length>MAX_LISTS||candidates.some(o=>o.behavior?.kind!=="managedContextList"||o.managedContextualList?.operation!==o.name||o.managedContextualRead!==undefined||o.managedContextualTransition!==undefined||o.managedContextualCreate!==undefined))fail("exact list operation binding");
 const lists=candidates.map(o=>bindManagedContextualList(ir,o.managedContextualList));
 const lifecycleIr=candidates.length?{...ir,operations:ir.operations.filter(o=>!candidates.includes(o))}:ir;
 return {lists,lifecycleIr,lifecycle:bindManagedContextualLifecycle(lifecycleIr)};
}
export function assertManagedContextualListSchema(ir,name,api){
 const p=bindManagedContextualDiscovery(ir).lists.find(x=>x.operation===name);
 if(!p)fail("unbound list");
 const e=ir.entities.find(x=>x.name===p.entity),op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
 const object=(x,keys,required)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required,required)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed page DTO");return s.properties;};
 const cursor=x=>{const s=resolve(x);if(s?.type!=="string"||s.minLength!==36||s.maxLength!==36||s.pattern!=="^[0-9a-f-]+$")fail("opaque cursor");};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401,403")fail("closed list HTTP schema");
 const input=object(ep.requestBody.content?.["application/json"]?.schema,["after","limit"],["limit"]);
 cursor(input.after);const limit=resolve(input.limit);
 if(limit?.type!=="integer"||limit.minimum!==1||limit.maximum!==p.maximum)fail("exact page limit");
 const output=object(ep.responses["200"]?.content?.["application/json"]?.schema,["records","next"],["records"]);
 cursor(output.next);const records=resolve(output.records);
 if(records?.type!=="array"||records.maxItems!==p.maximum)fail("bounded page array");
 const fields=object(records.items,p.fields,p.fields);
 for(const n of p.fields){
  const f=e.fields.find(x=>x.name===n),s=resolve(fields[n]);
  if(!s||s.type!==(f.type==="int32"?"integer":"string")||s.minLength!==f.minLength||s.maxLength!==f.maxLength||s.pattern!==f.pattern||s.minimum!==f.min||s.maximum!==f.max||
    (f.choices?!same(s.enum,f.choices.map(c=>c.value)):s.enum!==undefined))fail("exact read projection");
 }
 return p;
}
