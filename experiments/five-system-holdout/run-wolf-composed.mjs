// Replay the original Wolf API criteria on the composed candidate; keep the
// historical script and rubric unchanged. Only wire bindings are adapted.
// The additional source-derived UC10 check is not a replacement for browser
// file handling. Supplemental invariants are reported separately.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative,isAbsolute} from 'node:path';
const [reportArg,target,...extra]=process.argv.slice(2);
assert.ok(reportArg&&['nestjs','modular-spring'].includes(target)&&!extra.length,
 'Usage: node experiments/five-system-holdout/run-wolf-composed.mjs NEW_EXTERNAL_REPORT_DIRECTORY TARGET');
const root=resolve(reportArg),rel=relative(resolve('.'),root);
assert.ok(rel==='..'||rel.startsWith('../')||rel.startsWith('..\\')||isAbsolute(rel),'Use external report directory');
assert.ok(!existsSync(root),'Use a new report directory');
mkdirSync(root,{recursive:true});
const dir='experiments/five-system-holdout',candidate='examples/vnext/wolf-composed';
const sourcePath=dir+'/probe-wolf-complete.mjs',rubricPath=dir+'/wolf-acceptance.json';
const read=p=>readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const git=(...args)=>{const r=spawnSync('git',args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout.trim();};
const engine=git('rev-parse','HEAD');
assert.equal(git('status','--porcelain','--untracked-files=no'),'','Run on a clean tracked checkout');
const rubric=json(rubricPath).criteria;
assert.equal(rubric.length,28);assert.equal(rubric.filter(c=>c.channel==='api').length,18);
const original=read(sourcePath);
let harness=original;
const bind=(a,b)=>{assert.equal(harness.split(a).length,2,a);harness=harness.replace(a,()=>b);};
bind("root='examples/vnext/wolf-holdout-full-interval'","root='"+candidate+"'");
bind("'--target','nestjs'","'--target','"+target+"'");
bind(".namespace,'WolfFullIntervalAttempt'",".namespace,'WolfComposed'");
bind("courseCode:c.code,courseName:c.courseName","courseCode:c.code");
bind("headers:{authorization:auth,","headers:{connection:'close',authorization:auth,");
bind("const post=(p,x)=>req('POST',p,x),get=p=>req('GET',p),put=(p,x)=>req('PUT',p,x);",
 "const post=(p,x)=>req('POST',p,x),get=async p=>{const r=await req('GET',p);if(p.endsWith('/final')&&r.status===200){assert.ok(r.body.schedule);assert.equal(r.body.schedule.code,p.split('/').at(-2));return {...r,body:r.body.schedule};}return r;},put=(p,x)=>req('PUT',p,x);");
const start=" await record('UC1.import'",end=' report.fullSystem=rows.every';
assert.ok(original.indexOf(start)>=0&&original.indexOf(end)>original.indexOf(start));
assert.equal(harness.slice(harness.indexOf(start),harness.indexOf(end)),original.slice(original.indexOf(start),original.indexOf(end)),'Frozen business scenarios changed before extension');
const exportMarker=" // Export and desktop/file interactions require exact upstream CSV/file mapping.\n // Retain NOT_RUN rather than substitute an approximate assertion.";
bind(exportMarker,[
 " // UC10 API: source format exact bytes; arranged rows omit times, inclusive",
 " // end minutes round-trip. Browser file interactions remain NOT_RUN.",
 " await record('UC10.export',async()=>{const r=await get(schedule+'/export');successful(r);assert.equal(r.body,[",
 "  'CSC 116,001,Programming,3,teacher,MW,0910,1100',",
 "  'CSC 230,001,C and Software Tools,3,teacher,A',",
 "  'Single minute,M,1500,1500,study'",
 " ].join('\\n')+'\\n');});"
].join('\n'));
const supplemental=[
 " // Additional composition evidence, not another criterion in the rubric.",
 " const sql=q=>docker('exec','-T','db','psql','-At','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',q).trim();",
 " assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'0','Reset must remove timed occupancy as well as absent participants');",
 " const importBoundary=await post(catalog,{text:[",
 "  'CSC 310,Midnight,001,3,teacher,M,2359,2359',",
 "  'CSC 311,Missing times,001,3,teacher,M',",
 "  'CSC 312,Arranged with times,001,3,teacher,A,1200,1200',",
 "  'CSC 313,Repeated day,001,3,teacher,MM,1200,1200'",
 " ].join('\\n')});",
 " successful(importBoundary);assert.equal(importBoundary.body.skipped,3);",
 " assert.equal(importBoundary.body.courses.length,1);const lastMinute=importBoundary.body.courses[0];",
 " assert.deepEqual([lastMinute.startMinute,lastMinute.endExclusive],[1439,1440]);",
 " const absent=(await list(courses)).find(x=>x.meetingDays==='A');assert.ok(absent);",
 " successful(await post(scheduled,select('arranged-delete',absent)));",
 " assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'0');",
 " successful(await del(scheduled+'/arranged-delete'));",
 " const race=await Promise.all([post(scheduled,select('timed-race',lastMinute)),post(events,event('event-race','Late',1439,1440,'M'))]);",
 " assert.deepEqual(race.map(x=>x.status).sort((a,b)=>a-b),[201,409]);",
 " assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'1');",
 " const after=await get(schedule+'/export');successful(after);assert.match(after.body,/2359,2359/);",
 " const reader='Basic '+Buffer.from(env.PROTOCOLIA_READER_USERNAME+':'+env.PROTOCOLIA_READER_PASSWORD).toString('base64');",
 " const denied=await fetch(base+schedule+'/reset',{method:'POST',headers:{authorization:reader,connection:'close','content-type':'application/json'},body:'{}'});",
 " assert.equal(denied.status,403);await denied.text();",
 " successful(await post(schedule+'/reset',{}));assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'0');",
 " const again=await post(scheduled,select('timed-again',lastMinute));successful(again);",
 " assert.equal(sql('SELECT count(*) FROM pia_interval_occupancy'),'1');",
 " console.log('WOLF_COMPOSITION_PASS');"
].join('\n');
bind(end,supplemental+'\n'+end);
const scratch=mkdtempSync(join(tmpdir(),'pia-wolf-composed-')),app=join(scratch,'app');
try{
 const run=spawnSync(process.execPath,['--input-type=module','-',app,root],{input:harness,encoding:'utf8',timeout:600000,maxBuffer:32*1024*1024});
 const logs=(run.stdout??'')+'\n'+(run.stderr??'')+(run.error?'\n'+String(run.error):'');
 writeFileSync(join(root,'runner.log'),logs);
 process.stdout.write(logs);
 const resultPath=join(root,'wolf-complete.json');
 const report=existsSync(resultPath)?json(resultPath):null;
 const rows=report?.criteria??rubric.map(c=>({...c,status:'NOT_RUN'}));
 assert.deepEqual(rows.map(c=>c.id),rubric.map(c=>c.id));
 const apiCounts=Object.fromEntries(['PASS','FAIL','NOT_RUN','BLOCKED_BUILD'].map(status=>[status,rows.filter(c=>c.status===status).length]));
 const composition=run.status===0&&logs.split(/\r?\n/).filter(l=>l==='WOLF_COMPOSITION_PASS').length===1;
 let browser=null;
 if(existsSync(join(app,'protocolia-build.json'))){
  const browserRun=spawnSync(process.execPath,['scripts/vnext/probe-task-menu-browser.mjs',app,target],{encoding:'utf8',timeout:360000,maxBuffer:16*1024*1024});
  const browserLog=(browserRun.stdout??'')+'\n'+(browserRun.stderr??'')+(browserRun.error?'\n'+String(browserRun.error):'');
  writeFileSync(join(root,'browser.log'),browserLog);process.stdout.write(browserLog);
  const expected=rubric.filter(c=>c.channel==='browser').map(c=>c.id).sort();
  const markers=browserLog.split(/\r?\n/).filter(l=>l.startsWith('WOLF_BROWSER_CRITERION ')).map(l=>l.slice('WOLF_BROWSER_CRITERION '.length)).sort();
  const complete=browserRun.status===0&&browserLog.includes('TASK_MENU_PASS ')&&JSON.stringify(markers)===JSON.stringify(expected);
  browser={exit:browserRun.status,passed:complete,markers,scope:'ten browser groups; host missing-file/picker failures injected, valid file import and real OPFS save/download exercised; actual OS dialog interaction not exercised'};
  if(complete)for(const row of rows)if(row.channel==='browser'&&expected.includes(row.id)&&row.status==='NOT_RUN'){
   row.status='PASS';row.reason='Same generated candidate browser witness '+row.id+(['UC1.file','UC10.file'].includes(row.id)?' (controlled host error/picker boundary; real successful file I/O)':'');
  }
 }
 const counts=Object.fromEntries(['PASS','FAIL','NOT_RUN','BLOCKED_BUILD'].map(status=>[status,rows.filter(c=>c.status===status).length]));
 const ir=join(app,'protocolia-contract-ir.json');
 const result={engine,target,candidate,inputs:Object.fromEntries([sourcePath,rubricPath,candidate+'/contracts/main.tsp',candidate+'/tspconfig.yaml'].map(p=>[p,sha(p)])),irSha256:existsSync(ir)?sha(ir):null,counts,criteria:rows,build:report?.build??null,composition,browser,runnerExit:run.status,fullSystem:'REQUIRES_BOTH_TARGETS_AND_NATIVE_DIALOG_REVIEW'};
 writeFileSync(join(root,'wolf-composed.json'),JSON.stringify(result,null,2)+'\n');
 console.log('WOLF_COMPOSED '+JSON.stringify({engine,target,counts,composition,runnerExit:run.status,failures:rows.filter(c=>c.status==='FAIL').map(c=>({id:c.id,reason:c.reason}))}));
 assert.equal(run.status,0,'Harness did not complete');
 assert.deepEqual(apiCounts,{PASS:18,FAIL:0,NOT_RUN:10,BLOCKED_BUILD:0},'Original API criteria must pass');
 assert.ok(composition,'Composition witness did not complete');
 assert.ok(browser?.passed,'Composed browser witness did not complete');
 assert.deepEqual(counts,{PASS:28,FAIL:0,NOT_RUN:0,BLOCKED_BUILD:0},'All controlled browser and API criteria required');
}finally{rmSync(scratch,{recursive:true,force:true});}
