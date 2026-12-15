import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {bindManagedTransactionLog,managedTransactionLogSql,assertManagedTransactionLogSchema,managedTransactionLogModel,withoutTransactionLog} from "../../packages/adapters/managed-transaction-log.mjs";

const root="examples/vnext/itrust-composed";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
const compile=(src,diagnostic)=>{
 const tmp=mkdtempSync(join("examples/vnext",".tlog-"));
 try{
  cpSync(join(root,"contracts"),join(tmp,"contracts"),{recursive:true});
  cpSync(join(root,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
  writeFileSync(join(tmp,"contracts/main.tsp"),src);
  const r=spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),["compile",tmp],{encoding:"utf8",timeout:120000});
  const log=(r.stdout??"")+(r.stderr??"");
  if(diagnostic){assert.notEqual(r.status,0,log);assert.match(log,diagnostic);return;}
  assert.equal(r.status,0,log);
  const load=f=>JSON.parse(readFileSync(join(tmp,"tsp-output",f),"utf8"));
  return {ir:load("@protocolia/compiler/ir.json"),api:load("@typespec/openapi3/openapi.json")};
 }finally{rmSync(tmp,{recursive:true,force:true});}
};
const built=compile(source);
const clone=()=>structuredClone(built.ir);
const log=ir=>ir.operations.find(o=>o.behavior?.kind==="managedTransactionLog");
// The same contract without the UC11 S2 password reset (its operations, its logged event and its notification).
const resetKinds=["managedPasswordResetRequest","managedPasswordResetComplete"];
const noReset=ir=>{
 ir.operations=ir.operations.filter(o=>!resetKinds.includes(o.behavior?.kind));
 const spec=log(ir).managedTransactionLog;
 spec.identity=spec.identity.filter(e=>e.event!=="credential.reset");
 spec.notifications.rules=spec.notifications.rules.filter(r=>!r.on.includes("credential.reset"));
 return ir;
};

test("closed code mapping covers every contextual operation once with its counterparty",()=>{
 const p=bindManagedTransactionLog(built.ir);
 assert.equal(p.operation,"viewAccessLog");assert.equal(p.code,1301);assert.equal(p.maximum,50);assert.equal(p.gate,"identity.session");
 assert.deepEqual(p.entries.map(e=>[e.code,e.operation,e.family,e.secondary??null,e.secondaryViewable]),[
  [400,"readOwnDemographics","profile",null,false],[410,"saveOwnDemographics","upsert",null,false],
  [500,"createHospital","catalog_create",null,false],[501,"viewHospital","catalog_view",null,false],[502,"editHospital","catalog_edit",null,false],
  [503,"deleteHospital","catalog_delete",null,false],[599,"listHospitals","catalog_list",null,false],
  [611,"listUpcomingAppointments","list",null,false],[640,"submitRequest","create",["hcp"],true],[641,"listPendingRequests","list",null,false],
  [642,"withdrawRequest","transition",["hcp"],true],[643,"readRequest","read",["patient","hcp"],true],
  [650,"approveRequest","transition",["patient"],true],[651,"rejectRequest","transition",["patient"],true],
  [800,"createOfficeVisit","record_create",["patient"],true],[801,"viewOfficeVisit","record_view",["patient"],true],[802,"editOfficeVisit","record_edit",["patient"],true],
  [810,"viewOwnOfficeVisit","record_view",["hcp"],true],[897,"listDocumentedOfficeVisits","record_list",null,false],[898,"listOwnOfficeVisits","record_list",null,false],
  [900,"createDrug","catalog_create",null,false],[901,"editDrug","catalog_edit",null,false],[902,"deleteDrug","catalog_delete",null,false],[903,"listDrugs","catalog_list",null,false],
  [910,"createPrescription","record_create",["patient"],true],[911,"editPrescription","record_edit",["patient"],true],[912,"deletePrescription","record_delete",["patient"],true],
  [913,"viewPrescription","record_view",["patient"],true],[914,"listOwnPrescriptions","record_list",null,false],[915,"listVisitPrescriptions","record_list",null,false],
  [1001,"createDiagnosisCode","catalog_create",null,false],[1002,"deleteDiagnosisCode","catalog_delete",null,false],[1003,"editDiagnosisCode","catalog_edit",null,false],
  [1004,"viewDiagnosisCode","catalog_view",null,false],[1005,"listDiagnosisCodes","catalog_list",null,false],
  [1006,"viewDiagnosis","record_view",["patient"],true],[1007,"listVisitDiagnoses","record_list",null,false],[1008,"listOwnDiagnoses","record_list",null,false],
  [1009,"createDiagnosis","record_create",["patient"],true],[1010,"editDiagnosis","record_edit",["patient"],true],[1011,"deleteDiagnosis","record_delete",["patient"],true],
  [1200,"readPatientDemographics","profile",["owner"],true],[1210,"savePatientDemographics","upsert",["owner"],true]]);
 assert.deepEqual(managedTransactionLogModel(built.ir).entries.map(e=>e.code),[400,410,500,501,502,503,599,611,640,641,642,643,650,651,800,801,802,810,897,898,900,901,902,903,910,911,912,913,914,915,1001,1002,1003,1004,1005,1006,1007,1008,1009,1010,1011,1200,1210]);
 assert.equal(bindManagedTransactionLog(withoutTransactionLog(built.ir)),null);
 assert.equal(assertManagedTransactionLogSchema(built.ir,built.api).operation,"viewAccessLog");
});

