// Disposable generated-app HTTP acceptance. Never targets an existing database.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';

assert.ok(process.argv[2],'Usage: node scripts/vnext/probe-packscheduler.mjs GENERATED_DIRECTORY');
const root=resolve(process.argv[2]),scratch=mkdtempSync(join(tmpdir(),'pia-admission-'));
const project='pia_admission_'+randomBytes(5).toString('hex');
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'registrar',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'student_a',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:'enrollment.self'};
let started=false,base;
function docker(...args){
  const r=spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),...args],
    {cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+': '+(r.stderr??r.error?.message??'').slice(-6000));
  return r.stdout.trim();
}
const sql=statement=>docker('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-Atc',statement);
const credentials=role=>role==='student'?['student_a',env.PROTOCOLIA_SCOPED_PASSWORD]:role==='reader'?['reader',env.PROTOCOLIA_READER_PASSWORD]:['registrar',env.PROTOCOLIA_MANAGER_PASSWORD];
async function request(path,method='POST',body,role='student',extra={}){
  const headers={...extra,...(role==='anonymous'?{}:{Authorization:'Basic '+Buffer.from(credentials(role).join(':')).toString('base64')}),...(body===undefined?{}:{'Content-Type':'application/json'})};
  const r=await fetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
  const text=await r.text();let data;try{data=JSON.parse(text)}catch{data=text}
  return {status:r.status,data};
}
async function expect(path,code,method='POST',body,role='student',extra={}){
  const r=await request(path,method,body,role,extra);assert.equal(r.status,code,JSON.stringify(r));return r.data;
}
const selector={name:'CSC101',section:'001'},route='/api/me/enrollments';
try{
  env.PROTOCOLIA_HOST_PORT=String(await new Promise((yes,no)=>{const server=createServer();server.once('error',no);server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(e=>e?no(e):yes(port));});}));
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  let healthy=false;for(let i=0;i<120;i++){
    try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200){healthy=true;break;}}catch{}
    await new Promise(r=>setTimeout(r,1000));
  }assert.ok(healthy,'Generated app did not become healthy');
  for(const id of ['registrar','student_a'])await expect('/api/students',201,'POST',{id,maxCredits:3},'manager');
  for(const [code,name,days] of [['c1','CSC101',1],['c2','CSC102',2],['c3','CSC103',4]])
    await expect('/api/courses',201,'POST',{code,name,section:'001',capacity:10,credits:3,days,startMinute:600,endMinute:660},'manager');
  await expect(route,401,'POST',selector,'anonymous');
  await expect(route,403,'POST',selector,'reader');
  await expect(route,400,'POST',{...selector,actor:'registrar'});
  await expect(route+'?actor=registrar',400,'POST',selector);
  assert.equal(sql('SELECT count(*) FROM pia_course_admission'),'0');
  sql("INSERT INTO student(id,max_credits) SELECT 'f'||n,18 FROM generate_series(1,9) n; SELECT pia_course_admission_admit('f'||n,'CSC101','001') FROM generate_series(1,9) n;");
  const raced=await Promise.all(['manager','student'].map(role=>request(route,'POST',selector,role,{'X-User':'forged'})));
  assert.deepEqual(raced.map(r=>r.status),[201,201]);
  assert.deepEqual(raced.map(r=>r.data.state).sort(),['enrolled','waitlisted']);
  for(const result of raced)assert.deepEqual(result.data.course,selector);
  assert.equal(sql("SELECT count(*) FROM pia_course_admission WHERE actor='forged'"),'0');
  assert.equal(sql("SELECT count(*) FROM pia_course_admission WHERE state='enrolled'"),'10');
  assert.equal(sql("SELECT count(*) FROM pia_course_admission WHERE state='waitlisted'"),'1');
  await expect(route,409,'POST',selector);
  const winner=raced[0].data.state==='enrolled'?'manager':'student',waiting=winner==='manager'?'student':'manager';
  const winnerId=credentials(winner)[0],waitingId=credentials(waiting)[0];
  await expect(route+'/CSC101/001',400,'DELETE',{actor:waitingId},winner);
  await expect(route+'/CSC101/001',403,'DELETE',undefined,'reader');
  assert.equal(await expect(route+'/CSC101/001',204,'DELETE',undefined,winner),'');
  assert.equal(sql("SELECT state FROM pia_course_admission WHERE actor='"+waitingId+"'"),'enrolled');
  assert.equal(sql("SELECT count(*) FROM pia_course_admission WHERE actor='"+winnerId+"'"),'0');
  await expect(route+'/CSC101/001',404,'DELETE',undefined,winner);
  await expect(route+'/CSC101/001',204,'DELETE',undefined,waiting);
  const creditRace=await Promise.all(['CSC102','CSC103'].map(name=>request(route,'POST',{name,section:'001'})));
  assert.deepEqual(creditRace.map(r=>r.status).sort(),[201,409]);
  assert.equal(sql("SELECT count(*) FROM pia_course_admission WHERE actor='student_a'"),'1');
  assert.equal(sql("SELECT count(*) FROM pia_course_admission_events WHERE action='promoted'"),'1');
  console.log('PACKSCHEDULER_HTTP_POSTGRES_PASS '+JSON.stringify({authorization:true,actorBinding:true,lastSeatRace:true,creditRace:true,fifoPromotion:true,withdrawal:true}));
}finally{
  if(started)try{docker('down','--volumes','--remove-orphans');}catch(e){process.exitCode=1;console.error(e.message);}
  rmSync(scratch,{recursive:true,force:true});
}
