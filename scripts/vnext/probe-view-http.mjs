// S23b acceptance probe: keyed protected views with several (explicitly
// unbounded) collections and distinct-target sums in one snapshot. Runs only against a generated app in a random
// disposable Compose project. Expectations are computed here, not generated.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-view-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]);
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={WolfFinalView:'wolf',ViewPlaylist:'playlist',ViewExpenseReport:'expenses'}[ir.namespace];
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_view_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-view-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'aggregate_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'aggregate_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'aggregate_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:domain==='wolf'?'schedules.read':domain==='expenses'?'reports.read,expenses.read':'playlists.read,entries.read,tracks.read'
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
function sql(statement){
  const r=spawnSync('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',statement),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,'disposable SQL failed '+redact(r.stderr??''));
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200)return;}catch{}await new Promise(r=>setTimeout(r,1000));}
  throw Error('Generated app not healthy');
}
const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  async function request(role,path,status,body){
    const r=await fetch(base+'/api/'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(10000),
      headers:{...(role?{Authorization:basic(role)}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    assert.equal(r.status,status,path+' '+text.slice(0,300));
    return r.ok?JSON.parse(text):text;
  }
  const create=(path,data)=>request('MANAGER',path,201,data);
  // Runs a writer flipping state in 301 transactions while readers sample;
  // check(r) must hold for every response, and seen(r) must take both values.
  async function race(read,flip,check,seen){
    const writer=spawn('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',
      'DO $$ BEGIN FOR i IN 1..301 LOOP '+flip+' COMMIT; PERFORM pg_sleep(0.003); END LOOP; END $$;'),{cwd:root,env:{...process.env,...env},stdio:'ignore'});
    const done=new Promise((ok,ko)=>{writer.on('error',ko);writer.on('exit',c=>c===0?ok():ko(Error('writer exit '+c)));});
    let running=true;done.finally(()=>{running=false;}).catch(()=>{});
    const values=new Map();let reads=0;
    while(running)for(const r of await Promise.all(Array.from({length:8},read))){reads++;check(r);const v=seen(r);values.set(v,(values.get(v)??0)+1);}
    await done;
    assert.ok(values.size>=2,'concurrency not exercised '+JSON.stringify([...values]));
    console.log('AGGREGATE_READ_RACE',reads,JSON.stringify([...values]));
  }
  if(domain==='wolf'){
    const course=(code,courseName,section,credits)=>({code,courseName,section,title:courseName+' '+section,credits,instructor:'inst'+code,meetingDays:'MW',startMinute:600,endExclusive:675});
    const courses=[course('C1','CSC216','001',4),course('C2','CSC226','001',3),course('C3','CSC216','002',4)];
    for(const c of courses)await create('courses',c);
    for(const [code,title] of [['S1','My Schedule'],['S2','']])await create('schedules',{code,title});
    await create('scheduled-courses',{code:'k1',scheduleCode:'S1',courseCode:'C1',courseName:'CSC216'});
    await create('scheduled-courses',{code:'k2',scheduleCode:'S1',courseCode:'C2',courseName:'CSC226'});
    // Wolf: no second section of a course already in the schedule.
    await request('MANAGER','scheduled-courses',409,{code:'k3',scheduleCode:'S1',courseCode:'C3',courseName:'CSC216'});
    const events=[['E1','Lunch','MWF',720,780,undefined],['E2','Gym','TH',1020,1080,'leg day']];
    for(const [code,title,meetingDays,startMinute,endExclusive,details] of events)
      await create('events',{code,scheduleCode:'S1',title,meetingDays,startMinute,endExclusive,...(details?{details}:{})});
    const view=s=>request('READER','schedules/'+s+'/final',200);
    const expectCourse=c=>({courseCode:c.code,courseName:c.courseName,section:c.section,title:c.title,credits:c.credits,instructor:c.instructor,meetingDays:c.meetingDays,startMinute:c.startMinute,endExclusive:c.endExclusive});
    assert.deepEqual(await view('S1'),{schedule:{code:'S1',title:'My Schedule',courses:[expectCourse(courses[0]),expectCourse(courses[1])],
      events:[{title:'Gym',meetingDays:'TH',startMinute:1020,endExclusive:1080,details:'leg day'},{title:'Lunch',meetingDays:'MWF',startMinute:720,endExclusive:780,details:null}],totalCredits:7}});
    assert.deepEqual(await view('S2'),{schedule:{code:'S2',title:'',courses:[],events:[],totalCredits:0}});
    // No maximum: every row is published, never truncated.
    for(let i=0;i<60;i++)await create('events',{code:'X'+i,scheduleCode:'S2',title:'Event '+String(i).padStart(2,'0'),meetingDays:'F',startMinute:i,endExclusive:i+1});
    const many=await view('S2');assert.equal(many.schedule.events.length,60);assert.equal(many.schedule.events[59].title,'Event 59');
    await request('READER','schedules/absent/final',404);
    await request(null,'schedules/S1/final',401);
    await request('SCOPED','schedules/S1/final',403);           // needs course, scheduled-course and event grants
    assert.equal((await request('SCOPED','schedules/S1',200)).code,'S1'); // the plain GET keeps its own grant
    await race(()=>view('S1'),
      "UPDATE course SET credits=CASE WHEN credits=3 THEN 5 ELSE 3 END,title=CASE WHEN title='CSC226 001' THEN 'CSC226 001 (moved)' ELSE 'CSC226 001' END WHERE code='C2';",
      r=>{assert.equal(r.schedule.courses.reduce((s,c)=>s+c.credits,0),r.schedule.totalCredits);},
      r=>r.schedule.totalCredits);
  }else if(domain==='expenses'){
    // Independent oracle in integer cents: no floating point anywhere.
    const cents=v=>{const [i,f='']=v.split('.');return BigInt(i)*100n+BigInt((f+'00').slice(0,2));};
    const money=c=>(c/100n).toString()+'.'+String(c%100n).padStart(2,'0');
    for(const [code,label,budget] of [['MEALS','Meals','250.50'],['TRAVEL','Travel','1000.00']])await create('categories',{code,label,budget});
    const filed={R1:'2026-12-01T09:30:00.000Z',R2:'2026-12-02T18:00:00.000Z'},allowance={R1:'500.00',R2:'0.00'};
    for(const [code,owner] of [['R1','Ana'],['R2','Bo']])await create('reports',{code,owner,filedAt:filed[code],allowance:allowance[code]});
    const lines=[['x1','MEALS',1,'12.50'],['x2','TRAVEL',2,'7.25'],['x3','MEALS',3,'0.10'],['x4','MEALS',4,'0.20']];
    const spent=p=>'2026-11-'+String(10+p).padStart(2,'0')+'T12:00:00.000Z';
    for(const [code,categoryCode,position,amount] of lines)await create('expenses',{code,reportCode:'R1',categoryCode,position,amount,spentAt:spent(position)});
    const view=r=>request('READER','reports/'+r+'/view',200);
    const labels={MEALS:'Meals',TRAVEL:'Travel'};
    const total=money(lines.reduce((s,l)=>s+cents(l[3]),0n));
    assert.equal(total,'20.05');
    const largest=[...lines].sort((a,b)=>Number(cents(b[3])-cents(a[3]))||(a[0]<b[0]?-1:1))[0];
    assert.deepEqual(await view('R1'),{report:{code:'R1',owner:'Ana',filedAt:filed.R1,allowance:'500.00',largest:{position:largest[2],amount:largest[3],label:labels[largest[1]]},expenses:lines.map(([,c,position,amount])=>({position,label:labels[c],amount,spentAt:spent(position)})),
      total,budgets:money(cents('250.50')+cents('1000.00')),categories:2}});
    assert.deepEqual(await view('R2'),{report:{code:'R2',owner:'Bo',filedAt:filed.R2,allowance:'0.00',largest:null,expenses:[],total:'0.00',budgets:'0.00',categories:0}});
    await request('SCOPED','reports/R1/view',403);              // categories.read missing
    await race(()=>view('R1'),
      "UPDATE expense SET amount=CASE WHEN amount=12.50 THEN 99.99 ELSE 12.50 END WHERE code='x1';",
      r=>{assert.equal(money(r.report.expenses.reduce((s,e)=>s+cents(e.amount),0n)),r.report.total);const top=r.report.expenses.reduce((m,e)=>cents(e.amount)>cents(m.amount)?e:m);assert.equal(r.report.largest.amount,top.amount);},
      r=>r.report.total);
  }else{
    for(const [code,title,seconds] of [['T1','Intro',100],['T2','Theme',200],['T3','Outro',50]])await create('tracks',{code,title,seconds});
    for(const [code,title] of [['P1','Mix'],['P2','Empty']])await create('playlists',{code,title});
    const entries=[['e1','P1','T1',1],['e2','P1','T2',2],['e3','P1','T1',3]];
    for(const [code,playlistCode,trackCode,position] of entries)await create('entries',{code,playlistCode,trackCode,position});
    for(const [code,body,posted,mood] of [['n1','first',10,'calm'],['n2','second',20,undefined]])await create('notes',{code,playlistCode:'P1',body,posted,...(mood?{mood}:{})});
    const seconds={T1:100,T2:200,T3:50},titles={T1:'Intro',T2:'Theme',T3:'Outro'};
    const view=p=>request('READER','playlists/'+p+'/view',200);
    assert.deepEqual(await view('P1'),{playlist:{code:'P1',title:'Mix',
      entries:entries.map(([,,t,position])=>({position,trackCode:t,title:titles[t],seconds:seconds[t]})),
      notes:[{body:'second',mood:null},{body:'first',mood:'calm'}],entryCount:3,distinctTracks:2,uniqueSeconds:300}});
    assert.deepEqual(await view('P2'),{playlist:{code:'P2',title:'Empty',entries:[],notes:[],entryCount:0,distinctTracks:0,uniqueSeconds:0}});
    await request('SCOPED','playlists/P1/view',403);              // notes.read missing
    await request('READER','playlists/P1/view?x=1',400);
    await race(()=>view('P1'),
      "UPDATE track SET seconds=CASE WHEN seconds=100 THEN 400 ELSE 100 END WHERE code='T1';",
      r=>{const distinct=new Map(r.playlist.entries.map(e=>[e.trackCode,e.seconds]));assert.equal([...distinct.values()].reduce((s,v)=>s+v,0),r.playlist.uniqueSeconds);},
      r=>r.playlist.uniqueSeconds);
  }
  if(domain==='wolf'){
    // UC8 reset needs the schedule write grant and every child delete grant.
    env.PROTOCOLIA_SCOPED_CAPABILITIES='schedules.read,schedules.write,scheduled-courses.write,scheduled-courses.read,courses.read,events.read';
    writeEnv();
  }
  docker('up','--detach','--force-recreate','app');await ready(base);
  if(domain==='wolf'){
    assert.equal((await request('READER','schedules/S2/final',200)).schedule.events.length,60);
    await request('SCOPED','schedules/S1/reset',403,{});               // no events.write
    await request('READER','schedules/S1/reset',403,{});
    await request(null,'schedules/S1/reset',401,{});
    assert.equal((await request('READER','schedules/S1/final',200)).schedule.courses.length,2);
    await request('MANAGER','schedules/absent/reset',404,{});
    const renamed=await fetch(base+'/api/schedules/S1/title',{method:'PATCH',headers:{Authorization:basic('MANAGER'),'Content-Type':'application/json'},body:JSON.stringify({title:'Renamed'})});
    assert.equal(renamed.status,200,await renamed.text());
    assert.equal((await request('READER','schedules/S1',200)).title,'Renamed');
    assert.deepEqual(await request('MANAGER','schedules/S1/reset',200,{}),{code:'S1',title:'My Schedule'});
    assert.deepEqual(await request('READER','schedules/S1/final',200),{schedule:{code:'S1',title:'My Schedule',courses:[],events:[],totalCredits:0}});
    for(const c of ['C1','C2','C3'])await request('READER','courses/'+c,200);  // catalog preserved
    assert.equal((await request('READER','schedules/S2/final',200)).schedule.events.length,60); // other schedules untouched
    await create('scheduled-courses',{code:'k9',scheduleCode:'S1',courseCode:'C3',courseName:'CSC216'}); // the name is free again
  }
  else if(domain==='expenses')assert.equal((await request('READER','reports/R2/view',200)).report.total,'0.00');
  else assert.equal((await request('READER','playlists/P1/view',200)).playlist.entryCount,3);
  console.log('VIEW_READ_PASS',metadata.target,domain);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
