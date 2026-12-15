// iTrust2 UC3 (contextual and identity transaction codes), UC4/UC12 (demographics), UC5 (hospital catalog), UC7 (office visits), UC8 (basic health metrics), UC10 (visit diagnoses), UC9 (drug catalog and prescriptions), UC1 (all seven roles), UC10 (ICD-10 code catalog), UC11 (own password change and reset by email), UC13 (own access log) and UC14 (notification outbox) HTTP acceptance on a generated backend.
// Real disposable PostgreSQL; synthetic identities and data only.
// Source: ncsu-csc326/iTrust2 @ e8b26efce9bfc08c65150640f08fdeddcc08a96f, UC1, UC2, UC3, UC4, UC5, UC6, UC8, UC9, UC10, UC11, UC12, UC13 and UC14 logging tables, and the source TransactionType for office visits.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-itrust-transaction-log-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8')).namespace,'ITrustComposed');
const project='pia_tlog_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-tlog-'));
const env={
  PROTOCOLIA_AUTH_MODE:'demo',PROTOCOLIA_ALLOW_DEMO_AUTH:'false',
  PROTOCOLIA_ACCOUNT_SECRET:randomBytes(32).toString('hex'),
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'protocol_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'protocol_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')||k.endsWith('SECRET')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
function sql(text){
  const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-q','-f','-'),
    {cwd:root,env:{...process.env,...env},input:text+'\n',encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
  if(r.error||r.status!==0)throw Error('Witness SQL failed: '+redact(r.stderr||r.error?.message||''));
  return r.stdout.trim();
}
function sqlFails(text){
  const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-q','-f','-'),
    {cwd:root,env:{...process.env,...env},input:text+'\n',encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
  if(r.error)throw r.error;
  return r.status!==0;
}
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){
    try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200)return;}catch{}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw Error('Generated app not healthy');
}
const admin='00000000-0000-4000-8000-000000000001',adminPass='synthetic-admin-pass',password='synthetic-user';
const hash=p=>{const salt=randomBytes(16);return 'pbkdf2-sha256$600000$'+salt.toString('base64')+'$'+pbkdf2Sync(p,salt,600000,32,'sha256').toString('base64');};
const checks=[];
const pass=name=>checks.push(name);
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  sql("INSERT INTO public.identity(code,mid,role,enabled) VALUES ('"+admin+"','admin_test','admin',1); INSERT INTO public.protocolia_account_credential(account_id,password_hash) VALUES ('"+admin+"','"+hash(adminPass)+"')");
  async function request(path,status,{token,body}={}){
    const r=await fetch(base+'/api/'+path,{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    const raw=await r.text();assert.equal(r.status,status,path+' '+JSON.stringify(body??null)+' returned '+r.status+' '+raw.slice(0,300));
    if(status===204){assert.equal(raw,'');return null;}
    return status>=400?null:JSON.parse(raw);
  }
  const sign=async(mid,p=password)=>(await request('login',200,{body:{mid,password:p}})).token;
  const adminToken=await sign('admin_test',adminPass);
  for(const [mid,role] of [['patient_one','patient'],['patient_two','patient'],['hcp_one','hcp'],['hcp_two','hcp']])
    await request('identities',204,{token:adminToken,body:{mid,role,enabled:1,password,confirmPassword:password}});
  const directory=await request('identity-admin/list',200,{token:adminToken,body:{limit:100}});
  const id=mid=>directory.records.find(x=>x.mid===mid).code;
  const P1=id('patient_one'),P2=id('patient_two'),H1=id('hcp_one'),H2=id('hcp_two');
  const p1=await sign('patient_one'),p2=await sign('patient_two'),h1=await sign('hcp_one'),h2=await sign('hcp_two');
  const log=(token,body,status=200)=>request('access-log',status,{token,body});
  const strip=page=>page.records.map(r=>[r.code,r.actor,r.actorRole,r.subject??null]);
  const today=new Date().toISOString().slice(0,10);

  // UC1/UC2: sign-ins and administrator provisioning are logged from the identity's own audit rows.
  const identitySequence=()=>sql("SELECT string_agg(code||':'||coalesce(primary_id,'origin')||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE code<600");
  assert.equal(identitySequence(),['2:'+admin+':-',...[P1,P2,H1,H2].map(x=>'100:'+admin+':'+x),'102:'+admin+':-',...[P1,P2,H1,H2].map(x=>'2:'+x+':-')].join(','));
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE origin_digest IS NOT NULL"),"0");
  pass('identity_codes');
  // UC13: the first view shows the caller's own sign-in only; provisioning about them is not visible to them. The view is recorded afterwards.
  assert.deepEqual(strip(await log(p1,{limit:10})),[[2,P1,'patient',null]]);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code=1301 AND primary_id='"+P1+"'"),"1");
  pass('first_view');

  // Every contextual operation records its own code; refused calls record nothing.
  const submit=(token,body,status)=>request('appointment-requests/request',status,{token,body});
  const valid={hcp:H1,appointmentType:'general-checkup',date:'2027-02-01T10:30',comments:'Synthetic yearly checkup'};
  const k1=(await submit(p1,valid,201)).code;                                   // 640 p1 -> h1
  await request('appointment-requests/read',200,{token:h1,body:{target:k1}});    // 643 h1 -> p1
  await request('appointment-requests/read',200,{token:p1,body:{target:k1}});    // 643 p1 -> h1
  await request('appointment-requests/read',404,{token:h2,body:{target:k1}});    // refused: nothing
  await request('appointment-requests/approve',403,{token:p1,body:{target:k1}}); // refused: nothing
  await request('appointment-requests/approve',204,{token:h1,body:{target:k1}}); // 650 h1 -> p1
  await request('appointment-requests/approve',409,{token:h1,body:{target:k1}}); // refused: nothing
  const k2=(await submit(p1,{...valid,date:'2027-02-03T15:45'},201)).code;      // 640 p1 -> h1
  await request('appointment-requests/reject',204,{token:h1,body:{target:k2}});  // 651 h1 -> p1
  const k3=(await submit(p1,{...valid,date:'2027-02-05T08:00'},201)).code;      // 640 p1 -> h1
  await request('appointment-requests/withdraw',204,{token:p1,body:{target:k3}});// 642 p1 -> h1
  await request('appointment-requests/pending',200,{token:p1,body:{limit:5}});   // 641 p1
  await request('appointment-requests/upcoming',200,{token:p1,body:{limit:5}});  // 611 p1
  await request('appointment-requests/upcoming',400,{token:p1,body:{limit:51}}); // refused: nothing
  const k4=(await submit(p2,{hcp:H2,appointmentType:'general-checkup',date:'2027-03-01T09:00',comments:'Other synthetic request'},201)).code; // 640 p2 -> h2
  await request('appointment-requests/approve',204,{token:h2,body:{target:k4}}); // 650 h2 -> p2
  assert.equal(sql("SELECT string_agg(code||':'||operation,',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE code>=600"),
    '1301:viewAccessLog,640:submitRequest,643:readRequest,643:readRequest,650:approveRequest,1402:appointmentStatusEmail,640:submitRequest,651:rejectRequest,1402:appointmentStatusEmail,640:submitRequest,642:withdrawRequest,641:listPendingRequests,611:listUpcomingAppointments,640:submitRequest,650:approveRequest,1402:appointmentStatusEmail');
  // The log and the per-family audit tables agree one to one.
  for(const family of ['create','read','transition','list'])
    assert.equal(sql("SELECT count(*) FROM public.protocolia_context_"+family+"_event e WHERE NOT EXISTS (SELECT 1 FROM public.protocolia_transaction_log l WHERE l.operation=e.operation AND l.primary_id=e.actor_id AND l.at_seconds=e.at_seconds)"),"0");
  assert.equal(sql("SELECT (SELECT count(*) FROM public.protocolia_context_create_event)+(SELECT count(*) FROM public.protocolia_context_read_event)+(SELECT count(*) FROM public.protocolia_context_transition_event)+(SELECT count(*) FROM public.protocolia_context_list_event)"),"12");
  pass('codes');pass('refusals_unlogged');

  // UC13: a patient sees their own entries and the HCP actions taken on their requests, newest first.
  const own=await log(p1,{limit:50});
  assert.deepEqual(strip(own),[
    [611,P1,'patient',null],[641,P1,'patient',null],[642,P1,'patient',H1],[640,P1,'patient',H1],[1402,P1,'patient',null],[651,H1,'hcp',P1],
    [640,P1,'patient',H1],[1402,P1,'patient',null],[650,H1,'hcp',P1],[643,P1,'patient',H1],[643,H1,'hcp',P1],[640,P1,'patient',H1],[1301,P1,'patient',null],[2,P1,'patient',null]
  ]);
  for(let i=1;i<own.records.length;i++)assert.ok(own.records[i-1].event>own.records[i].event);
  for(const r of own.records)assert.match(r.at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.equal(own.next,undefined);
  // The HCP sees their own actions and the patient's actions that name them, never other pairs.
  assert.deepEqual(strip(await log(h1,{limit:50})),[
    [642,P1,'patient',H1],[640,P1,'patient',H1],[651,H1,'hcp',P1],[640,P1,'patient',H1],[650,H1,'hcp',P1],[643,P1,'patient',H1],[643,H1,'hcp',P1],[640,P1,'patient',H1],[2,H1,'hcp',null]
  ]);
  assert.deepEqual(strip(await log(p2,{limit:50})),[[1402,P2,'patient',null],[650,H2,'hcp',P2],[640,P2,'patient',H2],[2,P2,'patient',null]]);
  assert.deepEqual(strip(await log(h2,{limit:50})),[[650,H2,'hcp',P2],[640,P2,'patient',H2],[2,H2,'hcp',null]]);
  // The administrator sees their own provisioning and directory entries, never the patients' or HCPs' activity.
  assert.deepEqual(strip(await log(adminToken,{limit:50})),[[102,admin,'admin',null],...[H2,H1,P2,P1].map(x=>[100,admin,'admin',x]),[2,admin,'admin',null]]);
  pass('own_scope');pass('counterparty_scope');

  // The second view of p1 includes the first one; pages chain through `next`.
  const page1=await log(p1,{limit:3});
  assert.deepEqual(page1.records.map(r=>r.code),[1301,611,641]);
  assert.equal(page1.next,page1.records[2].event);
  const page2=await log(p1,{limit:3,before:page1.next});
  assert.deepEqual(page2.records.map(r=>r.code),[642,640,1402]);
  const tail=await log(p1,{limit:50,before:page2.next});
  assert.deepEqual(tail.records.map(r=>r.code),[651,640,1402,650,643,643,640,1301,2]);
  assert.equal(tail.next,undefined);
  pass('pagination');

  // Date window: inclusive UTC days; invalid or reversed windows are refused before anything is logged.
  assert.ok((await log(p1,{limit:50,from:today,to:today})).records.length>=11);
  assert.deepEqual(await log(p1,{limit:5,from:'2099-01-01'}),{records:[]});
  assert.deepEqual(await log(p1,{limit:5,to:'2000-01-01'}),{records:[]});
  const before400=sql("SELECT count(*) FROM public.protocolia_transaction_log");
  for(const bad of [
    {},{limit:0},{limit:51},{limit:'5'},{limit:2.5},{limit:5,extra:true},{limit:5,before:0},{limit:5,before:2147483648},{limit:5,before:'9'},
    {limit:5,from:'2027-02-30'},{limit:5,from:'2027-2-01'},{limit:5,to:'20270201'},{limit:5,to:20270201},{limit:5,from:'2027-02-02',to:'2027-02-01'}
  ])await log(p1,bad,400);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log"),before400);
  await log(undefined,{limit:5},401);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log"),before400);
  pass('date_window');pass('invalid_windows');pass('unauthenticated');

  // Log entries share the audited operation's transaction: an audit row rolled back takes its log entry with it.
  assert.equal(sql("BEGIN; INSERT INTO public.protocolia_context_list_event(at_seconds,actor_id,operation,returned_count,returned_keys) VALUES (1,'"+P1+"','listPendingRequests',0,'[]'::jsonb); SELECT count(*) FROM public.protocolia_transaction_log WHERE at_seconds=1 AND code=641; ROLLBACK;"),"1");
  // The log only accepts the declared (code, operation, counterparty) tuples.
  assert.ok(sqlFails("INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable) VALUES (1,640,'submitRequest','"+P1+"',NULL,true)"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable) VALUES (1,999,'submitRequest','"+P1+"','"+H1+"',true)"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable) VALUES (1,641,'listPendingRequests','"+P1+"','"+H1+"',true)"));
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log"),before400);
  pass('closed_mapping');

  // UC2: failed sign-ins belong to the account when it exists; an unknown login keeps only the origin digest and nobody reads it.
  await request('login',401,{body:{mid:'patient_one',password:'wrong-password'}});
  await request('login',401,{body:{mid:'nobody_here',password:'wrong-password'}});
  const p1b=await sign('patient_one');
  assert.deepEqual(strip(await log(p1b,{limit:2})),[[2,P1,'patient',null],[1,P1,'patient',null]]);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code=1 AND primary_id IS NULL AND origin_digest ~ '^[0-9a-f]{64}$'"),"1");
  // Three failures lock the account (code 4); the lock entry and the failures belong to that account.
  await request('identities',204,{token:adminToken,body:{mid:'locked_user',role:'patient',enabled:1,password,confirmPassword:password}});
  const locked=(await request('identity-admin/list',200,{token:adminToken,body:{limit:100}})).records.find(x=>x.mid==='locked_user').code;
  for(let i=0;i<3;i++)await request('login',401,{body:{mid:'locked_user',password:'wrong-password'}});
  await request('login',401,{body:{mid:'locked_user',password}});
  assert.equal(sql("SELECT string_agg(code::text,',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE primary_id='"+locked+"'"),"1,1,1,4,1403");
  // Origin lockout and ban rows (5, 7) are written origin-only; exercised in a rolled-back transaction so the probe's own loopback origin stays usable.
  const digest='a'.repeat(64);
  assert.equal(sql("BEGIN; INSERT INTO public.protocolia_auth_event(at_seconds,origin_digest,subject,kind) VALUES (1,'"+digest+"','origin','locked'),(1,'"+digest+"','origin','banned'); SELECT string_agg(code||':'||coalesce(primary_id,'-')||':'||origin_digest,',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE at_seconds=1; ROLLBACK;"),'5:-:'+digest+',7:-:'+digest);
  // Administrator view and delete are logged with the touched account as secondary, not visible to it (UC1: not patient viewable).
  await request('identity-admin/view',200,{token:adminToken,body:{target:P1}});
  await request('identity-admin/delete',204,{token:adminToken,body:{target:locked}});
  assert.deepEqual(strip(await log(adminToken,{limit:4})),[[103,admin,'admin',locked],[101,admin,'admin',P1],[102,admin,'admin',null],[100,admin,'admin',locked]]);
  assert.deepEqual((await log(p1b,{limit:1})).records.map(r=>r.code),[1301]);
  // Logout is the last entry a session writes.
  await request('logout',204,{token:p1b});
  assert.equal(sql("SELECT code||':'||primary_id FROM public.protocolia_transaction_log ORDER BY event_id DESC LIMIT 1"),'3:'+P1);
  pass('failed_login');pass('lockout');pass('administration');pass('logout');

  // UC11: a signed-in account changes its own password. Wire errors are refused before anything is logged;
  // a wrong current password or an unchanged one is a logged failure (1100); success (1101) ends every session of the account.
  await request('identities',204,{token:adminToken,body:{mid:'pw_user',role:'patient',enabled:1,password,confirmPassword:password}});
  const PW=(await request('identity-admin/list',200,{token:adminToken,body:{limit:100}})).records.find(x=>x.mid==='pw_user').code;
  const w1=await sign('pw_user'),w2=await sign('pw_user'),fresh='synthetic-fresh';
  const change=(token,body,status)=>request('password',status,{token,body});
  const beforeChange=sql("SELECT count(*) FROM public.protocolia_transaction_log");
  for(const bad of [
    {},{currentPassword:password,newPassword:fresh},{currentPassword:password,newPassword:fresh,confirmPassword:fresh,extra:1},
    {currentPassword:password,newPassword:'short',confirmPassword:'short'},{currentPassword:password,newPassword:'x'.repeat(21),confirmPassword:'x'.repeat(21)},
    {currentPassword:password,newPassword:12345678,confirmPassword:12345678},{currentPassword:password,newPassword:fresh,confirmPassword:fresh+'x'}
  ])await change(w1,bad,400);
  await change(undefined,{currentPassword:password,newPassword:fresh,confirmPassword:fresh},401);
  await change(adminToken,{currentPassword:adminPass,newPassword:fresh,confirmPassword:fresh},204);
  await change(adminToken,{currentPassword:fresh,newPassword:adminPass,confirmPassword:adminPass},401);
  assert.equal(sql("SELECT string_agg(code::text,',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE event_id>(SELECT max(event_id)-2 FROM public.protocolia_transaction_log)"),'1101,1401');
  const adminAgain=await sign('admin_test',fresh);
  assert.equal(sql("SELECT count(*)-"+beforeChange+" FROM public.protocolia_transaction_log"),"3");
  await change(w1,{currentPassword:password,newPassword:password,confirmPassword:password},400);
  await change(w1,{currentPassword:'wrong-current',newPassword:fresh,confirmPassword:fresh},400);
  assert.equal(sql("SELECT string_agg(code::text,',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE primary_id='"+PW+"'"),"2,2,1100,1100");
  await log(w1,{limit:1});
  await change(w2,{currentPassword:password,newPassword:fresh,confirmPassword:fresh},204);
  await log(w1,{limit:1},401);await log(w2,{limit:1},401);
  await request('login',401,{body:{mid:'pw_user',password}});
  const w3=await sign('pw_user',fresh);
  assert.deepEqual(strip(await log(w3,{limit:10})),[[2,PW,'patient',null],[1,PW,'patient',null],[1401,PW,'patient',null],[1101,PW,'patient',null],[1301,PW,'patient',null],[1100,PW,'patient',null],[1100,PW,'patient',null],[2,PW,'patient',null],[2,PW,'patient',null]]);
  assert.equal(sql("SELECT string_agg(kind,',' ORDER BY event_id) FROM public.protocolia_credential_event WHERE account_id='"+PW+"'"),"rejected,rejected,changed");
  assert.equal(sql("SELECT count(*) FROM public.protocolia_auth_session WHERE account_id='"+PW+"' AND revoke_reason='credential'"),"2");
  await request('identity-admin/view',200,{token:adminAgain,body:{target:PW}});
  pass('password_change');pass('password_refusals');pass('password_revocation');

  // A revoked account loses the log with the same token; the log survives a restart.
  await request('identity-admin/update',204,{token:adminAgain,body:{target:H1,role:'hcp',enabled:0}});
  await log(h1,{limit:5},401);
  const kept=sql("SELECT count(*) FROM public.protocolia_transaction_log");
  docker('up','--detach','--force-recreate','app');await ready(base);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log"),kept);
  assert.deepEqual((await log(p2,{limit:50})).records.map(r=>r.code),[1301,1402,650,640,2]);
  pass('revocation');pass('restart');
  // UC4 (own demographics, 400/410) and UC12 (an HCP on a patient's demographics, 1200/1210): one profile per account,
  // created by the first save without expectation and updated only against the values last read.
  const h2b=await sign('hcp_two'),p2b=await sign('patient_two'),p1c=await sign('patient_one');
  const demo={firstName:'Jim',lastName:'Bean',preferredName:'',mother:'',father:'',email:'jim.bean@example.com',address1:'1 Synthetic St.',address2:'',
    city:'Raleigh',state:'NC',zip:'12345',phone:'919-555-0100',dateOfBirth:'1980-01-15',ethnicity:'not-specified',gender:'male'};
  const beforeDemo=sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code IN (400,410,1200,1210)");
  assert.equal(beforeDemo,"0");
  await request('demographics/own',404,{token:p2b,body:{}});
  for(const bad of [
    {values:{...demo,zip:'abc'}},{values:{...demo,state:'ZZ'}},{values:{...demo,firstName:'Jim2'}},{values:{...demo,email:'not-an-email'}},
    {values:{...demo,dateOfBirth:'01/15/1980'}},{values:{...demo,phone:'9195550100'}},{values:{...demo,address2:'x'.repeat(51)}},
    {values:{...demo,gender:'Male'}},{values:{...demo,extra:'x'}},{values:(({zip,...rest})=>rest)(demo)},{values:demo,account:P2},{values:{...demo,zip:12345}},{}
  ])await request('demographics/own/save',400,{token:p2b,body:bad});
  await request('demographics/own',400,{token:p2b,body:{account:P2}});
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code IN (400,410,1200,1210)"),"0");
  assert.deepEqual(await request('demographics/own/save',200,{token:p2b,body:{values:demo}}),demo);                 // 410 created
  await request('demographics/own/save',409,{token:p2b,body:{values:demo}});                                        // exists: expectation required
  await request('demographics/own/save',409,{token:p2b,body:{values:{...demo,zip:'54321'},expected:{...demo,zip:'00000'}}}); // stale
  assert.deepEqual(await request('demographics/own/save',200,{token:p2b,body:{values:{...demo,zip:'54321'},expected:demo}}),{...demo,zip:'54321'}); // 410
  assert.deepEqual(await request('demographics/own',200,{token:p2b,body:{}}),{...demo,zip:'54321'});              // 400
  pass('demographics_own');
  // UC12: the HCP names a patient account; non-patients and unknown accounts are not found, patients and administrators lack the authority.
  const current=await request('demographics/patient',200,{token:h2b,body:{account:P2}});                           // 1200
  assert.deepEqual(current,{...demo,zip:'54321'});
  await request('demographics/patient/save',400,{token:h2b,body:{account:P2,values:{...current,zip:'abc'},expected:current}}); // UC12 scenario 2
  assert.deepEqual(await request('demographics/patient/save',200,{token:h2b,body:{account:P2,values:{...current,zip:'98765'},expected:current}}),{...current,zip:'98765'}); // 1210
  for(const account of [H1,admin,'00000000-0000-4000-8000-00000000ffff'])await request('demographics/patient',404,{token:h2b,body:{account}});
  await request('demographics/patient',400,{token:h2b,body:{}});
  await request('demographics/patient',400,{token:h2b,body:{account:'not-a-uuid'}});
  await request('demographics/patient',403,{token:p2b,body:{account:P2}});
  await request('demographics/patient/save',403,{token:p2b,body:{account:P2,values:demo}});
  await request('demographics/own',403,{token:adminAgain,body:{}});
  await request('demographics/own',401,{body:{}});
  await request('demographics/patient',404,{token:h2b,body:{account:P1}});                                         // no profile yet
  await request('demographics/patient/save',200,{token:h2b,body:{account:P1,values:{...demo,firstName:'Nellie',lastName:'Sanderson'}}}); // 1210 created
  // UC4 S3: the HCP's own profile; two concurrent first saves create one record.
  const raw=b=>fetch(base+'/api/demographics/own/save',{method:'POST',headers:{Authorization:'Bearer '+h2b,'Content-Type':'application/json'},body:JSON.stringify(b)}).then(r=>r.status);
  assert.deepEqual((await Promise.all([raw({values:{...demo,firstName:'Shelly'}}),raw({values:{...demo,firstName:'Vang'}})])).sort(),[200,409]);
  assert.equal(sql("SELECT count(*) FROM public.demographics WHERE owner='"+H2+"'"),"1");
  pass('demographics_patient');pass('demographics_refusals');pass('demographics_concurrency');
  // Codes and counterparties: own calls have no secondary account; HCP calls name the patient, who sees them.
  assert.equal(sql("SELECT string_agg(code||':'||primary_id||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id) FROM public.protocolia_transaction_log WHERE code IN (400,410,1200,1210)"),
    ['410:'+P2+':-','410:'+P2+':-','400:'+P2+':-','1200:'+H2+':'+P2,'1210:'+H2+':'+P2,'1210:'+H2+':'+P1,'410:'+H2+':-'].join(','));
  assert.equal(sql("SELECT string_agg(created||':'||changed_fields::text,',' ORDER BY event_id) FROM public.protocolia_context_upsert_event"),
    'true:'+JSON.stringify(Object.keys(demo)).replaceAll(',',', ')+',false:["zip"],false:["zip"],true:'+JSON.stringify(Object.keys(demo)).replaceAll(',',', ')+',true:'+JSON.stringify(Object.keys(demo)).replaceAll(',',', '));
  const demoCodes=page=>strip(page).filter(r=>[400,410,1200,1210].includes(r[0]));
  assert.deepEqual(demoCodes(await log(p2b,{limit:50})),[[1210,H2,'hcp',P2],[1200,H2,'hcp',P2],[400,P2,'patient',null],[410,P2,'patient',null],[410,P2,'patient',null]]);
  assert.deepEqual(demoCodes(await log(p1c,{limit:50})),[[1210,H2,'hcp',P1]]);
  assert.deepEqual(demoCodes(await log(h2b,{limit:50})),[[410,H2,'hcp',null],[1210,H2,'hcp',P1],[1210,H2,'hcp',P2],[1200,H2,'hcp',P2]]);
  pass('demographics_log');
  // UC14: a password change, an appointment decision and a lockout each queue one message for the account concerned, in the same transaction,
  // logged under 1401/1402/1403 for that account. The address is the account's demographics email; without demographics the message is kept unaddressed.
  // The outbox is the record of what would be sent: this engine delivers nothing, and no message carries a password.
  const outbox=()=>sql("SELECT string_agg(notification||':'||recipient_id||':'||status||':'||coalesce(address,'-'),',' ORDER BY notification_id) FROM public.protocolia_notification_outbox");
  assert.equal(outbox(),[
    'appointmentStatusEmail:'+P1+':unaddressed:-','appointmentStatusEmail:'+P1+':unaddressed:-','appointmentStatusEmail:'+P2+':unaddressed:-',
    'lockoutEmail:'+locked+':unaddressed:-','passwordChangeEmail:'+admin+':unaddressed:-','passwordChangeEmail:'+PW+':unaddressed:-'].join(','));
  assert.equal(sql("SELECT count(*) FROM public.protocolia_notification_outbox o JOIN public.protocolia_transaction_log l ON l.event_id=o.source_event WHERE (o.notification='appointmentStatusEmail' AND l.code IN (650,651) AND l.secondary_id=o.recipient_id) OR (o.notification='lockoutEmail' AND l.code=4 AND l.primary_id=o.recipient_id) OR (o.notification='passwordChangeEmail' AND l.code=1101 AND l.primary_id=o.recipient_id)"),"6");
  pass('notification_sources');
  // P2 now has demographics: the next decision on their request is addressed to the email they saved.
  const k5=(await submit(p2b,{hcp:H2,appointmentType:'general-checkup',date:'2027-04-01T09:00',comments:'Synthetic follow-up'},201)).code;
  await request('appointment-requests/reject',204,{token:h2b,body:{target:k5}});                                     // 651 h2 -> p2, 1402 p2
  assert.equal(sql("SELECT notification||':'||recipient_id||':'||status||':'||address||':'||subject FROM public.protocolia_notification_outbox ORDER BY notification_id DESC LIMIT 1"),
    'appointmentStatusEmail:'+P2+':queued:jim.bean@example.com:Your appointment request status changed');
  assert.deepEqual(strip(await log(p2b,{limit:3})),[[1402,P2,'patient',null],[651,H2,'hcp',P2],[640,P2,'patient',H2]]);
  assert.deepEqual(strip(await log(h2b,{limit:2})).map(r=>r[0]),[651,640]);                                         // the HCP does not see the patient's message
  // Their own password change is addressed too; neither the old nor the new password is stored with any message.
  await change(p2b,{currentPassword:password,newPassword:fresh,confirmPassword:fresh},204);
  assert.equal(sql("SELECT notification||':'||status||':'||address FROM public.protocolia_notification_outbox ORDER BY notification_id DESC LIMIT 1"),'passwordChangeEmail:queued:jim.bean@example.com');
  assert.equal(sql("SELECT count(*) FROM public.protocolia_notification_outbox o WHERE row_to_json(o)::text LIKE '%"+password+"%' OR row_to_json(o)::text LIKE '%"+fresh+"%'"),"0");
  const p2c=await sign('patient_two',fresh);
  assert.deepEqual(strip(await log(p2c,{limit:4})),[[2,P2,'patient',null],[1401,P2,'patient',null],[1101,P2,'patient',null],[1301,P2,'patient',null]]);
  pass('notification_addressed');pass('notification_no_secret');
  // A message exists only with its source: a rolled-back decision leaves neither the log entry nor the message.
  const beforeOutbox=sql("SELECT count(*) FROM public.protocolia_notification_outbox");
  assert.equal(sql("BEGIN; INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable) VALUES (1,650,'approveRequest','"+H2+"','"+P2+"',true); SELECT count(*) FROM public.protocolia_notification_outbox o JOIN public.protocolia_transaction_log l ON l.event_id=o.source_event WHERE l.at_seconds=1; ROLLBACK;"),"1");
  assert.equal(sql("SELECT count(*) FROM public.protocolia_notification_outbox"),beforeOutbox);
  // The outbox only holds the declared messages: an unknown kind, a changed subject or an addressed row without an address is refused.
  const ev=sql("SELECT min(event_id) FROM public.protocolia_transaction_log WHERE code=2");
  assert.ok(sqlFails("INSERT INTO public.protocolia_notification_outbox(at_seconds,source_event,notification,recipient_id,address,subject,status) VALUES (1,"+ev+",'otherEmail','"+P2+"',NULL,'Your iTrust2 account was locked','unaddressed')"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_notification_outbox(at_seconds,source_event,notification,recipient_id,address,subject,status) VALUES (1,"+ev+",'lockoutEmail','"+P2+"',NULL,'Your password is synthetic','unaddressed')"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_notification_outbox(at_seconds,source_event,notification,recipient_id,address,subject,status) VALUES (1,"+ev+",'lockoutEmail','"+P2+"',NULL,'Your iTrust2 account was locked','queued')"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_transaction_log(at_seconds,code,operation,primary_id,secondary_id,secondary_viewable) VALUES (1,1402,'appointmentStatusEmail','"+P2+"','"+H2+"',true)"));
  assert.equal(sql("SELECT count(*) FROM public.protocolia_notification_outbox"),beforeOutbox);
  pass('notification_closed');pass('notification_atomic');
  // UC11 S2: a forgotten password is reset without a session. The request stores one temporary password per account and queues
  // the reset email (1102, 1405) to the account's demographics email; the outbox never holds the password. The SQL query below
  // stands in for the mail transport that would read and erase it. The completion takes it in place of the current password.
  const reason=async(path,body,status)=>{const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const raw=await r.text();assert.equal(r.status,status,path+' returned '+r.status+' '+raw.slice(0,200));assert.equal(r.headers.get('cache-control'),'no-store');return JSON.parse(raw).message;};
  const resetRequest=(body,status)=>request('password/reset',status,{body});
  const resetComplete=(body,status)=>request('password/reset/complete',status,{body});
  const mailed=()=>sql("SELECT delivery_secret FROM public.protocolia_password_reset WHERE account_id='"+P2+"'");
  const resetEvents=()=>sql("SELECT count(*) FROM public.protocolia_credential_event WHERE kind='reset'");
  for(const body of [{},{mid:'patient_two',extra:1},{mid:'abc'},{mid:'patient two'},{mid:123},{login:'patient_two'}])await resetRequest(body,400);
  assert.equal(await reason('password/reset',{mid:'nobody_here'},404),'No user found with provided username.');
  assert.equal(await reason('password/reset',{mid:'pw_user'},409),'Unable to reset this account. Please contact an administrator');
  assert.equal(resetEvents(),"0");
  assert.equal(sql("SELECT count(*) FROM public.protocolia_password_reset"),"0");
  await resetRequest({mid:'patient_two'},204);
  const s1=mailed();assert.match(s1,/^[A-Za-z0-9]{16}$/);
  assert.equal(sql("SELECT notification||':'||status||':'||address||':'||subject FROM public.protocolia_notification_outbox ORDER BY notification_id DESC LIMIT 1"),
    'passwordResetEmail:queued:jim.bean@example.com:Your iTrust2 temporary password');
  assert.deepEqual(strip(await log(p2c,{limit:2})),[[1405,P2,'patient',null],[1102,P2,'patient',null]]);      // the request ends no session
  await resetRequest({mid:'patient_two'},204);                                                              // a new request replaces the temporary password
  const s2=mailed();assert.notEqual(s2,s1);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_notification_outbox o WHERE row_to_json(o)::text LIKE '%"+s1+"%' OR row_to_json(o)::text LIKE '%"+s2+"%'"),"0");
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log l WHERE row_to_json(l)::text LIKE '%"+s1+"%' OR row_to_json(l)::text LIKE '%"+s2+"%'"),"0");
  pass('reset_request');
  const next='reset-synthetic-1';
  for(const body of [{mid:'patient_two',currentPassword:s2,newPassword:next},{mid:'patient_two',currentPassword:s2,newPassword:next,confirmPassword:next,extra:1},
    {mid:'patient_two',currentPassword:s2,newPassword:'short',confirmPassword:'short'},{mid:'abc',currentPassword:s2,newPassword:next,confirmPassword:next}])await resetComplete(body,400);
  await resetComplete({mid:'patient_two',currentPassword:s2,newPassword:next,confirmPassword:next+'x'},400);
  await resetComplete({mid:'patient_two',currentPassword:s2,newPassword:s2,confirmPassword:s2},400);       // not counted as a try
  await resetComplete({mid:'nobody_here',currentPassword:s2,newPassword:next,confirmPassword:next},401);
  await resetComplete({mid:'pw_user',currentPassword:s2,newPassword:next,confirmPassword:next},401);
  assert.equal(sql("SELECT attempts FROM public.protocolia_password_reset WHERE account_id='"+P2+"'"),"0");
  await resetComplete({mid:'patient_two',currentPassword:s1,newPassword:next,confirmPassword:next},401);    // the replaced one no longer works
  assert.equal(sql("SELECT attempts FROM public.protocolia_password_reset WHERE account_id='"+P2+"'"),"1");
  await resetComplete({mid:'patient_two',currentPassword:s2,newPassword:next,confirmPassword:next},204);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_password_reset"),"0");
  await log(p2c,{limit:1},401);                                                                             // every session of the account ended
  await request('login',401,{body:{mid:'patient_two',password:fresh}});
  const p2d=await sign('patient_two',next);
  assert.deepEqual(strip(await log(p2d,{limit:7})).map(r=>r[0]),[2,1,1401,1101,1100,1405,1102]);
  assert.equal(sql("SELECT notification||':'||status||':'||address FROM public.protocolia_notification_outbox ORDER BY notification_id DESC LIMIT 1"),'passwordChangeEmail:queued:jim.bean@example.com');
  pass('reset_complete');
  // Three wrong tries drop the temporary password; an expired one is dropped and answered 410.
  await resetRequest({mid:'patient_two'},204);const s3=mailed();
  for(let i=0;i<3;i++)await resetComplete({mid:'patient_two',currentPassword:'wrong-temporary',newPassword:'reset-synthetic-2',confirmPassword:'reset-synthetic-2'},401);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_password_reset"),"0");
  await resetComplete({mid:'patient_two',currentPassword:s3,newPassword:'reset-synthetic-2',confirmPassword:'reset-synthetic-2'},401);
  await resetRequest({mid:'patient_two'},204);const s4=mailed();
  sql("UPDATE public.protocolia_password_reset SET at_seconds=at_seconds-3601,expires_at=expires_at-3601 WHERE account_id='"+P2+"'");
  assert.equal(await reason('password/reset/complete',{mid:'patient_two',currentPassword:s4,newPassword:'reset-synthetic-2',confirmPassword:'reset-synthetic-2'},410),
    'Your temporary password has expired. Please request another one');
  assert.equal(sql("SELECT count(*) FROM public.protocolia_password_reset"),"0");
  await resetComplete({mid:'patient_two',currentPassword:s4,newPassword:'reset-synthetic-2',confirmPassword:'reset-synthetic-2'},401);
  await sign('patient_two',next);                                                                           // the password set by the reset still holds
  pass('reset_tries_and_expiry');
  // The reset table only holds a well-formed, one-hour temporary password with fewer than three wrong tries.
  await resetRequest({mid:'patient_two'},204);
  assert.ok(sqlFails("UPDATE public.protocolia_password_reset SET expires_at=expires_at+1"));
  assert.ok(sqlFails("UPDATE public.protocolia_password_reset SET attempts=3"));
  assert.ok(sqlFails("UPDATE public.protocolia_password_reset SET delivery_secret='short'"));
  assert.ok(sqlFails("UPDATE public.protocolia_password_reset SET secret_hash='plain'"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_credential_event(at_seconds,account_id,kind) VALUES (1,'"+P2+"','unlocked')"));
  pass('reset_closed');
  // UC5: hospitals are an administered catalog. The administrator creates, edits and deletes them (500, 502, 503); every
  // signed-in role views (501) and lists them (599, a ProtocolIA code: iTrust2 does not log its list). Refused calls log nothing.
  const adminCat=await sign('admin_test',fresh);                                   // the password set in UC11
  for(const [mid,role] of [['catalog_hcp','hcp'],['catalog_patient','patient']])
    await request('identities',204,{token:adminCat,body:{mid,role,enabled:1,password,confirmPassword:password}});
  const catalogDirectory=(await request('identity-admin/list',200,{token:adminCat,body:{limit:100}})).records;
  const HC=catalogDirectory.find(x=>x.mid==='catalog_hcp').code,PC=catalogDirectory.find(x=>x.mid==='catalog_patient').code;
  const hcpCat=await sign('catalog_hcp'),patCat=await sign('catalog_patient');
  const catalogLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 500 AND 599");
  const general={name:'General Hospital',address:'123 Main St.',state:'NC',zip:'27606'},rex={name:"Rex Hospital",address:'4420 Lake Boone Trl',state:'NC',zip:'27607-6599'};
  for(const values of [{...general,zip:'2760'},{...general,state:'ZZ'},{...general,name:'General #1'},{...general,address:''},{...general,extra:'x'}])
    await request('hospitals/create',400,{token:adminCat,body:{values}});
  await request('hospitals/create',400,{token:adminCat,body:{}});
  await request('hospitals/create',400,{token:adminCat,body:{values:general,code:'00000000-0000-4000-8000-000000000009'}});
  await request('hospitals/create',401,{body:{values:general}});
  await request('hospitals/create',403,{token:hcpCat,body:{values:general}});
  await request('hospitals/create',403,{token:patCat,body:{values:general}});
  assert.equal(catalogLog(),'');
  const {code:G,...g}=await request('hospitals/create',201,{token:adminCat,body:{values:general}});   // 500
  assert.match(G,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);assert.deepEqual(g,general);
  await request('hospitals/create',409,{token:adminCat,body:{values:{...rex,name:general.name}}});      // same name
  const {code:R}=await request('hospitals/create',201,{token:adminCat,body:{values:rex}});            // 500
  pass('catalog_create');
  assert.deepEqual(await request('hospitals/view',200,{token:hcpCat,body:{target:G}}),{code:G,...general});  // 501
  assert.deepEqual(await request('hospitals/view',200,{token:patCat,body:{target:R}}),{code:R,...rex});      // 501
  await request('hospitals/view',404,{token:hcpCat,body:{target:'00000000-0000-4000-8000-00000000000f'}});
  await request('hospitals/view',400,{token:hcpCat,body:{target:'General Hospital'}});
  await request('hospitals/view',401,{body:{target:G}});
  pass('catalog_view');
  const first=await request('hospitals/list',200,{token:hcpCat,body:{limit:1}});                       // 599
  assert.equal(first.records.length,1);assert.ok(first.next);
  const second=await request('hospitals/list',200,{token:hcpCat,body:{limit:1,after:first.next}});    // 599
  assert.equal(second.next,undefined);
  assert.deepEqual([...first.records,...second.records].map(r=>r.code),[G,R].sort());
  await request('hospitals/list',400,{token:hcpCat,body:{limit:51}});
  await request('hospitals/list',400,{token:hcpCat,body:{limit:0}});
  await request('hospitals/list',400,{token:hcpCat,body:{limit:5,after:'not-a-cursor'}});
  pass('catalog_list');
  const moved={...general,address:'125 Main St.'};
  await request('hospitals/edit',403,{token:hcpCat,body:{target:G,expected:general,values:moved}});
  await request('hospitals/edit',409,{token:adminCat,body:{target:G,expected:{...general,zip:'27699'},values:moved}});  // stale
  await request('hospitals/edit',409,{token:adminCat,body:{target:G,expected:general,values:{...general,name:rex.name}}}); // name taken
  await request('hospitals/edit',404,{token:adminCat,body:{target:'00000000-0000-4000-8000-00000000000f',expected:general,values:moved}});
  await request('hospitals/edit',400,{token:adminCat,body:{target:G,expected:general,values:{...moved,zip:'abc'}}});
  assert.deepEqual(await request('hospitals/edit',200,{token:adminCat,body:{target:G,expected:general,values:moved}}),{code:G,...moved}); // 502
  pass('catalog_edit');
  await request('hospitals/delete',403,{token:patCat,body:{target:R,expected:rex}});
  await request('hospitals/delete',409,{token:adminCat,body:{target:G,expected:general}});            // stale: it was edited
  await request('hospitals/delete',204,{token:adminCat,body:{target:G,expected:moved}});              // 503
  await request('hospitals/delete',404,{token:adminCat,body:{target:G,expected:moved}});
  await request('hospitals/view',404,{token:hcpCat,body:{target:G}});
  pass('catalog_delete');
  assert.equal(catalogLog(),['500:'+admin+':-','500:'+admin+':-','501:'+HC+':-','501:'+PC+':-','599:'+HC+':-','599:'+HC+':-','502:'+admin+':-','503:'+admin+':-'].join(','));
  assert.deepEqual(strip(await log(patCat,{limit:2})),[[501,PC,'patient',null],[2,PC,'patient',null]]);
  // The catalog audit tables and the natural key are closed in the database too.
  assert.ok(sqlFails("INSERT INTO public.protocolia_context_catalog_create_event(at_seconds,actor_id,resource_id,operation) VALUES (1,'"+admin+"',NULL,'viewHospital')"));
  assert.ok(sqlFails("INSERT INTO public.hospital(code,name,address,state,zip) VALUES ('00000000-0000-4000-8000-00000000000e','Rex Hospital','1 Main St.','NC','27606')"));
  assert.ok(sqlFails("INSERT INTO public.hospital(code,name,address,state,zip) VALUES ('00000000-0000-4000-8000-00000000000d','Wake Hospital','1 Main St.','ZZ','27606')"));
  pass('catalog_log');pass('catalog_closed');
  // UC9: drugs reuse the same catalog family on a second resource. The administrator creates, edits and deletes
  // them and every signed-in role lists them (900, 901, 902, 903 as in iTrust2, which has no single-drug read).
  const drugLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id,',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 900 AND 999");
  const aspirin={code:'1234-5678-90',name:'Aspirin',description:'Pain relief'},quinine={code:'0000-1111-22',name:'Aspirin',description:'x'.repeat(1024)};
  for(const values of [{...aspirin,code:'1234-5678-9'},{...aspirin,code:'12345678-90'},{...aspirin,name:''},{...aspirin,name:'n'.repeat(65)},{...aspirin,description:'d'.repeat(1025)},{...aspirin,extra:'x'}])
    await request('drugs/create',400,{token:adminCat,body:{values}});
  await request('drugs/create',401,{body:{values:aspirin}});
  await request('drugs/create',403,{token:hcpCat,body:{values:aspirin}});
  await request('drugs/create',403,{token:patCat,body:{values:aspirin}});
  assert.equal(drugLog(),'');
  const {id:A,...a}=await request('drugs/create',201,{token:adminCat,body:{values:aspirin}});            // 900
  assert.deepEqual(a,aspirin);
  await request('drugs/create',409,{token:adminCat,body:{values:{...quinine,code:aspirin.code}}});       // same NDC code
  const {id:Q,...qd}=await request('drugs/create',201,{token:adminCat,body:{values:quinine}});          // 900: names may repeat
  assert.deepEqual(qd,quinine);
  pass('drug_create');
  const drugs=await request('drugs/list',200,{token:patCat,body:{limit:50}});                            // 903
  assert.deepEqual(drugs.records.map(r=>r.id),[A,Q].sort());assert.equal(drugs.next,undefined);
  await request('drugs/list',400,{token:patCat,body:{limit:51}});
  await request('drugs/list',401,{body:{limit:5}});
  pass('drug_list');
  const relabelled={...aspirin,description:''};
  await request('drugs/edit',403,{token:hcpCat,body:{target:A,expected:aspirin,values:relabelled}});
  await request('drugs/edit',409,{token:adminCat,body:{target:A,expected:quinine,values:relabelled}});   // stale
  await request('drugs/edit',409,{token:adminCat,body:{target:A,expected:aspirin,values:{...aspirin,code:quinine.code}}}); // code taken
  assert.deepEqual(await request('drugs/edit',200,{token:adminCat,body:{target:A,expected:aspirin,values:relabelled}}),{id:A,...relabelled}); // 901
  await request('drugs/delete',409,{token:adminCat,body:{target:A,expected:aspirin}});                 // stale: it was edited
  await request('drugs/delete',204,{token:adminCat,body:{target:A,expected:relabelled}});              // 902
  await request('drugs/delete',404,{token:adminCat,body:{target:A,expected:relabelled}});
  pass('drug_edit_delete');
  assert.equal(drugLog(),['900:'+admin,'900:'+admin,'903:'+PC,'901:'+admin,'902:'+admin].join(','));
  assert.ok(sqlFails("INSERT INTO public.drug(id,code,name,description) VALUES ('00000000-0000-4000-8000-00000000000c','0000-1111-22','Other','')"));
  assert.ok(sqlFails("INSERT INTO public.drug(id,code,name,description) VALUES ('00000000-0000-4000-8000-00000000000b','0000-1111','Other','')"));
  pass('drug_log');
  // UC10: ICD-10 codes are a third catalog resource with iTrust2's own codes: create 1001, delete 1002, edit 1003,
  // view 1004 and list 1005. The code is a letter, a digit, an alphanumeric, then an optional '.' with up to four more.
  const icdLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id,',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 1001 AND 1099");
  const cholera={code:'A00.1',description:'Cholera due to Vibrio cholerae'},asthma={code:'J45',description:'Asthma'},open={code:'Z99.',description:''};
  for(const values of [{...cholera,code:'A0'},{...cholera,code:'00A'},{...cholera,code:'A00-1'},{...cholera,code:'A00.12345'},{...cholera,code:'A00.1!'},{...cholera,description:'d'.repeat(251)}])
    await request('diagnosis-codes/create',400,{token:adminCat,body:{values}});
  await request('diagnosis-codes/create',403,{token:hcpCat,body:{values:cholera}});
  assert.equal(icdLog(),'');
  const created=[];
  for(const values of [cholera,asthma,open]){const {id,...v}=await request('diagnosis-codes/create',201,{token:adminCat,body:{values}});assert.deepEqual(v,values);created.push(id);} // 1001 x3
  const [C,J,Z]=created;
  await request('diagnosis-codes/create',409,{token:adminCat,body:{values:{...asthma,description:'Again'}}});
  pass('icd_create');
  assert.deepEqual(await request('diagnosis-codes/view',200,{token:patCat,body:{target:J}}),{id:J,...asthma}); // 1004
  await request('diagnosis-codes/view',404,{token:patCat,body:{target:'00000000-0000-4000-8000-00000000000f'}});
  const codes=await request('diagnosis-codes/list',200,{token:hcpCat,body:{limit:2}});                    // 1005
  assert.equal(codes.records.length,2);assert.ok(codes.next);
  pass('icd_view_list');
  const severe={...asthma,description:'Severe asthma'};
  assert.deepEqual(await request('diagnosis-codes/edit',200,{token:adminCat,body:{target:J,expected:asthma,values:severe}}),{id:J,...severe}); // 1003
  await request('diagnosis-codes/edit',409,{token:adminCat,body:{target:J,expected:asthma,values:severe}}); // stale
  await request('diagnosis-codes/delete',403,{token:patCat,body:{target:Z,expected:open}});
  await request('diagnosis-codes/delete',204,{token:adminCat,body:{target:Z,expected:open}});             // 1002
  pass('icd_edit_delete');
  assert.equal(icdLog(),['1001:'+admin,'1001:'+admin,'1001:'+admin,'1004:'+PC,'1005:'+HC,'1003:'+admin,'1002:'+admin].join(','));
  assert.ok(sqlFails("INSERT INTO public.diagnosis_code(id,code,description) VALUES ('00000000-0000-4000-8000-00000000000a','J45','Duplicate')"));
  assert.ok(sqlFails("INSERT INTO public.diagnosis_code(id,code,description) VALUES ('00000000-0000-4000-8000-000000000009','A00-1','Bad')"));
  void C;
  pass('icd_log');
  // UC7: office visits are authored records. An HCP documents a visit of a patient at a catalog hospital (800); any HCP
  // views (801) and edits it (802); the patient views (810) and lists (898) only their own visits; an HCP lists the visits
  // they documented (897, a ProtocolIA code). The HCP is taken from the session, the patient must be an enabled patient.
  const visitLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 800 AND 899");
  const hcpOne=await sign('hcp_two'),patientOne=await sign('patient_one');
  const missing='00000000-0000-4000-8000-00000000000f';
  // UC8 metrics are null when not taken; PC has no recorded birth date yet, so none is required.
  const none={height:null,weight:null,headCircumference:null,systolic:null,diastolic:null,hdl:null,ldl:null,tri:null,householdSmoking:null,patientSmoking:null};
  const adult={...none,height:'62.3',weight:'124.3',systolic:110,diastolic:75,hdl:65,ldl:102,tri:147,householdSmoking:'non-smoking',patientSmoking:'former'};
  const visit={patient:PC,hospital:R,date:'2027-10-01T09:30',type:'general-checkup',notes:'Synthetic well check.',prescheduled:0,...none};
  for(const values of [{...visit,date:'2027-02-30T09:30'},{...visit,date:'2027-10-01T25:00'},{...visit,date:'2027-10-01 09:30'},{...visit,notes:'n'.repeat(501)},
    {...visit,prescheduled:2},{...visit,type:'surgery'},{...visit,patient:'patient_one'},{...visit,hospital:'Rex Hospital'},{...visit,extra:'x'},(({notes,...v})=>v)(visit)])
    await request('office-visits/create',400,{token:hcpCat,body:{values}});
  await request('office-visits/create',400,{token:hcpCat,body:{values:visit,hcp:H2}});
  await request('office-visits/create',401,{body:{values:visit}});
  await request('office-visits/create',403,{token:patCat,body:{values:visit}});
  await request('office-visits/create',403,{token:adminCat,body:{values:visit}});
  await request('office-visits/create',409,{token:hcpCat,body:{values:{...visit,patient:H2}}});        // the subject is not a patient
  await request('office-visits/create',409,{token:hcpCat,body:{values:{...visit,patient:missing}}});   // no such account
  await request('office-visits/create',409,{token:hcpCat,body:{values:{...visit,hospital:missing}}});  // no such hospital
  assert.equal(visitLog(),'');
  const {code:V1,...v1}=await request('office-visits/create',201,{token:hcpCat,body:{values:visit}});           // 800 HC -> PC
  assert.deepEqual(v1,{hcp:HC,...visit});
  // P1 was born 1980-01-15 (UC4 above): an adult visit carries every adult metric.
  await request('office-visits/create',400,{token:hcpOne,body:{values:{...visit,patient:P1}}});
  const other={...visit,patient:P1,date:'2027-10-02T14:00',type:'general-ophthalmology',notes:'',prescheduled:1,...adult};
  const {code:V2}=await request('office-visits/create',201,{token:hcpOne,body:{values:other}});                 // 800 H2 -> P1
  pass('visit_create');
  assert.deepEqual(await request('office-visits/view',200,{token:hcpCat,body:{target:V1}}),{code:V1,hcp:HC,...visit});   // 801 HC -> PC
  assert.deepEqual(await request('office-visits/view',200,{token:hcpOne,body:{target:V1}}),{code:V1,hcp:HC,...visit});   // 801 H2 -> PC: any HCP
  await request('office-visits/view',403,{token:patCat,body:{target:V1}});
  await request('office-visits/view',404,{token:hcpCat,body:{target:missing}});
  assert.deepEqual(await request('office-visits/own/view',200,{token:patCat,body:{target:V1}}),{code:V1,hcp:HC,...visit}); // 810 PC -> HC
  await request('office-visits/own/view',404,{token:patientOne,body:{target:V1}});                              // another patient's visit
  await request('office-visits/own/view',403,{token:hcpCat,body:{target:V1}});
  pass('visit_view');
  assert.deepEqual((await request('office-visits/own',200,{token:patCat,body:{limit:50}})).records.map(r=>r.code),[V1]);    // 898
  assert.deepEqual((await request('office-visits/documented',200,{token:hcpCat,body:{limit:50}})).records.map(r=>r.code),[V1]); // 897
  assert.deepEqual((await request('office-visits/documented',200,{token:hcpOne,body:{limit:50}})).records.map(r=>r.code),[V2]); // 897
  await request('office-visits/own',400,{token:patCat,body:{limit:51}});
  await request('office-visits/documented',403,{token:patCat,body:{limit:5}});
  pass('visit_list');
  const revised={...visit,notes:'Synthetic well check, follow up in a year.',prescheduled:1};
  await request('office-visits/edit',403,{token:patCat,body:{target:V1,expected:visit,values:revised}});
  await request('office-visits/edit',404,{token:hcpOne,body:{target:missing,expected:visit,values:revised}});
  await request('office-visits/edit',409,{token:hcpOne,body:{target:V1,expected:other,values:revised}});          // stale
  await request('office-visits/edit',409,{token:hcpOne,body:{target:V1,expected:visit,values:{...revised,patient:H2}}}); // not a patient
  await request('office-visits/edit',409,{token:hcpOne,body:{target:V1,expected:visit,values:{...revised,hospital:missing}}});
  await request('office-visits/edit',400,{token:hcpOne,body:{target:V1,expected:visit,values:{...revised,date:'2027-13-01T09:30'}}});
  assert.deepEqual(await request('office-visits/edit',200,{token:hcpOne,body:{target:V1,expected:visit,values:revised}}),{code:V1,hcp:HC,...revised}); // 802 H2 -> PC
  pass('visit_edit');
  assert.equal(visitLog(),['800:'+HC+':'+PC,'800:'+H2+':'+P1,'801:'+HC+':'+PC,'801:'+H2+':'+PC,'810:'+PC+':'+HC,'898:'+PC+':-','897:'+HC+':-','897:'+H2+':-','802:'+H2+':'+PC].join(','));
  // UC3: the patient sees who viewed and changed their visit, newest first.
  assert.deepEqual(strip(await log(patCat,{limit:6})).slice(0,6),[[802,H2,'hcp',PC],[898,PC,'patient',null],[810,PC,'patient',HC],[801,H2,'hcp',PC],[801,HC,'hcp',PC],[800,HC,'hcp',PC]]);
  // A hospital that a visit names is kept: the restrictive reference decides (refused, so not logged).
  await request('hospitals/delete',409,{token:adminCat,body:{target:R,expected:rex}});
  assert.ok(sqlFails("INSERT INTO public.office_visit(code,patient,hcp,hospital,date,type,notes,prescheduled) VALUES ('00000000-0000-4000-8000-000000000008','"+PC+"','"+HC+"','"+missing+"','2027-10-01T09:30','general-checkup','',0)"));
  assert.ok(sqlFails("INSERT INTO public.protocolia_context_record_view_event(at_seconds,actor_id,resource_id,operation) VALUES (1,'"+HC+"',NULL,'createOfficeVisit')"));
  pass('visit_log');
  // UC8: basic health metrics on the visit. Which metrics are required follows the patient's
  // age in calendar years at the visit (under 3, 3 to under 12, 12 and over); formats are
  // checked whatever the age. Decimals travel as strings and come back at their scale.
  await request('demographics/patient/save',200,{token:hcpOne,body:{account:PC,values:{...demo,firstName:'Brynn',lastName:'McClain',email:'brynn@example.com',dateOfBirth:'2025-05-01'}}});
  const infant={...none,weight:'16.5',height:'22.3',headCircumference:'16.1',householdSmoking:'non-smoking'};
  const child={...none,weight:'37.9',height:'42.9',systolic:95,diastolic:65,householdSmoking:'outdoor-smokers'};
  const at=(date,metrics)=>({...visit,date,notes:'Synthetic metrics visit.',...metrics});
  const bands=[];
  const make=async(values,status)=>{const r=await request('office-visits/create',status,{token:hcpCat,body:{values}});if(status===201){bands.push(r.code);assert.deepEqual(r,{code:r.code,hcp:HC,...values});}return r;};
  await make(at('2027-10-01T09:30',none),400);                                          // age 2: the infant metrics are required
  await make(at('2027-10-01T09:30',{...infant,headCircumference:null}),400);
  const I1=await make(at('2027-10-01T09:30',infant),201);
  await make(at('2028-04-30T09:30',child),400);                                          // the day before turning 3
  await make(at('2028-04-30T09:30',infant),201);
  await make(at('2028-05-01T09:30',infant),400);                                         // turning 3: the child metrics
  await make(at('2028-05-01T09:30',child),201);
  await make(at('2037-05-01T09:30',child),400);                                          // turning 12: the adult metrics
  await make(at('2037-05-01T09:30',adult),201);
  await make(at('2027-10-01T09:30',{...infant,systolic:95,ldl:100}),201);                 // more than the band asks is kept
  const loose=at('2027-10-01T09:30',{...infant,height:'22',weight:'7.2'});
  const N=await request('office-visits/create',201,{token:hcpCat,body:{values:loose}});
  assert.equal(N.height,'22.0');assert.equal(N.weight,'7.2');
  pass('metrics_bands');
  for(const bad of [{height:'0.0'},{height:'1000.0'},{height:'22.35'},{height:22.3},{height:'-1.0'},{height:'1e2'},{height:'022.3'},{weight:'10000.0'},
    {headCircumference:'0'},{systolic:0},{systolic:1000},{diastolic:'65'},{hdl:91},{ldl:601},{tri:99},{tri:601},{householdSmoking:'smoke'},{patientSmoking:'3'},{hdl:-1}])
    await make(at('2037-05-01T09:30',{...adult,...bad}),400);
  { const {height,...missing}=adult; await make(at('2037-05-01T09:30',missing),400); }    // every metric key is present, null when not taken
  pass('metrics_formats');
  // An edit is held to the same band; a decimal expectation compares by value.
  const infantVisit={...at('2027-10-01T09:30',infant)};
  await request('office-visits/edit',400,{token:hcpCat,body:{target:I1.code,expected:infantVisit,values:{...infantVisit,weight:null}}});
  await request('office-visits/edit',400,{token:hcpCat,body:{target:I1.code,expected:{...infantVisit,weight:'16.50'},values:infantVisit}}); // past the scale
  assert.deepEqual(await request('office-visits/edit',200,{token:hcpCat,body:{target:I1.code,expected:infantVisit,values:{...infantVisit,weight:'17'}}}),{code:I1.code,hcp:HC,...infantVisit,weight:'17.0'});
  assert.deepEqual(await request('office-visits/edit',200,{token:hcpCat,body:{target:N.code,expected:loose,values:{...loose,notes:'Re-measured.'}}}),{...N,notes:'Re-measured.'}); // 22 is 22.0
  await request('office-visits/edit',409,{token:hcpCat,body:{target:I1.code,expected:infantVisit,values:infantVisit}});           // stale: weight is 17.0 now
  assert.deepEqual(await request('office-visits/own/view',200,{token:patCat,body:{target:I1.code}}),{code:I1.code,hcp:HC,...infantVisit,weight:'17.0'}); // 810: the patient reads the metrics
  pass('metrics_edit');
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code=800"),String(2+bands.length+1));
  assert.ok(sqlFails("UPDATE public.office_visit SET height=0 WHERE code='"+I1.code+"'"));
  assert.ok(sqlFails("UPDATE public.office_visit SET household_smoking='smoke' WHERE code='"+I1.code+"'"));
  pass('metrics_log');
  // UC10: diagnoses are child records of an office visit. An HCP diagnoses the visit's patient with a catalog ICD-10
  // code (1009); the patient is copied from the visit, never chosen. Any HCP views one (1006), lists a visit's diagnoses
  // (1007), edits (1010) and deletes (1011) one; the patient lists their own (1008).
  const dxLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 1006 AND 1011");
  const flu={visit:V1,icd:J,note:'Synthetic: rest and fluids.'};
  await request('diagnoses/create',400,{token:hcpCat,body:{values:{...flu,patient:P1}}});            // the patient is not chosen
  await request('diagnoses/create',400,{token:hcpCat,body:{values:{...flu,note:'n'.repeat(501)}}});
  await request('diagnoses/create',400,{token:hcpCat,body:{values:{...flu,visit:'visit-one'}}});
  await request('diagnoses/create',403,{token:patCat,body:{values:flu}});
  await request('diagnoses/create',409,{token:hcpCat,body:{values:{...flu,visit:missing}}});           // no such visit
  await request('diagnoses/create',409,{token:hcpCat,body:{values:{...flu,icd:Z}}});                   // a deleted code
  assert.equal(dxLog(),'');
  const {code:D1,...d1}=await request('diagnoses/create',201,{token:hcpCat,body:{values:flu}});                     // 1009 HC -> PC
  assert.deepEqual(d1,{hcp:HC,patient:PC,...flu});
  const plain={visit:V1,icd:C,note:''};
  const {code:D2,...d2}=await request('diagnoses/create',201,{token:hcpOne,body:{values:plain}});                 // 1009 H2 -> PC
  assert.deepEqual(d2,{hcp:H2,patient:PC,...plain});
  const {code:D3,...d3}=await request('diagnoses/create',201,{token:hcpCat,body:{values:{visit:V2,icd:C,note:'Other patient.'}}}); // 1009 HC -> P1
  assert.equal(d3.patient,P1);
  pass('diagnosis_create');
  assert.deepEqual(await request('diagnoses/view',200,{token:hcpOne,body:{target:D1}}),{code:D1,...d1});           // 1006 H2 -> PC
  await request('diagnoses/view',403,{token:patCat,body:{target:D1}});
  await request('diagnoses/view',404,{token:hcpOne,body:{target:missing}});
  assert.deepEqual((await request('diagnoses/by-visit',200,{token:hcpCat,body:{visit:V1,limit:50}})).records.map(r=>r.code).sort(),[D1,D2].sort()); // 1007
  const page=await request('diagnoses/by-visit',200,{token:hcpCat,body:{visit:V1,limit:1}});                     // 1007
  assert.equal(page.records.length,1);assert.ok(page.next);
  await request('diagnoses/by-visit',400,{token:hcpCat,body:{limit:5}});
  await request('diagnoses/by-visit',403,{token:patCat,body:{visit:V1,limit:5}});
  assert.deepEqual((await request('diagnoses/own',200,{token:patCat,body:{limit:50}})).records.map(r=>r.code).sort(),[D1,D2].sort()); // 1008
  assert.deepEqual((await request('diagnoses/own',200,{token:patientOne,body:{limit:50}})).records.map(r=>r.code),[D3]);              // 1008
  await request('diagnoses/own',403,{token:hcpCat,body:{limit:5}});
  pass('diagnosis_view_list');
  const revisedDx={...flu,icd:C,note:'Synthetic: revised.'};
  await request('diagnoses/edit',403,{token:patCat,body:{target:D1,expected:flu,values:revisedDx}});
  await request('diagnoses/edit',404,{token:hcpOne,body:{target:missing,expected:flu,values:revisedDx}});
  await request('diagnoses/edit',409,{token:hcpOne,body:{target:D1,expected:{...flu,note:'x'},values:revisedDx}});   // stale
  await request('diagnoses/edit',409,{token:hcpOne,body:{target:D1,expected:flu,values:{...revisedDx,visit:V2}}});   // a diagnosis stays on its visit
  await request('diagnoses/edit',409,{token:hcpOne,body:{target:D1,expected:flu,values:{...revisedDx,icd:missing}}});
  assert.deepEqual(await request('diagnoses/edit',200,{token:hcpOne,body:{target:D1,expected:flu,values:revisedDx}}),{code:D1,hcp:HC,patient:PC,...revisedDx}); // 1010 H2 -> PC
  pass('diagnosis_edit');
  await request('diagnoses/delete',403,{token:patCat,body:{target:D2,expected:plain}});
  await request('diagnoses/delete',409,{token:hcpCat,body:{target:D2,expected:{...plain,note:'x'}}});            // stale
  await request('diagnoses/delete',204,{token:hcpCat,body:{target:D2,expected:plain}});                           // 1011 HC -> PC
  await request('diagnoses/delete',404,{token:hcpCat,body:{target:D2,expected:plain}});
  await request('diagnoses/view',404,{token:hcpCat,body:{target:D2}});
  // A code that a diagnosis names is kept, and a visit with diagnoses is kept (refused, so not logged).
  await request('diagnosis-codes/delete',409,{token:adminCat,body:{target:C,expected:cholera}});
  pass('diagnosis_delete');
  assert.equal(dxLog(),['1009:'+HC+':'+PC,'1009:'+H2+':'+PC,'1009:'+HC+':'+P1,'1006:'+H2+':'+PC,'1007:'+HC+':-','1007:'+HC+':-','1008:'+PC+':-','1008:'+P1+':-','1010:'+H2+':'+PC,'1011:'+HC+':'+PC].join(','));
  assert.deepEqual(strip(await log(patCat,{limit:4})),[[1011,HC,'hcp',PC],[1010,H2,'hcp',PC],[1008,PC,'patient',null],[1006,H2,'hcp',PC]]);
  // The copied patient always equals the visit's: a direct change is refused, and a change of the visit's patient follows.
  assert.ok(sqlFails("UPDATE public.diagnosis SET patient='"+P1+"' WHERE code='"+D1+"'"));
  assert.ok(sqlFails("DELETE FROM public.office_visit WHERE code='"+V1+"'"));
  sql("UPDATE public.office_visit SET patient='"+PC+"' WHERE code='"+V2+"'");
  assert.equal(sql("SELECT patient FROM public.diagnosis WHERE code='"+D3+"'"),PC);
  assert.ok(sqlFails("INSERT INTO public.protocolia_context_record_delete_event(at_seconds,actor_id,resource_id,operation) VALUES (1,'"+HC+"',NULL,'deleteOfficeVisit')"));
  pass('diagnosis_log');
  // UC9: prescriptions are a second child record of the visit. An HCP prescribes a catalog drug to the visit's patient
  // with a dose in milligrams, a start and an end date (the end never before the start) and renewals (910); any HCP
  // views one (913), lists a visit's prescriptions (915), edits (911) and deletes (912) one; the patient lists their own (914).
  const rxLog=()=>sql("SELECT coalesce(string_agg(code||':'||primary_id||':'||coalesce(secondary_id,'-'),',' ORDER BY event_id),'') FROM public.protocolia_transaction_log WHERE code BETWEEN 910 AND 915");
  const rx={visit:V1,drug:Q,dose:100,startDate:'2017-12-15',endDate:'2018-12-14',renewals:12};
  for(const bad of [{dose:0},{dose:100001},{dose:'100'},{renewals:-1},{renewals:100},{startDate:'2017-02-30'},{endDate:'2018-13-01'},{startDate:'12/15/2017'},
    {startDate:'2018-12-15'},{startDate:'2018-12-14',endDate:'2017-12-15'}])                                       // a start after the end
    await request('prescriptions/create',400,{token:hcpCat,body:{values:{...rx,...bad}}});
  await request('prescriptions/create',400,{token:hcpCat,body:{values:{...rx,patient:P1}}});       // the patient is not chosen
  await request('prescriptions/create',403,{token:patCat,body:{values:rx}});
  await request('prescriptions/create',409,{token:hcpCat,body:{values:{...rx,visit:missing}}});    // no such visit
  await request('prescriptions/create',409,{token:hcpCat,body:{values:{...rx,drug:A}}});           // a deleted drug
  assert.equal(rxLog(),'');
  const {code:R1,...r1}=await request('prescriptions/create',201,{token:hcpCat,body:{values:rx}});                   // 910 HC -> PC
  assert.deepEqual(r1,{hcp:HC,patient:PC,...rx});
  const once={...rx,startDate:'2018-01-01',endDate:'2018-01-01',renewals:0,dose:5};                                       // one day, no renewals
  const {code:R2,...r2}=await request('prescriptions/create',201,{token:hcpOne,body:{values:once}});                 // 910 H2 -> PC
  assert.deepEqual(r2,{hcp:H2,patient:PC,...once});
  pass('prescription_create');
  assert.deepEqual(await request('prescriptions/view',200,{token:hcpOne,body:{target:R1}}),{code:R1,...r1});       // 913 H2 -> PC
  await request('prescriptions/view',403,{token:patCat,body:{target:R1}});
  await request('prescriptions/view',404,{token:hcpOne,body:{target:missing}});
  assert.deepEqual((await request('prescriptions/by-visit',200,{token:hcpCat,body:{visit:V1,limit:50}})).records.map(r=>r.code).sort(),[R1,R2].sort()); // 915
  assert.deepEqual((await request('prescriptions/by-visit',200,{token:hcpCat,body:{visit:V2,limit:50}})).records,[]);                          // 915
  await request('prescriptions/by-visit',403,{token:patCat,body:{visit:V1,limit:5}});
  assert.deepEqual((await request('prescriptions/own',200,{token:patCat,body:{limit:50}})).records.map(r=>r.code).sort(),[R1,R2].sort());     // 914
  assert.deepEqual((await request('prescriptions/own',200,{token:patientOne,body:{limit:50}})).records,[]);                                    // 914
  await request('prescriptions/own',403,{token:hcpCat,body:{limit:5}});
  pass('prescription_view_list');
  const renewed={...rx,endDate:'2019-12-14',renewals:6};
  await request('prescriptions/edit',400,{token:hcpOne,body:{target:R1,expected:rx,values:{...renewed,endDate:'2017-12-14'}}});  // the end before the start
  await request('prescriptions/edit',409,{token:hcpOne,body:{target:R1,expected:{...rx,dose:50},values:renewed}});           // stale
  await request('prescriptions/edit',409,{token:hcpOne,body:{target:R1,expected:rx,values:{...renewed,visit:V2}}});           // a prescription stays on its visit
  await request('prescriptions/edit',403,{token:patCat,body:{target:R1,expected:rx,values:renewed}});
  assert.deepEqual(await request('prescriptions/edit',200,{token:hcpOne,body:{target:R1,expected:rx,values:renewed}}),{code:R1,hcp:HC,patient:PC,...renewed}); // 911 H2 -> PC
  pass('prescription_edit');
  // A drug that a prescription names is kept (refused, so not logged).
  await request('drugs/delete',409,{token:adminCat,body:{target:Q,expected:quinine}});
  await request('prescriptions/delete',409,{token:hcpCat,body:{target:R2,expected:rx}});                       // stale
  await request('prescriptions/delete',204,{token:hcpCat,body:{target:R2,expected:once}});                     // 912 HC -> PC
  await request('prescriptions/delete',404,{token:hcpCat,body:{target:R2,expected:once}});
  pass('prescription_delete');
  assert.equal(rxLog(),['910:'+HC+':'+PC,'910:'+H2+':'+PC,'913:'+H2+':'+PC,'915:'+HC+':-','915:'+HC+':-','914:'+PC+':-','914:'+P1+':-','911:'+H2+':'+PC,'912:'+HC+':'+PC].join(','));
  assert.deepEqual(strip(await log(patCat,{limit:4})),[[912,HC,'hcp',PC],[911,H2,'hcp',PC],[914,PC,'patient',null],[913,H2,'hcp',PC]]);
  // The stored row keeps the order and the visit's patient.
  assert.ok(sqlFails("UPDATE public.prescription SET patient='"+P1+"' WHERE code='"+R1+"'"));
  assert.ok(sqlFails("UPDATE public.prescription SET dose=0 WHERE code='"+R1+"'"));
  assert.ok(sqlFails("UPDATE public.prescription SET end_date='2017-12-14' WHERE code='"+R1+"'"));
  pass('prescription_log');
  // UC1 roles and UC4 S4/S5: optometrist and ophthalmologist HCPs work on visits like any HCP; an emergency
  // responder and a lab tech keep their own demographics (400/410) and reach no patient record.
  for(const [mid,role] of [['od_one','od'],['oph_one','oph'],['er_one','er'],['lab_one','lab']])
    await request('identities',204,{token:adminCat,body:{mid,role,enabled:1,password,confirmPassword:password}});   // 100
  await request('identities',400,{token:adminCat,body:{mid:'nurse_one',role:'nurse',enabled:1,password,confirmPassword:password}});
  const mine=mid=>sql("SELECT code FROM public.identity WHERE mid='"+mid+"'");
  const [OD,OPH,ER,LAB]=['od_one','oph_one','er_one','lab_one'].map(mine);
  const od=await sign('od_one'),oph=await sign('oph_one'),er=await sign('er_one'),lab=await sign('lab_one');
  const odVisit=at('2027-10-01T09:30',infant);
  assert.deepEqual(await request('office-visits/create',201,{token:od,body:{values:odVisit}}).then(({code,...v})=>v),{hcp:OD,...odVisit}); // 800 OD -> PC
  assert.equal((await request('prescriptions/by-visit',200,{token:oph,body:{visit:V1,limit:50}})).records.length,1);                  // 915
  const staffDemo={...demo,firstName:'Erin',lastName:'Reyes',email:'erin@example.com'};
  for(const [token,values] of [[er,staffDemo],[lab,{...staffDemo,firstName:'Lee',email:'lee@example.com'}]]){
    assert.deepEqual(await request('demographics/own/save',200,{token,body:{values}}),values);                 // 410
    assert.deepEqual(await request('demographics/own',200,{token,body:{}}),values);                            // 400
    await request('demographics/patient',403,{token,body:{account:PC}});
    await request('demographics/patient/save',403,{token,body:{account:PC,values:demo}});
    await request('office-visits/create',403,{token,body:{values:odVisit}});
    await request('office-visits/view',403,{token,body:{target:V1}});
    await request('prescriptions/own',403,{token,body:{limit:5}});
    await request('drugs/create',403,{token,body:{values:aspirin}});
    await request('identities',403,{token,body:{mid:'other_one',role:'patient',enabled:1,password,confirmPassword:password}});
  }
  assert.equal((await request('drugs/list',200,{token:er,body:{limit:50}})).records.length,1);                   // 903
  assert.deepEqual(strip(await log(er,{limit:5})),[[903,ER,'er',null],[400,ER,'er',null],[410,ER,'er',null],[2,ER,'er',null]]);
  assert.deepEqual(strip(await log(lab,{limit:5})),[[400,LAB,'lab',null],[410,LAB,'lab',null],[2,LAB,'lab',null]]);
  assert.deepEqual(strip(await log(patCat,{limit:1})),[[800,OD,'od',PC]]);                                    // the patient sees who documented the visit
  assert.equal(sql("SELECT count(*) FROM public.protocolia_transaction_log WHERE code=100 AND secondary_id IN ('"+[OD,OPH,ER,LAB].join("','")+"')"),"4");
  assert.equal(sql("SELECT primary_id||':'||secondary_id FROM public.protocolia_transaction_log WHERE code=800 ORDER BY event_id DESC LIMIT 1"),OD+':'+PC);
  pass('roles_hcp');pass('roles_staff');
  console.log('ITRUST_TRANSACTION_LOG_HTTP_PASS '+target+' '+checks.map(c=>c+'=pass').join(' '));
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
