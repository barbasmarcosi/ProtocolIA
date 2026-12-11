import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_interval_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-interval-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/EXCLUDE USING gist/i);
const envFile=join(scratch,'env'),manager='catalog_manager',reader='catalog_reader',scoped='catalog_partial';
const pw=randomBytes(18).toString('hex'),rp=randomBytes(18).toString('hex'),sp=randomBytes(18).toString('hex');
const basic=(u,p)=>'Basic '+Buffer.from(u+':'+p).toString('base64');
function docker(...args){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:generated,encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});assert.equal(r.status,0,'Docker '+args[0]+' failed: '+String(r.stderr).slice(-800));return r.stdout.trim();}
let started=false;
try{
 const port=await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
 writeFileSync(envFile,[
 'PROTOCOLIA_DB_PASSWORD='+randomBytes(18).toString('hex'),'PROTOCOLIA_ALLOW_DEMO_AUTH=true','PROTOCOLIA_MANAGER_USERNAME='+manager,'PROTOCOLIA_MANAGER_PASSWORD='+pw,
 'PROTOCOLIA_READER_USERNAME='+reader,'PROTOCOLIA_READER_PASSWORD='+rp,'PROTOCOLIA_SCOPED_USERNAME='+scoped,'PROTOCOLIA_SCOPED_PASSWORD='+sp,
 'PROTOCOLIA_SCOPED_CAPABILITIES=schedules.read','PROTOCOLIA_HOST_PORT='+port].join('\n')+'\n',{mode:0o600});
 docker('config','--quiet');started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);

 const create=(code,startMinute,endExclusive,meetingDays='m',scheduleCode='s1',who)=>post('/api/events',{code,scheduleCode,title:code,meetingDays,startMinute,endExclusive,details:'witness'},who);
 const count=()=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc','SELECT count(*) FROM event');
 assert.equal((await post('/api/schedules',{code:'s1',title:'First'})).status,201);
 assert.equal((await post('/api/schedules',{code:'s2',title:'Second'})).status,201);
 assert.equal((await create('base',550,661)).status,201);
 // Inclusive source endpoint 660 is encoded as exclusive 661.
 assert.equal((await create('touch-inclusive',660,691)).status,409);
 assert.equal((await create('contained',551,560)).status,409);
 assert.equal((await create('contains',540,700)).status,409);
 assert.equal((await create('same-day-adjacent',661,691)).status,201);
 assert.equal((await create('different-day',550,661,'t')).status,201);
 assert.equal((await create('different-schedule',550,661,'m','s2')).status,201);
 assert.equal((await create('one-minute',900,901)).status,201);
 assert.equal((await create('last-minute',1439,1440)).status,201);
 assert.equal((await create('reversed',960,901)).status,400);
 assert.equal((await create('empty',930,930)).status,400);
 assert.equal((await create('bad-day',100,120,'z')).status,400);
 assert.equal((await create('reader',100,120,'m','s1','reader')).status,403);
 assert.equal((await create('anonymous',100,120,'m','s1',null)).status,401);
 assert.equal(count(),'6');
 const race=await Promise.all(Array.from({length:8},(_,i)=>create('race-'+i,100,150)));
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409,409,409,409,409,409,409]);
 assert.equal(count(),'7');
 // Direct database insertion cannot bypass the invariant.
 const bypass=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',"INSERT INTO event(code,schedule_code,title,meeting_days,start_minute,end_exclusive) VALUES ('bypass','s1','bypass','m',110,130)"],{cwd:generated,encoding:'utf8',timeout:30000});
 assert.notEqual(bypass.status,0);assert.match(bypass.stderr,/exclusion constraint/);
 assert.equal(count(),'7');
 assert.equal((await req('DELETE','/api/events/base')).status,204);
 assert.equal((await create('reuse',550,661)).status,201);
 assert.equal(count(),'7');
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/events/reuse')).status===200){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal(count(),'7');
 console.log('PARTITIONED_INTERVAL_PASS '+JSON.stringify({target,halfOpen:true,concurrentWinners:1,distinctPartitions:true,databaseBypassRejected:true,restart:true,fullWolfApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
