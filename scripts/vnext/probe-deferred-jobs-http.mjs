// S28 acceptance probe: deferred jobs (persisted queue, at-most-once effects
// under concurrent processors, restart recovery, retries to failure, authority).
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-deferred-jobs-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'DeferredReset');
const project='pia_jobs_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-jobs-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'jobs_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'jobs_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'jobs_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_CAPABILITIES:'schedules.write,schedules.read',
  PROTOCOLIA_JOB_WORKER:'off',PROTOCOLIA_JOB_INTERVAL_MS:'200'};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const sql=q=>docker('exec','-T','db','psql','-At','-U','protocolia','-d','protocolia','-c',q).trim();
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  for(let i=0;;i++){const a=new AbortController(),t=setTimeout(()=>a.abort(),2000);try{if((await fetch(base+'/health',{signal:a.signal})).ok)break;}catch{}finally{clearTimeout(t);}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  async function call(method,path,status,body,role='MANAGER'){
    const auth=role?{Authorization:'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64')}:{};
    const r=await fetch(base+path,{method,headers:{...auth,...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    assert.equal(r.status,status,method+' '+path+' '+text.slice(0,200));
    return text?JSON.parse(text):null;
  }
  const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  async function healthy(){for(let i=0;;i++){const a=new AbortController(),t=setTimeout(()=>a.abort(),2000);try{if((await fetch(base+'/health',{signal:a.signal})).ok)return;}catch{}finally{clearTimeout(t);}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}}
  async function seed(n){
    await call('POST','/api/schedules',201,{code:'s'+n,title:'Plan '+n});
    await call('POST','/api/courses',201,{code:'c'+n,courseName:'CSC'+String(100+n),section:'001',title:'Course',credits:3,instructor:'x',meetingDays:'MW',startMinute:600,endExclusive:660});
    await call('POST','/api/scheduled-courses',201,{code:'sc'+n,scheduleCode:'s'+n,courseCode:'c'+n,courseName:'CSC'+String(100+n)});
    await call('POST','/api/events',201,{code:'e'+n,scheduleCode:'s'+n,title:'Lunch '+n,meetingDays:'F',startMinute:720,endExclusive:780});
  }
  const resetDone=async n=>{const f=await call('GET','/api/schedules/s'+n+'/final',200);return f.schedule.title==='My Schedule'&&!f.schedule.courses.length&&!f.schedule.events.length;};
  // Authority and processor-owned fields.
  await seed(1);
  await call('POST','/api/reset-jobs',403,{code:'j0',schedule:'s1'},'READER');
  await call('POST','/api/reset-jobs',403,{code:'j0',schedule:'s1'},'SCOPED');          // lacks the child delete grants
  await call('POST','/api/reset-jobs',400,{code:'j0',schedule:'s1',attempts:5});
  await call('POST','/api/reset-jobs',400,{code:'j0',schedule:'s1',state:'done'});
  // Queued jobs wait (processor off); two concurrent steps run each job once.
  for(let n=2;n<=6;n++)await seed(n);
  for(let n=1;n<=6;n++){const j=await call('POST','/api/reset-jobs',201,{code:'j'+n,schedule:'s'+n});assert.equal(j.state,'queued');assert.equal(j.attempts??null,null);}
  assert.equal(await resetDone(1),false);
  const step=()=>new Promise(ok=>{const p=spawn('docker',compose('exec','-T','db','psql','-At','-U','protocolia','-d','protocolia','-c','SELECT public.pia_jobs_step_0()'),{cwd:root,env:{...process.env,...env}});let out='';p.stdout.on('data',d=>out+=d);p.on('close',()=>ok(Number(out.trim())));});
  const handled=await Promise.all([step(),step()]);
  assert.equal(handled[0]+handled[1],6,'each job claimed by one processor: '+handled);
  for(let n=1;n<=6;n++){const j=await call('GET','/api/reset-jobs/j'+n,200,undefined,'READER');assert.deepEqual([j.state,j.attempts,j.outcome],['done',1,'done']);assert.equal(await resetDone(n),true);}
  // A job queued while the app is down is processed once it is back.
  await seed(7);
  docker('stop','app');
  sql("INSERT INTO reset_job (code,schedule,state) VALUES ('j7','s7','queued')");
  env.PROTOCOLIA_JOB_WORKER='on';writeEnv();
  docker('up','--detach','app');await healthy();
  const waitFor=async(code,state)=>{for(let i=0;i<120;i++){const j=await call('GET','/api/reset-jobs/'+code,200);if(j.state===state)return j;await new Promise(r=>setTimeout(r,250));}throw Error(code+' never '+state);};
  assert.equal((await waitFor('j7','done')).attempts,1);
  assert.equal(await resetDone(7),true);
  // A failing effect is retried with backoff and then marked failed.
  await call('POST','/api/reset-jobs',201,{code:'jbad',schedule:'missing'});
  const failed=await waitFor('jbad','failed');
  assert.deepEqual([failed.attempts,failed.outcome],[3,'error PZ404']);
  console.log('DEFERRED_JOBS_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
