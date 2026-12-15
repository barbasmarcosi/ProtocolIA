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
export function bindManagedContextualList(ir,spec){
 if(!shape(spec,"entity,maximum,operation")||![spec.entity,spec.operation].every(id)||!Number.isInteger(spec.maximum)||spec.maximum<1||spec.maximum>100)fail("bounded descriptor");
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextList"||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401,403"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.filter(o=>o.behavior?.kind==="managedContextList"||o.managedContextualList!==undefined).length!==1||
    ir.operations.some(o=>o!==op&&o.method===op.method&&o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{"))))fail("closed protected list");
 const rest={...ir,operations:ir.operations.filter(o=>o!==op)},lifecycle=bindManagedContextualLifecycle(rest),read=lifecycle.profile.reads[0],identity=bindManagedIdentity(ir);
 if(!identity||lifecycle.profile.reads.length!==1||read.entity!==spec.entity||!lifecycle.creates.length)fail("matching protected lifecycle");
 if(op.capability==="public"||op.capability===identity.administration||op.capability!==read.gate)fail("same read authority, no independent listing bypass");
 return {profile:"managed-contextual-list-candidate/v1",entity:read.entity,key:read.key,operation:op.name,gate:read.gate,
   rules:read.rules.map(r=>({...r})),fields:[...read.fields],maximum:spec.maximum,readiness:"internal-only"};
}
export function managedContextualListSql(ir,spec){
 const p=bindManagedContextualList(ir,spec),name="pia_context_list_"+snake(p.operation);
 if(name.length>63)fail("SQL identifier length");
 const table="public."+q(p.entity),key=q(p.key),has=g=>"(decision->'capabilities') ? "+lit(g);
 const grant=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ");
 const projection=p.fields.map(n=>lit(n)+",r."+q(n)).join(",");
 const schema=[
  ...[...new Set(p.rules.map(r=>r.reference))].map((r,i)=>"CREATE INDEX "+q("pia_ctx_list_"+snake(p.entity)+"_"+i)+" ON "+table+" ("+q(r)+","+key+");"),
  "CREATE TABLE public.protocolia_context_list_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation="+lit(p.operation)+"), returned_count integer NOT NULL CHECK(returned_count BETWEEN 0 AND "+p.maximum+"), returned_keys jsonb NOT NULL CHECK(jsonb_typeof(returned_keys)='array' AND jsonb_array_length(returned_keys)=returned_count));",
  "REVOKE ALL ON TABLE public.protocolia_context_list_event FROM PUBLIC;",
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
 return {...p,schema,functionName:name,pending:["contract-and-wire-binding","dual-target-dispatch","native-keyset-isolation-and-audit","source-audit-mapping"]};
}
