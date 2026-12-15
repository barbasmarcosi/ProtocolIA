// Bounded TPC-C 2.7 HTTP acceptance, both generated backends. Real DB only.
// Original Payment and read regression remains a separate witness.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const mixed=process.argv[4]==='--mixed';
if((process.argv.length!==4&&!(process.argv.length===5&&mixed))||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-partitioned-pending-http.mjs GENERATED_APP TARGET [--mixed]');
const root=resolve(process.argv[2]),target=process.argv[3];
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'TpccDeliveryComposed');
const project='pia_delivery_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-delivery-'));
const env={
  PROTOCOLIA_JOB_WORKER:'off',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'protocol_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'protocol_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'protocol_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  // Has the delivery command and read grants, but lacks customers.write.
  PROTOCOLIA_SCOPED_CAPABILITIES:'delivery.command,customers.read,districts.read,warehouses.read,orders.read,order-lines.read,new-orders.read,delivery-jobs.read'
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
// Only the random disposable Compose database is instrumented. Sequence
// increments deliberately survive rollback, unlike the business writes.
function witnessSql(sql){
 const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',sql),
   {cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000,maxBuffer:1024*1024});
 if(r.error||r.status!==0)throw Error('Rollback witness SQL failed: '+redact(r.stderr||r.error?.message||''));
 return r.stdout.trim();
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2000);
    try{if((await fetch(base+'/health',{signal:abort.signal})).status===200)return;}catch{}finally{clearTimeout(timer);}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw Error('Generated app not healthy');
}
const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
const cents=v=>{assert.match(v,/^-?[0-9]+\.[0-9]{2}$/);const [i,f]=v.replace('-','').split('.');return (v.startsWith('-')?-1n:1n)*(BigInt(i)*100n+BigInt(f));};
let started=false;
// TPC-C 5.11 clause 3.3.2 consistency conditions, read from the disposable
// database by an independent query (not engine metadata). Each entry counts the
// groups that break the condition. Condition 11 compares against the standard
// initial population (3000 orders, 900 new orders per district), which this
// synthetic fixture does not load, so it is not applicable here.
const CONSISTENCY=[
  ['1',"SELECT count(*) FROM public.warehouse w WHERE w.ytd<>(SELECT coalesce(sum(d.ytd),0) FROM public.district d WHERE d.warehouse=w.code)"],
  ['2',"SELECT count(*) FROM public.district d WHERE d.next_order-1<>(SELECT coalesce(max(o.order_number),0) FROM public.order_record o WHERE o.district=d.code) OR EXISTS (SELECT 1 FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code WHERE o.district=d.code) AND d.next_order-1<>(SELECT max(o.order_number) FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code WHERE o.district=d.code)"],
  ['3',"SELECT count(*) FROM (SELECT o.district FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code GROUP BY o.district HAVING max(o.order_number)-min(o.order_number)+1<>count(*)) x"],
  ['4',"SELECT count(*) FROM public.district d WHERE (SELECT coalesce(sum(o.line_count),0) FROM public.order_record o WHERE o.district=d.code)<>(SELECT count(*) FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE o.district=d.code)"],
  ['5',"SELECT count(*) FROM public.order_record o WHERE (o.carrier IS NULL)<>EXISTS (SELECT 1 FROM public.new_order n WHERE n.order_code=o.code)"],
  ['6',"SELECT count(*) FROM public.order_record o WHERE o.line_count<>(SELECT count(*) FROM public.order_line l WHERE l.order_code=o.code)"],
  ['7',"SELECT count(*) FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE (l.delivery_at IS NULL)<>(o.carrier IS NULL)"],
  ['8',"SELECT count(*) FROM public.warehouse w WHERE w.ytd<>(SELECT coalesce(sum(h.amount),0) FROM public.history h JOIN public.district d ON d.code=h.paying_district WHERE d.warehouse=w.code)"],
  ['9',"SELECT count(*) FROM public.district d WHERE d.ytd<>(SELECT coalesce(sum(h.amount),0) FROM public.history h WHERE h.paying_district=d.code)"],
  ['10',"SELECT count(*) FROM public.customer c WHERE c.balance<>(SELECT coalesce(sum(l.amount),0) FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE o.customer=c.code AND l.delivery_at IS NOT NULL)-(SELECT coalesce(sum(h.amount),0) FROM public.history h WHERE h.customer=c.code)"],
  ['12',"SELECT count(*) FROM public.customer c WHERE c.balance+c.paid<>(SELECT coalesce(sum(l.amount),0) FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE o.customer=c.code AND l.delivery_at IS NOT NULL)"]
];
const consistencyCounts=(prefix='')=>witnessSql(prefix+"SELECT "+CONSISTENCY.map(([,q])=>'('+q+')').join("||','||")+(prefix?"; ROLLBACK":"")).split('\n').filter(x=>/^[0-9]+(,[0-9]+)+$/.test(x)).map(x=>x.split(',').map(Number)).at(-1);
function consistency(stage){
  const counts=consistencyCounts();
  assert.deepEqual(Object.fromEntries(CONSISTENCY.map(([n],i)=>[n,counts[i]])),Object.fromEntries(CONSISTENCY.map(([n])=>[n,0])),'TPC-C consistency '+stage);
  console.log('TPC_C_CONSISTENCY_PASS '+target+' stage='+stage+' conditions='+CONSISTENCY.map(([n])=>n).join(',')+' not_applicable=11');
}
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  async function request(role,path,status,body,method){
    const r=await fetch(base+'/api/'+path,{method:method??(body?'POST':'GET'),
      headers:{...(role?{Authorization:basic(role)}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    assert.equal(r.status,status,path+' '+JSON.stringify(body??'')+' '+text.slice(0,300));
    return r.ok?JSON.parse(text):text;
  }
  const create=(path,data)=>request('MANAGER',path,201,data);
  const get=path=>request('MANAGER',path,200);
  const submit=(lines,status=200,role='MANAGER',extra={})=>request(role,'new-order',status,{warehouse:'W1',district:1,customer:1,lines,...extra});
  const tax=[1000,500],discount=1000,prices={I1:525,I2:1000};
  const oraclePath=fileURLToPath(new URL('../../experiments/five-system-holdout/',import.meta.url));
  function expected(stocks,lines){
    const r=spawnSync('python3',['-c','import json,sys; from tpcc_new_order_oracle import new_order_after; a=json.load(sys.stdin); print(json.dumps(new_order_after(**a)))'],{
      cwd:oraclePath,input:JSON.stringify({home:'W1',lines,stocks,prices,tax_basis_points:tax,discount_basis_points:discount}),encoding:'utf8',timeout:10000});
    assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
  }
  const item=(item,supplyingWarehouse,quantity)=>({item,supplyingWarehouse,quantity});
  await create('warehouses',{code:'W1',name:'North',tax:'0.1000',ytd:'0.00'});
  await create('warehouses',{code:'W2',name:'South',tax:'0.0500',ytd:'0.00'});
  await create('districts',{code:'D1',warehouse:'W1',districtNumber:1,nextOrder:1,ytd:'0.00',tax:'0.0500'});
  await create('districts',{code:'D2',warehouse:'W2',districtNumber:1,nextOrder:1,ytd:'0.00',tax:'0.0500'});
  for(const [code,district] of [['C1','D1'],['C2','D2']])await create('customers',{code,district,customerNumber:1,firstName:'ALICE',lastName:'SMITH',balance:'0.00',paid:'0.00',paymentCount:0,credit:'GC',data:'initial',discount:'0.1000',deliveryCount:0});
  await create('items',{code:'I1',name:'Widget',price:'5.25',data:'ORIGINAL '+ 'x'.repeat(30)});
  await create('items',{code:'I2',name:'Gear',price:'10.00',data:'generic '+ 'x'.repeat(30)});
  let state={};
  for(const [warehouse,code,quantity] of [['W1','I1',19],['W1','I2',20],['W2','I1',50],['W2','I2',30]]){
    const key=warehouse+'/'+code,stock={quantity,yearUnits:0,orderCount:0,remoteCount:0};
    state[key]=stock;
    await create('stocks',{code:warehouse+'-'+code,warehouse,item:code,...stock,data:(warehouse==='W1'?'ORIGINAL ':'generic ')+ 's'.repeat(30),...Object.fromEntries(Array.from({length:10},(_,i)=>['dist'+(i+1),(warehouse+'-'+code+'-D'+(i+1)).padEnd(24,'_')]))});
  }

  // All ten home districts are present. District 1 has two pending orders,
  // district 2 one, and the remaining eight are intentionally empty.
  for(let n=2;n<=10;n++){
    await create('districts',{code:'W1D'+n,warehouse:'W1',districtNumber:n,nextOrder:1,ytd:'0.00',tax:'0.0500'});
    if(n===2)await create('customers',{code:'C3',district:'W1D2',customerNumber:1,firstName:'BOB',lastName:'SMITH',balance:'0.00',paid:'0.00',paymentCount:0,credit:'GC',data:'initial',discount:'0.1000',deliveryCount:0});
  }
  consistency('initial');
  const linesA=Array.from({length:5},()=>item('I1','W1',1));
  const linesB=Array.from({length:5},()=>item('I2','W1',2));
  const a=await submit(linesA),b=await submit(linesB),d=await submit(linesA,200,'MANAGER',{district:2});
  const foreign=await submit(linesA.map(x=>({...x,supplyingWarehouse:'W2'})),200,'MANAGER',{warehouse:'W2'});
  const sum=r=>r.lines.reduce((n,x)=>n+cents(x.amount),0n);
  const delivery=(carrier=3,warehouse='W1',role='MANAGER',status=202,extra={})=>request(role,'delivery',status,{warehouse,carrier,...extra});
  const readJob=id=>get('delivery-jobs/'+id);
  async function pending(){
    const p=await get('new-orders?limit=50&offset=0');return p.items.map(x=>x.orderCode).sort();
  }
  async function snapshot(){
    const result={};
    for(const route of ['orders','order-lines','new-orders','customers']){
      const p=await get(route+'?limit=50&offset=0');assert.equal(p.items.length,p.total);result[route]=p.items.sort((a,b)=>a.code.localeCompare(b.code));
    }
    return result;
  }
  const initial=await snapshot();
  const firstReceipt=await delivery();assert.match(firstReceipt.job,/^[0-9a-f-]{36}$/);
  // The first receipt is obtained from the job list while the worker is off.
  const page=await get('delivery-jobs?limit=50&offset=0');assert.equal(page.total,1);
  const first=page.items[0];assert.equal(first.state,'queued');
  assert.equal(first.code,firstReceipt.job);
  await delivery(3,'W1','READER',403);
  await delivery(3,'W1','SCOPED',403);
  await delivery(0,'W1','MANAGER',400);
  await delivery(3,'W1','MANAGER',400,{state:'done'});
  await delivery(3,'UNKNOWN','MANAGER',409);
  assert.deepEqual(await snapshot(),initial);
  assert.equal((await get('delivery-jobs?limit=50&offset=0')).total,1);
  // Restart the generated app, retaining the PostgreSQL volume, and enable worker.
  env.PROTOCOLIA_JOB_WORKER='on';writeEnv();docker('up','--detach','--force-recreate','app');await ready(base);
  async function settled(id,want='done'){
    for(let n=0;n<150;n++){
      const j=await readJob(id);
      if(j.state===want)return j;
      if(j.state==='failed'&&want!=='failed')throw Error('Unexpected failed job '+JSON.stringify(j));
      await new Promise(r=>setTimeout(r,200));
    }
    throw Error('Job did not settle '+id);
  }
  const done=await settled(first.code);assert.equal(done.attempts,1);
  const outcome=JSON.parse(done.outcome);
  assert.equal(outcome.length,10);
  assert.deepEqual(outcome.filter(x=>!x.skipped).map(x=>[x.partition,x.orderKey]),[[1,a.order.code],[2,d.order.code]]);
  assert.deepEqual(await pending(),[b.order.code,foreign.order.code].sort());
  async function checkDelivered(r,carrier){
    const row=await get('orders/'+r.order.code);assert.equal(row.carrier,carrier);
    for(const line of r.lines){const l=await get('order-lines/'+line.code);assert.ok(l.deliveryAt);assert.equal(l.amount,line.amount);}
  }
  await checkDelivered(a,3);await checkDelivered(d,3);
  assert.equal(cents((await get('customers/C1')).balance),sum(a));
  assert.equal((await get('customers/C1')).deliveryCount,1);
  assert.equal(cents((await get('customers/C3')).balance),sum(d));
  assert.equal((await get('customers/C3')).deliveryCount,1);
  // Two concurrent requests, only one remaining home order. No double delivery.
  const receipts=await Promise.all([delivery(4),delivery(5)]);
  assert.notEqual(receipts[0].job,receipts[1].job);
  const jobs=await Promise.all(receipts.map(r=>settled(r.job)));
  const processed=jobs.flatMap(j=>JSON.parse(j.outcome).filter(x=>!x.skipped));
  assert.deepEqual(processed.map(x=>x.orderKey),[b.order.code]);
  const picked=jobs.find(j=>JSON.parse(j.outcome).some(x=>x.orderKey===b.order.code));
  await checkDelivered(b,picked.carrier);
  assert.equal(cents((await get('customers/C1')).balance),sum(a)+sum(b));
  assert.equal((await get('customers/C1')).deliveryCount,2);
  assert.deepEqual(await pending(),[foreign.order.code]);
  // Inject a failure on the second district after the first has been processed.
  const e=await submit(linesA),f=await submit(linesA,200,'MANAGER',{district:2});
  const before=await snapshot();
  witnessSql("CREATE FUNCTION public.pia_test_delivery_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.code='C3' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$; CREATE TRIGGER pia_test_delivery_fail BEFORE UPDATE ON public.customer FOR EACH ROW EXECUTE FUNCTION public.pia_test_delivery_fail()");
  try{
    const receipt=await delivery(6);
    const failed=await settled(receipt.job,'failed');assert.equal(failed.attempts,3);
    assert.deepEqual(await snapshot(),before);
  }finally{witnessSql("DROP TRIGGER pia_test_delivery_fail ON public.customer; DROP FUNCTION public.pia_test_delivery_fail()");}
  const recovered=await settled((await delivery(7)).job);assert.equal(recovered.attempts,1);
  await checkDelivered(e,7);await checkDelivered(f,7);
  assert.equal((await get('customers/C1')).deliveryCount,3);
  assert.equal((await get('customers/C3')).deliveryCount,2);
  assert.deepEqual(await pending(),[foreign.order.code]);
  consistency('delivery');
  // The checker is not vacuous: a one-cent warehouse drift, made and rolled back
  // inside one witness transaction, breaks conditions 1 and 8 only.
  assert.deepEqual(consistencyCounts("BEGIN; UPDATE public.warehouse SET ytd=ytd+0.01 WHERE code='W1'; "),[1,0,0,0,0,0,0,1,0,0,0]);
  assert.deepEqual(consistencyCounts(),Array(CONSISTENCY.length).fill(0));
  console.log('PARTITIONED_DELIVERY_HTTP_PASS '+target+' persisted_restart=pass concurrent_jobs=2 rollback=pass failed_attempts=3');
  // Opt-in mixed witness: preserve the original independent acceptance path.
  // No timing assumption: allow either serial order for concurrent effects.
  if(mixed){
    const selection={warehouse:'W1',district:1,customerNumber:1};
    const readStatus=()=>request('MANAGER','order-status',200,selection);
    const readLow=()=>request('MANAGER','stock-level',200,{warehouse:'W1',district:1,threshold:20});
    const pay=()=>request('MANAGER','payment',200,{payingWarehouse:'W1',payingDistrict:1,customer:selection,amount:'7.25'});
    const customerBefore=await get('customers/C1'), districtBefore=await get('districts/D1');
    const warehouseBefore=await get('warehouses/W1'), stockBefore=await get('stocks/W1-I2');
    const otherBefore=await get('stocks/W1-I1'), foreignBefore=await get('customers/C2');
    const historyBefore=(await get('history?limit=50&offset=0')).total;
    const previous=await readStatus();assert.equal(previous.order.code,e.order.code);
    assert.equal(previous.lines.length,e.lines.length);
    const expectedLowBefore=Number(stockBefore.quantity<20)+Number(otherBefore.quantity<20);
    assert.equal((await readLow()).lowStock,expectedLowBefore);
    const orderLines=Array.from({length:5},()=>item('I2','W1',1));
    // Independent arithmetic from the source stock update rule, not engine metadata.
    let nextStock=stockBefore.quantity;
    for(const line of orderLines){nextStock-=line.quantity;if(nextStock<10)nextStock+=91;}
    const expectedLowAfter=Number(nextStock<20)+Number(otherBefore.quantity<20);
    const [created,paid,receipt,observed,low]=await Promise.all([
      submit(orderLines),pay(),delivery(8),readStatus(),readLow()
    ]);
    assert.equal(created.order.orderNumber,districtBefore.nextOrder);
    assert.equal(created.lines.length,5);
    assert.equal(sum(created),5000n);
    assert.equal(paid.customer.code,'C1');
    assert.equal(cents(paid.history.amount),725n);
    assert.equal(paid.history.payingDistrict,'D1');
    assert.ok([cents(customerBefore.balance)-725n,cents(customerBefore.balance)+5000n-725n].includes(cents(paid.customer.balance)));
    assert.ok([previous.order.code,created.order.code].includes(observed.order.code));
    const observedExpected=observed.order.code===previous.order.code?previous:created;
    assert.deepEqual(observed.lines.map(l=>[l.code,l.item,l.quantity,l.amount]),observedExpected.lines.map(l=>[l.code,l.item,l.quantity,l.amount]));
    assert.equal(cents(observed.total),sum(observedExpected));
    assert.ok([expectedLowBefore,expectedLowAfter].includes(low.lowStock));
    const mixedJob=await settled(receipt.job);
    const processedMixed=JSON.parse(mixedJob.outcome).filter(x=>!x.skipped);
    assert.ok(processedMixed.length<=1);
    if(processedMixed.length){
      assert.equal(processedMixed[0].orderKey,created.order.code);
      await checkDelivered(created,8);
    }else{
      assert.deepEqual(await pending(),[created.order.code,foreign.order.code].sort());
      const drain=await settled((await delivery(9)).job);
      assert.deepEqual(JSON.parse(drain.outcome).filter(x=>!x.skipped).map(x=>x.orderKey),[created.order.code]);
      await checkDelivered(created,9);
    }
    const customerAfter=await get('customers/C1'), districtAfter=await get('districts/D1');
    const warehouseAfter=await get('warehouses/W1'), stockAfter=await get('stocks/W1-I2');
    assert.equal(cents(customerAfter.balance),cents(customerBefore.balance)+5000n-725n);
    assert.equal(cents(customerAfter.paid),cents(customerBefore.paid)+725n);
    assert.equal(customerAfter.paymentCount,customerBefore.paymentCount+1);
    assert.equal(customerAfter.deliveryCount,customerBefore.deliveryCount+1);
    assert.equal(districtAfter.nextOrder,districtBefore.nextOrder+1);
    assert.equal(cents(districtAfter.ytd),cents(districtBefore.ytd)+725n);
    assert.equal(cents(warehouseAfter.ytd),cents(warehouseBefore.ytd)+725n);
    assert.equal(stockAfter.quantity,nextStock);
    assert.equal(stockAfter.yearUnits,stockBefore.yearUnits+5);
    assert.equal(stockAfter.orderCount,stockBefore.orderCount+5);
    assert.equal(stockAfter.remoteCount,stockBefore.remoteCount);
    assert.deepEqual(await get('stocks/W1-I1'),otherBefore);
    assert.deepEqual(await get('customers/C2'),foreignBefore);
    assert.equal((await get('history?limit=50&offset=0')).total,historyBefore+1);
    assert.deepEqual(await pending(),[foreign.order.code]);
    const latest=await readStatus();assert.equal(latest.order.code,created.order.code);
    assert.equal(cents(latest.total),5000n);assert.ok(latest.lines.every(l=>l.deliveryAt));
    assert.equal((await readLow()).lowStock,expectedLowAfter);
    consistency('mixed');
    console.log('TPC_C_MIXED_HTTP_PASS '+target+' five_operations=5 concurrent=5 exact_balance=pass stock_window=pass');
    // Bounded card deck: four shuffled decks of 23 cards (10 New-Order, 10 Payment,
    // one each of Order-Status, Delivery and Stock-Level), drawn by six concurrent
    // clients with fixed seeded inputs. No keying or think time, no scale or
    // throughput claim: the oracle is the consistency conditions plus counters
    // derived from the drawn cards, not from engine metadata.
    let seed=0x5eed5;
    const rand=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n;};
    const deck=[];
    for(let k=0;k<4;k++){
      const one=[...Array(10).fill('new-order'),...Array(10).fill('payment'),'order-status','delivery','stock-level'];
      for(let i=one.length-1;i>0;i--){const j=rand(i+1);[one[i],one[j]]=[one[j],one[i]];}
      deck.push(...one);
    }
    const homes=[{district:1,code:'D1'},{district:2,code:'W1D2'}];
    const cards=deck.map(kind=>{
      const home=homes[rand(2)];
      if(kind==='new-order'){
        const count=5+rand(11);
        return {kind,home,lines:Array.from({length:count},()=>item(rand(2)?'I1':'I2',rand(10)?'W1':'W2',1+rand(10)))};
      }
      if(kind==='payment'){
        const paying=rand(100)<15?homes[1-homes.indexOf(home)]:home;
        return {kind,home,paying,amount:(100+rand(499901)).toString().padStart(3,'0').replace(/(..)$/,'.$1')};
      }
      if(kind==='delivery')return {kind,carrier:1+rand(10)};
      if(kind==='stock-level')return {kind,home,threshold:10+rand(11)};
      return {kind,home};
    });
    const counts=()=>witnessSql("SELECT (SELECT count(*) FROM public.order_record)||','||(SELECT count(*) FROM public.history)||','||(SELECT coalesce(sum(ytd),0) FROM public.district WHERE warehouse='W1')").split(',');
    const [ordersBefore,historyRowsBefore,ytdBefore]=counts();
    const jobs=[];let next=0;
    const run=async card=>{
      const selection={warehouse:'W1',district:card.home?.district,customerNumber:1};
      if(card.kind==='new-order'){const o=await submit(card.lines,200,'MANAGER',{district:card.home.district});assert.equal(o.lines.length,card.lines.length);return;}
      if(card.kind==='payment'){const p=await request('MANAGER','payment',200,{payingWarehouse:'W1',payingDistrict:card.paying.district,customer:selection,amount:card.amount});assert.equal(p.history.payingDistrict,card.paying.code);assert.equal(p.history.amount,card.amount);return;}
      if(card.kind==='delivery'){jobs.push((await delivery(card.carrier)).job);return;}
      if(card.kind==='stock-level'){const l=await request('MANAGER','stock-level',200,{warehouse:'W1',district:card.home.district,threshold:card.threshold});assert.ok(Number.isInteger(l.lowStock)&&l.lowStock>=0&&l.lowStock<=2);return;}
      const status=await request('MANAGER','order-status',200,selection);assert.ok(status.order&&status.lines.length>=5);
    };
    // A 409 is the generated app's refusal after its own three serialization
    // attempts ("Transaction contention"; Spring's default error body hides the
    // reason). Every drawn input is valid, so the client resubmits the same card,
    // at most twenty times with a growing pause, and the oracle counts each card once: a refused attempt
    // must leave no trace.
    let contention=0;
    const resubmit=async card=>{
      for(let n=0;;n++){
        try{return await run(card);}
        catch(e){if(n<19&&e?.actual===409){contention++;await new Promise(r=>setTimeout(r,(20+rand(80))*Math.min(n+1,10)));continue;}throw e;}
      }
    };
    await Promise.all(Array.from({length:6},async()=>{while(next<cards.length)await resubmit(cards[next++]);}));
    for(const job of jobs)await settled(job);
    const [ordersAfter,historyRowsAfter,ytdAfter]=counts();
    const drawn=k=>cards.filter(c=>c.kind===k);
    assert.equal(Number(ordersAfter)-Number(ordersBefore),drawn('new-order').length);
    assert.equal(Number(historyRowsAfter)-Number(historyRowsBefore),drawn('payment').length);
    assert.equal(cents(ytdAfter)-cents(ytdBefore),drawn('payment').reduce((n,c)=>n+cents(c.amount),0n));
    consistency('deck');
    console.log('TPC_C_DECK_HTTP_PASS '+target+' cards='+cards.length+' clients=6 contention_retries='+contention+' new_order='+drawn('new-order').length+' payment='+drawn('payment').length+' order_status='+drawn('order-status').length+' delivery='+drawn('delivery').length+' stock_level='+drawn('stock-level').length);
  }

}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
