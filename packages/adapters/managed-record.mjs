/** Managed authored records: records that one account writes about another.
 *
 * A record resource (for example an office visit) belongs to two accounts of
 * the managed identity: its author, taken from the session, and its subject,
 * chosen in the body among enabled accounts of declared subject roles. Its
 * other fields are references to records of other resources (kept by
 * restrictive foreign keys) and closed typed scalar values. Four families act
 * on it, each bound to one operation and one held capability:
 *  - create {values}                    -> 201 record; an ineligible subject or a missing referenced record is 409
 *  - view   {target}                    -> 200 record, or 404 outside the operation's scope
 *  - list   {limit, after?}             -> 200 page by identity within the operation's scope
 *  - edit   {target, expected, values}  -> 200 record; a stale expectation or ineligible value is 409
 * A scope names whose records an operation reaches: the caller's own as
 * subject, the caller's own as author, or any record when the capability
 * alone decides (never a capability that a subject role holds).
 * Authority, validation, locking and audit run in one database function per
 * operation; every call that succeeds is written to the family's audit table,
 * which the transaction log may read.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {contextualValue,contextualValueTyped,contextualValueBounded,contextualValueStored,contextualValueCurrent,contextualValueSchemaMatches} from "./managed-contextual-value.mjs";
const fail=m=>{throw Error("Unsupported managed record: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+String(s).replaceAll("'","''")+"'";
const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const uuidField=f=>f&&f.type==="string"&&f.required&&!f.nullable&&f.minLength===36&&f.maxLength===36&&!f.pattern&&!f.choices;
export const RECORD_KEY="managedRecord";
export const RECORD_KINDS=Object.freeze({record_create:"managedRecordCreate",record_view:"managedRecordView",record_list:"managedRecordList",record_edit:"managedRecordEdit"});
export const RECORD_STATUSES=Object.freeze({record_create:[201,400,401,403,409],record_view:[200,400,401,403,404],record_list:[200,400,401,403],record_edit:[200,400,401,403,404,409]});
const PREFIX={record_create:"pia_record_create_",record_view:"pia_record_view_",record_list:"pia_record_list_",record_edit:"pia_record_edit_"};
export const RECORD_FUNCTION_PATTERNS=Object.freeze(Object.fromEntries(Object.entries(PREFIX).map(([f,p])=>[f,"^"+p+"[a-z][a-z0-9_]*$"])));
const familyOf=o=>Object.keys(RECORD_KINDS).find(f=>RECORD_KINDS[f]===o.behavior?.kind);
export const isRecordOp=o=>familyOf(o)!==undefined||o[RECORD_KEY]!==undefined;
export const RECORD_MAXIMUM=100;
// Moments written as text: a calendar date or a minute of a day, checked as a real time and stored exactly as sent.
const MOMENTS={"^[0-9]{4}-[0-9]{2}-[0-9]{2}$":"YYYY-MM-DD","^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$":'YYYY-MM-DD"T"HH24:MI'};
const SCOPES={record_view:["subject","author","any"],record_list:["subject","author","any"],record_edit:["author","any"]};

// The shape of a record entity: identity, author, subject, references and scalar values.
function recordEntity(ir,spec,identity){
 const e=ir.entities.find(x=>x.name===spec.entity);
 if(!e||e.name===identity.entity||e.account||e.managedIdentity||!id(e.publicIdentity)||Object.keys(e).some(k=>!["name","publicIdentity","fields"].includes(k))||
    !Array.isArray(e.fields)||e.fields.length<4||e.fields.length>32||!e.fields.every(f=>id(f.name))||new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length)fail("bounded record resource");
 const pk=e.fields.find(f=>f.name===e.publicIdentity);
 if(!uuidField(pk)||!pk.unique||pk.reference)fail("opaque record identity");
 const account=n=>{const f=e.fields.find(x=>x.name===n);if(!uuidField(f)||f.unique||f.reference?.target!==identity.entity||f.reference.onDelete!=="restrict")fail("account reference "+n);return f;};
 if(spec.author===spec.subject||spec.author===e.publicIdentity||spec.subject===e.publicIdentity)fail("distinct author and subject");
 account(spec.author);account(spec.subject);
 const values=e.fields.filter(f=>f!==pk&&f.name!==spec.author).map(f=>{
  if(f.name===spec.subject)return {name:f.name,type:"account"};
  if(f.reference){
   if(!uuidField(f)||f.unique||f.reference.target===identity.entity||f.reference.target===e.name||f.reference.onDelete!=="restrict")fail("record reference "+f.name);
   return {name:f.name,type:"reference",target:f.reference.target};
  }
  const v=contextualValue(f);
  if(!v)fail("closed scalar record field "+f.name);
  return v.type==="string"&&MOMENTS[v.pattern]?{...v,moment:MOMENTS[v.pattern]}:v;
 });
 return {entity:e.name,key:e.publicIdentity,author:spec.author,subject:spec.subject,fields:values};
}

function bindOne(ir,family,spec,identity,anchor){
 const keys={record_create:"author,entity,operation,subject,subjectRoles",record_view:"entity,operation,scope",record_list:"entity,maximum,operation,scope",record_edit:"entity,operation,scope"}[family];
 if(!shape(spec,keys)||!id(spec.entity)||!id(spec.operation))fail("closed descriptor");
 if(family==="record_list"&&(!Number.isInteger(spec.maximum)||spec.maximum<1||spec.maximum>RECORD_MAXIMUM))fail("bounded list maximum");
 if(family!=="record_create"&&!SCOPES[family].includes(spec.scope))fail("closed scope for "+spec.operation);
 const op=ir.operations.find(o=>o.name===spec.operation);
 if(!op||op.entity!==spec.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    !shape(op.behavior,"kind")||op.behavior.kind!==RECORD_KINDS[family]||op[RECORD_KEY]!==spec||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!==RECORD_STATUSES[family].join(",")||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith)fail("closed protected "+family+" operation");
 if(op.capability==="public"||op.capability===identity.administration)fail("held protected authority for "+op.name);
 const eligible=identity.roles.filter(r=>r.capabilities.includes(op.capability)).map(r=>r.role);
 if(!eligible.length)fail("held protected authority for "+op.name);
 const record=recordEntity(ir,family==="record_create"?spec:anchor,identity);
 const subjectRoles=family==="record_create"?spec.subjectRoles:anchor.subjectRoles;
 if(family==="record_create"){
  if(!Array.isArray(subjectRoles)||!subjectRoles.length||new Set(subjectRoles).size!==subjectRoles.length||
     !subjectRoles.every(r=>identity.roles.some(x=>x.role===r&&!x.capabilities.includes(identity.administration))))fail("subject roles");
  // An author never writes a record about an account of its own role.
  if(eligible.some(r=>subjectRoles.includes(r)))fail("authors are not subjects");
 }
 // The capability alone reaches any record, or another author's record, only when no subject role holds it.
 if((spec.scope==="any"||family==="record_create"||family==="record_edit")&&eligible.some(r=>subjectRoles.includes(r)))fail("subject roles reach only their own records through "+op.name);
 if(spec.scope==="subject"&&!eligible.every(r=>subjectRoles.includes(r)))fail("subject scope held by subject roles only");
 if(spec.scope==="author"&&eligible.some(r=>subjectRoles.includes(r)))fail("author scope held by author roles only");
 return {profile:"managed-"+family.replace("_","-")+"/v1",family,operation:op.name,gate:op.capability,...record,subjectRoles:[...subjectRoles],
  ...(family==="record_create"?{}:{scope:spec.scope}),...(family==="record_list"?{maximum:spec.maximum}:{}),
  eligible,readiness:"candidate-only"};
}

// Every record operation of the contract, by family. A record resource carries
// only record operations: one create, which declares author, subject and
// subject roles, at most one edit, and views and lists of distinct scopes.
export function bindManagedRecords(ir){
 const plans=Object.fromEntries(Object.keys(RECORD_KINDS).map(f=>[f,[]]));
 const ops=ir.operations.filter(isRecordOp);
 if(!ops.length)return plans;
 const identity=bindManagedIdentity(ir);
 if(!identity)fail("managed issuer");
 for(const o of ops){
  const family=familyOf(o);
  if(!family||o[RECORD_KEY]?.operation!==o.name)fail("exact record operation binding for "+o.name);
 }
 for(const e of new Set(ops.map(o=>o.entity))){
  if(ir.operations.some(o=>o.entity===e&&!isRecordOp(o)))fail("a record resource carries only record operations");
  const mine=ops.filter(o=>o.entity===e),creates=mine.filter(o=>familyOf(o)==="record_create");
  if(creates.length!==1)fail("a record resource is created through exactly one operation");
  const anchor=creates[0][RECORD_KEY];
  for(const o of mine){const f=familyOf(o);plans[f].push(bindOne(ir,f,o[RECORD_KEY],identity,anchor));}
  if(plans.record_edit.filter(p=>p.entity===e).length>1)fail("one record_edit operation on "+e);
  for(const f of ["record_view","record_list"]){const s=plans[f].filter(p=>p.entity===e).map(p=>p.scope);if(new Set(s).size!==s.length)fail("distinct "+f+" scopes on "+e);}
 }
 const all=Object.values(plans).flat();
 if(new Set(all.map(p=>snake(p.operation))).size!==all.length)fail("unique SQL functions");
 return plans;
}
export const withoutRecords=ir=>({...ir,operations:ir.operations.filter(o=>!isRecordOp(o))});

const has=g=>"(decision->'capabilities') ? "+lit(g);
const closedKeys=(required,optional=[])=>"p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'"+(required.length?" OR NOT (p_input ?& ARRAY["+required.map(lit).join(",")+"])":"")+
 " OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k)"+(required.length+optional.length?" WHERE x.k NOT IN ("+[...required,...optional].map(lit).join(",")+")":"")+")";
const target="jsonb_typeof(p_input->'target')='string' AND (p_input->>'target') ~ "+lit(uuid);
const now="floor(extract(epoch FROM clock_timestamp()))::bigint";
const fn=p=>PREFIX[p.family]+snake(p.operation);
const head=(p,declare)=>"CREATE FUNCTION public."+fn(p)+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
 "DECLARE decision jsonb;"+declare+"\nBEGIN\n"+
 " decision:=public.pia_managed_access(p_digest,false);\n"+
 " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
 " IF NOT COALESCE("+has(p.gate)+",false) THEN RETURN jsonb_build_object('status',403); END IF;\n";
const columns=p=>[p.key,p.author,...p.fields.map(f=>f.name)];
const projection=(p,row="r")=>"jsonb_build_object("+columns(p).map(n=>lit(n)+","+row+"."+q(n)).join(",")+")";
const names=p=>p.fields.map(f=>lit(f.name)).join(",");
const isText=f=>f.type==="account"||f.type==="reference";
const typed=(f,path)=>isText(f)?"jsonb_typeof("+path+")='string'":contextualValueTyped(f,path);
const bounded=(f,path)=>isText(f)?"("+path+"#>>'{}') ~ "+lit(uuid):contextualValueBounded(f,path);
const stored=(f,object)=>isText(f)?object+"->>"+lit(f.name):contextualValueStored(f,object);
const current=(f,column)=>isText(f)?"to_jsonb("+column+"::text)":contextualValueCurrent(f,column);
const closedObject=(p,o)=>"jsonb_typeof(p_input->"+lit(o)+")='object' AND (p_input->"+lit(o)+") ?& ARRAY["+names(p)+"] AND NOT EXISTS(SELECT 1 FROM jsonb_object_keys(p_input->"+lit(o)+") AS x(k) WHERE x.k NOT IN ("+names(p)+"))";
const check=(p,o)=>" IF NOT COALESCE(("+closedObject(p,o)+") AND ("+p.fields.map(f=>typed(f,"p_input->"+lit(o)+"->"+lit(f.name))).join(" AND ")+"),false) THEN RETURN jsonb_build_object('status',400); END IF;\n";
const valid=p=>" IF NOT COALESCE("+p.fields.map(f=>bounded(f,"p_input->'values'->"+lit(f.name))).join(" AND ")+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
 // A moment is a real calendar time written exactly in its declared form.
 p.fields.filter(f=>f.moment).map(f=>{const v="(p_input->'values'->>"+lit(f.name)+")";
  return " BEGIN\n  IF to_char("+v+"::timestamp,"+lit(f.moment)+")<>"+v+" THEN RETURN jsonb_build_object('status',400); END IF;\n EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN RETURN jsonb_build_object('status',400);\n END;\n";}).join("");
// The subject: an enabled account of a subject role, never the caller.
const eligible=(p,a)=>{const s="p_input->'values'->>"+lit(p.subject);
 return " IF "+s+"=decision->>'account' THEN RETURN jsonb_build_object('status',409); END IF;\n"+
  " PERFORM 1 FROM public."+q(a.entity)+" WHERE "+q(a.key)+"="+s+" AND "+q(a.enabled)+"=1 AND "+q(a.role)+" IN ("+p.subjectRoles.map(lit).join(",")+") FOR SHARE;\n"+
  " IF NOT FOUND THEN RETURN jsonb_build_object('status',409); END IF;\n";};
const within=(p,row="r")=>p.scope==="subject"?" AND "+row+"."+q(p.subject)+"=decision->>'account'":p.scope==="author"?" AND "+row+"."+q(p.author)+"=decision->>'account'":"";
const stale=p=>p.fields.map(f=>current(f,"v_row."+q(f.name))+" IS DISTINCT FROM p_input->'expected'->"+lit(f.name)).join(" OR ");
const audit=(p,resource)=>" INSERT INTO public.protocolia_context_"+p.family+"_event(at_seconds,actor_id,resource_id,operation) VALUES("+now+",decision->>'account',"+resource+","+lit(p.operation)+");\n";

function body(p,a){
 const table="public."+q(p.entity);
 switch(p.family){
  case "record_create":return head(p," v_key text; v_record jsonb;")+
   " IF "+closedKeys(["values"])+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+check(p,"values")+valid(p)+eligible(p,a)+
   " v_key:=gen_random_uuid()::text;\n"+
   // A referenced record that is absent (or removed meanwhile) is a conflict, decided by the restrictive key.
   " BEGIN\n  INSERT INTO "+table+"("+columns(p).map(q).join(",")+") VALUES(v_key,decision->>'account',"+p.fields.map(f=>stored(f,"p_input->'values'")).join(",")+");\n"+
   " EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object('status',409);\n END;\n"+
   audit(p,"v_key")+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=v_key;\n"+
   " RETURN jsonb_build_object('status',201,'record',v_record);\n";
  case "record_view":return head(p," v_record jsonb;")+
   " IF "+closedKeys(["target"])+" OR NOT COALESCE("+target+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target'"+within(p)+" FOR SHARE;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
   audit(p,"p_input->>'target'")+
   " RETURN jsonb_build_object('status',200,'record',v_record);\n";
  case "record_list":return head(p," v_limit integer; v_records jsonb; v_next text;")+
   " IF "+closedKeys(["limit"],["after"])+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " IF NOT COALESCE(jsonb_typeof(p_input->'limit')='number' AND (p_input->'limit')::text ~ '^[0-9]{1,3}$',false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " v_limit:=(p_input->>'limit')::integer;\n"+
   " IF v_limit<1 OR v_limit>"+p.maximum+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " IF p_input ? 'after' AND NOT COALESCE(jsonb_typeof(p_input->'after')='string' AND (p_input->>'after') ~ "+lit(uuid)+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   " SELECT COALESCE(jsonb_agg(x.record ORDER BY x.k),'[]'::jsonb) INTO v_records FROM (SELECT r."+q(p.key)+" AS k,"+projection(p)+" AS record FROM "+table+" r WHERE (NOT (p_input ? 'after') OR r."+q(p.key)+" COLLATE \"C\" > (p_input->>'after') COLLATE \"C\")"+within(p)+" ORDER BY r."+q(p.key)+" COLLATE \"C\" LIMIT v_limit+1) x;\n"+
   " IF jsonb_array_length(v_records)>v_limit THEN v_records:=v_records-v_limit; v_next:=v_records->(v_limit-1)->>"+lit(p.key)+"; END IF;\n"+
   audit(p,"NULL")+
   " RETURN jsonb_build_object('status',200,'record',jsonb_build_object('records',v_records)||CASE WHEN v_next IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('next',v_next) END);\n";
  case "record_edit":return head(p," v_row record; v_record jsonb;")+
   " IF "+closedKeys(["target","expected","values"])+" OR NOT COALESCE("+target+",false) THEN RETURN jsonb_build_object('status',400); END IF;\n"+
   check(p,"values")+check(p,"expected")+valid(p)+
   " SELECT r.* INTO v_row FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target'"+within(p)+" FOR UPDATE;\n"+
   " IF NOT FOUND THEN RETURN jsonb_build_object('status',404); END IF;\n"+
   " IF "+stale(p)+" THEN RETURN jsonb_build_object('status',409); END IF;\n"+eligible(p,a)+
   " BEGIN\n  UPDATE "+table+" SET "+p.fields.map(f=>q(f.name)+"="+stored(f,"p_input->'values'")).join(",")+" WHERE "+q(p.key)+"=p_input->>'target';\n"+
   " EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object('status',409);\n END;\n"+
   audit(p,"p_input->>'target'")+
   " SELECT "+projection(p)+" INTO v_record FROM "+table+" r WHERE r."+q(p.key)+"=p_input->>'target';\n"+
   " RETURN jsonb_build_object('status',200,'record',v_record);\n";
 }
}

// SQL for one record operation. Each family owns one audit table, created by
// its first operation, whose closed check names every operation of the family.
export function managedRecordSql(ir,family,name,{withTable=true,auditOperations}={}){
 const p=bindManagedRecords(ir)[family]?.find(x=>x.operation===name);
 if(!p)fail("unbound "+family);
 const identity=bindManagedIdentity(ir),a={entity:identity.entity,key:identity.identity,role:identity.roleField,enabled:identity.enabledField};
 const audited=auditOperations??bindManagedRecords(ir)[family].map(x=>x.operation);
 if(fn(p).length>63)fail("SQL identifier length");
 const events="public.protocolia_context_"+p.family+"_event";
 const schema=[
  ...(withTable?["CREATE TABLE "+events+" (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), actor_id text NOT NULL CHECK(actor_id ~ "+lit(uuid)+"), resource_id text NULL CHECK(resource_id ~ "+lit(uuid)+"), operation text NOT NULL CHECK(operation IN ("+audited.map(lit).join(",")+")));",
   "REVOKE ALL ON TABLE "+events+" FROM PUBLIC;"]:[]),
  ...(p.family==="record_create"?["CREATE INDEX pia_record_order_"+snake(p.entity)+" ON public."+q(p.entity)+" ("+q(p.key)+" COLLATE \"C\");",
   "CREATE INDEX pia_record_subject_"+snake(p.entity)+" ON public."+q(p.entity)+" ("+q(p.subject)+","+q(p.key)+" COLLATE \"C\");",
   "CREATE INDEX pia_record_author_"+snake(p.entity)+" ON public."+q(p.entity)+" ("+q(p.author)+","+q(p.key)+" COLLATE \"C\");"]:[]),
  body(p,a)+"END; $pia$;",
  "REVOKE ALL ON FUNCTION public."+fn(p)+"(text,jsonb) FROM PUBLIC;"
 ];
 return {...p,schema,functionName:fn(p),lockOrder:["identity","session","resource"]};
}

// Exact OpenAPI shape of each family, checked before any SQL is emitted.
function assertSchema(ir,family,name,api){
 const p=bindManagedRecords(ir)[family]?.find(x=>x.operation===name);
 if(!p)fail("unbound "+family);
 const op=ir.operations.find(x=>x.name===name),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const object=(x,keys,required=keys)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required??[],required)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed "+family+" DTO");return s.properties??{};};
 const statuses=RECORD_STATUSES[family].map(String).sort().join(",");
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!==statuses)fail("closed "+family+" HTTP schema");
 const opaque=(x,what)=>{const t=resolve(x);if(t?.type!=="string"||t.minLength!==36||t.maxLength!==36||t.pattern!=="^[0-9a-f-]+$")fail("opaque "+what);};
 const field=(f,s)=>{if(isText(f))opaque(s,"record reference "+f.name);else if(!contextualValueSchemaMatches(f,resolve(s)))fail("exact record field "+f.name);};
 const values=x=>{const props=object(x,p.fields.map(f=>f.name));for(const f of p.fields)field(f,props[f.name]);};
 const record=x=>{const props=object(x,columns(p));opaque(props[p.key],"record identity");opaque(props[p.author],"record author");for(const f of p.fields)field(f,props[f.name]);};
 const input=ep.requestBody.content?.["application/json"]?.schema;
 const success=String(RECORD_STATUSES[family][0]);
 const answer=()=>ep.responses[success]?.content?.["application/json"]?.schema;
 switch(family){
  case "record_create":{const i=object(input,["values"]);values(i.values);record(answer());break;}
  case "record_view":{const i=object(input,["target"]);opaque(i.target,"record selector");record(answer());break;}
  case "record_list":{
   const i=object(input,["after","limit"],["limit"]);opaque(i.after,"list cursor");
   const l=resolve(i.limit);if(l?.type!=="integer"||l.minimum!==1||l.maximum!==p.maximum)fail("bounded list window");
   const page=object(answer(),["records","next"],["records"]);
   const rs=resolve(page.records);if(rs?.type!=="array"||rs.maxItems!==p.maximum)fail("bounded record page");
   record(rs.items);opaque(page.next,"list cursor");break;}
  case "record_edit":{const i=object(input,["target","expected","values"]);opaque(i.target,"record selector");values(i.expected);values(i.values);record(answer());break;}
 }
 return p;
}
export const assertManagedRecordSchema=(family)=>(ir,name,api)=>assertSchema(ir,family,name,api);
