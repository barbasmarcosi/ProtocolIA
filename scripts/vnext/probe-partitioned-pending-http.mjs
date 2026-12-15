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

const mixed=process.argv[4]==='--mixed',audit=mixed&&process.argv[5]==='--audit';
if((process.argv.length!==4&&!(process.argv.length===5&&mixed)&&!(process.argv.length===6&&audit))||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-partitioned-pending-http.mjs GENERATED_APP TARGET [--mixed [--audit]]');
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
function witnessSql(sql,timeout=30000){
 const r=spawnSync('docker',compose('exec','-T','db','psql','-X','-A','-t','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',sql),
   {cwd:root,env:{...process.env,...env},encoding:'utf8',timeout,maxBuffer:1024*1024});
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
  ['1',"WITH s AS (SELECT warehouse,sum(ytd) s FROM public.district GROUP BY warehouse) SELECT count(*) FROM public.warehouse w LEFT JOIN s ON s.warehouse=w.code WHERE w.ytd<>coalesce(s.s,0)"],
  ['2',"WITH om AS (SELECT district,max(order_number) m FROM public.order_record GROUP BY district), nm AS (SELECT o.district,max(o.order_number) m FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code GROUP BY o.district) SELECT count(*) FROM public.district d LEFT JOIN om ON om.district=d.code LEFT JOIN nm ON nm.district=d.code WHERE d.next_order-1<>coalesce(om.m,0) OR (nm.m IS NOT NULL AND d.next_order-1<>nm.m)"],
  ['3',"SELECT count(*) FROM (SELECT o.district FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code GROUP BY o.district HAVING max(o.order_number)-min(o.order_number)+1<>count(*)) x"],
  ['4',"WITH s AS (SELECT district,sum(line_count) s FROM public.order_record GROUP BY district), l AS (SELECT o.district,count(*) c FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code GROUP BY o.district) SELECT count(*) FROM public.district d LEFT JOIN s ON s.district=d.code LEFT JOIN l ON l.district=d.code WHERE coalesce(s.s,0)<>coalesce(l.c,0)"],
  ['5',"SELECT count(*) FROM public.order_record o LEFT JOIN public.new_order n ON n.order_code=o.code WHERE (o.carrier IS NULL)<>(n.code IS NOT NULL)"],
  ['6',"WITH l AS (SELECT order_code,count(*) c FROM public.order_line GROUP BY order_code) SELECT count(*) FROM public.order_record o LEFT JOIN l ON l.order_code=o.code WHERE o.line_count<>coalesce(l.c,0)"],
  ['7',"SELECT count(*) FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE (l.delivery_at IS NULL)<>(o.carrier IS NULL)"],
  ['8',"WITH h AS (SELECT d.warehouse,sum(h.amount) s FROM public.history h JOIN public.district d ON d.code=h.paying_district GROUP BY d.warehouse) SELECT count(*) FROM public.warehouse w LEFT JOIN h ON h.warehouse=w.code WHERE w.ytd<>coalesce(h.s,0)"],
  ['9',"WITH h AS (SELECT paying_district,sum(amount) s FROM public.history GROUP BY paying_district) SELECT count(*) FROM public.district d LEFT JOIN h ON h.paying_district=d.code WHERE d.ytd<>coalesce(h.s,0)"],
  ['10',"WITH dl AS (SELECT o.customer,sum(l.amount) s FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE l.delivery_at IS NOT NULL GROUP BY o.customer), hs AS (SELECT customer,sum(amount) s FROM public.history GROUP BY customer) SELECT count(*) FROM public.customer c LEFT JOIN dl ON dl.customer=c.code LEFT JOIN hs ON hs.customer=c.code WHERE c.balance<>coalesce(dl.s,0)-coalesce(hs.s,0)"],
  ['12',"WITH dl AS (SELECT o.customer,sum(l.amount) s FROM public.order_line l JOIN public.order_record o ON o.code=l.order_code WHERE l.delivery_at IS NOT NULL GROUP BY o.customer) SELECT count(*) FROM public.customer c LEFT JOIN dl ON dl.customer=c.code WHERE c.balance+c.paid<>coalesce(dl.s,0)"]
];
// Clause 4.3.3 population for warehouse W3, deterministic (setseed). Last names
// use the clause 4.3.2.3 syllables; customers above 1000 take NURand(255,0,999)
// with C=157. Orders take a random customer permutation per district.
const POPULATION=`SELECT setseed(0.3141);
INSERT INTO public.warehouse(code,name,tax,ytd) VALUES ('W3','Third',round((random()*0.2)::numeric,4),300000.00);
INSERT INTO public.item(code,name,price,data) SELECT 'P'||i,substr(md5('n'||i),1,14+(i%11)),round((1+random()*99)::numeric,2),
  CASE WHEN i%10=0 THEN 'ORIGINAL '||substr(md5('d'||i)||md5('e'||i),1,17+(i%25)) ELSE substr(md5('d'||i)||md5('e'||i),1,26+(i%25)) END FROM generate_series(1,100000) i;
INSERT INTO public.stock(code,warehouse,item,quantity,year_units,order_count,remote_count,data,dist1,dist2,dist3,dist4,dist5,dist6,dist7,dist8,dist9,dist10)
  SELECT 'W3-P'||i,'W3','P'||i,10+floor(random()*91)::int,0,0,0,
  CASE WHEN i%10=3 THEN 'ORIGINAL '||substr(md5('s'||i)||md5('t'||i),1,17+(i%25)) ELSE substr(md5('s'||i)||md5('t'||i),1,26+(i%25)) END,
  substr(md5('1'||i),1,24),substr(md5('2'||i),1,24),substr(md5('3'||i),1,24),substr(md5('4'||i),1,24),substr(md5('5'||i),1,24),
  substr(md5('6'||i),1,24),substr(md5('7'||i),1,24),substr(md5('8'||i),1,24),substr(md5('9'||i),1,24),substr(md5('0'||i),1,24) FROM generate_series(1,100000) i;
INSERT INTO public.district(code,warehouse,district_number,next_order,ytd,tax) SELECT 'W3D'||d,'W3',d,3001,30000.00,round((random()*0.2)::numeric,4) FROM generate_series(1,10) d;
CREATE TEMP TABLE pia_syllable(n int,s text);
INSERT INTO pia_syllable VALUES (0,'BAR'),(1,'OUGHT'),(2,'ABLE'),(3,'PRI'),(4,'PRES'),(5,'ESE'),(6,'ANTI'),(7,'CALLY'),(8,'ATION'),(9,'EING');
INSERT INTO public.customer(code,district,customer_number,first_name,last_name,balance,paid,payment_count,credit,data,discount,delivery_count)
  SELECT 'W3D'||d||'C'||c,'W3D'||d,c,substr(md5('f'||d||'-'||c),1,8+(c%9)),
  (SELECT string_agg(s,'' ORDER BY k) FROM (SELECT k,(SELECT s FROM pia_syllable WHERE n=(v/(10^(2-k))::int)%10) s FROM generate_series(0,2) k) z),
  -10.00,10.00,1,CASE WHEN random()<0.1 THEN 'BC' ELSE 'GC' END,substr(repeat(md5('c'||d||'-'||c),16),1,300+(c%201)),round((random()*0.5)::numeric,4),0
  FROM (SELECT d,c,CASE WHEN c<=1000 THEN c-1 ELSE ((floor(random()*256)::int|floor(random()*1000)::int)+157)%1000 END v FROM generate_series(1,10) d,generate_series(1,3000) c) x;
INSERT INTO public.history(code,customer,paying_district,at,amount) SELECT 'W3H'||d||'-'||c,'W3D'||d||'C'||c,'W3D'||d,now(),10.00 FROM generate_series(1,10) d,generate_series(1,3000) c;
INSERT INTO public.order_record(code,district,customer,order_number,entry_at,carrier,line_count,all_local,customer_last_name,customer_credit,customer_discount,warehouse_tax,district_tax)
  SELECT 'W3D'||p.d||'O'||p.o,'W3D'||p.d,cu.code,p.o,now(),CASE WHEN p.o<2101 THEN 1+floor(random()*10)::int END,5+floor(random()*11)::int,1,cu.last_name,cu.credit,cu.discount,w.tax,di.tax
  FROM (SELECT d,o,row_number() OVER (PARTITION BY d ORDER BY random()) c FROM generate_series(1,10) d,generate_series(1,3000) o) p
  JOIN public.customer cu ON cu.code='W3D'||p.d||'C'||p.c JOIN public.district di ON di.code='W3D'||p.d JOIN public.warehouse w ON w.code='W3';
INSERT INTO public.order_line(code,order_code,item,supplying_warehouse,line_number,quantity,amount,delivery_at,distribution,brand,item_name,item_price,remaining_stock)
  SELECT o.code||'L'||g.n,o.code,it.code,'W3',g.n,5,CASE WHEN o.order_number<2101 THEN 0.00 ELSE round((0.01+random()*999.99)::numeric,2) END,
  CASE WHEN o.order_number<2101 THEN o.entry_at END,substr(md5('l'||o.code||g.n),1,24),'G',it.name,it.price,50
  FROM public.order_record o JOIN public.district di ON di.code=o.district AND di.warehouse='W3',
  LATERAL (SELECT n,1+floor(random()*100000)::int pick FROM generate_series(1,o.line_count) n) g
  JOIN public.item it ON it.code='P'||g.pick;
INSERT INTO public.new_order(code,order_code) SELECT 'NO'||o.code,o.code FROM public.order_record o JOIN public.district di ON di.code=o.district AND di.warehouse='W3' WHERE o.order_number>=2101;
SELECT 1`;
const consistencyCounts=(prefix='')=>witnessSql(prefix+"SELECT "+CONSISTENCY.map(([,q])=>'('+q+')').join("||','||")+(prefix?"; ROLLBACK":""),120000).split('\n').filter(x=>/^[0-9]+(,[0-9]+)+$/.test(x)).map(x=>x.split(',').map(Number)).at(-1);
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
    let r;
    try{
      r=await fetch(base+'/api/'+path,{method:method??(body?'POST':'GET'),
        headers:{...(role?{Authorization:basic(role)}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    }catch(error){throw Error('Request '+path+' failed: '+String(error?.cause?.code??error?.message),{cause:error});}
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
    async function runDeck({warehouse,homes,customers,lineItem,lowMax,stage}){
      const deck=[];
      for(let k=0;k<4;k++){
        const one=[...Array(10).fill('new-order'),...Array(10).fill('payment'),'order-status','delivery','stock-level'];
        for(let i=one.length-1;i>0;i--){const j=rand(i+1);[one[i],one[j]]=[one[j],one[i]];}
        deck.push(...one);
      }
      const cards=deck.map(kind=>{
        const home=homes[rand(homes.length)],customerNumber=1+rand(customers);
        if(kind==='new-order'){
          const count=5+rand(11);
          return {kind,home,customerNumber,lines:Array.from({length:count},()=>lineItem(1+rand(10)))};
        }
        if(kind==='payment'){
          const paying=rand(100)<15?homes[(homes.indexOf(home)+1+rand(homes.length-1))%homes.length]:home;
          return {kind,home,customerNumber,paying,amount:(100+rand(499901)).toString().padStart(3,'0').replace(/(..)$/,'.$1')};
        }
        if(kind==='delivery')return {kind,carrier:1+rand(10)};
        if(kind==='stock-level')return {kind,home,threshold:10+rand(11)};
        return {kind,home,customerNumber};
      });
      const counts=()=>witnessSql("SELECT (SELECT count(*) FROM public.order_record o JOIN public.district d ON d.code=o.district WHERE d.warehouse='"+warehouse+"')||','||(SELECT count(*) FROM public.history h JOIN public.district d ON d.code=h.paying_district WHERE d.warehouse='"+warehouse+"')||','||(SELECT coalesce(sum(ytd),0) FROM public.district WHERE warehouse='"+warehouse+"')").split(',');
      const [ordersBefore,historyRowsBefore,ytdBefore]=counts();
      const jobs=[];let next=0;
      const run=async card=>{
        const selection={warehouse,district:card.home?.district,customerNumber:card.customerNumber};
        if(card.kind==='new-order'){const o=await request('MANAGER','new-order',200,{warehouse,district:card.home.district,customer:card.customerNumber,lines:card.lines});assert.equal(o.lines.length,card.lines.length);return;}
        if(card.kind==='payment'){const p=await request('MANAGER','payment',200,{payingWarehouse:warehouse,payingDistrict:card.paying.district,customer:selection,amount:card.amount});assert.equal(p.history.payingDistrict,card.paying.code);assert.equal(p.history.amount,card.amount);return;}
        if(card.kind==='delivery'){jobs.push((await delivery(card.carrier,warehouse)).job);return;}
        if(card.kind==='stock-level'){const l=await request('MANAGER','stock-level',200,{warehouse,district:card.home.district,threshold:card.threshold});assert.ok(Number.isInteger(l.lowStock)&&l.lowStock>=0&&l.lowStock<=lowMax);return;}
        const status=await request('MANAGER','order-status',200,selection);assert.ok(status.order&&status.lines.length>=5);
      };
      // A 409 is the generated app's refusal after its own three serialization
      // attempts ("Transaction contention"; Spring's default error body hides the
      // reason). Every drawn input is valid, so the client resubmits the same card,
      // at most twenty times with a growing pause, and the oracle counts each card
      // once: a refused attempt must leave no trace.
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
      consistency(stage);
      console.log('TPC_C_DECK_HTTP_PASS '+target+' stage='+stage+' warehouse='+warehouse+' cards='+cards.length+' clients=6 contention_retries='+contention+' new_order='+drawn('new-order').length+' payment='+drawn('payment').length+' order_status='+drawn('order-status').length+' delivery='+drawn('delivery').length+' stock_level='+drawn('stock-level').length);
    }
    await runDeck({warehouse:'W1',homes:[{district:1,code:'D1'},{district:2,code:'W1D2'}],customers:1,
      lineItem:quantity=>item(rand(2)?'I1':'I2',rand(10)?'W1':'W2',quantity),lowMax:2,stage:'deck'});
    // Clause 4.3.3 initial population for one more warehouse (W3), loaded by SQL
    // into the disposable database: 100000 items and stock rows, 10 districts,
    // 3000 customers, history rows and orders per district, the last 900 orders
    // pending. Recorded deviation: undelivered order-line amounts stay within the
    // contract's 1000.00 bound instead of the population's 9999.99.
    const t0=Date.now();
    witnessSql(POPULATION,600000);
    const loaded=witnessSql("SELECT (SELECT count(*) FROM public.item WHERE code LIKE 'P%')||','||(SELECT count(*) FROM public.stock WHERE warehouse='W3')||','||(SELECT count(*) FROM public.customer c JOIN public.district d ON d.code=c.district WHERE d.warehouse='W3')||','||(SELECT count(*) FROM public.order_record o JOIN public.district d ON d.code=o.district WHERE d.warehouse='W3')||','||(SELECT count(*) FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code JOIN public.district d ON d.code=o.district WHERE d.warehouse='W3')");
    assert.equal(loaded,'100000,100000,30000,30000,9000');
    // Condition 11 applies to the untouched initial population only.
    assert.equal(witnessSql("SELECT count(*) FROM public.district d WHERE d.warehouse='W3' AND (SELECT count(*) FROM public.order_record o WHERE o.district=d.code)-(SELECT count(*) FROM public.new_order n JOIN public.order_record o ON o.code=n.order_code WHERE o.district=d.code)<>2100"),'0');
    consistency('population');
    // The load blocks this process's event loop for tens of seconds while the app
    // closes idle keep-alive sockets; let the client see those closes before reuse.
    await new Promise(r=>setTimeout(r,500));
    console.log('TPC_C_POPULATION_PASS '+target+' warehouse=W3 items=100000 stock=100000 customers=30000 orders=30000 new_orders=9000 condition_11=pass load_ms='+(Date.now()-t0));
    await runDeck({warehouse:'W3',homes:Array.from({length:10},(_,i)=>({district:i+1,code:'W3D'+(i+1)})),customers:3000,
      lineItem:quantity=>item('P'+(1+rand(100000)),'W3',quantity),lowMax:300,stage:'population-deck'});
    // Opt-in audit over the populated warehouse W3: emulated terminals with keying
    // and think times (stage terminals), then a durability run that kills the
    // database and later the app process mid-load (stage durability). Times are
    // the clause 5.2.5 means scaled by COMPRESSION, so the offered load is far
    // above a conforming run; no throughput, scale or tpmC claim follows.
    if(audit){
      const COMPRESSION=0.01;
      const KEYING={'new-order':18,payment:3,'order-status':2,delivery:2,'stock-level':2};
      const THINK={'new-order':12,payment:12,'order-status':10,delivery:5,'stock-level':5};
      const LIMIT={'new-order':5000,payment:5000,'order-status':5000,delivery:5000,'stock-level':20000};
      const SYLLABLES=['BAR','OUGHT','ABLE','PRI','PRES','ESE','ANTI','CALLY','ATION','EING'];
      const lastNameOf=v=>SYLLABLES[Math.floor(v/100)]+SYLLABLES[Math.floor(v/10)%10]+SYLLABLES[v%10];
      // Run-time NURand constants. C_LAST differs from the load's 157 by 66
      // (clause 2.1.6.1 range 65..119, excluding 96 and 112).
      const C_LAST=223,C_ID=259,C_ITEM=7911;
      const sleep=ms=>new Promise(r=>setTimeout(r,ms));
      const mulberry=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
      async function post(path,body){
        const r=await fetch(base+'/api/'+path,{method:'POST',headers:{Authorization:basic('MANAGER'),'Content-Type':'application/json'},body:JSON.stringify(body)});
        const text=await r.text();return {status:r.status,text};
      }
      async function healthy(limitMs=180000){
        const until=Date.now()+limitMs;
        while(Date.now()<until){
          const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2000);
          try{if((await fetch(base+'/health',{signal:abort.signal})).status===200)return;}catch{}finally{clearTimeout(timer);}
          await sleep(250);
        }
        throw Error('App did not become healthy again');
      }
      const percentile=(xs,p)=>{if(!xs.length)return 0;const s=[...xs].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.ceil(p*s.length)-1)];};
      const warehouseCounts=()=>witnessSql("SELECT (SELECT count(*) FROM public.order_record o JOIN public.district d ON d.code=o.district WHERE d.warehouse='W3')||','||(SELECT count(*) FROM public.history h JOIN public.district d ON d.code=h.paying_district WHERE d.warehouse='W3')||','||(SELECT coalesce(sum(ytd),0) FROM public.district WHERE warehouse='W3')||','||(SELECT coalesce(sum(next_order),0) FROM public.district WHERE warehouse='W3')").split(',');
      // Ten terminals, one per W3 district, each with its own shuffled decks.
      // failures: [{after:cards issued in total, name, act}] fire once, in order.
      async function terminals({stage,decks,seed,failures=[]}){
        const tolerant=failures.length>0;
        const stats={rt:Object.fromEntries(Object.keys(KEYING).map(k=>[k,[]])),contention:0,rollbacks:0,byName:0,unacknowledged:0};
        const ack={newOrder:[],payment:[],delivery:[],amount:0n};
        const watchers=[],completion=[];let issued=0,failing=Promise.resolve();
        const events=failures.map(f=>({...f,fired:false,restoredAt:0,firstAck:0}));
        const acknowledged=()=>{const now=Date.now();for(const e of events)if(e.restoredAt&&!e.firstAck&&now>=e.restoredAt)e.firstAck=now;};
        async function issue(path,body,rollback){
          for(let n=0;;n++){
            let r;
            try{r=await post(path,body);}catch(error){if(tolerant)return {ok:false};throw error;}
            if(r.status===200||r.status===202)return {ok:true,json:JSON.parse(r.text)};
            if(r.status===409&&rollback)return {ok:false,rollback:true};
            if(r.status===409&&n<19){stats.contention++;await sleep(20*Math.min(n+1,10));continue;}
            if(tolerant)return {ok:false};
            throw Error(path+' '+r.status+' '+r.text.slice(0,300));
          }
        }
        async function terminal(t){
          const r=mulberry(seed*31+t),ri=(lo,hi)=>lo+Math.floor(r()*(hi-lo+1));
          const nurand=(A,x,y,C)=>(((ri(0,A)|ri(x,y))+C)%(y-x+1))+x;
          const district=t+1;
          const select=(home=ri(1,10))=>{const d=home;if(ri(1,100)<=60){stats.byName++;return {warehouse:'W3',district:d,lastName:lastNameOf(nurand(255,0,999,C_LAST))};}return {warehouse:'W3',district:d,customerNumber:nurand(1023,1,3000,C_ID)};};
          for(let k=0;k<decks;k++){
            const deck=[...Array(10).fill('new-order'),...Array(10).fill('payment'),'order-status','delivery','stock-level'];
            for(let i=deck.length-1;i>0;i--){const j=ri(0,i);[deck[i],deck[j]]=[deck[j],deck[i]];}
            for(const kind of deck){
              const count=++issued;
              for(const e of events)if(!e.fired&&count>=e.after){e.fired=true;failing=failing.then(async()=>{await e.act();e.restoredAt=Date.now();});}
              await sleep(KEYING[kind]*1000*COMPRESSION);
              const started=Date.now();let outcome;
              if(kind==='new-order'){
                const lines=Array.from({length:ri(5,15)},()=>item('P'+nurand(8191,1,100000,C_ITEM),'W3',ri(1,10)));
                const rollback=ri(1,100)===1;
                // An unused item code, which must roll the whole order back (clause 2.4.1.4).
                if(rollback){lines[lines.length-1]=item('P0','W3',1);stats.rollbacks++;}
                outcome=await issue('new-order',{warehouse:'W3',district,customer:nurand(1023,1,3000,C_ID),lines},rollback);
                if(rollback)assert.ok(!outcome.ok,'unused item accepted');
                if(outcome.ok){assert.equal(outcome.json.lines.length,lines.length);ack.newOrder.push(outcome.json.order.code);}
                else if(!outcome.rollback)stats.unacknowledged++;
              }else if(kind==='payment'){
                const paying=ri(1,10),customer=select(ri(1,100)<=85?paying:ri(1,10)),amount=(100+ri(0,499900)).toString().replace(/(..)$/,'.$1');
                outcome=await issue('payment',{payingWarehouse:'W3',payingDistrict:paying,customer,amount});
                if(outcome.ok){assert.equal(outcome.json.history.amount,amount);ack.payment.push(outcome.json.history.code);ack.amount+=cents(amount);}
                else stats.unacknowledged++;
              }else if(kind==='order-status'){
                outcome=await issue('order-status',select());
                if(outcome.ok)assert.ok(outcome.json.order&&outcome.json.lines.length>=5);else stats.unacknowledged++;
              }else if(kind==='delivery'){
                outcome=await issue('delivery',{warehouse:'W3',carrier:ri(1,10)});
                if(outcome.ok){
                  const job=outcome.json.job,queuedAt=Date.now();ack.delivery.push(job);
                  watchers.push((async()=>{for(;;){
                    let j;try{j=await get('delivery-jobs/'+job);}catch(error){if(!tolerant)throw error;await sleep(250);continue;}
                    if(j.state==='done'){completion.push(Date.now()-queuedAt);return;}
                    if(j.state==='failed'){if(!tolerant)throw Error('Delivery job failed '+job);return;}
                    if(Date.now()-queuedAt>300000)throw Error('Delivery job did not settle '+job);
                    await sleep(250);
                  }})());
                }else stats.unacknowledged++;
              }else{
                outcome=await issue('stock-level',{warehouse:'W3',district,threshold:ri(10,20)});
                if(outcome.ok)assert.ok(Number.isInteger(outcome.json.lowStock)&&outcome.json.lowStock>=0&&outcome.json.lowStock<=300);else stats.unacknowledged++;
              }
              if(outcome.ok){stats.rt[kind].push(Date.now()-started);acknowledged();}
              else if(tolerant&&!outcome.rollback){await failing;await healthy();}
              await sleep(Math.min(-Math.log(1-r())*THINK[kind],10*THINK[kind])*1000*COMPRESSION);
            }
          }
        }
        const [ordersBefore,historyBefore,ytdBefore,nextBefore]=warehouseCounts();
        await Promise.all(Array.from({length:10},(_,t)=>terminal(t)));
        await failing;await healthy();
        await Promise.all(watchers);
        const [ordersAfter,historyAfter,ytdAfter,nextAfter]=warehouseCounts();
        return {stats,ack,completion,events,delta:{orders:Number(ordersAfter)-Number(ordersBefore),history:Number(historyAfter)-Number(historyBefore),ytd:cents(ytdAfter)-cents(ytdBefore),next:Number(nextAfter)-Number(nextBefore)}};
      }
      const run=await terminals({stage:'terminals',decks:2,seed:7});
      // Every acknowledged card is counted once; rollback cards leave no trace,
      // not even a consumed order number.
      assert.equal(run.delta.orders,run.ack.newOrder.length);
      assert.equal(run.delta.next,run.ack.newOrder.length);
      assert.equal(run.delta.history,run.ack.payment.length);
      assert.equal(run.delta.ytd,run.ack.amount);
      assert.equal(run.stats.unacknowledged,0);
      consistency('terminals');
      const p90=Object.fromEntries(Object.entries(run.stats.rt).map(([k,v])=>[k,percentile(v,0.9)]));
      for(const [k,v] of Object.entries(p90)){assert.ok(run.stats.rt[k].length>0,k);assert.ok(v<=LIMIT[k],k+' p90 '+v+' ms');}
      // Deferred Delivery: clause 2.7.2.2 bounds completion at 80 seconds.
      assert.ok(percentile(run.completion,0.9)<=80000);
      const total=Object.values(run.stats.rt).reduce((n,v)=>n+v.length,0)+run.stats.rollbacks;
      assert.equal(total,10*2*23);
      console.log('TPC_C_TERMINALS_PASS '+target+' warehouse=W3 terminals=10 cards='+total+' compression='+COMPRESSION+' contention_retries='+run.stats.contention+' rollbacks='+run.stats.rollbacks+' by_last_name='+run.stats.byName+' '+Object.entries(p90).map(([k,v])=>'p90_'+k.replace('-','_')+'_ms='+v).join(' ')+' p90_delivery_completion_ms='+percentile(run.completion,0.9));
      // Durability: kill -9 the database after 60 cards and the app after 150,
      // restart each, and require every acknowledged transaction to be present.
      // Unacknowledged attempts may or may not have committed; the order count
      // must lie between the acknowledged and the attempted New-Orders.
      const failures=[
        {after:60,name:'database_kill',act:async()=>{
          docker('kill','-s','SIGKILL','db');await sleep(1000);docker('start','db');
          for(let n=0;;n++){try{witnessSql('SELECT 1');break;}catch(error){if(n>120)throw error;await sleep(500);}}
        }},
        {after:150,name:'app_kill',act:async()=>{docker('kill','-s','SIGKILL','app');await sleep(1000);docker('start','app');await healthy();}}
      ];
      const durable=await terminals({stage:'durability',decks:1,seed:11,failures});
      for(const e of durable.events){assert.ok(e.fired&&e.restoredAt,e.name);assert.ok(e.firstAck,e.name+' had no acknowledged card after recovery');}
      const present=(table,codes)=>codes.length?Number(witnessSql('SELECT count(*) FROM public.'+table+' WHERE code IN ('+codes.map(c=>{assert.match(c,/^[0-9a-f-]{36}$/);return "'"+c+"'";}).join(',')+')')):0;
      assert.equal(present('order_record',durable.ack.newOrder),durable.ack.newOrder.length);
      assert.equal(present('history',durable.ack.payment),durable.ack.payment.length);
      for(const job of durable.ack.delivery)assert.ok(['done','failed'].includes((await get('delivery-jobs/'+job)).state));
      assert.ok(durable.delta.orders>=durable.ack.newOrder.length&&durable.delta.orders<=durable.ack.newOrder.length+durable.stats.unacknowledged);
      assert.ok(durable.delta.history>=durable.ack.payment.length&&durable.delta.history<=durable.ack.payment.length+durable.stats.unacknowledged);
      consistency('durability');
      console.log('TPC_C_DURABILITY_PASS '+target+' warehouse=W3 failures='+durable.events.map(e=>e.name).join(',')+' acknowledged_new_order='+durable.ack.newOrder.length+' acknowledged_payment='+durable.ack.payment.length+' acknowledged_delivery='+durable.ack.delivery.length+' lost=0 unacknowledged='+durable.stats.unacknowledged+' '+durable.events.map(e=>'recovery_ms_'+e.name+'='+(e.firstAck-e.restoredAt)).join(' '));
    }
  }

}catch(error){
  // Keep the generated app's own last log lines with the failure (secrets redacted).
  if(started){const l=spawnSync('docker',compose('logs','--no-color','--tail','60','app'),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
    console.error('--- app log tail ---\n'+redact((l.stdout||'')+(l.stderr||'')).slice(-6000));}
  throw error;
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
