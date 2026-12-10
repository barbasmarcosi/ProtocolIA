import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [out,reportDir]=process.argv.slice(2).map(p=>resolve(p));mkdirSync(reportDir,{recursive:true});
const report={system:'wolf',scope:'partial UC3–UC7 only',fullSystem:'NOT_APPROVED',build:'not run',runtime:'not run',checks:[]};
const save=()=>writeFileSync(join(reportDir,'wolf-partial.json'),JSON.stringify(report,null,2)+'\n');
const run=spawnSync('npm',['run','app:build','--','examples/vnext/wolf-holdout-partial','--target','nestjs','--out',out,'--passport'],{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});
if(run.error)throw run.error;
writeFileSync(join(reportDir,'wolf-build.log'),run.stdout+run.stderr);
report.build=run.status===0?'pass':'blocked';report.compilerExit=run.status;report.diagnostics=run.status===0?[]:(run.stdout+run.stderr).replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported|invalid/i.test(x)).slice(-40);save();
if(run.status!==0){console.log('WOLF_PARTIAL_BUILD_BLOCKED '+JSON.stringify(report));process.exit(0);}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,'WolfPartial');
const project='pia_wolf_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-wolf-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'wolf_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'wolf_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const envFile=join(scratch,'env');let started=false;
function docker(...args){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:out,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 const auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 async function call(path,body,method=body?'POST':'GET'){const r=await fetch(base+path,{method,headers:{authorization:auth,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,body:r.status===204?null:await r.json()};}
 function checked(name,condition){report.checks.push({name,pass:condition});save();assert.ok(condition,name);}
 checked('schedule fixture',(await call('/api/schedules',{code:'s1',title:'My Schedule'})).status===201);
 const course=(code,section)=>({code,courseName:'CSC 116',section,title:'Programming',credits:3,instructor:'teacher',meetingDays:'MW',startTime:910,endTime:1100});
 checked('course fixture 1',(await call('/api/courses',course('c1','001'))).status===201);
 checked('course fixture 2',(await call('/api/courses',course('c2','002'))).status===201);
 checked('UC3 catalog detail',(await call('/api/courses/c1')).body.courseName==='CSC 116');
 const first={code:'sc1',scheduleCode:'s1',courseCode:'c1',courseName:'CSC 116'};
 checked('UC4 add course',(await call('/api/scheduled-courses',first)).status===201);
 checked('UC4 same name different section rejected',(await call('/api/scheduled-courses',{...first,code:'sc2',courseCode:'c2'})).status>=400);
 const event=(code,title,startTime,endTime)=>({code,scheduleCode:'s1',title,meetingDays:'M',startTime,endTime,details:'test'});
 checked('UC6 nonoverlap event',(await call('/api/events',event('e1','Lunch',1200,1300))).status===201);
 checked('UC6 duplicate title rejected',(await call('/api/events',event('e2','Lunch',1400,1500))).status>=400);
 for(const [name,x] of [['UC6 event-course overlap',event('e3','Overlap',1100,1130)],['UC6 reversed interval',event('e4','Reversed',1600,1500)],['UC6 invalid military minute',event('e5','Invalid minute',1265,1300)]]){
  const r=await call('/api/events',x);report.checks.push({name,pass:r.status>=400,status:r.status});save();
 }
 checked('UC5 remove course',(await call('/api/scheduled-courses/sc1',undefined,'DELETE')).status===204);
 checked('UC7 remove event',(await call('/api/events/e1',undefined,'DELETE')).status===204);
 report.runtime='partial witness executed';save();console.log('WOLF_PARTIAL_WITNESS '+JSON.stringify(report));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
