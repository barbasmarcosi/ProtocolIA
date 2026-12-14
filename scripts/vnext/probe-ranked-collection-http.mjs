// Bounded TPC-C 2.4 HTTP acceptance, both generated backends. Real DB only.
// Original Payment and read regression remains a separate witness.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-ranked-collection-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'TpccOrderComposed');
const project='pia_new_order_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-new-order-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'protocol_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'protocol_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'protocol_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  // Has the command and all read grants, but lacks stocks.write.
  PROTOCOLIA_SCOPED_CAPABILITIES:'new-order.command,customers.read,districts.read,warehouses.read,items.read,orders.read,order-lines.read,new-orders.read,stocks.read,districts.write'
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
  for(const [code,district] of [['C1','D1'],['C2','D2']])await create('customers',{code,district,customerNumber:1,firstName:'ALICE',lastName:'SMITH',balance:'0.00',paid:'0.00',paymentCount:0,credit:'GC',data:'initial',discount:'0.1000'});
  await create('items',{code:'I1',name:'Widget',price:'5.25',data:'ORIGINAL '+ 'x'.repeat(30)});
  await create('items',{code:'I2',name:'Gear',price:'10.00',data:'generic '+ 'x'.repeat(30)});
  let state={};
  for(const [warehouse,code,quantity] of [['W1','I1',19],['W1','I2',20],['W2','I1',50],['W2','I2',30]]){
    const key=warehouse+'/'+code,stock={quantity,yearUnits:0,orderCount:0,remoteCount:0};
    state[key]=stock;
    await create('stocks',{code:warehouse+'-'+code,warehouse,item:code,...stock,data:(warehouse==='W1'?'ORIGINAL ':'generic ')+ 's'.repeat(30),...Object.fromEntries(Array.from({length:10},(_,i)=>['dist'+(i+1),(warehouse+'-'+code+'-D'+(i+1)).padEnd(24,'_')]))});
  }
  async function snapshot(){
    const resources={};
    for(const route of ['orders','order-lines','new-orders','stocks','districts']){
      const page=await get(route+'?limit=50&offset=0');
      assert.equal(page.items.length,page.total,'snapshot must not be truncated');
      resources[route]=page.items.sort((a,b)=>a.code.localeCompare(b.code));
    }
    return resources;
  }
  async function checkStocks(expected){
    for(const [key,s] of Object.entries(expected)){
      const row=await get('stocks/'+key.replace('/','-'));
      for(const [field,value] of Object.entries(s))assert.equal(row[field],value,key+' '+field);
    }
  }
  function checkOrder(r,lines,e,n){
    assert.equal(r.order.orderNumber,n);assert.equal(r.order.customer,'C1');assert.equal(r.order.district,'D1');
    assert.equal(r.order.lineCount,lines.length);assert.equal(r.order.allLocal,e.allLocal);
    assert.deepEqual([r.order.customerLastName,r.order.customerCredit,r.order.customerDiscount,r.order.warehouseTax,r.order.districtTax],['SMITH','GC','0.1000','0.1000','0.0500']);
    assert.ok(!Object.hasOwn(r.order,'carrier'));assert.equal(r.lines.length,lines.length);
    assert.equal(cents(r.total),BigInt(e.total));
    for(let i=0;i<lines.length;i++){
      const x=r.lines[i],y=lines[i];
      assert.deepEqual([x.lineNumber,x.item,x.supplyingWarehouse,x.quantity,x.orderCode],[i+1,y.item,y.supplyingWarehouse,y.quantity,r.order.code]);
      assert.equal(cents(x.amount),BigInt(e.amounts[i]));assert.ok(!Object.hasOwn(x,'deliveryAt'));
      assert.equal(x.distribution,(y.supplyingWarehouse+'-'+y.item+'-D1').padEnd(24,'_'));
      assert.equal(x.brand,y.item==='I1'&&y.supplyingWarehouse==='W1'?'B':'G');
      assert.equal(x.itemName,y.item==='I1'?'Widget':'Gear');assert.equal(cents(x.itemPrice),BigInt(prices[y.item]));
      assert.equal(x.remainingStock,e.remaining[i]);
    }
  }
  const mixed=[item('I1','W1',10),item('I2','W1',10),item('I1','W2',3),item('I1','W1',2),item('I2','W2',1)];
  const before=await snapshot();
  await submit(mixed,401,null);await submit(mixed,403,'READER');await submit(mixed,403,'SCOPED');
  await submit(mixed.slice(0,4),400);await submit(Array(16).fill(mixed[0]),400);
  await submit([...mixed.slice(0,4),{...mixed[4],price:'0.01'}],400);
  await submit(mixed,400,'MANAGER',{total:'0.01'});
  await submit(mixed,409,'MANAGER',{customer:99});
  assert.deepEqual(await snapshot(),before);
  let e=expected(state,mixed),r=await submit(mixed);
  checkOrder(r,mixed,e,1);state=e.stocks;await checkStocks(state);
  assert.equal((await get('districts/D1')).nextOrder,2);
  const pending=await get('new-orders?limit=50&offset=0');assert.deepEqual(pending.items.map(x=>x.orderCode),[r.order.code]);
  const status=await request('READER','order-status',200,{warehouse:'W1',district:1,customerNumber:1});
  assert.equal(status.order.code,r.order.code);assert.equal(cents(status.total),BigInt(e.subtotal));
  const level=await request('READER','stock-level',200,{warehouse:'W1',district:1,threshold:20});
  assert.equal(level.lowStock,1);
  // Observe four successful detail INSERTs even when the transaction aborts.
  // A sequence is nontransactional by PostgreSQL design; no instrumentation
  // appears in generated source or production schemas.
  const rollbackBefore=await snapshot();
  witnessSql(`CREATE SEQUENCE public.pia_test_late_detail START WITH 1;
    CREATE FUNCTION public.pia_test_observe_detail() RETURNS trigger LANGUAGE plpgsql AS $w$
    BEGIN PERFORM nextval('public.pia_test_late_detail'); RETURN NEW; END; $w$;
    CREATE TRIGGER pia_test_observe_detail AFTER INSERT ON public.order_line FOR EACH ROW EXECUTE FUNCTION public.pia_test_observe_detail();`);
  try{
    assert.equal(witnessSql('SELECT is_called FROM public.pia_test_late_detail'),'f');
    await submit([...mixed.slice(0,4),item('MISSING','W1',1)],409);
    assert.equal(witnessSql('SELECT last_value FROM public.pia_test_late_detail'),'4');
    assert.equal(witnessSql('SELECT is_called FROM public.pia_test_late_detail'),'t');
    assert.deepEqual(await snapshot(),rollbackBefore);
  }finally{
    witnessSql('DROP TRIGGER pia_test_observe_detail ON public.order_line; DROP FUNCTION public.pia_test_observe_detail(); DROP SEQUENCE public.pia_test_late_detail;');
  }
  // Maximum cardinality and repeated resource identity.
  const max=Array.from({length:15},()=>item('I1','W1',1));
  e=expected(state,max);r=await submit(max);checkOrder(r,max,e,2);state=e.stocks;
  await checkStocks(state);
  // Three concurrent whole transactions. Never assume response order.
  const concurrent=Array.from({length:5},()=>item('I2','W1',1));
  const orders=await Promise.all(Array.from({length:3},()=>submit(concurrent)));
  orders.sort((a,b)=>a.order.orderNumber-b.order.orderNumber);
  for(let i=0;i<orders.length;i++){e=expected(state,concurrent);checkOrder(orders[i],concurrent,e,3+i);state=e.stocks;}
  await checkStocks(state);
  const after=await snapshot();
  assert.equal(after.orders.length,5);assert.equal(after['new-orders'].length,5);assert.equal(after['order-lines'].length,35);
  assert.deepEqual(after.orders.map(o=>o.code).sort(),after['new-orders'].map(o=>o.orderCode).sort());
  assert.equal((await get('districts/D1')).nextOrder,6);
  assert.equal((await get('districts/D2')).nextOrder,1);
  // Existing Payment remains callable on the same generated schema.
  const payment=await request('MANAGER','payment',200,{payingWarehouse:'W1',payingDistrict:1,customer:{warehouse:'W1',district:1,customerNumber:1},amount:'10.00'});
  assert.equal(payment.customer.balance,'-10.00');assert.equal(payment.history.amount,'10.00');
  console.log('RANKED_NEW_ORDER_HTTP_PASS '+target+' committed_orders=5 concurrent_commits=3 rollback_snapshot=pass observed_rolled_back_details=4');
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}
}
