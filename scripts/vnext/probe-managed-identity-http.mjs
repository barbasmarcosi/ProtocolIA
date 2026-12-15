// Managed identity HTTP acceptance, both generated backends. Real DB only.
// Synthetic isolated operator bootstrap; no real identities or secrets.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-managed-identity-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.ok(['ManagedIdentityCandidate','ManagedAdministrationCandidate','ManagedContextualReadCandidate','ManagedContextualTransitionCandidate','ManagedContextualCreateCandidate','ManagedContextualListCandidate','ManagedContextualEditCandidate','ManagedContextualReassignCandidate'].includes(ir.namespace));
const contextualReassign=ir.namespace==='ManagedContextualReassignCandidate';
const contextualEdit=contextualReassign||ir.namespace==='ManagedContextualEditCandidate';
const contextualList=contextualEdit||ir.namespace==='ManagedContextualListCandidate';
const contextualCreate=contextualList||ir.namespace==='ManagedContextualCreateCandidate';
const transitions=contextualCreate||ir.namespace==='ManagedContextualTransitionCandidate';
const contextual=transitions||ir.namespace==='ManagedContextualReadCandidate';
const adminLifecycle=contextual||ir.namespace==='ManagedAdministrationCandidate';
const patientGrants=contextualEdit?['identity.patient','identity.session','record.amend','record.read','record.request','record.self']:contextualCreate?['identity.patient','identity.session','record.read','record.request','record.self']:contextual?['identity.patient','identity.session','record.read','record.self']:['identity.patient','identity.session'];
const hcpGrants=contextualReassign?['identity.hcp','identity.session','record.assigned','record.decide','record.read','record.reassign']:transitions?['identity.hcp','identity.session','record.assigned','record.decide','record.read']:contextual?['identity.hcp','identity.session','record.assigned','record.read']:['identity.hcp','identity.session'];
const project='pia_managed_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-managed-'));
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
// Only the random disposable Compose database is instrumented. Sequence
// increments deliberately survive rollback, unlike the business writes.
function witnessSql(sql){
 const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-q','-f','-'),
   {cwd:root,env:{...process.env,...env},input:sql+'\n',encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
 if(r.error||r.status!==0)throw Error('Rollback witness SQL failed: '+redact(r.stderr||r.error?.message||''));
 return r.stdout.trim();
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2000);
    try{if((await fetch(base+'/health',{signal:abort.signal})).status===200)return;}catch{}finally{clearTimeout(timer);}
    await new Promise(r=>setTimeout(r,1000));
  }
  // Report safe startup classifications, not arbitrary logs or bearer values.
  const r=spawnSync('docker',compose('logs','--no-color','--tail','100','app'),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
  const log=(r.stdout??'')+'\n'+(r.stderr??'');
  const hints=['Demo Basic authentication requires explicit isolated profile opt-in','Managed identity requires exclusive local authentication','Application run failed','Flyway','BeanCreationException','UnsatisfiedDependencyException','SQL State','Failed to initialize','Connection refused'].filter(x=>log.includes(x));
  throw Error('Generated app not healthy; startup classifications: '+(hints.join(', ')||'none available'));
}
const admin='00000000-0000-4000-8000-000000000001',pass='synthetic-admin-pass',patientPassword='synthetic-patient';
const hash=password=>{const salt=randomBytes(16);return 'pbkdf2-sha256$600000$'+salt.toString('base64')+'$'+pbkdf2Sync(password,salt,600000,32,'sha256').toString('base64');};
let started=false;
try{
 env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
 started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
 witnessSql("INSERT INTO public.identity(code,mid,role,enabled) VALUES ('"+admin+"','admin_test','admin',1); INSERT INTO public.protocolia_account_credential(account_id,password_hash) VALUES ('"+admin+"','"+hash(pass)+"')");
 async function request(path,status,{token,body,method='POST',header}={}){
  const r=await fetch(base+'/api/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(header?{Authorization:header}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const raw=await r.text();assert.equal(r.status,status,path+' returned unexpected status');
  if(status===204){assert.equal(raw,'');return null;}
  if(status>=400)return null;
  return JSON.parse(raw);
 }
 const sign=(mid,password,status=200)=>request('login',status,{body:{mid,password}});
 const me=(token,status=200)=>request('_protocolia/me',status,{token,method:'GET'});
 const provision=(token,status,overrides={})=>request('identities',status,{token,body:{mid:'patient_test',role:'patient',enabled:1,password:patientPassword,confirmPassword:patientPassword,...overrides}});
 const a=await sign('admin_test',pass);assert.deepEqual(Object.keys(a),['token']);assert.match(a.token,/^[A-Za-z0-9_-]{43}$/);
 assert.deepEqual((await me(a.token)).capabilities,['accounts.manage','identity.session']);
 await request('_protocolia/me',401,{method:'GET',header:'Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64')});
 await provision(undefined,401);
 await provision(a.token,400,{confirmPassword:'different'});
 await provision(a.token,204);
 await provision(a.token,409);
 const p=await sign('patient_test',patientPassword);assert.deepEqual((await me(p.token)).capabilities,patientGrants);
 await provision(p.token,403,{mid:'unauthorized_test'});
 assert.equal(witnessSql("SELECT count(*) FROM public.identity"),"2");
 assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_identity_event WHERE kind='created'"),"1");
 await request('logout',204,{token:p.token});
 await me(p.token,401);
 const p2=await sign('patient_test',patientPassword);
 witnessSql("UPDATE public.identity SET role='hcp' WHERE mid='patient_test'");
 await me(p2.token,401);
 const p3=await sign('patient_test',patientPassword);
 assert.deepEqual((await me(p3.token)).capabilities,hcpGrants);
 witnessSql("UPDATE public.identity SET enabled=0 WHERE mid='patient_test'");
 await me(p3.token,401);
 witnessSql("UPDATE public.identity SET enabled=1 WHERE mid='patient_test'");
 await me(p3.token,401);
 // Three consecutive failures for account, then three unknown users on
 // the same direct network peer -> origin lock. Public responses generic.
 for(let i=0;i<3;i++)await sign('patient_test','incorrect',401);
 await sign('patient_test',patientPassword,401);
 for(let i=0;i<3;i++)await sign('unknown_test','incorrect',401);
 await sign('admin_test',pass,401);
 assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_auth_attempt WHERE locked_until IS NOT NULL"),"2");
 assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_auth_event WHERE kind='failure'"),"6");
 witnessSql("SELECT public.pia_auth_release_settle(subject_kind,subject_key) FROM public.protocolia_auth_attempt WHERE locked_until IS NOT NULL");
 const p4=await sign('patient_test',patientPassword);
 const sessionId=witnessSql("SELECT token_digest FROM public.protocolia_auth_session s JOIN public.identity i ON i.code=s.account_id WHERE i.mid='patient_test' AND revoked_at IS NULL");
 assert.match(sessionId,/^[0-9a-f]{64}$/);
 witnessSql("UPDATE public.protocolia_auth_session SET issued_at=issued_at-601,last_seen=last_seen-601,absolute_until=absolute_until-601 WHERE token_digest='"+sessionId+"'");
 await me(p4.token,401);
 assert.equal(witnessSql("SELECT revoke_reason FROM public.protocolia_auth_session WHERE token_digest='"+sessionId+"'"),"idle");
 const p5=await sign('patient_test',patientPassword);
 docker('up','--detach','--force-recreate','app');await ready(base);
 assert.deepEqual((await me(p5.token)).capabilities,hcpGrants);
 await request('logout',204,{token:p5.token});await me(p5.token,401);
 if(adminLifecycle){
   const current=await sign('admin_test',pass);
   const call=(kind,body,status=200,token=current.token)=>request('identity-admin/'+kind,status,{body,token});
   const page1=await call('list',{limit:1});assert.equal(page1.records.length,1);assert.match(page1.next,/^[0-9a-f-]{36}$/);
   const page2=await call('list',{limit:1,after:page1.next});assert.equal(page2.records.length,1);assert.ok(!Object.hasOwn(page2,'next'));
   const records=[...page1.records,...page2.records];assert.deepEqual(records.map(r=>r.mid).sort(),['admin_test','patient_test']);
   for(const r of records)assert.deepEqual(Object.keys(r).sort(),['code','enabled','mid','role']);
   const patient=records.find(r=>r.mid==='patient_test');
   assert.deepEqual(await call('view',{target:patient.code}),patient);
   const patientSession=await sign('patient_test',patientPassword);
   const beforeAudit=Number(witnessSql("SELECT count(*) FROM public.protocolia_identity_event"));
   await request('identity-admin/list',401,{body:{limit:1}});
   for(const [kind,body] of [['list',{limit:1}],['view',{target:patient.code}],['update',{target:patient.code,role:'admin',enabled:1}],['delete',{target:patient.code}]]){
     await call(kind,body,403,patientSession.token);
   }
   await call('list',{limit:101},400);
   await call('list',{limit:1,after:null},400);
   await call('view',{target:'patient_test'},400);
   await call('view',{target:patient.code,password:'forbidden'},400);
   await call('update',{target:patient.code,role:'unrecognized',enabled:1},400);
   await call('delete',{target:admin},409);
   await call('update',{target:admin,role:'patient',enabled:1},409);
   assert.equal(Number(witnessSql("SELECT count(*) FROM public.protocolia_identity_event")),beforeAudit);
   // Force an audit write to fail inside the same transaction: identity and
   // its sessions must remain unchanged. No real credentials in this database.
   witnessSql("CREATE FUNCTION public.pia_probe_audit_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN IF NEW.kind=''updated'' THEN RAISE EXCEPTION ''Synthetic audit rollback''; END IF; RETURN NEW; END;' ; CREATE TRIGGER pia_probe_audit_failure BEFORE INSERT ON public.protocolia_identity_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_audit_failure()");
   try{await call('update',{target:patient.code,role:'patient',enabled:0},500);}
   finally{witnessSql("DROP TRIGGER pia_probe_audit_failure ON public.protocolia_identity_event; DROP FUNCTION public.pia_probe_audit_failure()");}
   assert.deepEqual(await call('view',{target:patient.code}),patient);
   assert.deepEqual((await me(patientSession.token)).capabilities,hcpGrants);
   await call('update',{target:patient.code,role:'patient',enabled:0},204);
   await me(patientSession.token,401);
   assert.equal((await call('view',{target:patient.code})).enabled,0);
   await call('update',{target:patient.code,role:'patient',enabled:1},204);
   const revived=await sign('patient_test',patientPassword);await me(patientSession.token,401);
   assert.deepEqual((await me(revived.token)).capabilities,patientGrants);
   await call('delete',{target:patient.code},204);
   await me(revived.token,401);
   await call('view',{target:patient.code},404);
   await call('delete',{target:patient.code},404);
   assert.equal(witnessSql("SELECT count(*) FROM public.identity"),"1");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_account_credential"),"1");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_auth_session WHERE account_id<>'"+admin+"'"),"0");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_auth_attempt WHERE subject_kind='account' AND subject_key<>'"+admin+"'"),"0");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_identity_event WHERE kind='deleted' AND target_id='"+patient.code+"' AND actor_id='"+admin+"'"),"1");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_identity_event WHERE kind='updated' AND target_id='"+patient.code+"'"),"2");
   console.log('MANAGED_ADMINISTRATION_HTTP_PASS '+target+' directory=pass authorization=pass rollback=pass role_revocation=pass deletion=pass audit=pass');
 }
 if(contextual){
   const current=await sign('admin_test',pass);
   const create=async(mid,role)=>{await provision(current.token,204,{mid,role});return (await sign(mid,patientPassword)).token;};
   const alice=await create('subject_alice','patient'),bob=await create('subject_bob','patient'),other=await create('operator_two','hcp');let doctor=await create('operator_one','hcp');
   const directory=await request('identity-admin/list',200,{token:current.token,body:{limit:100}});
   const id=mid=>{const found=directory.records.find(x=>x.mid===mid);assert.match(found.code,/^[0-9a-f-]{36}$/);return found.code;};
   const subject=id('subject_alice'),assigned=id('operator_one'),missing='10000000-0000-4000-8000-000000000003';
   let r1='10000000-0000-4000-8000-000000000001',r2='10000000-0000-4000-8000-000000000002';
   if(contextualCreate){
     const payload={assigned,summary:'visible one',internalNote:'private one'};
     const submit=(token,body,status)=>request('records/request',status,{token,body});
     await submit(undefined,payload,401);await submit(current.token,payload,403);await submit(doctor,payload,403);
     await submit(alice,{...payload,subject:id('subject_bob')},400);
     await submit(alice,{...payload,state:'approved'},400);
     await submit(alice,{...payload,code:missing},400);
     await submit(alice,{...payload,summary:''},400);
     await submit(alice,{...payload,summary:'x'.repeat(81)},400);
     await submit(alice,{...payload,assigned:'not-a-uuid'},400);
     await submit(alice,{...payload,assigned:subject},400);
     await submit(alice,{...payload,assigned:id('subject_bob')},409);
     await submit(alice,{...payload,assigned:missing},409);
     await request('identity-admin/update',204,{token:current.token,body:{target:assigned,role:'hcp',enabled:0}});
     await submit(alice,payload,409);
     await request('identity-admin/update',204,{token:current.token,body:{target:assigned,role:'hcp',enabled:1}});
     doctor=(await sign('operator_one',patientPassword)).token;
     assert.equal(witnessSql("SELECT count(*) FROM public.protected_record"),"0");
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_create_event"),"0");
     witnessSql("CREATE FUNCTION public.pia_probe_create_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic creation rollback''; END;' ; CREATE TRIGGER pia_probe_create_failure BEFORE INSERT ON public.protocolia_context_create_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_create_failure()");
     try{await submit(alice,payload,500);}finally{witnessSql("DROP TRIGGER pia_probe_create_failure ON public.protocolia_context_create_event; DROP FUNCTION public.pia_probe_create_failure()");}
     assert.equal(witnessSql("SELECT count(*) FROM public.protected_record"),"0");
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_create_event"),"0");
     const [first,second]=await Promise.all([submit(alice,payload,201),submit(bob,{assigned:id('operator_two'),summary:'visible two',internalNote:'private two'},201)]);
     for(const receipt of [first,second]){assert.deepEqual(Object.keys(receipt),['code']);assert.match(receipt.code,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);}
     r1=first.code;r2=second.code;assert.notEqual(r1,r2);
     assert.equal(witnessSql("SELECT count(*) FROM public.protected_record WHERE state='pending'"),"2");
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_create_event"),"2");
     assert.equal(witnessSql("SELECT count(*) FROM public.protected_record r JOIN public.protocolia_context_create_event e ON e.resource_id=r.code AND e.actor_id=r.subject AND e.assignee_id=r.assigned"),"2");
   }else if(transitions)witnessSql("INSERT INTO public.protected_record(code,subject,assigned,summary,internal_note,state) VALUES ('"+r1+"','"+subject+"','"+assigned+"','visible one','private one','pending'),('"+r2+"','"+id('subject_bob')+"','"+id('operator_two')+"','visible two','private two','pending')");
   else witnessSql("INSERT INTO public.protected_record(code,subject,assigned,summary,internal_note) VALUES ('"+r1+"','"+subject+"','"+assigned+"','visible one','private one'),('"+r2+"','"+id('subject_bob')+"','"+id('operator_two')+"','visible two','private two')");
   const read=(token,key,status=200,extra={})=>request('records/read',status,{token,body:{target:key,...extra}});
   const one={code:r1,summary:'visible one',...(transitions?{state:'pending'}:{})},two={code:r2,summary:'visible two',...(transitions?{state:'pending'}:{})};
   assert.deepEqual(await read(alice,r1),one);assert.deepEqual(await read(doctor,r1),one);
   assert.deepEqual(await read(bob,r2),two);assert.deepEqual(await read(other,r2),two);
   await read(bob,r1,404);await read(other,r1,404);await read(alice,r2,404);await read(doctor,r2,404);
   await read(alice,missing,404);await read(current.token,r1,403);await read(undefined,r1,401);
   await read(alice,'subject_alice',400);await read(alice,r1,400,{actor:subject});await read(alice,r1,400,{summary:'injected'});
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_read_event"),"4");
   assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_read_event WHERE actor_id='"+subject+"' AND resource_id='"+r1+"' AND operation='readRecord'"),"1");
   // Reject account deletion while restrictive references remain.
   await request('identity-admin/delete',409,{token:current.token,body:{target:subject}});
   assert.deepEqual(await read(alice,r1),one);
   // The same unrevoked token must reflect a changed resource relationship.
   witnessSql("UPDATE public.protected_record SET assigned='"+id('operator_two')+"' WHERE code='"+r1+"'");
   await read(doctor,r1,404);assert.deepEqual(await read(other,r1),one);
   // Role changes and disable/re-enable must not preserve old authority.
   await request('identity-admin/update',204,{token:current.token,body:{target:subject,role:'hcp',enabled:1}});
   await read(alice,r1,401);const switched=await sign('subject_alice',patientPassword);await read(switched.token,r1,404);
   await request('identity-admin/update',204,{token:current.token,body:{target:subject,role:'patient',enabled:1}});
   const restored=await sign('subject_alice',patientPassword);await read(switched.token,r1,401);
   assert.deepEqual(await read(restored.token,r1),one);
   const before=Number(witnessSql("SELECT count(*) FROM public.protocolia_context_read_event"));
   witnessSql("CREATE FUNCTION public.pia_probe_context_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic context rollback''; END;' ; CREATE TRIGGER pia_probe_context_failure BEFORE INSERT ON public.protocolia_context_read_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_context_failure()");
   try{await read(restored.token,r1,500);}finally{witnessSql("DROP TRIGGER pia_probe_context_failure ON public.protocolia_context_read_event; DROP FUNCTION public.pia_probe_context_failure()");}
   assert.equal(Number(witnessSql("SELECT count(*) FROM public.protocolia_context_read_event")),before);
   docker('up','--detach','--force-recreate','app');await ready(base);
   assert.deepEqual(await read(restored.token,r1),one);await read(doctor,r1,404);
   if(transitions){
     const mutate=(kind,token,key,status,extra={})=>request('records/'+kind,status,{token,body:{target:key,...extra}});
     await mutate('approve',restored.token,r1,403);
     await mutate('approve',current.token,r1,403);
     await mutate('approve',doctor,r1,404);
     await mutate('approve',undefined,r1,401);
     await mutate('approve',other,missing,404);
     await mutate('approve',other,r1,400,{state:'declined'});
     await mutate('approve',other,r1,400,{actor:subject});
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_transition_event"),"0");
     // Force transaction failure after state change: no state or audit persists.
     witnessSql("CREATE FUNCTION public.pia_probe_transition_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic transition rollback''; END;' ; CREATE TRIGGER pia_probe_transition_failure BEFORE INSERT ON public.protocolia_context_transition_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_transition_failure()");
     try{await mutate('approve',other,r1,500);}finally{witnessSql("DROP TRIGGER pia_probe_transition_failure ON public.protocolia_context_transition_event; DROP FUNCTION public.pia_probe_transition_failure()");}
     assert.deepEqual(await read(restored.token,r1),one);
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_transition_event"),"0");
     // Distinct valid sessions of the same actor contend on the same row.
     const otherSession=await sign('operator_two',patientPassword);
     const race=await Promise.all(['approve','decline'].map(async(kind,i)=>{
       const r=await fetch(base+'/api/records/'+kind,{method:'POST',headers:{Authorization:'Bearer '+(i?otherSession.token:other),'Content-Type':'application/json'},body:JSON.stringify({target:r1})});
       const raw=await r.text();if(r.status===204)assert.equal(raw,'');return {kind,status:r.status};
     }));
     assert.deepEqual(race.map(x=>x.status).sort((a,b)=>a-b),[204,409]);
     const winner=race.find(x=>x.status===204).kind,state=winner==='approve'?'approved':'declined';
     assert.deepEqual(await read(restored.token,r1),{...one,state});
     assert.deepEqual(await read(bob,r2),two);
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_transition_event WHERE actor_id='"+id('operator_two')+"' AND resource_id='"+r1+"' AND previous_state='pending' AND next_state='"+state+"'"),"1");
     await mutate('approve',other,r1,409);await mutate('decline',other,r1,409);
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_transition_event"),"1");
     // Revoked session cannot change a different still-pending resource.
     await request('identity-admin/update',204,{token:current.token,body:{target:id('operator_two'),role:'hcp',enabled:0}});
     await mutate('approve',other,r2,401);await mutate('decline',otherSession.token,r2,401);
     assert.deepEqual(await read(bob,r2),two);
     docker('up','--detach','--force-recreate','app');await ready(base);
     assert.deepEqual(await read(restored.token,r1),{...one,state});
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_transition_event"),"1");
     console.log('MANAGED_CONTEXTUAL_TRANSITION_HTTP_PASS '+target+' competing_edges=pass exactly_once=pass authorization=pass rollback=pass revocation=pass restart=pass');
   }
   if(contextualCreate){
     await request('records/request',409,{token:restored.token,body:{assigned:id('operator_two'),summary:'after disable',internalNote:'private'}});
     assert.equal(witnessSql("SELECT count(*) FROM public.protected_record"),"2");
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_create_event"),"2");
     console.log('MANAGED_CONTEXTUAL_CREATE_HTTP_PASS '+target+' server_owner=pass recipient_eligibility=pass closed_receipt=pass concurrent_create=pass rollback=pass composed_lifecycle=pass restart=pass');
   }
   if(contextualList){
     // Relationship-scoped keyset discovery composed with the lifecycle above.
     const listed=(token,body,status=200)=>request('records/list',status,{token,body});
     const events=()=>Number(witnessSql("SELECT count(*) FROM public.protocolia_context_list_event"));
     const lastEvent=()=>JSON.parse(witnessSql("SELECT json_build_object('actor',actor_id,'count',returned_count,'keys',returned_keys)::text FROM public.protocolia_context_list_event ORDER BY event_id DESC LIMIT 1"));
     const visible=sql=>witnessSql("SELECT COALESCE(string_agg(code,',' ORDER BY code),'') FROM public.protected_record WHERE "+sql).split(',').filter(Boolean);
     const projection=r=>{assert.deepEqual(Object.keys(r).sort(),['code','state','summary']);return r.code;};
     // Exact audit of each returned page, including empty pages.
     const page=async(token,body,actor)=>{const before=events(),result=await listed(token,body);
       assert.deepEqual(Object.keys(result).filter(k=>k!=='next'),['records']);const keys=result.records.map(projection);
       assert.equal(events(),before+1);assert.deepEqual(lastEvent(),{actor,count:keys.length,keys});
       if(Object.hasOwn(result,'next'))assert.equal(result.next,keys.at(-1));return {keys,next:result.next,records:result.records};};
     const walk=async(token,limit,actor)=>{const seen=[];let after;for(let i=0;i<20;i++){const p=await page(token,{limit,...(after?{after}:{})},actor);
       assert.ok(p.keys.length<=limit);seen.push(...p.keys);if(!p.next)return seen;assert.equal(p.keys.length,limit);after=p.next;}throw Error('Unbounded page walk');};
     await request('identity-admin/update',204,{token:current.token,body:{target:id('operator_two'),role:'hcp',enabled:1}});
     const operatorTwo=(await sign('operator_two',patientPassword)).token;
     const aliceNow=(await sign('subject_alice',patientPassword)).token;
     for(let i=0;i<5;i++)await request('records/request',201,{token:aliceNow,body:{assigned,summary:'listed '+i,internalNote:'private listed '+i}});
     const aliceKeys=visible("subject='"+subject+"'"),doctorKeys=visible("assigned='"+assigned+"'");
     assert.equal(aliceKeys.length,6);assert.equal(doctorKeys.length,5);
     // Stable set: complete, ordered, without duplicates at several page sizes.
     for(const limit of [1,4,6,50]){const seen=await walk(aliceNow,limit,subject);assert.deepEqual(seen,aliceKeys);assert.equal(new Set(seen).size,seen.length);}
     assert.deepEqual(await walk(bob,2,id('subject_bob')),visible("subject='"+id('subject_bob')+"'"));
     assert.deepEqual(await walk(operatorTwo,50,id('operator_two')),visible("assigned='"+id('operator_two')+"'"));
     // Authorized projection never contains server-only fields.
     const full=await page(aliceNow,{limit:50},subject);
     for(const r of full.records)assert.deepEqual(r,{code:r.code,summary:witnessSql("SELECT summary FROM public.protected_record WHERE code='"+r.code+"'"),state:witnessSql("SELECT state FROM public.protected_record WHERE code='"+r.code+"'")});
     assert.ok(!JSON.stringify(full.records).includes('private'));
     // A cursor is only an ordering boundary, never a grant.
     const foreign=visible("subject='"+id('subject_bob')+"'")[0];
     assert.deepEqual((await page(doctor,{limit:50,after:foreign},assigned)).keys,visible("assigned='"+assigned+"' AND code>'"+foreign+"'"));
     assert.deepEqual((await page(doctor,{limit:50,after:'00000000-0000-4000-8000-000000000000'},assigned)).keys,doctorKeys);
     assert.deepEqual((await page(doctor,{limit:50,after:'ffffffff-ffff-4fff-bfff-ffffffffffff'},assigned)).keys,[]);
     // Same-role and empty-scope isolation, with audited empty page.
     const third=await create('operator_three','hcp');
     const thirdId=(await request('identity-admin/list',200,{token:current.token,body:{limit:100}})).records.find(x=>x.mid==='operator_three').code;
     assert.deepEqual((await page(third,{limit:50},thirdId)).keys,[]);
     // Relationship changes between pages are reauthorized on every page.
     const first=await page(doctor,{limit:2},assigned);assert.deepEqual(first.keys,doctorKeys.slice(0,2));
     witnessSql("UPDATE public.protected_record SET assigned='"+id('operator_two')+"' WHERE code='"+doctorKeys[2]+"'");
     const second=await page(doctor,{limit:2,after:first.next},assigned);assert.deepEqual(second.keys,doctorKeys.slice(3,5));
     assert.ok((await walk(operatorTwo,50,id('operator_two'))).includes(doctorKeys[2]));
     // Bounded input contract; nothing is audited for rejected requests.
     const rejected=events();
     for(const body of [{},{limit:0},{limit:51},{limit:1000},{limit:'2'},{limit:1.5},{limit:-1},{limit:2,after:null},{limit:2,after:'subject_alice'},{limit:2,after:doctorKeys[0].toUpperCase()},{limit:2,actor:subject},{limit:2,filter:{subject}},{limit:2,assigned}])
       await listed(doctor,body,400);
     await listed(undefined,{limit:2},401);await listed(current.token,{limit:2},403);
     assert.equal(events(),rejected);
     for(const path of ['protected-records','protectedrecords','records'])
       for(const method of ['GET','POST']){const r=await fetch(base+'/api/'+path,{method,headers:{Authorization:'Bearer '+doctor,'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})});
         assert.ok([401,403,404,405].includes(r.status),'generic discovery route '+method+' '+path+' returned '+r.status);}
     // Audit failure rolls back the page response and audit row.
     witnessSql("CREATE FUNCTION public.pia_probe_list_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic listing rollback''; END;' ; CREATE TRIGGER pia_probe_list_failure BEFORE INSERT ON public.protocolia_context_list_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_list_failure()");
     try{await listed(aliceNow,{limit:2},500);}finally{witnessSql("DROP TRIGGER pia_probe_list_failure ON public.protocolia_context_list_event; DROP FUNCTION public.pia_probe_list_failure()");}
     assert.equal(events(),rejected);
     // Session revocation: logout, disable and role change end discovery.
     const extra=(await sign('subject_alice',patientPassword)).token;
     await request('logout',204,{token:extra});await listed(extra,{limit:2},401);
     await request('identity-admin/update',204,{token:current.token,body:{target:assigned,role:'hcp',enabled:0}});
     await listed(doctor,{limit:2},401);
     await request('identity-admin/update',204,{token:current.token,body:{target:assigned,role:'hcp',enabled:1}});
     await listed(doctor,{limit:2},401);
     await request('identity-admin/update',204,{token:current.token,body:{target:thirdId,role:'patient',enabled:1}});
     await listed(third,{limit:2},401);
     assert.equal(events(),rejected);
     // Durable after restart: same session, same authorized membership.
     docker('up','--detach','--force-recreate','app');await ready(base);
     assert.deepEqual(await walk(aliceNow,4,subject),aliceKeys);
     const doctorAgain=(await sign('operator_one',patientPassword)).token;
     assert.deepEqual(await walk(doctorAgain,2,assigned),visible("assigned='"+assigned+"'"));
     assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_list_event e WHERE e.returned_count<>jsonb_array_length(e.returned_keys)"),"0");
     console.log('MANAGED_CONTEXTUAL_LIST_HTTP_PASS '+target+' complete_pages=pass same_role_isolation=pass cursor_not_authority=pass relation_change=pass bounds=pass projection=pass exact_audit=pass audit_rollback=pass revocation=pass restart=pass');
     if(contextualEdit){
       // Explicit attribute edit: relational scope, state precondition and compare-and-set on the edited values.
       const amend=(token,body,status=200)=>request('records/amend',status,{token,body});
       const edits=()=>Number(witnessSql("SELECT count(*) FROM public.protocolia_context_edit_event"));
       const lastEdit=()=>JSON.parse(witnessSql("SELECT json_build_object('actor',actor_id,'resource',resource_id,'operation',operation,'changed',changed_fields)::text FROM public.protocolia_context_edit_event ORDER BY event_id DESC LIMIT 1"));
       const row=code=>JSON.parse(witnessSql("SELECT json_build_object('summary',summary,'state',state,'internalNote',internal_note,'subject',subject,'assigned',assigned)::text FROM public.protected_record WHERE code='"+code+"'"));
       const pendingAlice=visible("subject='"+subject+"' AND state='pending'");assert.ok(pendingAlice.length>=4);
       const [target,raced,closedKey,moved]=pendingAlice;
       // Columns of the audit hold field names only, never edited values.
       assert.equal(witnessSql("SELECT string_agg(column_name,',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema='public' AND table_name='protocolia_context_edit_event'"),'actor_id,at_seconds,changed_fields,event_id,operation,resource_id');
       const before=row(target),start=edits();
       const done=await amend(aliceNow,{target,expected:{summary:before.summary},values:{summary:'amended once'}});
       assert.deepEqual(done,{code:target,summary:'amended once',state:'pending'});
       assert.deepEqual(row(target),{...before,summary:'amended once'});
       assert.equal(edits(),start+1);assert.deepEqual(lastEdit(),{actor:subject,resource:target,operation:'amendRecord',changed:['summary']});
       // Lost update: a stale expectation is refused and changes nothing.
       await amend(aliceNow,{target,expected:{summary:before.summary},values:{summary:'stale writer'}},409);
       assert.equal(row(target).summary,'amended once');assert.equal(edits(),start+1);
       // An unchanged value is an audited no-op with no changed fields.
       assert.deepEqual(await amend(aliceNow,{target,expected:{summary:'amended once'},values:{summary:'amended once'}}),{code:target,summary:'amended once',state:'pending'});
       assert.deepEqual(lastEdit().changed,[]);assert.equal(edits(),start+2);
       // Concurrent writers with the same expectation: exactly one wins.
       const racedBefore=row(raced).summary;
       const outcomes=await Promise.all(['writer a','writer b','writer c'].map(summary=>fetch(base+'/api/records/amend',{method:'POST',headers:{Authorization:'Bearer '+aliceNow,'Content-Type':'application/json'},body:JSON.stringify({target:raced,expected:{summary:racedBefore},values:{summary}})}).then(async r=>({status:r.status,body:r.status===200?await r.json():null}))));
       const winners=outcomes.filter(o=>o.status===200);
       assert.equal(winners.length,1);assert.equal(outcomes.filter(o=>o.status===409).length,2);
       assert.equal(row(raced).summary,winners[0].body.summary);assert.equal(edits(),start+3);
       // State precondition: once decided, the record is no longer editable.
       if(row(closedKey).assigned===assigned)await request('records/approve',204,{token:doctorAgain,body:{target:closedKey}});
       else witnessSql("UPDATE public.protected_record SET state='approved' WHERE code='"+closedKey+"'");
       const closedBefore=row(closedKey);
       await amend(aliceNow,{target:closedKey,expected:{summary:closedBefore.summary},values:{summary:'after decision'}},409);
       assert.deepEqual(row(closedKey),closedBefore);
       // Same-role and cross-role isolation; missing and foreign rows are indistinguishable.
       const movedBefore=row(moved);
       await amend(bob,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'foreign'}},404);
       await amend(aliceNow,{target:missing,expected:{summary:'x'},values:{summary:'y'}},404);
       await amend(doctorAgain,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'operator'}},403);
       await amend(current.token,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'admin'}},403);
       await amend(undefined,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'anonymous'}},401);
       assert.deepEqual(row(moved),movedBefore);
       // Live relationship: moving the subject moves the edit authority.
       witnessSql("UPDATE public.protected_record SET subject='"+id('subject_bob')+"' WHERE code='"+moved+"'");
       await amend(aliceNow,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'former owner'}},404);
       assert.equal((await amend(bob,{target:moved,expected:{summary:movedBefore.summary},values:{summary:'new owner'}})).summary,'new owner');
       assert.equal(edits(),start+4);
       // Closed input: no mass assignment, identity, relation or state edits; exact type and bounds.
       const baseline=row(target),rejected=edits(),ok={target,expected:{summary:'amended once'},values:{summary:'bounded'}};
       for(const body of [{},{target},{target,expected:ok.expected},{...ok,state:'approved'},{...ok,values:{summary:'x',internalNote:'y'}},{...ok,values:{summary:'x',subject:id('subject_bob')}},
         {...ok,values:{summary:'x',assigned:id('operator_two')}},{...ok,values:{summary:'x',state:'approved'}},{...ok,values:{summary:'x',code:missing}},{...ok,values:{}},{...ok,values:null},{...ok,values:['x']},
         {...ok,values:{summary:''}},{...ok,values:{summary:'x'.repeat(81)}},{...ok,values:{summary:7}},{...ok,expected:{summary:7}},{...ok,expected:{}},{...ok,target:'subject_alice'},{...ok,target:target.toUpperCase()},{...ok,target:null}])
         await amend(aliceNow,body,400);
       assert.deepEqual(row(target),baseline);assert.equal(edits(),rejected);
       assert.equal((await amend(aliceNow,{...ok,values:{summary:'x'.repeat(80)}})).summary,'x'.repeat(80));
       await amend(aliceNow,{target,expected:{summary:'x'.repeat(80)},values:{summary:'amended once'}});
       // No generic CRUD bypass for the edited entity.
       for(const path of ['records/'+target,'protected-records/'+target,'protectedrecords/'+target,'records'])
         for(const method of ['PATCH','PUT','POST','DELETE']){const r=await fetch(base+'/api/'+path,{method,headers:{Authorization:'Bearer '+aliceNow,'Content-Type':'application/json'},body:JSON.stringify({summary:'bypass',state:'approved'})});
           assert.ok([401,403,404,405].includes(r.status),'generic edit route '+method+' '+path+' returned '+r.status);}
       assert.deepEqual(row(target),baseline);
       // Audit failure rolls back the edit.
       const audited=edits();
       witnessSql("CREATE FUNCTION public.pia_probe_edit_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic edit rollback''; END;' ; CREATE TRIGGER pia_probe_edit_failure BEFORE INSERT ON public.protocolia_context_edit_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_edit_failure()");
       try{await amend(aliceNow,{target,expected:{summary:'amended once'},values:{summary:'rolled back'}},500);}
       finally{witnessSql("DROP TRIGGER pia_probe_edit_failure ON public.protocolia_context_edit_event; DROP FUNCTION public.pia_probe_edit_failure()");}
       assert.deepEqual(row(target),baseline);assert.equal(edits(),audited);
       // Durable after restart, with the same compare-and-set contract.
       docker('up','--detach','--force-recreate','app');await ready(base);
       assert.deepEqual(row(target),baseline);
       assert.equal((await amend(aliceNow,{target,expected:{summary:'amended once'},values:{summary:'after restart'}})).summary,'after restart');
       // Session revocation: logout and role change end editing.
       const extra=(await sign('subject_alice',patientPassword)).token;
       await request('logout',204,{token:extra});await amend(extra,{target,expected:{summary:'after restart'},values:{summary:'revoked'}},401);
       await request('identity-admin/update',204,{token:current.token,body:{target:subject,role:'hcp',enabled:1}});
       await amend(aliceNow,{target,expected:{summary:'after restart'},values:{summary:'revoked'}},401);
       assert.equal(row(target).summary,'after restart');
       assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_edit_event WHERE operation<>'amendRecord' OR jsonb_typeof(changed_fields)<>'array'"),"0");
       console.log('MANAGED_CONTEXTUAL_EDIT_HTTP_PASS '+process.argv[3]+' explicit_fields=pass compare_and_set=pass concurrent_writers=pass state_precondition=pass same_role_isolation=pass live_relationship=pass closed_input=pass no_generic_bypass=pass exact_audit=pass audit_rollback=pass revocation=pass restart=pass');
       if(contextualReassign){
         // Relationship handoff: compare-and-set on the current reference, eligible recipients only, fixed lock order.
         const move=(token,body,status=204)=>request('records/reassign',status,{token,body});
         const moves=()=>Number(witnessSql("SELECT count(*) FROM public.protocolia_context_reassign_event"));
         const lastMove=()=>JSON.parse(witnessSql("SELECT json_build_object('actor',actor_id,'resource',resource_id,'from',from_id,'to',to_id)::text FROM public.protocolia_context_reassign_event ORDER BY event_id DESC LIMIT 1"));
         const holder=code=>witnessSql("SELECT assigned FROM public.protected_record WHERE code='"+code+"'");
         const bobId=id('subject_bob'),twoId=id('operator_two');
         const bobNow=(await sign('subject_bob',patientPassword)).token;
         for(let i=0;i<4;i++)await request('records/request',201,{token:bobNow,body:{assigned,summary:'handoff '+i,internalNote:'private handoff '+i}});
         const [k1,k2,k3,k4]=visible("subject='"+bobId+"' AND assigned='"+assigned+"' AND state='pending'");assert.ok(k4);
         const doctorNow=(await sign('operator_one',patientPassword)).token;
         const start=moves();
         await move(doctorNow,{target:k1,expected:assigned,to:twoId});
         assert.equal(holder(k1),twoId);assert.equal(moves(),start+1);assert.deepEqual(lastMove(),{actor:assigned,resource:k1,from:assigned,to:twoId});
         // The previous holder loses the scope; the recipient gains exactly the read scope.
         await request('records/read',404,{token:doctorNow,body:{target:k1}});
         assert.equal((await request('records/read',200,{token:operatorTwo,body:{target:k1}})).code,k1);
         await move(doctorNow,{target:k1,expected:twoId,to:assigned},404);
         // Stale expectation and no-op handoffs are conflicts.
         await move(doctorNow,{target:k2,expected:twoId,to:twoId},409);
         await move(doctorNow,{target:k2,expected:assigned,to:assigned},409);
         // Only enabled identities in an eligible role can receive the reference.
         const admin2=await sign('admin_test',pass);
         await provision(admin2.token,204,{mid:'operator_four',role:'hcp'});
         const fourId=(await request('identity-admin/list',200,{token:admin2.token,body:{limit:100}})).records.find(x=>x.mid==='operator_four').code;
         await request('identity-admin/update',204,{token:admin2.token,body:{target:fourId,role:'hcp',enabled:0}});
         for(const to of [bobId,admin,missing,fourId])await move(doctorNow,{target:k2,expected:assigned,to},409);
         assert.equal(holder(k2),assigned);assert.equal(moves(),start+1);
         // Foreign and missing resources answer 404 before any recipient information.
         await move(operatorTwo,{target:k2,expected:assigned,to:missing},404);
         await move(operatorTwo,{target:missing,expected:assigned,to:twoId},404);
         await move(bobNow,{target:k2,expected:assigned,to:twoId},403);
         await move(admin2.token,{target:k2,expected:assigned,to:twoId},403);
         await move(undefined,{target:k2,expected:assigned,to:twoId},401);
         // State precondition on the locked row.
         await request('records/approve',204,{token:doctorNow,body:{target:k3}});
         await move(doctorNow,{target:k3,expected:assigned,to:twoId},409);assert.equal(holder(k3),assigned);
         // Concurrent handoffs with the same expectation: exactly one wins; the others re-evaluate the scope on the locked row and, having lost it, answer 404.
         const outcomes=await Promise.all([twoId,subject,twoId].map(to=>fetch(base+'/api/records/reassign',{method:'POST',headers:{Authorization:'Bearer '+doctorNow,'Content-Type':'application/json'},body:JSON.stringify({target:k2,expected:assigned,to})}).then(r=>r.status)));
         assert.deepEqual([...outcomes].sort(),[204,404,404]);
         assert.ok([twoId,subject].includes(holder(k2)));assert.deepEqual(lastMove(),{actor:assigned,resource:k2,from:assigned,to:holder(k2)});
         assert.equal(moves(),start+2);
         // Closed input and no generic relation bypass.
         const rejected=moves();
         for(const body of [{},{target:k4,expected:assigned},{target:k4,to:twoId},{target:k4,expected:assigned,to:twoId,subject:bobId},{target:k4,expected:assigned,to:twoId,state:'approved'},
           {target:k4,expected:assigned,to:'operator_two'},{target:k4,expected:assigned,to:twoId.toUpperCase()},{target:k4,expected:null,to:twoId},{target:k4,expected:assigned,to:7},{target:[k4],expected:assigned,to:twoId}])
           await move(doctorNow,body,400);
         for(const [method,path] of [['PATCH','records/'+k4],['PUT','records/'+k4],['PATCH','protected-records/'+k4],['PUT','protected-records/'+k4+'/assigned'],['POST','protected-records/'+k4+'/assigned'],['DELETE','protected-records/'+k4+'/assigned']]){
           const r=await fetch(base+'/api/'+path,{method,headers:{Authorization:'Bearer '+doctorNow,'Content-Type':'application/json'},body:JSON.stringify({assigned:twoId,to:twoId})});
           assert.ok([401,403,404,405].includes(r.status),'generic relation route '+method+' '+path+' returned '+r.status);}
         assert.equal(holder(k4),assigned);assert.equal(moves(),rejected);
         // Audit failure rolls back the handoff.
         witnessSql("CREATE FUNCTION public.pia_probe_move_failure() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''Synthetic handoff rollback''; END;' ; CREATE TRIGGER pia_probe_move_failure BEFORE INSERT ON public.protocolia_context_reassign_event FOR EACH ROW EXECUTE FUNCTION public.pia_probe_move_failure()");
         try{await move(doctorNow,{target:k4,expected:assigned,to:twoId},500);}
         finally{witnessSql("DROP TRIGGER pia_probe_move_failure ON public.protocolia_context_reassign_event; DROP FUNCTION public.pia_probe_move_failure()");}
         assert.equal(holder(k4),assigned);assert.equal(moves(),rejected);
         // Durable after restart; revocation ends handoffs.
         docker('up','--detach','--force-recreate','app');await ready(base);
         assert.equal(holder(k1),twoId);
         await move(doctorNow,{target:k4,expected:assigned,to:twoId});assert.equal(holder(k4),twoId);
         await move(operatorTwo,{target:k4,expected:twoId,to:assigned});assert.equal(holder(k4),assigned);
         await request('logout',204,{token:doctorNow});await move(doctorNow,{target:k4,expected:assigned,to:twoId},401);
         assert.equal(holder(k4),assigned);
         assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_context_reassign_event WHERE from_id=to_id OR operation<>'reassignRecord'"),"0");
         console.log('MANAGED_CONTEXTUAL_REASSIGN_HTTP_PASS '+process.argv[3]+' handoff=pass scope_transfer=pass compare_and_set=pass eligible_recipient=pass no_existence_oracle=pass state_precondition=pass concurrent_handoff=pass closed_input=pass no_generic_bypass=pass exact_audit=pass audit_rollback=pass revocation=pass restart=pass');
       }
     }
   }
   console.log('MANAGED_CONTEXTUAL_READ_HTTP_PASS '+target+' same_role_isolation=pass live_relationship=pass revocation=pass restrictive_delete=pass projection=pass audit_rollback=pass restart=pass');
 }
 console.log('MANAGED_IDENTITY_HTTP_PASS '+target+' administrator=pass role_revocation=pass idle=pass account_origin_lockout=pass durable_restart=pass');
}finally{
 try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
