// iTrust2 UC6 (appointment requests) HTTP acceptance on a generated backend.
// Real disposable PostgreSQL; synthetic identities and data only.
// Source: ncsu-csc326/iTrust2 @ e8b26efce9bfc08c65150640f08fdeddcc08a96f, UC6.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-itrust-uc6-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8')).namespace,'ITrustUc6AppointmentRequest');
const project='pia_uc6_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-uc6-'));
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
    const raw=await r.text();assert.equal(r.status,status,path+' '+JSON.stringify(body??null)+' returned '+r.status);
    if(status===204){assert.equal(raw,'');return null;}
    return status>=400?null:JSON.parse(raw);
  }
  const sign=async(mid,p=password)=>(await request('login',200,{body:{mid,password:p}})).token;
  const adminToken=await sign('admin_test',adminPass);
  for(const [mid,role] of [['patient_one','patient'],['patient_two','patient'],['hcp_one','hcp'],['hcp_two','hcp']])
    await request('identities',204,{token:adminToken,body:{mid,role,enabled:1,password,confirmPassword:password}});
  const directory=await request('identity-admin/list',200,{token:adminToken,body:{limit:100}});
  const id=mid=>directory.records.find(x=>x.mid===mid).code;
  const p1=await sign('patient_one'),p2=await sign('patient_two'),h1=await sign('hcp_one'),h2=await sign('hcp_two');
  const missing='10000000-0000-4000-8000-000000000003';

  // UC6 main flow: a patient requests an appointment with an HCP of their choice.
  const valid={hcp:id('hcp_one'),appointmentType:'general-checkup',date:'2027-02-01T10:30',comments:'Synthetic yearly checkup'};
  const submit=(token,body,status)=>request('appointment-requests/request',status,{token,body});
  await submit(undefined,valid,401);await submit(adminToken,valid,403);await submit(h1,valid,403);
  for(const bad of [
    {...valid,status:'approved'},{...valid,patient:id('patient_two')},{...valid,code:missing},
    {...valid,date:'2027/02/01 10:30'},{...valid,date:'2027-02-01T10:30:00'},{...valid,date:'2027-02-01'},{...valid,date:20270201},
    {...valid,appointmentType:'surgery'},{...valid,appointmentType:1},{...valid,appointmentType:null},
    {...valid,comments:''},{...valid,comments:'x'.repeat(51)},{...valid,comments:7},
    {...valid,hcp:'not-a-uuid'},(({comments,...rest})=>rest)(valid)
  ])await submit(p1,bad,400);
  pass('typed_inputs');
  await submit(p1,{...valid,hcp:id('patient_two')},409);await submit(p1,{...valid,hcp:missing},409);
  pass('eligible_hcp');
  assert.equal(sql("SELECT count(*) FROM public.appointment_request"),"0");
  const k1=(await submit(p1,valid,201)).code;
  const k2=(await submit(p1,{...valid,appointmentType:'general-ophthalmology',date:'2027-02-03T15:45',comments:'Second synthetic request'},201)).code;
  const k3=(await submit(p2,{hcp:id('hcp_two'),appointmentType:'ophthalmology-surgery',date:'2027-03-10T08:00',comments:'Synthetic surgery request'},201)).code;
  assert.equal(sql("SELECT patient||'|'||hcp||'|'||appointment_type||'|'||date||'|'||comments||'|'||status FROM public.appointment_request WHERE code='"+k1+"'"),
    id('patient_one')+'|'+id('hcp_one')+'|general-checkup|2027-02-01T10:30|Synthetic yearly checkup|pending');
  assert.equal(sql("SELECT count(*) FROM public.protocolia_context_create_event"),"3");
  pass('request');

  // Both parties see the request; nobody else does.
  const read=(token,key,status=200)=>request('appointment-requests/read',status,{token,body:{target:key}});
  const view=(key,appointmentType,date,comments,status)=>({code:key,appointmentType,date,comments,status});
  assert.deepEqual(await read(p1,k1),view(k1,'general-checkup','2027-02-01T10:30','Synthetic yearly checkup','pending'));
  assert.deepEqual(await read(h1,k1),view(k1,'general-checkup','2027-02-01T10:30','Synthetic yearly checkup','pending'));
  await read(p2,k1,404);await read(h2,k1,404);await read(adminToken,k1,403);await read(p1,missing,404);
  pass('scoped_read');

  // Pending requests and upcoming appointments are separate, state-filtered lists.
  const list=async(kind,token)=>(await request('appointment-requests/'+kind,200,{token,body:{limit:50}})).records.map(r=>r.code);
  const sorted=(...k)=>[...k].sort();
  assert.deepEqual(await list('pending',p1),sorted(k1,k2));assert.deepEqual(await list('pending',h1),sorted(k1,k2));
  assert.deepEqual(await list('pending',p2),[k3]);assert.deepEqual(await list('pending',h2),[k3]);
  for(const t of [p1,p2,h1,h2])assert.deepEqual(await list('upcoming',t),[]);
  await request('appointment-requests/pending',403,{token:adminToken,body:{limit:5}});
  await request('appointment-requests/upcoming',400,{token:p1,body:{limit:51}});
  pass('filtered_lists');

  // The assigned HCP approves or rejects; the patient may withdraw a pending request.
  const act=(kind,token,key,status)=>request('appointment-requests/'+kind,status,{token,body:{target:key}});
  await act('approve',p1,k1,403);await act('approve',h2,k1,404);await act('withdraw',h1,k1,403);
  await act('approve',h1,k1,204);await act('approve',h1,k1,409);await act('reject',h1,k1,409);await act('withdraw',p1,k1,409);
  await act('reject',h1,k2,204);
  await act('withdraw',p1,k3,404);await act('withdraw',p2,k3,204);await act('withdraw',p2,k3,409);await act('approve',h2,k3,409);
  assert.equal((await read(p1,k1)).status,'approved');assert.equal((await read(p1,k2)).status,'rejected');assert.equal((await read(p2,k3)).status,'withdrawn');
  assert.deepEqual(await list('pending',p1),[]);assert.deepEqual(await list('upcoming',p1),[k1]);assert.deepEqual(await list('upcoming',h1),[k1]);
  assert.deepEqual(await list('pending',h2),[]);assert.deepEqual(await list('upcoming',h2),[]);
  assert.equal(sql("SELECT string_agg(operation||':'||previous_state||'>'||next_state,',' ORDER BY event_id) FROM public.protocolia_context_transition_event"),
    'approveRequest:pending>approved,rejectRequest:pending>rejected,withdrawRequest:pending>withdrawn');
  pass('decisions');pass('withdrawal');

  // Exactly one of three competing decisions on one pending request wins.
  const k4=(await submit(p1,{...valid,date:'2027-04-01T09:00'},201)).code;
  const outcomes=await Promise.all([['approve',h1],['reject',h1],['withdraw',p1]].map(async([kind,token])=>{
    const r=await fetch(base+'/api/appointment-requests/'+kind,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({target:k4})});
    await r.text();return r.status;}));
  assert.deepEqual([...outcomes].sort(),[204,409,409]);
  assert.equal(sql("SELECT count(*) FROM public.protocolia_context_transition_event WHERE resource_id='"+k4+"'"),"1");
  // The winner is whichever request committed first; the stored state must be that winner's target state.
  const winner=['approved','rejected','withdrawn'][outcomes.indexOf(204)];
  assert.equal((await read(p1,k4)).status,winner);
  const upcomingP1=(winner==='approved'?[k1,k4]:[k1]).sort();
  pass('concurrent_decision');

  // Every list call is audited with the keys it returned, and the audit is append-only per call.
  assert.equal(sql("SELECT count(*) FROM public.protocolia_context_list_event"),"13");
  assert.equal(sql("SELECT count(*) FROM public.protocolia_context_list_event WHERE operation='listUpcomingAppointments' AND returned_count=1"),"2");
  pass('list_audit');

  // A revoked role loses access with the same token; durable state survives a restart.
  await request('identity-admin/update',204,{token:adminToken,body:{target:id('hcp_one'),role:'hcp',enabled:0}});
  await read(h1,k1,401);
  docker('up','--detach','--force-recreate','app');await ready(base);
  assert.equal((await read(p1,k1)).status,'approved');assert.deepEqual((await list('upcoming',p1)).sort(),upcomingP1);
  pass('revocation');pass('restart');
  console.log('ITRUST_UC6_HTTP_PASS '+target+' '+checks.map(c=>c+'=pass').join(' '));
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
