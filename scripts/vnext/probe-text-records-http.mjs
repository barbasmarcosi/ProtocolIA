// S27 acceptance probe: WolfScheduler UC1 catalog import and UC10 schedule
// export as delimited text, with the exact source formats.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-text-records-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'WolfFiles');
const project='pia_text_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-text-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'text_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'text_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
    return {text,type:r.headers.get('content-type')??'',json:()=>JSON.parse(text)};
  }
  // UC1: the source's example catalog plus one invalid line of each kind.
  const valid=['CSC 116,Intro to Programming - Java,001,3,jdyoung2,MW,0910,1100','CSC 116,Intro to Programming - Java,002,3,spbalik,MW,1120,1310',
    'CSC 116,Intro to Programming - Java,003,3,tbdimitr,TH,1120,1310','CSC 216,Programming Concepts - Java,001,4,sesmith5,TH,1330,1445',
    'CSC 216,Programming Concepts - Java,002,4,jtking,MW,1330,1445','CSC 216,Programming Concepts - Java,601,4,jep,A'];
  const invalid=['CSC 2166,Bad name,001,3,x,MW,0910,1000','CSC116,No space,001,3,x,MW,0910,1000','CSC 116,Duplicate section,001,3,x,MW,0910,1000',
    'CSC 230,Arranged with times,001,3,x,A,0910,1000','CSC 316,Missing times,001,3,x,MW','CSC 316,Too many credits,001,6,x,MW,0910,1000',
    'CSC 316,End before start,001,3,x,MW,1000,0910','CSC 316,Short section,01,3,x,MW,0910,1000','CSC 316,Repeated day,001,3,x,MMW,0910,1000',
    'CSC 316,Empty instructor,001,3,,MW,0910,1000','CSC 316,Bad time,001,3,x,MW,2400,2500','CSC 316,Missing field,001,3,x','not a course'];
  const imported=(await call('POST','/api/catalog/import',200,{text:[valid[0],...invalid,...valid.slice(1)].join('\n')+'\n\n'})).json();
  assert.deepEqual(Object.keys(imported).sort(),['courses','skipped']);
  assert.equal(imported.skipped,invalid.length);
  assert.deepEqual(imported.courses.map(c=>c.code),['CSC 116-001','CSC 116-002','CSC 116-003','CSC 216-001','CSC 216-002','CSC 216-601']);
  const arranged=imported.courses.at(-1);
  assert.deepEqual([arranged.meetingDays,arranged.startMinute??null,arranged.endExclusive??null],['A',null,null]);
  assert.deepEqual([imported.courses[0].startMinute,imported.courses[0].endExclusive],[550,660]);
  // Loading again keeps what exists and skips the duplicates.
  assert.equal((await call('POST','/api/catalog/import',200,{text:valid.join('\r\n')})).json().skipped,6);
  await call('POST','/api/catalog/import',400,{text:42});
  await call('POST','/api/catalog/import',400,{lines:valid.join('\n')});
  await call('POST','/api/catalog/import',403,{text:valid[0]},'READER');
  await call('POST','/api/catalog/import',401,{text:valid[0]},null);
  // UC10: courses then events, exact source fields; absent trailing values left out.
  await call('POST','/api/schedules',201,{code:'s1',title:'Fall'});
  await call('POST','/api/scheduled-courses',201,{code:'sc1',scheduleCode:'s1',courseCode:'CSC 116-001',courseName:'CSC 116'});
  await call('POST','/api/scheduled-courses',201,{code:'sc2',scheduleCode:'s1',courseCode:'CSC 216-601',courseName:'CSC 216'});
  await call('POST','/api/events',201,{code:'e1',scheduleCode:'s1',title:'Lunch',meetingDays:'MWF',startMinute:720,endExclusive:780,details:'with friends'});
  await call('POST','/api/events',201,{code:'e2',scheduleCode:'s1',title:'Gym',meetingDays:'TH',startMinute:420,endExclusive:480});
  const exported=await call('GET','/api/schedules/s1/export',200,undefined,'READER');
  assert.match(exported.type,/^text\/plain/);
  assert.equal(exported.text,['CSC 116,001,Intro to Programming - Java,3,jdyoung2,MW,0910,1100','CSC 216,601,Programming Concepts - Java,4,jep,A',
    'Lunch,MWF,1200,1300,with friends','Gym,TH,0700,0800'].join('\n')+'\n');
  await call('GET','/api/schedules/nope/export',404);
  await call('GET','/api/schedules/s1/export',401,undefined,null);
  console.log('TEXT_RECORDS_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
