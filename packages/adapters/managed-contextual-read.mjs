/** Bounded contextual read candidate, explicitly bound and emitted by both targets.
 * Explicit role grants AND restrictive identity FKs, evaluated in one DB
 * transaction. No arbitrary predicates, implicit admin override or client actor.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
const fail=m=>{throw Error("Unsupported managed contextual read: "+m);};
const shape=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===keys;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+s.replaceAll("'","''")+"'";
const unique=a=>new Set(a).size===a.length;
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const uuidField=f=>f&&f.type==="string"&&f.required&&!f.nullable&&f.minLength===36&&f.maxLength===36&&!f.pattern&&!f.choices;
export function bindManagedContextualRead(ir,spec){
 const identity=bindManagedIdentity(ir);
 if(!identity||!shape(spec,"entity,fields,operation,rules")||!id(spec.entity)||!id(spec.operation))fail("descriptor and managed issuer");
 const e=ir.entities.find(x=>x.name===spec.entity),op=ir.operations.find(x=>x.name===spec.operation);
 if(!e||e.name===identity.entity||e.account||ir.entities.length!==2||!id(e.publicIdentity)||
    Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
    !Array.isArray(e.fields)||e.fields.length>32||!e.fields.every(f=>id(f.name))||!unique(e.fields.map(f=>snake(f.name))))fail("single bounded resource");
 const allowedFieldKeys=new Set(["name","type","required","nullable","unique","min","max","minLength","maxLength","pattern","choices","reference"]);
 if(e.fields.some(f=>Object.keys(f).some(k=>!allowedFieldKeys.has(k))||!f.required||f.nullable||!["string","int32"].includes(f.type)))fail("closed resource fields");
 const field=n=>e.fields.find(f=>f.name===n),pk=field(e.publicIdentity);
 if(!uuidField(pk)||!pk.unique||pk.reference)fail("opaque resource identity");
 if(!op||op.entity!==e.name||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!=="managedContextRead"||op.capability==="public"||op.capability===identity.administration||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401,403,404"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith||
    ir.operations.filter(o=>o.entity===e.name).length!==1||ir.operations.some(o=>o!==op&&o.method===op.method&&(o.path.toLowerCase()===op.path.toLowerCase()||o.path.split("/").length===op.path.split("/").length&&o.path.split("/").every((v,i)=>v.toLowerCase()===op.path.split("/")[i].toLowerCase()||v.startsWith("{")))))fail("closed protected operation; no generic resource bypass");
 const caps=new Set(identity.roles.flatMap(r=>r.capabilities));
 if(!caps.has(op.capability)||!Array.isArray(spec.rules)||!spec.rules.length||spec.rules.length>8||
    !spec.rules.every(r=>shape(r,"capability,reference")&&caps.has(r.capability)&&r.capability!==identity.administration&&id(r.reference))||
    !unique(spec.rules.map(r=>r.capability)))fail("explicit distinct scope grants");
 for(const r of spec.rules){
  const f=field(r.reference);
  if(!uuidField(f)||f.name===e.publicIdentity||f.unique||!shape(f.reference,"onDelete,target")||f.reference.target!==identity.entity||f.reference.onDelete!=="restrict"||
     f.ownerManaged||f.assignedReviewer||f.readCapability||
     !identity.roles.some(role=>role.capabilities.includes(op.capability)&&role.capabilities.includes(r.capability)))fail("scope must bind live grant and restrictive identity FK");
 }
 if(!Array.isArray(spec.fields)||!spec.fields.length||spec.fields.length>16||!unique(spec.fields)||!spec.fields.includes(e.publicIdentity)||
    spec.fields.some(n=>{const f=field(n);return !id(n)||!f||!f.required||f.nullable||f.reference||f.ownerManaged||f.assignedReviewer||f.readCapability||!["string","int32"].includes(f.type);}))fail("closed scalar projection without identity references");
 return {profile:"managed-contextual-read-candidate/v1",entity:e.name,key:e.publicIdentity,operation:op.name,gate:op.capability,
  rules:spec.rules.map(r=>({...r})),fields:[...spec.fields],readiness:"candidate-only"};
}
export function managedContextualReadSql(ir,spec,{withTable=true,auditOperations}={}){
 const p=bindManagedContextualRead(ir,spec),audited=auditOperations??[p.operation],table="public."+q(p.entity),key=q(p.key);
 const projected=p.fields.map(f=>lit(f)+",r."+q(f)).join(",");
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const predicate=p.rules.map(r=>"("+has(r.capability)+" AND r."+q(r.reference)+"=decision->>'account')").join(" OR ");
 const grant=p.rules.map(r=>"("+has(r.capability)+")").join(" OR ");
 const name="pia_context_read_"+snake(p.operation);
 if(name.length>63)fail("SQL identifier length");
 const schema=[
 ...(withTable?["CREATE TABLE public.protocolia_context_read_event (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NOT NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation"+(audited.length===1?"="+lit(audited[0]):" IN ("+audited.map(lit).join(",")+")")+"));",
 "REVOKE ALL ON TABLE public.protocolia_context_read_event FROM PUBLIC;"]:[]),
 "CREATE FUNCTION public."+name+"(p_digest text,p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
 "DECLARE decision jsonb; payload jsonb;\nBEGIN\n"+
 " decision:=public.pia_managed_access(p_digest,false);\n"+
 " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
 " IF NOT COALESCE(("+has(p.gate)+") AND ("+grant+"),false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
 " IF p_key IS NULL OR p_key !~ "+lit(uuid)+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 " SELECT jsonb_build_object("+projected+") INTO payload FROM "+table+" r WHERE r."+key+"=p_key AND ("+predicate+") FOR SHARE;\n"+
 " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
 " INSERT INTO public.protocolia_context_read_event(at_seconds,actor_id,resource_id,operation) VALUES(floor(extract(epoch FROM clock_timestamp()))::bigint,decision->>'account',p_key,"+lit(p.operation)+");\n"+
 " RETURN jsonb_build_object('status',200,'record',payload);\nEND; $pia$;",
 "REVOKE ALL ON FUNCTION public."+name+"(text,text) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:name,lockOrder:["identity","credential","session","resource"],pending:["native-acceptance","resource-write-policy","source-audit-mapping"]};
}

export function bindManagedContextualReads(ir){
 const ops=ir.operations.filter(o=>o.behavior?.kind==="managedContextRead"||o.managedContextualRead!==undefined);
 if(!ops.length)return [];
 if(ops.length!==1||ops[0].behavior?.kind!=="managedContextRead"||ops[0].managedContextualRead?.operation!==ops[0].name)fail("exact operation binding");
 return [bindManagedContextualRead(ir,ops[0].managedContextualRead)];
}
export function assertManagedContextualReadSchema(ir,name,api){
 const p=bindManagedContextualReads(ir).find(x=>x.operation===name);
 if(!p)fail("unbound operation");
 const e=ir.entities.find(x=>x.name===p.entity),op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(x,keys)=>{const s=resolve(x);if(s?.type!=="object"||Object.keys(s.properties??{}).sort().join(",")!==[...keys].sort().join(",")||!Array.isArray(s.required)||[...s.required].sort().join(",")!==[...keys].sort().join(",")||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed wire object");return s.properties;};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401,403,404")fail("context HTTP schema");
 const input=object(ep.requestBody.content?.["application/json"]?.schema,["target"]),selector=resolve(input.target);
 if(selector?.type!=="string"||selector.minLength!==36||selector.maxLength!==36||selector.pattern!=="^[0-9a-f-]+$")fail("opaque selector");
 const output=object(ep.responses["200"]?.content?.["application/json"]?.schema,p.fields);
 for(const n of p.fields){
  const f=e.fields.find(x=>x.name===n),s=resolve(output[n]);
  if(!s||s.type!==(f.type==="int32"?"integer":"string")||s.minLength!==f.minLength||s.maxLength!==f.maxLength||s.pattern!==f.pattern||s.minimum!==f.min||s.maximum!==f.max||
    (f.choices?(!Array.isArray(s.enum)||[...s.enum].sort().join(",")!==f.choices.map(c=>c.value).sort().join(",")):s.enum!==undefined))fail("projection field bounds");
 }
 return p;
}
