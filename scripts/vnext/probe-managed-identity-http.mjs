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
assert.equal(ir.namespace,'ManagedIdentityCandidate');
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
 const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',sql),
   {cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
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
 const p=await sign('patient_test',patientPassword);assert.deepEqual((await me(p.token)).capabilities,['identity.patient','identity.session']);
 await provision(p.token,403,{mid:'unauthorized_test'});
 assert.equal(witnessSql("SELECT count(*) FROM public.identity"),"2");
 assert.equal(witnessSql("SELECT count(*) FROM public.protocolia_identity_event WHERE kind='created'"),"1");
 await request('logout',204,{token:p.token});
 await me(p.token,401);
 const p2=await sign('patient_test',patientPassword);
 witnessSql("UPDATE public.identity SET role='hcp' WHERE mid='patient_test'");
 await me(p2.token,401);
 const p3=await sign('patient_test',patientPassword);
 assert.deepEqual((await me(p3.token)).capabilities,['identity.hcp','identity.session']);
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
 assert.deepEqual((await me(p5.token)).capabilities,['identity.hcp','identity.session']);
 await request('logout',204,{token:p5.token});await me(p5.token,401);
 console.log('MANAGED_IDENTITY_HTTP_PASS '+target+' administrator=pass role_revocation=pass idle=pass account_origin_lockout=pass durable_restart=pass');
}finally{
 try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
