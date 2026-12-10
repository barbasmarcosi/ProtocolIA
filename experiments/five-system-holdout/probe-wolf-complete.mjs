import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
const out=resolve(outArg),reports=resolve(reportArg),root='examples/vnext/wolf-holdout-full-interval';
mkdirSync(reports,{recursive:true});
const manifest=JSON.parse(readFileSync('experiments/five-system-holdout/wolf-acceptance.json','utf8'));
assert.equal(new Set(manifest.criteria.map(x=>x.id)).size,28);
const rows=manifest.criteria.map(x=>({...x,status:'NOT_RUN'}));
const report={system:'wolf',scope:manifest.scope,criteria:rows,source:'independent source-derived',fullSystem:'NOT_APPROVED'};
const save=()=>writeFileSync(join(reports,'wolf-complete.json'),JSON.stringify(report,null,2)+'\n');
function record(id,fn){const c=rows.find(x=>x.id===id);assert.ok(c&&c.status==='NOT_RUN');return Promise.resolve().then(fn).then(()=>{c.status='PASS';},e=>{c.status='FAIL';c.reason=String(e.message).slice(0,300);}).finally(save);}
function exec(cmd,args,opts={}){const r=spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});if(r.error)throw r.error;return r;}
const build=exec('npm',['run','app:build','--',root,'--target','nestjs','--out',out,'--passport']);
const log=build.stdout+build.stderr;writeFileSync(join(reports,'wolf-complete-build.log'),log);
report.build={exit:build.status,diagnostics:log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported/i.test(x)).slice(-40)};
if(build.status!==0){
 for(const c of rows){c.status='BLOCKED_BUILD';c.reason='Full candidate did not generate; no acceptance executed';}
 save();console.log('WOLF_COMPLETE_GATE '+JSON.stringify({build:report.build,criteria:rows.length,passed:0,blocked:rows.length,fullSystem:report.fullSystem}));process.exit(0);
}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,'WolfFullIntervalAttempt');
const project='pia_wolf_full_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-wolf-full-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'wolf_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'wolf_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const envFile=join(scratch,'env');
function docker(...args){const r=exec('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:out,env:{...process.env,...env},timeout:600000});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
let started=false;
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT,auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 async function req(method,path,body){const r=await fetch(base+path,{method,headers:{authorization:auth,...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const txt=await r.text();let data;try{data=JSON.parse(txt);}catch{data=txt;}return {status:r.status,body:data};}
 const post=(p,x)=>req('POST',p,x),get=p=>req('GET',p),put=(p,x)=>req('PUT',p,x);
 const successful=r=>assert.ok(r.status>=200&&r.status<300,'expected success, got '+r.status);
 const rejected=r=>assert.ok(r.status>=400&&r.status<500,'expected business rejection, got '+r.status);
 async function list(path){const r=await get(path+'?limit=50&offset=0');successful(r);assert.ok(Array.isArray(r.body.items));return r.body.items;}
 async function snapshot(){return Object.fromEntries(await Promise.all(['schedules','courses','scheduled-courses','events'].map(async p=>[p,(await list('/api/'+p)).sort((a,b)=>a.code.localeCompare(b.code))])));}
 const schedule='/api/schedules/s1',catalog='/api/catalog/import',courses='/api/courses',scheduled='/api/scheduled-courses',events='/api/events';
 const patch=(p,x)=>req('PATCH',p,x),del=p=>req('DELETE',p);
 const course=(code,section,days='MW',start=550,end=661,name='CSC 116')=>({code,courseName:name,section,title:'Programming',credits:3,instructor:'teacher',meetingDays:days,startMinute:start,endExclusive:end});
 const select=(code,c)=>({code,scheduleCode:'s1',courseCode:c.code,courseName:c.courseName});
 const event=(code,title,start=720,end=781,days='M')=>({code,scheduleCode:'s1',title,meetingDays:days,startMinute:start,endExclusive:end,details:'study'});
 async function unchanged(fn){const before=await snapshot();rejected(await fn());assert.deepEqual(await snapshot(),before);}
 async function expect(path,fn){const r=await get(path);successful(r);fn(r.body);}
 // Test-only fixture, not a replacement for the original import requirement.
 const a=course('c1','001'),b=course('c2','002'),c=course('c3','001','M',660,690,'CSC 216'),d=course('c4','001','T',660,690,'CSC 217');
 successful(await post('/api/schedules',{code:'s1',title:'My Schedule'}));
 for(const x of [a,b,c,d])successful(await post(courses,x));
 await record('UC1.import',async()=>{const r=await post(catalog,{text:'CSC 226,Discrete Mathematics,001,3,teacher,MW,910,1000\ninvalid row\nCSC 230,C and Software Tools,001,3,teacher,A'});successful(r);assert.equal(r.body.skipped,1);assert.equal(r.body.courses.length,2);assert.ok(r.body.courses.some(x=>x.meetingDays==='A'));});
 await record('UC2.rename',async()=>{successful(await patch(schedule+'/title',{title:'Semester'}));await expect(schedule,x=>assert.equal(x.title,'Semester'));});
 await record('UC2.empty',async()=>{successful(await patch(schedule+'/title',{title:''}));await expect(schedule,x=>assert.equal(x.title,''));});
 await record('UC3.detail',async()=>{await expect(courses+'/c1',x=>assert.deepEqual(x,a));assert.ok((await list(courses)).some(x=>x.meetingDays==='A'));});
 await record('UC4.add',async()=>{successful(await post(scheduled,select('sc1',a)));await expect(scheduled+'/sc1',x=>assert.equal(x.courseCode,a.code));await unchanged(()=>post(scheduled,{...select('forged',a),courseName:'CSC 999'}));});
 await record('UC4.duplicate',()=>unchanged(()=>post(scheduled,select('sc2',b))));
 await record('UC4.conflict',async()=>{await unchanged(()=>post(scheduled,select('sc3',c)));successful(await post(scheduled,select('sc4',d)));});
 await record('UC4.arranged',async()=>{const arranged=(await list(courses)).find(x=>x.meetingDays==='A');assert.ok(arranged);successful(await post(scheduled,select('sca',arranged)));});
 await record('UC5.remove',async()=>{successful(await del(scheduled+'/sc4'));assert.ok(!(await list(scheduled)).some(x=>x.code==='sc4'));assert.ok((await list(scheduled)).some(x=>x.code==='sc1'));});
 await record('UC6.add',async()=>{const x=event('e1','Lunch');successful(await post(events,x));await expect(events+'/e1',r=>assert.deepEqual(r,x));});
 await record('UC6.duplicate',()=>unchanged(()=>post(events,event('e2','Lunch',900,901))));
 await record('UC6.conflict',async()=>{await unchanged(()=>post(events,event('e3','Course overlap',660,691)));await unchanged(()=>post(events,event('e4','Event overlap',780,801)));});
 await record('UC6.times',async()=>{for(const x of [event('bad','Bad',1440,1441),event('bad','Bad',-1,2),event('bad','Bad',960,901)])await unchanged(()=>post(events,x));successful(await post(events,event('minute','Single minute',900,901)));});
 await record('UC6.days',async()=>{for(const days of ['X','MM',''])await unchanged(()=>post(events,event('bad','Bad',950,960,days)));});
 await record('UC7.remove',async()=>{successful(await del(events+'/e1'));assert.ok(!(await list(events)).some(x=>x.code==='e1'));assert.ok((await list(events)).some(x=>x.code==='minute'));});
 await record('UC9.final',async()=>{const r=await get(schedule+'/final');successful(r);assert.equal(r.body.title,(await get(schedule)).body.title);const selected=(await list(scheduled)).map(x=>x.courseCode);const expected=(await list(courses)).filter(x=>selected.includes(x.code));assert.deepEqual(r.body.courses.map(x=>x.code).sort(),expected.map(x=>x.code).sort());assert.equal(r.body.totalCredits,expected.reduce((n,x)=>n+x.credits,0));assert.deepEqual(r.body.events.map(x=>x.code).sort(),(await list(events)).map(x=>x.code).sort());});
 // Export and desktop/file interactions require exact upstream CSV/file mapping.
 // Retain NOT_RUN rather than substitute an approximate assertion.
 await record('UC8.reset',async()=>{const before=await list(courses);successful(await post(schedule+'/reset',{}));await expect(schedule,x=>assert.equal(x.title,'My Schedule'));assert.deepEqual(await list(scheduled),[]);assert.deepEqual(await list(events),[]);assert.deepEqual(await list(courses),before);});
 report.fullSystem=rows.every(x=>x.status==='PASS')?'APPROVED':'NOT_APPROVED';
}finally{
 save();console.log('WOLF_COMPLETE_GATE '+JSON.stringify({criteria:rows.length,passed:rows.filter(x=>x.status==='PASS').length,failed:rows.filter(x=>x.status==='FAIL').length,notRun:rows.filter(x=>x.status==='NOT_RUN').length,fullSystem:report.fullSystem}));
 if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});
}
