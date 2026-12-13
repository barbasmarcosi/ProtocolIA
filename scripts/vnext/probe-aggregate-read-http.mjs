// S23 acceptance probe: nested paths through references and bounded child
// aggregates in one snapshot. Runs only against a generated app in a random
// disposable Compose project. Expectations are computed here, not generated.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-aggregate-read-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]);
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={AggregateCoursePlan:'plans',AggregateInvoices:'invoices'}[ir.namespace];
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_aggregate_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-aggregate-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'aggregate_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'aggregate_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'aggregate_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:domain==='plans'?'plans.read,enrollments.read,courses.read':'invoices.read,lines.read'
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
  if(domain==='plans'){
    const courses=[['C1','Algebra',4,'Ana','R1'],['C2','Biology',3,'Ana',null],['C3','Chemistry',5,'Bo','R9']];
    for(const [code,title,credits,instructor,room] of courses)await create('courses',{code,title,credits,instructor,...(room?{room}:{})});
    for(const [code,title] of [['P1','Fall'],['P2',''],['P3','Spring']])await create('plans',{code,title});
    const enrollments=[['e1','P1','C2',2],['e2','P1','C1',1],['e3','P3','C3',1],['e4','P3','C1',2]];
    for(const [code,planCode,courseCode,slot] of enrollments)await create('enrollments',{code,planCode,courseCode,slot});
    await request('MANAGER','enrollments',409,{code:'dup',planCode:'P1',courseCode:'C1',slot:3});
    // Many events must not multiply the credits.
    for(let i=0;i<5;i++)await create('events',{code:'ev'+i,planCode:'P1',title:'Event '+i,startMinute:60*i});
    await create('events',{code:'ev9',planCode:'P3',title:'Lab',startMinute:600});
    const events={P1:5,P2:0,P3:1};
    const expected=plan=>{
      const rows=enrollments.filter(e=>e[1]===plan).sort((a,b)=>a[3]-b[3]).map(e=>courses.find(c=>c[0]===e[2]));
      return {plan:{code:plan,title:{P1:'Fall',P2:'',P3:'Spring'}[plan],courses:rows.map(c=>({title:c[1],credits:c[2],room:c[4]})),
        totalCredits:rows.reduce((s,c)=>s+c[2],0),eventCount:events[plan],instructors:new Set(rows.map(c=>c[3])).size}};
    };
    for(const p of ['P1','P2','P3'])assert.deepEqual(await request('READER','plans/'+p,200),expected(p),p);
    assert.equal((await request('READER','plans/P1',200)).plan.totalCredits,7);
    await request('READER','plans/absent',404);
    await request(null,'plans/P1',401);
    await request('SCOPED','plans/P1',403);   // no events.read for eventCount
    await request('SCOPED','plans/absent',403);
    await request('READER','plans/P1?x=1',400);
    // Collection and aggregates come from one snapshot: the item credits always add up.
    await race(()=>request('READER','plans/P1',200),
      "UPDATE course SET credits=CASE WHEN credits=4 THEN 1 ELSE 4 END,title=CASE WHEN title='Algebra' THEN 'Algebra II' ELSE 'Algebra' END WHERE code='C1';",
      r=>{assert.equal(r.plan.courses.reduce((s,c)=>s+c.credits,0),r.plan.totalCredits);assert.ok(r.plan.courses.some(c=>c.title==='Algebra'&&c.credits===4||c.title==='Algebra II'&&c.credits===1));},
      r=>r.plan.totalCredits);
  }else{
    for(const [code,name] of [['K1','Kim'],['K2','Lee']])await create('customers',{code,name});
    for(const [sku,label] of [['A','Apples'],['B','Bread']])await create('products',{sku,label});
    for(const [code,customerCode,number] of [['I1','K1',5],['I2','K1',9],['I3','K2',1]])await create('invoices',{code,customerCode,number});
    const lines=[['l1','I1','A',2,3],['l2','I1','B',1,2],['l3','I1','A',3,1]];
    for(const [code,invoiceCode,productSku,position,units] of lines)await create('lines',{code,invoiceCode,productSku,position,units});
    const label={A:'Apples',B:'Bread'};
    const summary=inv=>{const rows=lines.filter(l=>l[1]===inv).sort((a,b)=>a[3]-b[3]);
      return {lines:rows.map(l=>({position:l[3],label:label[l[2]],units:l[4]})),lineCount:rows.length,totalUnits:rows.reduce((s,l)=>s+l[4],0),distinctProducts:new Set(rows.map(l=>l[2])).size};};
    assert.deepEqual(await request('READER','invoices/I1',200),{invoice:{code:'I1',number:5,...summary('I1')}});
    assert.deepEqual(await request('READER','invoices/I2',200),{invoice:{code:'I2',number:9,...summary('I2')}});
    // Selection (S22) composed with aggregates: the latest invoice may be empty.
    const {lines:_,lineCount:__,...latest}=summary('I2');
    assert.deepEqual(await request('READER','latest-invoice?customerCode=K1',200),{invoice:{code:'I2',number:9,...latest}});
    await request('READER','latest-invoice?customerCode=K9',404);
    await request('SCOPED','invoices/I1',403);   // product labels need products.read
    assert.equal((await request('SCOPED','latest-invoice?customerCode=K2',200)).invoice.code,'I3'); // only lines.read needed
    await request(null,'latest-invoice?customerCode=K1',401);
    await race(()=>request('READER','invoices/I1',200),
      "UPDATE invoice_line SET units=CASE WHEN units=3 THEN 7 ELSE 3 END WHERE code='l1';",
      r=>assert.equal(r.invoice.lines.reduce((s,l)=>s+l.units,0),r.invoice.totalUnits),
      r=>r.invoice.totalUnits);
  }
  docker('up','--detach','--force-recreate','app');await ready(base);
  if(domain==='plans')assert.equal((await request('READER','plans/P2',200)).plan.totalCredits,0);
  else assert.equal((await request('READER','invoices/I1',200)).invoice.distinctProducts,2);
  console.log('AGGREGATE_READ_PASS',metadata.target,domain);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