test("triggers write the log inside the audited transaction and the view reads own or visible entries",()=>{
 const p=managedTransactionLogSql(built.ir),ddl=p.schema.join("\n");
 assert.match(ddl,/CREATE TABLE public\.protocolia_transaction_log/);
 assert.match(ddl,/code=643 AND operation='readRequest' AND primary_id IS NOT NULL AND origin_digest IS NULL AND secondary_id IS NOT NULL AND secondary_viewable=true/);
 assert.match(ddl,/code=1301 AND operation='viewAccessLog' AND primary_id IS NOT NULL AND origin_digest IS NULL AND secondary_id IS NULL AND secondary_viewable=false/);
 for(const family of ["read","transition","create","list","profile","upsert","record_create","record_view","record_list","record_edit","record_delete"])
  assert.match(ddl,new RegExp("AFTER INSERT ON public\\.protocolia_context_"+family+"_event FOR EACH ROW"));
 assert.doesNotMatch(ddl,/protocolia_context_(edit|reassign)_event/);
 assert.match(ddl,/CASE WHEN r\."patient"<>NEW\.actor_id THEN r\."patient" WHEN r\."hcp"<>NEW\.actor_id THEN r\."hcp" ELSE r\."patient" END/);
 assert.match(ddl,/ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unlogged contextual operation'/);
 assert.match(ddl,/l\.primary_id=v_account OR \(l\.secondary_id=v_account AND l\.secondary_viewable\)/);
 assert.match(ddl,/ORDER BY l\.event_id DESC LIMIT v_limit\+1/);
 assert.match(ddl,/v_to<v_from THEN RETURN jsonb_build_object\('status',400\)/);
 assert.match(ddl,/to_char\(v_from,'YYYY-MM-DD'\) IS DISTINCT FROM/);
 assert.match(ddl,/VALUES\(floor\(extract\(epoch FROM clock_timestamp\(\)\)\)::bigint,1301,'viewAccessLog',v_account,NULL,false,NULL\)/);
 assert.match(ddl,/REVOKE ALL ON TABLE public\.protocolia_transaction_log FROM PUBLIC/);
 assert.doesNotMatch(ddl,/SECURITY DEFINER|password_hash|SELECT \*/);
});

test("refuse open, partial, ambiguous or privileged logs",()=>{
 const spec=ir=>log(ir).managedTransactionLog;
 const entry=(ir,name)=>spec(ir).entries.find(e=>e.operation===name);
 for(const [mutate,reason] of [
  [ir=>spec(ir).entries.pop(),/exact closed code mapping/],
  [ir=>spec(ir).entries.push({...spec(ir).entries[0]}),/exact closed code mapping/],
  [ir=>entry(ir,"readRequest").code=1301,/exact closed code mapping/],
  [ir=>entry(ir,"approveRequest").code=650.5,/closed entry/],
  [ir=>entry(ir,"approveRequest").code=10000,/closed entry/],
  [ir=>entry(ir,"approveRequest").extra=true,/closed entry/],
  [ir=>entry(ir,"approveRequest").operation="deleteEverything",/unknown contextual operation/],
  [ir=>entry(ir,"listPendingRequests").secondary="hcp",/secondary account reference/],
  [ir=>entry(ir,"approveRequest").secondary="comments",/secondary account reference/],
  [ir=>entry(ir,"approveRequest").secondary=["patient","patient"],/secondary account reference/],
  [ir=>entry(ir,"approveRequest").secondary=[],/secondary account reference/],
  [ir=>{delete entry(ir,"approveRequest").secondary;},/visibility without a secondary account/],
  [ir=>spec(ir).maximum=51,/bounded descriptor/],
  [ir=>spec(ir).maximum=0,/bounded descriptor/],
  [ir=>spec(ir).code=0,/bounded descriptor/],
  [ir=>spec(ir).operation="other",/one exact log operation/],
  [ir=>log(ir).capability="accounts.manage",/own-log authority/],
  [ir=>log(ir).capability="public",/own-log authority/],
  [ir=>log(ir).capability="appointment.read",/own-log authority/],
  [ir=>log(ir).statuses=[200,400,401,403,404],/closed protected log read/],
  [ir=>log(ir).method="GET",/closed protected log read/],
  [ir=>log(ir).entity="AppointmentRequest",/identity operation bypass|closed protected log read/],
  [ir=>ir.operations.push({...structuredClone(log(ir)),name:"viewAgain",path:"/api/again",managedTransactionLog:{...spec(ir),operation:"viewAgain"}}),/one exact log operation/],
 ]){const ir=clone();mutate(ir);assert.throws(()=>bindManagedTransactionLog(ir),reason);}
});

test("identity events map the managed identity's own audit rows, with origin-only rows readable by nobody",()=>{
 const p=managedTransactionLogSql(built.ir),ddl=p.schema.join("\n");
 assert.deepEqual(p.identityEvents.map(e=>[e.code,e.event,e.primary,e.secondary]),[
  [1,"authentication.failure","optional",false],[2,"authentication.success","required",false],[3,"session.logout","required",false],
  [4,"account.locked","required",false],[5,"origin.locked","none",false],[6,"account.banned","required",false],[7,"origin.banned","none",false],
  [100,"identity.created","required",true],[101,"identity.viewed","required",true],[102,"identity.listed","required",false],
  [103,"identity.deleted","required",true],[104,"identity.updated","required",true],
  [1100,"credential.rejected","required",false],[1101,"credential.changed","required",false],[1102,"credential.reset","required",false]]);
 assert.match(ddl,/AFTER INSERT ON public\.protocolia_auth_event FOR EACH ROW EXECUTE FUNCTION public\.pia_transaction_log_from_auth\(\)/);
 assert.match(ddl,/AFTER INSERT ON public\.protocolia_identity_event FOR EACH ROW EXECUTE FUNCTION public\.pia_transaction_log_from_identity\(\)/);
 assert.match(ddl,/CHECK\(primary_id IS NOT NULL OR origin_digest IS NOT NULL\)/);
 assert.match(ddl,/\(code=5 AND operation='origin\.locked' AND primary_id IS NULL AND secondary_id IS NULL AND secondary_viewable=false\)/);
 assert.match(ddl,/\(code=1 AND operation='authentication\.failure' AND secondary_id IS NULL AND secondary_viewable=false\)/);
 assert.match(ddl,/\(code=640 AND operation='submitRequest' AND primary_id IS NOT NULL AND origin_digest IS NULL AND secondary_id IS NOT NULL AND secondary_viewable=true\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,1,'authentication\.failure',NEW\.account_id,NULL,false,CASE WHEN NEW\.account_id IS NULL THEN NEW\.origin_digest END\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,7,'origin\.banned',NULL,NULL,false,NEW\.origin_digest\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,102,'identity\.listed',NEW\.actor_id,NULL,false,NULL\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,103,'identity\.deleted',NEW\.actor_id,NEW\.target_id,false,NULL\)/);
 // Unmapped session endings (idle, absolute, credential, identity) stay in the internal audit only.
 assert.doesNotMatch(ddl,/NEW\.kind='idle'|NEW\.kind='absolute'/);
 assert.match(ddl,/AFTER INSERT ON public\.protocolia_credential_event FOR EACH ROW EXECUTE FUNCTION public\.pia_transaction_log_from_credential\(\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,1101,'credential\.changed',NEW\.account_id,NULL,false,NULL\)/);
 assert.match(ddl,/VALUES\(NEW\.at_seconds,1102,'credential\.reset',NEW\.account_id,NULL,false,NULL\)/);
 assert.deepEqual(managedTransactionLogModel(built.ir).identityEvents.map(e=>e.code),[1,2,3,4,5,6,7,100,101,102,103,104,1100,1101,1102]);
 const events=ir=>log(ir).managedTransactionLog.identity;
 for(const [mutate,reason] of [
  [ir=>events(ir).push({event:"authentication.failure",code:8}),/exact closed code mapping/],
  [ir=>events(ir)[0].code=1301,/exact closed code mapping/],
  [ir=>events(ir)[1].code=640,/exact closed code mapping/],
  [ir=>events(ir).push({event:"session.forever",code:9}),/unknown identity event/],
  [ir=>events(ir).push({event:"identity.created.twice",code:9}),/closed identity event|unknown identity event/],
  [ir=>events(ir)[0].secondaryViewable=true,/closed identity event/],
  [ir=>{delete events(ir).find(e=>e.event==="identity.viewed").secondaryViewable;},/closed identity event/],
  [ir=>events(ir).find(e=>e.event==="identity.listed").secondaryViewable=true,/visibility without a secondary account/],
  [ir=>events(ir).find(e=>e.event==="identity.updated").code=0,/closed identity event/],
  [ir=>{noReset(ir);log(ir).managedTransactionLog.identity=[];},/bounded identity events/],
  [ir=>{noReset(ir);log(ir).managedTransactionLog.identity={};},/bounded identity events/],
  [ir=>events(ir).find(e=>e.event==="credential.changed").secondaryViewable=false,/closed identity event/],
  [ir=>{ir.operations=ir.operations.filter(o=>o.behavior.kind!=="managedPasswordChange"&&!resetKinds.includes(o.behavior.kind));},/identity event without its operation credential/],
  [ir=>{ir.operations=ir.operations.filter(o=>!resetKinds.includes(o.behavior.kind));},/identity event without its operation credential\.reset/],
 ]){const ir=clone();mutate(ir);assert.throws(()=>bindManagedTransactionLog(ir),reason);}
 // Notifications name identity events, so dropping the events refuses them; without both the log has no identity triggers.
 assert.throws(()=>{const ir=noReset(clone());delete log(ir).managedTransactionLog.identity;bindManagedTransactionLog(ir);},/notification source must be one logged event/);
 const without=noReset(clone());delete log(without).managedTransactionLog.identity;delete log(without).managedTransactionLog.notifications;
 const plain=managedTransactionLogSql(without);
 assert.deepEqual(plain.identityEvents,[]);
 assert.doesNotMatch(plain.schema.join("\n"),/protocolia_auth_event|protocolia_identity_event|protocolia_credential_event/);
});

test("the HTTP schema of the log read is closed and bounded",()=>{
 const schema=n=>built.api.components.schemas[n];
 for(const [mutate,reason] of [
  [api=>{delete api.components.schemas.LogWindow.properties.to;},/closed log DTO/],
  [api=>{api.components.schemas.LogWindow.properties.limit.maximum=100;},/bounded integer/],
  [api=>{api.components.schemas.LogEntry.properties.at.pattern="^.*$";},/bounded string/],
  [api=>{api.components.schemas.LogPage.properties.records.maxItems=100;},/bounded log page/],
 ]){
  assert.ok(schema("LogWindow")&&schema("LogEntry")&&schema("LogPage"));
  const api=structuredClone(built.api);mutate(api);
  assert.throws(()=>assertManagedTransactionLogSchema(built.ir,api),reason);
 }
});

test("the compiler refuses a log that leaves a contextual operation unmapped",()=>{
 const reduced=source.replace(/,\{\\"operation\\":\\"listUpcomingAppointments\\"[^}]*\}/,"");
 assert.notEqual(reduced,source);
 compile(reduced,/exact closed code mapping/);
});

