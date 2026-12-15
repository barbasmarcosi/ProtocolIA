/** Declarative transaction log for managed contextual applications.
 *
 * One operation on the managed identity declares the log: a closed mapping
 * from every contextual operation of the contract to a numeric transaction
 * code, the optional reference field of the touched record that names the
 * secondary account, and whether that secondary account may see the entry.
 * The engine owns one append-only table. Triggers on the contextual audit
 * tables write it in the same transaction as the audited call, so a call is
 * logged exactly when it is audited. The declaring operation lets every
 * signed-in account read its own entries, newest first, optionally within an
 * inclusive range of UTC dates; that read is logged under its own code.
 * Optional notifications turn chosen logged events into outbox messages for
 * one account of the entry, logged under their own codes; nothing is sent.
 */
import {bindManagedIdentity} from "./managed-identity-plan.mjs";
import {bindManagedContextualPolicy} from "./managed-contextual-policy.mjs";
const fail=m=>{throw Error("Unsupported managed transaction log: "+m);};
const shape=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===k;
const id=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n)&&!["constructor","prototype","__proto__"].includes(n);
const snake=n=>n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=n=>'"'+snake(n)+'"';
const lit=s=>"'"+s.replaceAll("'","''")+"'";
const code=c=>Number.isInteger(c)&&c>=1&&c<=9999;
const uuid="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const date="^[0-9]{4}-[0-9]{2}-[0-9]{2}$";
const KIND="managedTransactionLog";
const AUDITED=["read","transition","create","list","edit","reassign","profile","upsert","catalog_create","catalog_view","catalog_list","catalog_edit","catalog_delete","record_create","record_view","record_list","record_edit","record_delete"];
export const TRANSACTION_LOG_FUNCTION="pia_transaction_log_view";
// Identity events the managed identity already audits, by the audit row that records them.
// primary: who the entry belongs to (the account, the account when known, or nobody for origin-only rows).
const AUTH_EVENTS={
 "authentication.success":"required","authentication.failure":"optional","authentication.blocked":"optional",
 "account.locked":"required","account.banned":"required","account.released":"required",
 "origin.locked":"none","origin.banned":"none","origin.released":"none",
 "session.idle":"required","session.absolute":"required","session.credential":"required","session.logout":"required","session.identity":"required"
};
// Administrative events: the administrator acts, the touched account is the secondary (none for a directory listing).
// Own password change: the account that changed (or failed to change) its password.
// Password reset (UC11 S2): the account that asked for a temporary password.
const CREDENTIAL_EVENTS=["credential.changed","credential.rejected","credential.reset"];
const ADMIN_EVENTS={"identity.created":"managedProvision","identity.viewed":"managedAdminView","identity.listed":"managedAdminList","identity.updated":"managedAdminUpdate","identity.deleted":"managedAdminDelete"};

const isLog=o=>o.behavior?.kind===KIND||o.managedTransactionLog!==undefined;
export const withoutTransactionLog=ir=>({...ir,operations:ir.operations.filter(o=>!isLog(o))});

