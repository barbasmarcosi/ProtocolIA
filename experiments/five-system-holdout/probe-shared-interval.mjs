import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_shared_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-shared-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/CREATE TABLE public\.pia_interval_occupancy/);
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
 'PROTOCOLIA_SCOPED_CAPABILITIES=scheduled-courses.write','PROTOCOLIA_HOST_PORT='+port].join('\n')+'\n',{mode:0o600});
 docker('config','--quiet');started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+port;let ready=false;
 for(let i=0;i<150;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(ready);
 async function req(method,path,body,who='manager'){const auth=who==='manager'?basic(manager,pw):who==='reader'?basic(reader,rp):who==='scoped'?basic(scoped,sp):null;
  const r=await fetch(base+path,{method,headers:{...(auth?{Authorization:auth}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  const raw=await r.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}return {status:r.status,body:data};}
 const post=(p,x,w)=>req('POST',p,x,w),get=p=>req('GET',p);



 const course=(code,name,days,start=550,end=661)=>({code,courseName:name,section:'001',title:'Programming',credits:3,instructor:'teacher',meetingDays:days,startMinute:start,endExclusive:end});
 const add=(code,courseCode,scheduleCode='s1',who)=>post('/api/scheduled-courses',{code,scheduleCode,courseCode},who);
 const event=(code,days,startMinute,endExclusive,scheduleCode='s1',who)=>post('/api/events',{code,scheduleCode,title:code,meetingDays:days,startMinute,endExclusive,details:'witness'},who);
 const sql=statement=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc',statement);
 const count=()=>sql("SELECT (SELECT count(*) FROM event)||':'||(SELECT count(*) FROM scheduled_course)||':'||(SELECT count(*) FROM pia_interval_occupancy)");
 assert.equal((await post('/api/schedules',{code:'s1',title:'First'})).status,201);
 assert.equal((await post('/api/schedules',{code:'s2',title:'Second'})).status,201);
 for(const x of [course('c1','CSC 116','MW'),course('c2','CSC 216','WF'),course('c3','CSC 316','T'),course('race','CSC 416','H',800,901),course('c4','CSC 516','F',700,800)])assert.equal((await post('/api/courses',x)).status,201);
 for(const days of ['MM','X','MX',''])assert.equal((await post('/api/courses',course('invalid-'+days,'CSC 617',days))).status,400);
 assert.equal((await add('first','c1')).status,201);
 assert.equal(count(),'0:1:2');
 assert.equal((await event('touch','M',660,691)).status,409);
 assert.equal((await add('cross-course','c2')).status,409);
 // T precedes W in the canonical alphabet: T is inserted first, W conflicts.
 assert.equal((await event('partial','TW',550,661)).status,409);
 assert.equal(count(),'0:1:2');
 assert.equal((await event('free-f','F',550,661)).status,201);
 assert.equal((await event('adjacent','M',661,691)).status,201);
 assert.equal((await event('distinct-day','T',550,661)).status,201);
 assert.equal((await event('distinct-scope','MW',550,661,'s2')).status,201);
 assert.equal((await add('reverse-conflict','c3')).status,409);
 assert.equal((await event('bad-days','MM',100,120)).status,400);
 assert.equal((await event('bad-code','X',100,120)).status,400);
 assert.equal((await event('zero','H',700,700)).status,400);
 assert.equal((await add('reader','c4','s1','reader')).status,403);
 assert.equal((await event('anonymous','H',700,710,'s1',null)).status,401);
 assert.equal(count(),'4:1:7');
 const race=await Promise.all(Array.from({length:8},(_,i)=>i%2?event('race-e'+i,'H',800,901):add('race-c'+i,'race')));
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409,409,409,409,409,409,409]);
 assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'), '8');
 const direct=statement=>spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',statement],{cwd:generated,encoding:'utf8',timeout:30000});
 for(const statement of [
  "INSERT INTO event(code,schedule_code,title,meeting_days,start_minute,end_exclusive) VALUES ('bypass','s1','bypass','M',600,620)",
  "UPDATE course SET start_minute=100 WHERE code='c1'",
  "UPDATE scheduled_course SET schedule_code='s2' WHERE code='first'",
  "TRUNCATE event"
 ])assert.notEqual(direct(statement).status,0,statement);
 assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'8');
 assert.equal((await req('DELETE','/api/scheduled-courses/first')).status,204);
 assert.equal((await event('reuse','MW',550,661)).status,201);
 assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'8');
 assert.equal((await req('PATCH','/api/schedules/s1/title',{title:'Changed'})).status,200);
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/events/reuse')).status===200){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);
 assert.equal((await add('after-restart','c1')).status,409);
 assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'8');
 console.log('SHARED_INTERVAL_PASS '+JSON.stringify({target,crossEntity:true,multiMember:true,partialRollback:true,concurrentWinners:1,sourceSqlProtected:true,restart:true,fullWolfApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
