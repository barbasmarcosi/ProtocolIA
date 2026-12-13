// S22 acceptance probe: snapshot-consistent single-row selection (selectOne),
// alone and composed with the S21 protected ordered collection. Runs only
// against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { selectedReadPlans } from '../../packages/adapters/selected-read.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-selected-read-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]);
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={SelectedCustomerOrders:'customers',SelectedMachineWork:'machines'}[ir.namespace];
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_select_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-select-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'select_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'select_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'select_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:domain==='customers'?'orders.read':'work.read'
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
  const q=o=>new URLSearchParams(o).toString();
  // Independent oracle (same rule as experiments/five-system-holdout/tpcc_oracle.py):
  // sort by (first, code) in code point order, pick index (n-1)//2.
  const byCodePoint=(a,b)=>a<b?-1:a>b?1:0;
  const lowerMedian=rows=>{const s=[...rows].sort((a,b)=>byCodePoint(a.first,b.first)||byCodePoint(a.code,b.code));return s.length?s[Math.floor((s.length-1)/2)].code:null;};
  if(domain==='customers'){
    for(const code of ['D1','D2'])await create('districts',{code,name:'District '+code});
    const customers=[
      ['c1','D1','SMITH','ann'],['c3','D1','SMITH','bob'],['c2','D1','SMITH','bob'],['c4','D1','SMITH','carl'],
      ['c5','D2','SMITH','zoe'],['c6','D1','JONES','Zed'],['c7','D1','JONES','alice'],['c8','D1','JONES','Bea'],['c9','D1','SOLO','x']];
    for(const [code,districtCode,last,first] of customers)await create('customers',{code,districtCode,last,first});
    const rows=customers.map(([code,districtCode,last,first])=>({code,districtCode,last,first}));
    const select=(d,l,role='READER',status=200)=>request(role,'customer-selection?'+q({districtCode:d,last:l}),status);
    for(const [d,l] of [['D1','SMITH'],['D2','SMITH'],['D1','JONES'],['D1','SOLO']]){
      const expected=lowerMedian(rows.filter(r=>r.districtCode===d&&r.last===l));
      const got=await select(d,l);
      const row=rows.find(r=>r.code===expected);
      assert.deepEqual(got,{customer:{code:row.code,first:row.first,last:row.last}},d+' '+l);
    }
    // Even count with a duplicate first name: the identity breaks the tie (c2 before c3).
    assert.equal((await select('D1','SMITH')).customer.code,'c2');
    // Byte order: 'Bea' < 'Zed' < 'alice'; three rows -> middle is 'Zed'.
    assert.equal((await select('D1','JONES')).customer.code,'c6');
    await select('D1','NOBODY','READER',404);
    await select('D3','SMITH','READER',404);
    // S22b: the same choice from the JSON body of a read-only POST.
    const lookup=(body,status=200)=>request('READER','customer-lookup',status,body);
    assert.deepEqual(await lookup({districtCode:'D1',last:'SMITH'}),await select('D1','SMITH'));
    assert.deepEqual(await lookup({districtCode:'D1',last:'JONES'}),await select('D1','JONES'));
    await lookup({districtCode:'D1',last:'NOBODY'},404);
    await lookup({districtCode:'D1'},400);
    await lookup({districtCode:'D1',last:'SMITH',extra:'x'},400);
    await lookup({districtCode:'D1',last:7},400);
    await request('READER','customer-lookup?districtCode=D1',400,{districtCode:'D1',last:'SMITH'});
    await request(null,'customer-lookup',401,{districtCode:'D1',last:'SMITH'});
    // A criterion through the district reference (its name), same choice.
    assert.deepEqual(await request('READER','customer-by-district-name',200,{districtName:'District D1',last:'SMITH'}),await select('D1','SMITH'));
    await request('READER','customer-by-district-name',404,{districtName:'District D9',last:'SMITH'});
    // Exactly one, otherwise 409 without data.
    assert.deepEqual(await request('READER','customer-by-name?'+q({districtCode:'D1',last:'SMITH',first:'ann'}),200),{customer:{code:'c1',first:'ann',last:'SMITH'}});
    const ambiguous=await request('READER','customer-by-name?'+q({districtCode:'D1',last:'SMITH',first:'bob'}),409);
    assert.doesNotMatch(ambiguous,/c2|c3/);
    await request('READER','customer-by-name?'+q({districtCode:'D1',last:'SMITH',first:'nobody'}),404);
    // Input validation and authority.
    await request('READER','customer-selection?'+q({districtCode:'D1'}),400);
    await request('READER','customer-selection?'+q({districtCode:'D1',last:'SMITH',extra:'1'}),400);
    await request('READER','customer-selection?districtCode=D1&last=SMITH&last=JONES',400);
    await request('READER','customer-selection?'+q({districtCode:'D1',last:'X'.repeat(17)}),400);
    await request('READER','customer-selection?'+q({districtCode:'D1',last:''}),400);
    await request(null,'customer-selection?'+q({districtCode:'D1',last:'SMITH'}),401);
    await request('SCOPED','customer-selection?'+q({districtCode:'D1',last:'SMITH'}),403);
    // Latest order per customer, composed with its ordered lines.
    for(const [code,customerCode,number] of [['o3','c1',3],['o10','c1',10],['o7','c1',7],['o99','c4',99],['o1','c3',1]])await create('orders',{code,customerCode,number});
    for(const [code,orderCode,lineNumber,item] of [['l2','o10',2,'B'],['l1','o10',1,'A'],['l3','o10',3,'C'],['lx','o99',1,'X'],['ly','o7',1,'Y']])
      await create('lines',{code,orderCode,lineNumber,item});
    const latest=(c,role='READER',status=200)=>request(role,'latest-order?'+q({customerCode:c}),status);
    assert.deepEqual(await latest('c1'),{order:{code:'o10',number:10,lines:[{code:'l1',lineNumber:1,item:'A'},{code:'l2',lineNumber:2,item:'B'},{code:'l3',lineNumber:3,item:'C'}]}});
    assert.deepEqual(await latest('c3'),{order:{code:'o1',number:1,lines:[]}});
    await latest('c2','READER',404);
    await latest('c1',null,401);
    await latest('c1','SCOPED',403); // orders.read without lines.read
    // S22b order status: lower-median customer, its latest order and lines.
    for(const [code,customerCode,number] of [['o41','c2',41],['o42','c2',42]])await create('orders',{code,customerCode,number});
    for(const [code,lineNumber,item] of [['q2',2,'Q'],['q1',1,'P']])await create('lines',{code,orderCode:'o42',lineNumber,item});
    const status=(body,role='READER',code=200)=>request(role,'order-status',code,body);
    assert.deepEqual(await status({districtCode:'D1',last:'SMITH'}),{customer:{code:'c2',first:'bob',last:'SMITH',
      order:{code:'o42',number:42,lines:[{lineNumber:1,item:'P'},{lineNumber:2,item:'Q'}],lineCount:2}}});
    assert.deepEqual(await status({districtCode:'D1',last:'JONES'}),{customer:{code:'c6',first:'Zed',last:'JONES',order:null}});
    await status({districtCode:'D1',last:'NOBODY'},'READER',404);
    await status({districtCode:'D1',last:'SMITH'},'SCOPED',403);   // needs customers, orders and lines grants
    // Snapshot: a writer makes o3 the latest and replaces its only line in the
    // same transaction, then reverts; o3 must never appear with the old line.
    await create('lines',{code:'l3old',orderCode:'o3',lineNumber:1,item:'old'});
    const flip="DO $$ BEGIN FOR i IN 1..301 LOOP UPDATE order_record SET number=CASE WHEN number=3 THEN 11 ELSE 3 END WHERE code='o3'; "+
      "UPDATE order_line SET item=CASE WHEN item='old' THEN 'new' ELSE 'old' END WHERE code='l3old'; COMMIT; PERFORM pg_sleep(0.003); END LOOP; END $$;";
    const writer=spawn('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',flip),{cwd:root,env:{...process.env,...env},stdio:'ignore'});
    const done=new Promise((ok,ko)=>{writer.on('error',ko);writer.on('exit',c=>c===0?ok():ko(Error('writer exit '+c)));});
    let running=true;done.finally(()=>{running=false;}).catch(()=>{});
    const seen={o3:0,o10:0};let reads=0;
    while(running){
      for(const r of await Promise.all(Array.from({length:8},()=>latest('c1')))){
        reads++;seen[r.order.code]++;
        if(r.order.code==='o3')assert.deepEqual(r.order,{code:'o3',number:11,lines:[{code:'l3old',lineNumber:1,item:'new'}]});
        else assert.equal(r.order.code,'o10');
      }
    }
    await done;
    assert.ok(seen.o3>0&&seen.o10>0,'concurrency not exercised '+JSON.stringify(seen));
    console.log('SELECTED_READ_RACE',reads,JSON.stringify(seen));
    assert.equal((await latest('c1')).order.code,'o3'); // 301 flips: o3 ends as latest
  }else{
    for(const [serial,site] of [['M1','North'],['M2','South'],['M3','East']])await create('machines',{serial,site});
    const t=m=>'2026-12-0'+m+'T10:00:00Z';
    for(const [ref,machineSerial,openedAt,summary] of [['W-a','M1',t(3),'tie a'],['W-b','M1',t(3),'tie b'],['W-old','M1',t(1),'old'],['W-2','M2',t(2),'only']])
      await create('work-orders',{ref,machineSerial,openedAt,summary});
    for(const [code,workOrderRef,seq,action] of [['s2','W-b',2,'test'],['s1','W-b',1,'open'],['s9','W-a',1,'other']])
      await create('steps',{code,workOrderRef,seq,action});
    const latest=(m,role='READER',status=200)=>request(role,'latest-work?'+q({machineSerial:m}),status);
    // Equal opening times: the identity breaks the tie, and "last" takes the highest.
    assert.deepEqual(await latest('M1'),{work:{ref:'W-b',summary:'tie b',steps:[{seq:1,action:'open'},{seq:2,action:'test'}]}});
    assert.deepEqual(await latest('M2'),{work:{ref:'W-2',summary:'only',steps:[]}});
    await latest('M3','READER',404);
    await latest('M1',null,401);
    await latest('M1','SCOPED',403); // work.read without steps.read
    await request('READER','latest-work',400);
    await request('READER','latest-work?'+q({machineSerial:'M1',limit:'1'}),400);
    // A later opening time changes the selection.
    await create('work-orders',{ref:'W-new',machineSerial:'M1',openedAt:t(4),summary:'new'});
    assert.equal((await latest('M1')).work.ref,'W-new');
  }
  // Plan check, not an oracle: with sequential scans disabled the generated
  // selection must be able to use its index (same collations as the query).
  for(const [name,plan] of [...selectedReadPlans(ir)].flatMap(([name,p])=>p.alternatives.map((a,i)=>[name+'#'+i,a]))){
    const literal=plan.parameters.map(p=>p.type==='int32'?'1':"'x'");
    const statement=plan.nest.replace(/\$([0-9]+)/g,(_,n)=>literal[Number(n)-1]);
    const r=spawnSync('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c','SET enable_seqscan=off; EXPLAIN '+statement),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000});
    assert.equal(r.status,0,'EXPLAIN failed '+name);
    assert.match(r.stdout,/pia_selection_[0-9]+/,name+' cannot use its selection index\n'+r.stdout);
  }
  // Restart the application only; selections read the same persisted state.
  docker('up','--detach','--force-recreate','app');await ready(base);
  if(domain==='customers'){
    assert.equal((await request('READER','customer-selection?'+q({districtCode:'D1',last:'SMITH'}),200)).customer.code,'c2');
    assert.equal((await request('READER','latest-order?'+q({customerCode:'c1'}),200)).order.code,'o3');
  }else assert.equal((await request('READER','latest-work?'+q({machineSerial:'M1'}),200)).work.ref,'W-new');
  console.log('SELECTED_READ_PASS',metadata.target,domain);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