test("notifications queue one outbox message per chosen logged event, addressed from the account's own mailbox record",()=>{
 const p=managedTransactionLogSql(built.ir),ddl=p.schema.join("\n");
 assert.deepEqual(p.notifications.mailbox,{entity:"Demographics",owner:"owner",address:"email"});
 assert.deepEqual(p.notifications.rules.map(r=>[r.code,r.name,r.on,r.recipient]),[
  [1401,"passwordChangeEmail",["credential.changed"],"primary"],
  [1402,"appointmentStatusEmail",["approveRequest","rejectRequest"],"secondary"],
  [1403,"lockoutEmail",["account.locked","account.banned"],"primary"],
  [1405,"passwordResetEmail",["credential.reset"],"primary"]]);
 assert.match(ddl,/CREATE TABLE public\.protocolia_notification_outbox/);
 assert.match(ddl,/source_event bigint NOT NULL UNIQUE REFERENCES public\.protocolia_transaction_log\(event_id\)/);
 assert.match(ddl,/CHECK\(\(status='queued' AND address IS NOT NULL\) OR \(status='unaddressed' AND address IS NULL\)\)/);
 assert.match(ddl,/\(code=1402 AND operation='appointmentStatusEmail' AND primary_id IS NOT NULL AND origin_digest IS NULL AND secondary_id IS NULL AND secondary_viewable=false\)/);
 assert.match(ddl,/ELSIF NEW\.operation IN \('approveRequest','rejectRequest'\) THEN\n  v_recipient:=NEW\.secondary_id;/);
 assert.match(ddl,/SELECT m\."email" INTO v_address FROM public\."demographics" m WHERE m\."owner"=v_recipient;/);
 assert.match(ddl,/AFTER INSERT ON public\.protocolia_transaction_log FOR EACH ROW WHEN \(NEW\.operation IN \('credential\.changed','approveRequest','rejectRequest','account\.locked','account\.banned','credential\.reset'\)\)/);
 assert.match(ddl,/REVOKE ALL ON TABLE public\.protocolia_notification_outbox FROM PUBLIC/);
 assert.doesNotMatch(ddl,/password_hash|SECURITY DEFINER/);
 assert.deepEqual(managedTransactionLogModel(built.ir).notifications.delivery,"outbox-only");
 const notes=ir=>log(ir).managedTransactionLog.notifications;
 const rule=(ir,name)=>notes(ir).rules.find(r=>r.name===name);
 for(const [mutate,reason] of [
  [ir=>{notes(ir).extra=1;},/closed notifications/],
  [ir=>{notes(ir).rules=[];},/closed notifications/],
  [ir=>{notes(ir).mailbox.entity="Identity";},/mailbox/],
  [ir=>{notes(ir).mailbox.entity="AppointmentRequest";notes(ir).mailbox.owner="patient";notes(ir).mailbox.address="comments";},/mailbox/],
  [ir=>{notes(ir).mailbox.address="owner";},/mailbox/],
  [ir=>{notes(ir).mailbox.owner="email";},/mailbox/],
  [ir=>{rule(ir,"lockoutEmail").code=1301;},/exact closed code mapping/],
  [ir=>{rule(ir,"lockoutEmail").code=650;},/exact closed code mapping/],
  [ir=>{rule(ir,"lockoutEmail").name="passwordChangeEmail";},/exact closed code mapping/],
  [ir=>{rule(ir,"lockoutEmail").name="approveRequest";},/shadows a logged event/],
  [ir=>{rule(ir,"lockoutEmail").on.push("credential.changed");},/used once/],
  [ir=>{rule(ir,"lockoutEmail").on=["viewAccessLog"];},/one logged event/],
  [ir=>{rule(ir,"lockoutEmail").on=["origin.locked"];},/recipient primary not recorded/],
  [ir=>{rule(ir,"passwordChangeEmail").recipient="secondary";},/recipient secondary not recorded/],
  [ir=>{rule(ir,"passwordChangeEmail").recipient="admin";},/closed notification rule/],
  [ir=>{rule(ir,"passwordChangeEmail").subject="Your new password is <x>";},/closed notification rule/],
  [ir=>{rule(ir,"passwordChangeEmail").body="x";},/closed notification rule/],
  [ir=>{rule(ir,"passwordChangeEmail").on=[];},/closed notification rule/],
 ]){const ir=noReset(clone());mutate(ir);assert.throws(()=>bindManagedTransactionLog(ir),reason);}
 // A password reset needs its logged event and a notification on it.
 for(const mutate of [
  ir=>{rule(ir,"passwordResetEmail").on=["credential.rejected"];},
  ir=>{notes(ir).rules=notes(ir).rules.filter(r=>r.name!=="passwordResetEmail");log(ir).managedTransactionLog.identity=log(ir).managedTransactionLog.identity.filter(e=>e.event!=="credential.reset");},
 ]){const ir=clone();mutate(ir);assert.throws(()=>bindManagedTransactionLog(ir),/logged and notified credential\.reset/);}
 assert.match(ddl,/CREATE FUNCTION public\.pia_notification_address\(p_account text\) RETURNS text LANGUAGE sql STABLE SECURITY INVOKER/);
 assert.throws(()=>{const ir=clone();delete log(ir).managedTransactionLog.notifications;bindManagedTransactionLog(ir);},/logged and notified credential\.reset/);
 const without=noReset(clone());delete log(without).managedTransactionLog.notifications;
 const plain=managedTransactionLogSql(without);
 assert.equal(plain.notifications,undefined);
 assert.doesNotMatch(plain.schema.join("\n"),/notification/);
});