export function bindManagedTransactionLog(ir){
 const ops=ir.operations.filter(isLog);
 if(!ops.length)return null;
 const op=ops[0],spec=op.managedTransactionLog;
 if(ops.length!==1||op.behavior?.kind!==KIND||!shape(op.behavior,"kind")||spec?.operation!==op.name)fail("one exact log operation");
 if(!["code,entries,maximum,operation","code,entries,identity,maximum,operation","code,entries,maximum,notifications,operation","code,entries,identity,maximum,notifications,operation"].some(k=>shape(spec,k))||!code(spec.code)||!Number.isInteger(spec.maximum)||spec.maximum<1||spec.maximum>50||
    !Array.isArray(spec.entries)||!spec.entries.length||spec.entries.length>40)fail("bounded descriptor");
 const identity=bindManagedIdentity(ir);
 if(!identity||op.entity!==identity.entity||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia/")||
    [...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401,403"||
    op.password||op.issueToken||op.requestEnvelope||op.responseEnvelope||op.responseMapping||op.respondWith)fail("closed protected log read");
 // Every signed-in role reads its own log: the grant must be common to all roles and must not be administration.
 if(op.capability==="public"||op.capability===identity.administration||!identity.roles.every(r=>r.capabilities.includes(op.capability)))fail("own-log authority common to every role");
 const {operations}=bindManagedContextualPolicy(withoutTransactionLog(ir));
 if(!operations.length)fail("no contextual operation to log");
 const entity=n=>ir.entities.find(e=>e.name===n);
 const entries=spec.entries.map(x=>{
  if(!(shape(x,"code,operation,secondaryViewable")||shape(x,"code,operation,secondary,secondaryViewable"))||!id(x.operation)||!code(x.code)||typeof x.secondaryViewable!=="boolean")fail("closed entry");
  const bound=operations.find(o=>o.operation===x.operation);
  if(!bound)fail("entry for an unknown contextual operation "+x.operation);
  // The secondary account is one reference of the touched record, or the first of several that is not the caller (the counterparty).
  let secondary;
  if(x.secondary!==undefined){
   const names=typeof x.secondary==="string"?[x.secondary]:x.secondary;
   if(["list","catalog_list","record_list"].includes(bound.family)||!Array.isArray(names)||!names.length||names.length>3||new Set(names).size!==names.length||!names.every(id))fail("secondary account reference for "+x.operation);
   for(const n of names){const f=entity(bound.plan.entity)?.fields.find(f=>f.name===n);if(!f||f.reference?.target!==identity.entity||f.nullable||!f.required)fail("secondary account reference for "+x.operation);}
   secondary=[...names];
  }else if(x.secondaryViewable)fail("visibility without a secondary account for "+x.operation);
  return {operation:x.operation,family:bound.family,entity:bound.plan.entity,key:entity(bound.plan.entity).publicIdentity??bound.plan.key,code:x.code,...(secondary?{secondary}:{}),secondaryViewable:x.secondaryViewable};
 });
 // Identity events are optional and each maps to the audit row the managed identity already writes.
 if(spec.identity!==undefined&&(!Array.isArray(spec.identity)||!spec.identity.length||spec.identity.length>20))fail("bounded identity events");
 const identityEvents=(spec.identity??[]).map(x=>{
  if(!x||!id(String(x.event??"").replace(".","_"))||!code(x.code))fail("closed identity event");
  if(Object.hasOwn(AUTH_EVENTS,x.event)){
   if(!shape(x,"code,event"))fail("closed identity event "+x.event);
   const [subject,kind]=x.event.split(".");
   return {event:x.event,source:"auth",subject,kind,code:x.code,primary:AUTH_EVENTS[x.event],secondary:false,secondaryViewable:false};
  }
  if(Object.hasOwn(ADMIN_EVENTS,x.event)){
   if(!shape(x,"code,event,secondaryViewable")||typeof x.secondaryViewable!=="boolean")fail("closed identity event "+x.event);
   const kind=x.event.split(".")[1],declared=kind==="created"?identity.provisionOperation:identity.adminOperations?.[ADMIN_EVENTS[x.event]];
   if(!declared)fail("identity event without its operation "+x.event);
   if(kind==="listed"&&x.secondaryViewable)fail("visibility without a secondary account for "+x.event);
   return {event:x.event,source:"identity",subject:"identity",kind,code:x.code,primary:"required",secondary:kind!=="listed",secondaryViewable:x.secondaryViewable};
  }
  if(CREDENTIAL_EVENTS.includes(x.event)){
   if(!shape(x,"code,event"))fail("closed identity event "+x.event);
   if(!identity.passwordChangeOperation||x.event==="credential.reset"&&!identity.passwordResetRequestOperation)fail("identity event without its operation "+x.event);
   return {event:x.event,source:"credential",subject:"credential",kind:x.event.split(".")[1],code:x.code,primary:"required",secondary:false,secondaryViewable:false};
  }
  fail("unknown identity event "+x.event);
 });
 if(new Set(identityEvents.map(e=>e.event)).size!==identityEvents.length)fail("exact closed code mapping");
 const notifications=spec.notifications===undefined?null:bindNotifications(spec.notifications,ir,identity,entries,identityEvents);
 // A password reset delivers its temporary password only through a notification on the reset event.
 if(identity.passwordResetRequestOperation&&(!identityEvents.some(e=>e.event==="credential.reset")||!notifications?.rules.some(r=>r.on.includes("credential.reset"))))
  fail("managed password reset requires a logged and notified credential.reset event");
 // Closed mapping: every contextual operation exactly once, every code distinct, the read's own code included.
 const codes=[spec.code,...entries.map(e=>e.code),...identityEvents.map(e=>e.code),...(notifications?.rules.map(r=>r.code)??[])];
 if(new Set(entries.map(e=>e.operation)).size!==entries.length||entries.length!==operations.length||new Set(codes).size!==codes.length)fail("exact closed code mapping");
 for(const e of entries)if(!e.key||!id(e.key))fail("record key for "+e.operation);
 return {profile:"managed-transaction-log-candidate/v1",operation:op.name,gate:op.capability,code:spec.code,maximum:spec.maximum,
  identity:{entity:identity.entity,key:identity.identity,role:identity.roleField},
  entries:entries.sort((a,b)=>a.code-b.code),identityEvents:identityEvents.sort((a,b)=>a.code-b.code),...(notifications?{notifications}:{}),readiness:"candidate-only"};
}

// Notifications: a logged event addresses a message to one account of its log entry.
// The engine keeps an outbox in the same transaction (it delivers nothing itself) and logs each queued message under its own code.
// The address comes from the one record of a mailbox entity that the account owns; without one the message is kept as unaddressed.
const SUBJECT=/^[A-Za-z0-9][A-Za-z0-9 .,'-]{0,79}$/;
function bindNotifications(n,ir,identity,entries,identityEvents){
 if(!shape(n,"mailbox,rules")||!shape(n.mailbox,"address,entity,owner")||!Array.isArray(n.rules)||!n.rules.length||n.rules.length>8)fail("closed notifications");
 const mailbox=ir.entities.find(e=>e.name===n.mailbox.entity);
 const owner=mailbox?.fields.find(f=>f.name===n.mailbox.owner),address=mailbox?.fields.find(f=>f.name===n.mailbox.address);
 if(!mailbox||mailbox.name===identity.entity||!owner||owner.reference?.target!==identity.entity||!owner.required||owner.nullable||!owner.unique||
    !address||address===owner||address.reference||address.type!=="string"||!Number.isInteger(address.maxLength)||address.maxLength>254)fail("mailbox: one owned address per account");
 const sources=new Map([...entries.map(e=>[e.operation,{primary:true,secondary:!!e.secondary}]),...identityEvents.map(e=>[e.event,{primary:e.primary!=="none",secondary:e.secondary}])]);
 const seen=new Set();
 const rules=n.rules.map(r=>{
  if(!shape(r,"code,name,on,recipient,subject")||!id(r.name)||!code(r.code)||!["primary","secondary"].includes(r.recipient)||typeof r.subject!=="string"||!SUBJECT.test(r.subject)||
     !Array.isArray(r.on)||!r.on.length||r.on.length>4)fail("closed notification rule");
  if(sources.has(r.name))fail("notification name shadows a logged event "+r.name);
  for(const o of r.on){
   const s=sources.get(o);
   if(!s||seen.has(o))fail("notification source must be one logged event, used once: "+o);
   if(!s[r.recipient])fail("notification recipient "+r.recipient+" not recorded for "+o);
   seen.add(o);
  }
  return {name:r.name,code:r.code,on:[...r.on],recipient:r.recipient,subject:r.subject};
 });
 if(new Set(rules.map(r=>r.name)).size!==rules.length)fail("exact closed code mapping");
 return {mailbox:{entity:mailbox.name,owner:owner.name,address:address.name},rules:rules.sort((a,b)=>a.code-b.code)};
}

export function managedTransactionLogSql(ir){
 const p=bindManagedTransactionLog(ir);
 if(!p)return null;
 const ins=(at,c,operation,primary,secondary,viewable,origin="NULL")=>"INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable,origin_digest) VALUES("+[at,c,lit(operation),primary,secondary,viewable,origin].join(",")+");";
 const operations=[p.operation,...p.entries.map(e=>e.operation)];
 const schema=[
  "CREATE TABLE public.protocolia_transaction_log (event_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), code integer NOT NULL, operation text NOT NULL, primary_id text NULL CHECK(primary_id ~ "+lit(uuid)+"), secondary_id text NULL CHECK(secondary_id ~ "+lit(uuid)+"), secondary_viewable boolean NOT NULL, origin_digest text NULL CHECK(origin_digest ~ '^[0-9a-f]{64}$'), CHECK(primary_id IS NOT NULL OR origin_digest IS NOT NULL), CHECK ("+
   [[p.code,p.operation,"required",false,false],...p.entries.map(e=>[e.code,e.operation,"required",!!e.secondary,e.secondaryViewable]),...p.identityEvents.map(e=>[e.code,e.event,e.primary,e.secondary,e.secondaryViewable]),...(p.notifications?.rules??[]).map(r=>[r.code,r.name,"required",false,false])]
    .map(([c,o,pr,s,v])=>"(code="+c+" AND operation="+lit(o)+(pr==="required"?" AND primary_id IS NOT NULL AND origin_digest IS NULL":pr==="none"?" AND primary_id IS NULL":"")+" AND secondary_id IS "+(s?"NOT ":"")+"NULL AND secondary_viewable="+v+")").join(" OR ")+"));",
  "REVOKE ALL ON TABLE public.protocolia_transaction_log FROM PUBLIC;",
  "CREATE INDEX pia_transaction_log_primary ON public.protocolia_transaction_log (primary_id,event_id);",
  "CREATE INDEX pia_transaction_log_secondary ON public.protocolia_transaction_log (secondary_id,event_id) WHERE secondary_viewable;"
 ];
const counterparty=names=>names.length===1?"r."+q(names[0]):"CASE "+names.map(n=>"WHEN r."+q(n)+"<>NEW.actor_id THEN r."+q(n)).join(" ")+" ELSE r."+q(names[0])+" END";
 // One trigger per audited family: the audit row and the log entry commit or roll back together.
 for(const family of AUDITED){
  const entries=p.entries.filter(e=>e.family===family);
  if(!entries.length)continue;
  const fn="pia_transaction_log_from_"+family;
  schema.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nBEGIN\n"+
   entries.map((e,i)=>" "+(i?"ELSIF":"IF")+" NEW.operation="+lit(e.operation)+" THEN "+
     ins("NEW.at_seconds",e.code,e.operation,"NEW.actor_id",e.secondary?"(SELECT "+counterparty(e.secondary)+" FROM public."+q(e.entity)+" r WHERE r."+q(e.key)+"=NEW.resource_id)":"NULL",e.secondaryViewable)).join("\n")+
   "\n ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unlogged contextual operation';\n END IF;\n RETURN NULL;\nEND; $pia$;",
   "REVOKE ALL ON FUNCTION public."+fn+"() FROM PUBLIC;",
   "CREATE TRIGGER "+fn+" AFTER INSERT ON public.protocolia_context_"+family+"_event FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
 }
 // Authentication and session events: the entry belongs to the account when the audit row names one; origin-only rows keep the origin digest and are visible to nobody.
 const auth=p.identityEvents.filter(e=>e.source==="auth");
 if(auth.length){
  schema.push("CREATE FUNCTION public.pia_transaction_log_from_auth() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nBEGIN\n"+
   auth.map((e,i)=>" "+(i?"ELSIF":"IF")+" NEW.subject="+lit(e.subject)+" AND NEW.kind="+lit(e.kind)+" THEN "+
    (e.primary==="none"?ins("NEW.at_seconds",e.code,e.event,"NULL","NULL",false,"NEW.origin_digest"):
     e.primary==="optional"?ins("NEW.at_seconds",e.code,e.event,"NEW.account_id","NULL",false,"CASE WHEN NEW.account_id IS NULL THEN NEW.origin_digest END"):
     ins("NEW.at_seconds",e.code,e.event,"NEW.account_id","NULL",false))).join("\n")+
   "\n END IF;\n RETURN NULL;\nEND; $pia$;",
   "REVOKE ALL ON FUNCTION public.pia_transaction_log_from_auth() FROM PUBLIC;",
   "CREATE TRIGGER pia_transaction_log_from_auth AFTER INSERT ON public.protocolia_auth_event FOR EACH ROW EXECUTE FUNCTION public.pia_transaction_log_from_auth();");
 }
 // Administrative events: the administrator is the primary account, the touched account the secondary.
 const admin=p.identityEvents.filter(e=>e.source==="identity");
 if(admin.length){
  schema.push("CREATE FUNCTION public.pia_transaction_log_from_identity() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nBEGIN\n"+
   admin.map((e,i)=>" "+(i?"ELSIF":"IF")+" NEW.kind="+lit(e.kind)+" THEN "+ins("NEW.at_seconds",e.code,e.event,"NEW.actor_id",e.secondary?"NEW.target_id":"NULL",e.secondaryViewable)).join("\n")+
   "\n END IF;\n RETURN NULL;\nEND; $pia$;",
   "REVOKE ALL ON FUNCTION public.pia_transaction_log_from_identity() FROM PUBLIC;",
   "CREATE TRIGGER pia_transaction_log_from_identity AFTER INSERT ON public.protocolia_identity_event FOR EACH ROW EXECUTE FUNCTION public.pia_transaction_log_from_identity();");
 }
 // Own password change: the account is the primary; the row has no secondary.
 const credential=p.identityEvents.filter(e=>e.source==="credential");
 if(credential.length){
  schema.push("CREATE FUNCTION public.pia_transaction_log_from_credential() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nBEGIN\n"+
   credential.map((e,i)=>" "+(i?"ELSIF":"IF")+" NEW.kind="+lit(e.kind)+" THEN "+ins("NEW.at_seconds",e.code,e.event,"NEW.account_id","NULL",false)).join("\n")+
   "\n END IF;\n RETURN NULL;\nEND; $pia$;",
   "REVOKE ALL ON FUNCTION public.pia_transaction_log_from_credential() FROM PUBLIC;",
   "CREATE TRIGGER pia_transaction_log_from_credential AFTER INSERT ON public.protocolia_credential_event FOR EACH ROW EXECUTE FUNCTION public.pia_transaction_log_from_credential();");
 }
 // Notifications: one outbox row and one log entry per queued message, written by a trigger on the log itself.
 if(p.notifications){
  const {mailbox,rules}=p.notifications,names=rules.flatMap(r=>r.on);
  schema.push("CREATE TABLE public.protocolia_notification_outbox (notification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, at_seconds bigint NOT NULL CHECK(at_seconds>=0), source_event bigint NOT NULL UNIQUE REFERENCES public.protocolia_transaction_log(event_id), notification text NOT NULL, recipient_id text NOT NULL CHECK(recipient_id ~ "+lit(uuid)+"), address text NULL, subject text NOT NULL, status text NOT NULL, "+
    "CHECK(("+rules.map(r=>"(notification="+lit(r.name)+" AND subject="+lit(r.subject)+")").join(" OR ")+")), CHECK((status='queued' AND address IS NOT NULL) OR (status='unaddressed' AND address IS NULL)));",
   "REVOKE ALL ON TABLE public.protocolia_notification_outbox FROM PUBLIC;",
   "CREATE INDEX pia_notification_outbox_recipient ON public.protocolia_notification_outbox (recipient_id,notification_id);",
   "CREATE FUNCTION public.pia_notification_from_log() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\nDECLARE v_recipient text; v_address text;\nBEGIN\n"+
   rules.map((r,i)=>" "+(i?"ELSIF":"IF")+" NEW.operation IN ("+r.on.map(lit).join(",")+") THEN\n  v_recipient:=NEW."+r.recipient+"_id;\n  IF v_recipient IS NOT NULL THEN\n"+
    "   SELECT m."+q(mailbox.address)+" INTO v_address FROM public."+q(mailbox.entity)+" m WHERE m."+q(mailbox.owner)+"=v_recipient;\n"+
    "   INSERT INTO public.protocolia_notification_outbox(at_seconds,source_event,notification,recipient_id,address,subject,status) VALUES(NEW.at_seconds,NEW.event_id,"+lit(r.name)+",v_recipient,v_address,"+lit(r.subject)+",CASE WHEN v_address IS NULL THEN 'unaddressed' ELSE 'queued' END);\n"+
    "   "+ins("NEW.at_seconds",r.code,r.name,"v_recipient","NULL",false)+"\n  END IF;").join("\n")+
   "\n END IF;\n RETURN NULL;\nEND; $pia$;",
   "REVOKE ALL ON FUNCTION public.pia_notification_from_log() FROM PUBLIC;",
   // The address a message to this account would go to, or NULL; a reset is refused without one.
   "CREATE FUNCTION public.pia_notification_address(p_account text) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$ SELECT m."+q(mailbox.address)+" FROM public."+q(mailbox.entity)+" m WHERE m."+q(mailbox.owner)+"=p_account $pia$;",
   "REVOKE ALL ON FUNCTION public.pia_notification_address(text) FROM PUBLIC;",
   "CREATE TRIGGER pia_notification_from_log AFTER INSERT ON public.protocolia_transaction_log FOR EACH ROW WHEN (NEW.operation IN ("+names.map(lit).join(",")+")) EXECUTE FUNCTION public.pia_notification_from_log();");
 }
 const has=g=>"(decision->'capabilities') ? "+lit(g);
 const day=v=>"(extract(epoch FROM ("+v+")::timestamp AT TIME ZONE 'UTC'))::bigint";
 const parseDate=(k,v)=>" IF p_input ? "+lit(k)+" THEN\n  IF jsonb_typeof(p_input->"+lit(k)+") IS DISTINCT FROM 'string' OR (p_input->>"+lit(k)+") !~ "+lit(date)+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  "  BEGIN "+v+":=to_date(p_input->>"+lit(k)+",'YYYY-MM-DD'); EXCEPTION WHEN others THEN RETURN jsonb_build_object('status',400); END;\n"+
  "  IF to_char("+v+",'YYYY-MM-DD') IS DISTINCT FROM (p_input->>"+lit(k)+") THEN RETURN jsonb_build_object('status',400); END IF;\n END IF;\n";
 schema.push("CREATE FUNCTION public."+TRANSACTION_LOG_FUNCTION+"(p_digest text,p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia$\n"+
  "DECLARE decision jsonb; v_account text; v_limit integer; v_before bigint; v_from date; v_to date; v_count integer:=0; v_next bigint; v_last bigint; v_records jsonb:='[]'::jsonb; row_data record;\nBEGIN\n"+
  " decision:=public.pia_managed_access(p_digest,false);\n"+
  " IF NOT COALESCE((decision->>'admitted')::boolean,false) THEN RETURN jsonb_build_object('status',401); END IF;\n"+
  " IF NOT COALESCE("+has(p.gate)+",false) THEN RETURN jsonb_build_object('status',403); END IF;\n"+
  " v_account:=decision->>'account';\n"+
  " IF p_input IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF NOT (p_input ? 'limit') OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_input) AS x(k) WHERE x.k NOT IN ('before','from','to','limit')) OR jsonb_typeof(p_input->'limit') IS DISTINCT FROM 'number' OR (p_input->>'limit') !~ '^[1-9][0-9]{0,2}$' THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " v_limit:=(p_input->>'limit')::integer;\n"+
  " IF v_limit>"+p.maximum+" THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " IF p_input ? 'before' THEN\n  IF jsonb_typeof(p_input->'before') IS DISTINCT FROM 'number' OR (p_input->>'before') !~ '^[1-9][0-9]{0,9}$' OR (p_input->>'before')::bigint>2147483647 THEN RETURN jsonb_build_object('status',400); END IF;\n  v_before:=(p_input->>'before')::bigint;\n END IF;\n"+
  parseDate("from","v_from")+parseDate("to","v_to")+
  " IF v_from IS NOT NULL AND v_to IS NOT NULL AND v_to<v_from THEN RETURN jsonb_build_object('status',400); END IF;\n"+
  " FOR row_data IN SELECT l.event_id,l.code,l.at_seconds,l.primary_id,a."+q(p.identity.role)+" AS actor_role,l.secondary_id FROM public.protocolia_transaction_log l JOIN public."+q(p.identity.entity)+" a ON a."+q(p.identity.key)+"=l.primary_id"+
  " WHERE (l.primary_id=v_account OR (l.secondary_id=v_account AND l.secondary_viewable)) AND (v_before IS NULL OR l.event_id<v_before)"+
  " AND (v_from IS NULL OR l.at_seconds>="+day("v_from")+") AND (v_to IS NULL OR l.at_seconds<"+day("v_to+1")+") AND l.event_id<=2147483647 ORDER BY l.event_id DESC LIMIT v_limit+1 LOOP\n"+
  "   IF v_count=v_limit THEN v_next:=v_last; EXIT; END IF;\n"+
  "   v_count:=v_count+1; v_last:=row_data.event_id;\n"+
  "   v_records:=v_records||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('event',row_data.event_id,'code',row_data.code,'at',to_char(to_timestamp(row_data.at_seconds) AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),'actor',row_data.primary_id,'actorRole',row_data.actor_role,'subject',row_data.secondary_id)));\n"+
  " END LOOP;\n"+
  " "+ins("floor(extract(epoch FROM clock_timestamp()))::bigint",p.code,p.operation,"v_account","NULL",false)+"\n"+
  " RETURN jsonb_build_object('status',200,'record',jsonb_strip_nulls(jsonb_build_object('records',v_records,'next',v_next)));\nEND; $pia$;",
  "REVOKE ALL ON FUNCTION public."+TRANSACTION_LOG_FUNCTION+"(text,jsonb) FROM PUBLIC;");
 return {...p,schema,functionName:TRANSACTION_LOG_FUNCTION,operations};
}

// The read's HTTP shape: a closed window in, a bounded newest-first page out.
export function assertManagedTransactionLogSchema(ir,api){
 const p=bindManagedTransactionLog(ir);
 if(!p)return null;
 const op=ir.operations.find(x=>x.name===p.operation),ep=api.paths?.[op.path]?.post;
 const resolve=x=>{if(!x?.$ref)return x;const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(x.$ref);if(!m||!shape(x,"$ref"))fail("schema reference");const s=api.components?.schemas?.[m[1]];if(!s||s.$ref)fail("schema reference");return s;};
 const same=(a,b)=>Array.isArray(a)&&[...a].sort().join(",")===[...b].sort().join(",");
 const object=(x,keys,required)=>{const s=resolve(x);if(s?.type!=="object"||!same(Object.keys(s.properties??{}),keys)||!same(s.required??[],required)||s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("closed log DTO");return s.properties;};
 const integer=(x,min,max)=>{const s=resolve(x);if(s?.type!=="integer"||s.format!=="int32"&&s.format!==undefined||s.minimum!==min||s.maximum!==max)fail("bounded integer");};
 const string=(x,min,max,pattern)=>{const s=resolve(x);if(s?.type!=="string"||s.minLength!==min||s.maxLength!==max||s.pattern!==pattern||s.enum!==undefined)fail("bounded string");};
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||Object.keys(ep.responses??{}).sort().join(",")!=="200,400,401,403")fail("closed log HTTP schema");
 const input=object(ep.requestBody.content?.["application/json"]?.schema,["before","from","to","limit"],["limit"]);
 integer(input.before,1,2147483647);integer(input.limit,1,p.maximum);
 for(const k of ["from","to"])string(input[k],10,10,date);
 const output=object(ep.responses["200"]?.content?.["application/json"]?.schema,["records","next"],["records"]);
 integer(output.next,1,2147483647);
 const records=resolve(output.records);
 if(records?.type!=="array"||records.maxItems!==p.maximum)fail("bounded log page");
 const row=object(records.items,["event","code","at","actor","actorRole","subject"],["event","code","at","actor","actorRole"]);
 integer(row.event,1,2147483647);integer(row.code,1,9999);
 string(row.at,20,20,"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$");
 string(row.actor,36,36,"^[0-9a-f-]+$");string(row.subject,36,36,"^[0-9a-f-]+$");string(row.actorRole,1,40,undefined);
 return p;
}

// Deterministic description for the Passport: which code each operation writes, and who sees it.
export function managedTransactionLogModel(ir){
 const p=bindManagedTransactionLog(ir);
 if(!p)return null;
 return {version:"managed-transaction-log/v1",operation:p.operation,gate:p.gate,code:p.code,maximum:p.maximum,
  entries:p.entries.map(e=>({operation:e.operation,family:e.family,code:e.code,...(e.secondary?{secondary:[...e.secondary]}:{}),secondaryViewable:e.secondaryViewable})),
  ...(p.identityEvents.length?{identityEvents:p.identityEvents.map(e=>({event:e.event,code:e.code,primary:e.primary,secondaryViewable:e.secondaryViewable}))}:{}),
  ...(p.notifications?{notifications:{mailbox:{...p.notifications.mailbox},delivery:"outbox-only",rules:p.notifications.rules.map(r=>({...r,on:[...r.on]}))}}:{})};
}
