import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [generatedArg,target]=process.argv.slice(2);
assert.ok(generatedArg&&['nestjs','modular-spring'].includes(target));
const generated=resolve(generatedArg),project='pia_derived_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-derived-'));
const schema=readFileSync(existsSync(join(generated,'src/schema.sql'))?join(generated,'src/schema.sql'):join(generated,'src/main/resources/db/migration/V1__contract_baseline.sql'),'utf8');
assert.match(schema,/FOREIGN KEY \("course_code","course_name"\) REFERENCES "course" \("code","course_name"\)/);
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


 const course=(code,section,courseName='CSC 116')=>({code,courseName,section,title:'Programming',credits:3,instructor:'teacher',meetingDays:'MW',startMinute:550,endExclusive:661});
 const add=(code,courseCode,courseName,scheduleCode='s1',who)=>post('/api/scheduled-courses',{code,scheduleCode,courseCode,...(courseName===undefined?{}:{courseName})},who);
 const count=()=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-Atc','SELECT count(*) FROM scheduled_course');
 assert.equal((await post('/api/schedules',{code:'s1',title:'First'})).status,201);
 assert.equal((await post('/api/schedules',{code:'s2',title:'Second'})).status,201);
 for(const x of [course('c1','001'),course('c2','002'),course('c3','001','CSC 999')])assert.equal((await post('/api/courses',x)).status,201);
 // The frozen witness accepted this forged name; reject even when the name
 // belongs to another existing catalog row.
 assert.equal((await add('forged','c1','CSC 999')).status,400);
 assert.equal((await add('even-correct-copy','c1','CSC 116')).status,400);
 assert.equal((await add('null-copy','c1',null)).status,400);
 assert.equal((await add('no-catalog-read','c1',undefined,'s1','scoped')).status,403);
 assert.equal((await req('GET','/api/scheduled-courses',undefined,'scoped')).status,403);
 assert.equal((await add('bad-key',42)).status,400);
 assert.equal((await add('missing','absent')).status,400);
 assert.equal(count(),'0');
 assert.equal((await add('valid','c1')).status,201);
 assert.equal((await get('/api/scheduled-courses/valid')).body.courseName,'CSC 116');
 assert.equal((await add('other-section','c2')).status,409);
 assert.equal((await add('forged2','c2','CSC 999')).status,400);
 assert.equal((await add('other-schedule','c2',undefined,'s2')).status,201);
 assert.equal((await add('reader','c3',undefined,'s1','reader')).status,403);
 assert.equal((await add('anon','c3',undefined,'s1',null)).status,401);
 assert.equal(count(),'2');
 const race=await Promise.all(Array.from({length:8},(_,i)=>add('race-'+i,'c3')));
 assert.deepEqual(race.map(r=>r.status).sort(),[201,409,409,409,409,409,409,409]);
 assert.equal(count(),'3');
 const winner=race.find(r=>r.status===201);assert.equal(winner.body.courseName,'CSC 999');
 const direct=statement=>spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-c',statement],{cwd:generated,encoding:'utf8',timeout:30000});
 for(const statement of [
  "INSERT INTO scheduled_course(code,schedule_code,course_code,course_name) VALUES ('bypass','s1','c1','CSC 777')",
  "UPDATE course SET course_name='CSC 777' WHERE code='c1'",
  "DELETE FROM course WHERE code='c1'"
 ]){
  const r=direct(statement);assert.notEqual(r.status,0);assert.match(r.stderr,/foreign key constraint/);
 }
 assert.equal(count(),'3');
 assert.equal((await req('DELETE','/api/scheduled-courses/valid')).status,204);
 assert.equal((await add('after-delete','c2')).status,201);
 docker('restart','app');let persisted=false;
 for(let i=0;i<90;i++){try{if((await get('/api/scheduled-courses/after-delete')).body?.courseCode==='c2'){persisted=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 assert.ok(persisted);assert.equal(count(),'3');
 console.log('DERIVED_REFERENCE_PASS '+JSON.stringify({target,forgeryRejected:true,clientCopyRejected:true,canonicalDerived:true,sourceReadRequired:true,duplicateSectionsRejected:true,concurrentWinners:1,databaseBypassRejected:true,targetMutationRejected:true,restart:true,fullWolfApproval:false}));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
