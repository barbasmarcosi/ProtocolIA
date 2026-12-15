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

test("closed code mapping covers every contextual operation once with its counterparty",()=>{
 const p=bindManagedTransactionLog(built.ir);
 assert.equal(p.operation,"viewAccessLog");assert.equal(p.code,1301);assert.equal(p.maximum,50);assert.equal(p.gate,"identity.session");
 assert.deepEqual(p.entries.map(e=>[e.code,e.operation,e.family,e.secondary??null,e.secondaryViewable]),[
  [611,"listUpcomingAppointments","list",null,false],[640,"submitRequest","create",["hcp"],true],[641,"listPendingRequests","list",null,false],
  [642,"withdrawRequest","transition",["hcp"],true],[643,"readRequest","read",["patient","hcp"],true],
  [650,"approveRequest","transition",["patient"],true],[651,"rejectRequest","transition",["patient"],true]]);
 assert.deepEqual(managedTransactionLogModel(built.ir).entries.map(e=>e.code),[611,640,641,642,643,650,651]);
 assert.equal(bindManagedTransactionLog(withoutTransactionLog(built.ir)),null);
 assert.equal(assertManagedTransactionLogSchema(built.ir,built.api).operation,"viewAccessLog");
});

test("triggers write the log inside the audited transaction and the view reads own or visible entries",()=>{
 const p=managedTransactionLogSql(built.ir),ddl=p.schema.join("\n");
 assert.match(ddl,/CREATE TABLE public\.protocolia_transaction_log/);
 assert.match(ddl,/code=643 AND operation='readRequest' AND secondary_id IS NOT NULL AND secondary_viewable=true/);
 assert.match(ddl,/code=1301 AND operation='viewAccessLog' AND secondary_id IS NULL AND secondary_viewable=false/);
 for(const family of ["read","transition","create","list"])
  assert.match(ddl,new RegExp("AFTER INSERT ON public\\.protocolia_context_"+family+"_event FOR EACH ROW"));
 assert.doesNotMatch(ddl,/protocolia_context_(edit|reassign)_event/);
 assert.match(ddl,/CASE WHEN r\."patient"<>NEW\.actor_id THEN r\."patient" WHEN r\."hcp"<>NEW\.actor_id THEN r\."hcp" ELSE r\."patient" END/);
 assert.match(ddl,/ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unlogged contextual operation'/);
 assert.match(ddl,/l\.primary_id=v_account OR \(l\.secondary_id=v_account AND l\.secondary_viewable\)/);
 assert.match(ddl,/ORDER BY l\.event_id DESC LIMIT v_limit\+1/);
 assert.match(ddl,/v_to<v_from THEN RETURN jsonb_build_object\('status',400\)/);
 assert.match(ddl,/to_char\(v_from,'YYYY-MM-DD'\) IS DISTINCT FROM/);
 assert.match(ddl,/VALUES\(floor\(extract\(epoch FROM clock_timestamp\(\)\)\)::bigint,1301,'viewAccessLog',v_account,NULL,false\)/);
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
