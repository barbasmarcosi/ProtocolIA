// S27 acceptance probe: a selection whose criteria come in alternative sets,
// a response rooted at a nested read, and optional values omitted when absent,
// against the external shape of the contract. TPC-C clause 2.6 (Order-Status,
// POST body, synthetic data) and a help desk (GET query). Runs only against a
// generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { selectedReadPlans } from '../../packages/adapters/selected-read.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-protocol-selection-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={TpccOrderStatus:'tpcc',TpccStockLevel:'tpcc',TpccPaymentComposed:'tpcc',SelectedTicketStatus:'tickets'}[ir.namespace];
const payment=ir.namespace==='TpccPaymentComposed';
const stockLevel=payment||ir.namespace==='TpccStockLevel';
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_protocol_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-protocol-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'protocol_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'protocol_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'protocol_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  // Can read the selected rows and the nested row, but not the nested children.
  PROTOCOLIA_SCOPED_CAPABILITIES:domain==='tpcc'?'customers.read,orders.read,districts.read'+(payment?',payment.command':''):'accounts.read,tickets.read'
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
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
const keys=o=>Object.keys(o).sort();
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
  const t=m=>new Date(Date.UTC(2026,0,1,10,m)).toISOString();
  // Every published alternative compares one field per parameter; the plan is
  // the one the generator used.
  const plan=[...selectedReadPlans(ir).values()][0];
  if(domain==='tpcc'){
    assert.equal(plan.alternatives.length,2);
    assert.deepEqual(plan.shared.sort(),['district','warehouse']);
    await create('warehouses',{code:'W1',name:'North',tax:'0.1000',ytd:'0.00'});
    await create('warehouses',{code:'W2',name:'South',tax:'0.0500',ytd:'0.00'});
    for(const [code,warehouse,n] of [['D1','W1',1],['D2','W1',2],['D3','W2',1]])await create('districts',{code,warehouse,districtNumber:n,nextOrder:stockLevel&&code==='D1'?100:1,...(payment?{ytd:'0.00'}:{})});
    const customer=(code,district,n,first,last)=>create('customers',{code,district,customerNumber:n,firstName:first,lastName:last,balance:'-10.00',...(payment?{paid:'0.00',paymentCount:0,credit:code==='C6'?'BC':'GC',data:code==='C6'?'X'.repeat(500):'unchanged'}:{})});
    await customer('C1','D1',1,'ALICE','BARBARBAR');await customer('C2','D1',2,'BOB','BARBARBAR');await customer('C3','D1',3,'CARL','BARBARBAR');
    await customer('C4','D1',4,'DORA','OUGHTABLE');await customer('C5','D2',1,'BEN','BARBARBAR');await customer('C6','D3',2,'ZOE','BARBARBAR');
    await create('items',{code:'I1',name:'Widget',price:'5.25'});
    const order=(code,district,cust,n,entryAt,carrier)=>create('orders',{code,district,customer:cust,orderNumber:n,entryAt,...(carrier?{carrier}:{})});
    await order('O1','D1','C2',1,t(1),7);await order('O2','D1','C2',2,t(2));await order('O3','D3','C6',1,t(3),2);
    const line=(code,orderCode,lineNumber,amount,deliveryAt)=>create('order-lines',{code,orderCode,item:'I1',supplyingWarehouse:'W1',lineNumber,quantity:1,amount,...(deliveryAt?{deliveryAt}:{})});
    await line('L1','O1',1,'1.00',t(4));await line('L21','O2',2,'0.25',t(5));await line('L20','O2',1,'10.50');
    await line('L3','O3',1,'3.10',t(6));
    const status=(body,code=200,role='READER')=>request(role,'order-status',code,body);
    const expectO2=r=>{
      assert.deepEqual(keys(r),['lines','order','total']);
      // carrier is optional in OrderRecord: absent, not null.
      assert.deepEqual(keys(r.order),['code','customer','district','entryAt','orderNumber']);
      assert.deepEqual([r.order.code,r.order.customer,r.order.district,r.order.orderNumber],['O2','C2','D1',2]);
      assert.equal(new Date(r.order.entryAt).toISOString(),t(2));
      assert.deepEqual(r.lines.map(l=>[l.code,l.lineNumber,l.amount,l.orderCode]),[['L20',1,'10.50','O2'],['L21',2,'0.25','O2']]);
      assert.equal(Object.hasOwn(r.lines[0],'deliveryAt'),false);
      assert.equal(new Date(r.lines[1].deliveryAt).toISOString(),t(5));
      assert.equal(r.total,'10.75');
    };
    // By number: exactly one customer; by last name: position ceil(n/2) by first name.
    expectO2(await status({warehouse:'W1',district:1,customerNumber:2}));
    expectO2(await status({warehouse:'W1',district:1,lastName:'BARBARBAR'}));        // ALICE, BOB, CARL -> BOB
    await customer('C7','D1',7,'AARON','BARBARBAR');                                   // AARON, ALICE, BOB, CARL -> ALICE
    await status({warehouse:'W1',district:1,lastName:'BARBARBAR'},404);               // ALICE has no order
    const other=await status({warehouse:'W2',district:1,lastName:'BARBARBAR'});      // district D3 only: ZOE
    assert.deepEqual([other.order.code,other.order.carrier,other.total],['O3',2,'3.10']);
    await status({warehouse:'W1',district:2,customerNumber:1},404);                    // BEN, no orders
    await status({warehouse:'W1',district:1,customerNumber:99},404);                   // in bounds, absent
    // Each request names exactly one alternative; values keep the field bounds.
    for(const body of [{warehouse:'W1',district:1},{warehouse:'W1',district:1,customerNumber:2,lastName:'BARBARBAR'},
      {district:1,customerNumber:2},{warehouse:'W1',district:1,customerNumber:'2'},{warehouse:'W1',district:11,customerNumber:2},
      {warehouse:'W1',district:1,customerNumber:2,extra:true},{warehouse:'W1',district:1,lastName:null}])await status(body,400);
    await status({warehouse:'W1',district:1,customerNumber:2},401,null);
    await status({warehouse:'W1',district:1,customerNumber:2},403,'SCOPED');           // lacks order-lines.read
    // One snapshot: while lines are added, every answer's total is its lines' sum.
    let added=0;
    const writer=(async()=>{for(let i=3;i<=12;i++){await line('LX'+i,'O2',i,'1.01');added++;}})();
    const seen=new Set();
    while(added<10){
      const r=await status({warehouse:'W1',district:1,customerNumber:2});
      assert.equal(r.lines.reduce((s,l)=>s+cents(l.amount),0n),cents(r.total));
      seen.add(r.lines.length);
    }
    await writer;
    console.log('PROTOCOL_SELECTION_RACE '+JSON.stringify([...seen].sort((a,b)=>a-b)));
    if(stockLevel){
      const entries=[[79,'OLD'],[80,'A'],[81,'A'],[99,'B'],[99,'C'],[100,'FUTURE']];
      const stock={I1:0,OLD:0,A:9,B:10,C:0,FUTURE:0,OTHER:0};
      for(const [code,quantity] of Object.entries(stock)){
        if(code!=='I1')await create('items',{code,name:code,price:'5.00'});
        await create('stocks',{code:'S1'+code,warehouse:'W1',item:code,quantity});
        await create('stocks',{code:'S2'+code,warehouse:'W2',item:code,quantity:quantity===9?100:0});
      }
      for(const n of [79,80,81,99,100])await order('W'+n,'D1','C2',n,t(10));
      await order('OtherDistrict','D2','C5',99,t(10));
      for(let i=0;i<entries.length;i++){
        const [n,item]=entries[i];
        await create('order-lines',{code:'WL'+i,orderCode:'W'+n,item,supplyingWarehouse:i===1?'W2':'W1',lineNumber:i+1,quantity:1,amount:'5.00'});
      }
      await create('order-lines',{code:'OtherLine',orderCode:'OtherDistrict',item:'OTHER',supplyingWarehouse:'W1',lineNumber:1,quantity:1,amount:'5.00'});
      // Independent original Python clause witness; generator SQL is not the oracle.
      const oracle=threshold=>{
        const r=spawnSync('python3',['-c','import json,sys; from tpcc_oracle import low_stock_count; x=json.load(sys.stdin); print(low_stock_count(x["nextOrder"],x["lines"],x["stock"],x["threshold"]))'],{cwd:resolve('experiments/five-system-holdout'),input:JSON.stringify({nextOrder:100,lines:entries,stock,threshold}),encoding:'utf8',timeout:10000});
        assert.equal(r.status,0,r.stderr);return Number(r.stdout.trim());
      };
      const input={warehouse:'W1',district:1,threshold:10};
      for(const threshold of [10,11,20])assert.deepEqual(await request('READER','stock-level',200,{...input,threshold}),{lowStock:oracle(threshold)});
      assert.deepEqual(await request('READER','stock-level',200,{...input,district:2}),{lowStock:0});
      assert.deepEqual(await request('READER','stock-level',200,{...input,warehouse:'W2'}),{lowStock:0});
      await request('READER','stock-level',404,{...input,district:10});
      for(const invalid of [{...input,threshold:9},{...input,threshold:21},{...input,threshold:'10'},{...input,district:11},{...input,unknown:1},{warehouse:'W1',district:1}])await request('READER','stock-level',400,invalid);
      await request(null,'stock-level',401,input);
      await request('SCOPED','stock-level',403,input);
      await create('items',{code:'MISSING',name:'Missing stock',price:'5.00'});
      await create('order-lines',{code:'MissingLine',orderCode:'W99',item:'MISSING',supplyingWarehouse:'W1',lineNumber:15,quantity:1,amount:'5.00'});
      await request('READER','stock-level',409,input);
      await create('stocks',{code:'MissingStock',warehouse:'W1',item:'MISSING',quantity:0});
      entries.push([99,'MISSING']);stock.MISSING=0;
      assert.deepEqual(await request('READER','stock-level',200,input),{lowStock:oracle(10)});
      console.log('WINDOWED_DISTINCT_HTTP_PASS '+target);
    }
    if(payment){
      const pay=(body,status=200,role='MANAGER')=>request(role,'payment',status,body);
      const get=(path)=>request('MANAGER',path,200);
      const history=()=>get('history?limit=50');
      const local={payingWarehouse:'W1',payingDistrict:1,customer:{warehouse:'W1',district:1,lastName:'BARBARBAR'},amount:'25.50'};
      const remote={payingWarehouse:'W1',payingDistrict:2,customer:{warehouse:'W2',district:1,customerNumber:2},amount:'10.25'};
      const oracle=values=>{
        const r=spawnSync('python3',['-c','import json,sys; from tpcc_oracle import payment_after; print(json.dumps(payment_after(*json.load(sys.stdin))))'],{cwd:resolve('experiments/five-system-holdout'),input:JSON.stringify(values.map(Number)),encoding:'utf8',timeout:10000});
        assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout).map(BigInt);
      };
      const state=async(w,d,c)=>{
        const [wh,di,cu]=await Promise.all([get('warehouses/'+w),get('districts/'+d),get('customers/'+c)]);
        return [cents(wh.ytd),cents(di.ytd),cents(cu.balance),cents(cu.paid),BigInt(cu.paymentCount)];
      };
      // The earlier Order-Status witness inserted AARON (C7), so the
      // lower median among four matching customers is ALICE (C1).
      // Derive it independently rather than reusing the old three-row answer.
      const matching=(await get('customers?limit=50')).items.filter(c=>c.district==='D1')
        .map(c=>({id:c.code,first:c.firstName,last:c.lastName}));
      const selected=spawnSync('python3',['-c','import json,sys; from tpcc_oracle import customer_by_last_name; print(customer_by_last_name(json.load(sys.stdin),"BARBARBAR"))'],{cwd:resolve('experiments/five-system-holdout'),input:JSON.stringify(matching),encoding:'utf8',timeout:10000});
      assert.equal(selected.status,0,selected.stderr);
      const median=selected.stdout.trim();assert.equal(median,'C1');
      await request('MANAGER','customers',400,{code:'BAD',district:'D1',customerNumber:2999,firstName:'BAD',lastName:'BAD',balance:'0.00',paid:'0.00',paymentCount:0,credit:'XX',data:'invalid'});
      const before=await state('W1','D1',median);
      const untouched=await get('customers/C2');
      const h0=(await history()).total;
      // No ordinary History write route exists, even for the manager.
      await request('MANAGER','history',404,{code:'arbitrary',customer:median,payingDistrict:'D1',at:t(20),amount:'1.00'});
      assert.equal((await history()).total,h0);
      await pay(local,401,null);await pay(local,403,'READER');await pay(local,403,'SCOPED');
      for(const bad of [{...local,amount:25.5},{...local,amount:'0.99'},{...local,amount:'5000.01'},{...local,amount:'1.001'},{...local,extra:1},{...local,customer:{warehouse:'W1',district:1}},{...local,customer:{...local.customer,customerNumber:2}}])await pay(bad,400);
      await pay({...local,customer:{warehouse:'W1',district:1,customerNumber:3000}},404);
      assert.deepEqual(await state('W1','D1',median),before);
      assert.equal((await history()).total,h0);
      const checkResult=(r,c,d,amount)=>{
        assert.deepEqual(keys(r),['customer','history']);
        assert.deepEqual(keys(r.customer),['balance','code','customerNumber','district','firstName','lastName']);
        assert.equal(r.customer.code,c);assert.equal(r.history.customer,c);assert.equal(r.history.payingDistrict,d);
        assert.equal(cents(r.history.amount),cents(amount));assert.match(r.history.code,/^[0-9a-f-]{36}$/);
        assert.ok(Number.isFinite(Date.parse(r.history.at)));
      };
      checkResult(await pay(local),median,'D1','25.50');
      assert.deepEqual(await state('W1','D1',median),oracle([...before,2550n]));
      const good=await get('customers/'+median);assert.equal(good.data,'unchanged');
      const r0=await state('W1','D2','C6'),home=await get('warehouses/W2'),homeDistrict=await get('districts/D3');
      checkResult(await pay(remote),'C6','D2','10.25');
      assert.deepEqual(await state('W1','D2','C6'),oracle([...r0,1025n]));
      assert.deepEqual(await get('warehouses/W2'),home);
      assert.deepEqual(await get('districts/D3'),homeDistrict);
      const creditOracle=(credit,prior,amount)=>{
        const r=spawnSync('python3',['-c','import json,sys; from tpcc_oracle import payment_data_after; print(json.dumps(payment_data_after(*json.load(sys.stdin))))'],{cwd:resolve('experiments/five-system-holdout'),input:JSON.stringify([credit,prior,2,1,'W2',2,'W1',amount]),encoding:'utf8',timeout:10000});
        assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);
      };
      const badCredit=await get('customers/C6');
      assert.equal(badCredit.data,creditOracle('BC','X'.repeat(500),1025));
      assert.equal(badCredit.credit,'BC');
      const second0=await state('W1','D2','C6');
      const second=await pay({...remote,amount:'1.01'});checkResult(second,'C6','D2','1.01');
      assert.deepEqual(await state('W1','D2','C6'),oracle([...second0,101n]));
      const secondCustomer=await get('customers/C6');
      assert.equal(secondCustomer.data,creditOracle('BC',badCredit.data,101));
      assert.equal(secondCustomer.data.length,500);
      assert.equal((await history()).total,h0+3);
      const persisted=await get('history/'+second.history.code);
      // Ordinary GET can emit more fractional-second digits than the
      // original command response, which is serialized to milliseconds.
      assert.equal(Date.parse(persisted.at),Date.parse(second.history.at));
      assert.deepEqual({...persisted,at:second.history.at},second.history);
      assert.deepEqual(await get('warehouses/W2'),home);
      assert.deepEqual(await get('districts/D3'),homeDistrict);
      // Force the last paying-warehouse update to overflow, after prior
      // assignments have executed. Neither customer nor district nor history may change.
      await create('warehouses',{code:'W3',name:'Limit',tax:'0.1000',ytd:'9999999999.99'});
      await create('districts',{code:'D4',warehouse:'W3',districtNumber:1,nextOrder:1,ytd:'0.00'});
      const limit0=await state('W3','D4','C6'),h1=(await history()).total;
      await pay({...remote,payingWarehouse:'W3',payingDistrict:1,amount:'1.00'},409);
      assert.deepEqual(await state('W3','D4','C6'),limit0);assert.equal((await history()).total,h1);
      assert.deepEqual(await get('customers/C6'),secondCustomer);
      // Concurrent requests must serialize or return a declared conflict,
      // not lose updates. Retry rejected commands only when the server has
      // explicitly reported 409, never on a network/unknown COMMIT result.
      const parallel0=await state('W1','D1',median),h2=(await history()).total;
      const payload={...local,amount:'1.00'};
      const concurrent=()=>fetch(base+'/api/payment',{method:'POST',headers:{Authorization:basic('MANAGER'),'Content-Type':'application/json'},body:JSON.stringify(payload)});
      let applied=0;
      for(const response of await Promise.all([concurrent(),concurrent(),concurrent()])){
        if(response.status===200){checkResult(await response.json(),median,'D1','1.00');applied++;}
        else{assert.equal(response.status,409,await response.text());}
      }
      assert.ok(applied>=1);let expected=parallel0;
      for(let i=0;i<applied;i++)expected=oracle([...expected,100n]);
      assert.deepEqual(await state('W1','D1',median),expected);
      assert.deepEqual(await get('customers/C2'),untouched);
      assert.equal((await history()).total,h2+applied);
      assert.equal((await get('customers/'+median)).data,'unchanged');
      console.log('RANKED_PAYMENT_HISTORY_CREDIT_PASS '+target);
      console.log('RANKED_PAYMENT_HTTP_PASS '+target+' concurrent_commits='+applied);
    }
  }
  if(domain==='tickets'){
    assert.equal(plan.alternatives.length,3);
    assert.deepEqual(plan.shared,['region']);
    for(const code of ['R1','R2'])await create('regions',{code,name:'Region '+code});
    const account=(code,region,n,email,surname,givenName)=>create('accounts',{code,region,accountNumber:n,email,surname,givenName});
    await account('A1','R1',100,'ana@example.test','Diaz','Ana');await account('A2','R1',101,'bea@example.test','Diaz','Bea');
    await account('A3','R2',100,'ana2@example.test','Diaz','Ana');
    await create('tickets',{code:'T1',account:'A1',number:1,openedAt:t(1),closedAt:t(2),subject:'Printer'});
    await create('tickets',{code:'T2',account:'A1',number:2,openedAt:t(3),subject:'Login'});
    await create('ticket-notes',{code:'N2',ticket:'T2',position:2,body:'Reset sent'});
    await create('ticket-notes',{code:'N1',ticket:'T2',position:1,body:'Reported',author:'ops'});
    const q=o=>'ticket-status?'+new URLSearchParams(o);
    const expectT2=r=>{
      assert.deepEqual(keys(r),['noteCount','notes','ticket']);
      assert.deepEqual(keys(r.ticket),['account','code','number','openedAt','subject']);      // closedAt omitted
      assert.deepEqual(r.notes,[{position:1,body:'Reported',author:'ops'},{position:2,body:'Reset sent'}]);
      assert.equal(r.noteCount,2);
    };
    expectT2(await request('READER',q({region:'R1',accountNumber:'100'}),200));
    expectT2(await request('READER',q({region:'R1',email:'ana@example.test'}),200));
    expectT2(await request('READER',q({region:'R1',surname:'Diaz'}),200));               // Ana before Bea
    await request('READER',q({region:'R2',accountNumber:'100'}),404);                    // A3: no ticket
    await request('READER',q({region:'R1',accountNumber:'101'}),404);
    // A closed ticket carries closedAt.
    await create('tickets',{code:'T3',account:'A2',number:3,openedAt:t(5),closedAt:t(6),subject:'Done'});
    const closed=await request('READER',q({region:'R1',email:'bea@example.test'}),200);
    assert.equal(new Date(closed.ticket.closedAt).toISOString(),t(6));
    assert.deepEqual([closed.notes,closed.noteCount],[[],0]);
    // A repeated e-mail is ambiguous for an "only" alternative: 409, nothing disclosed.
    await account('A4','R1',102,'ana@example.test','Zeta','Zed');
    const conflict=await request('READER',q({region:'R1',email:'ana@example.test'}),409);
    assert.doesNotMatch(String(conflict),/Login|Printer|A1|A4/);
    for(const o of [{region:'R1'},{region:'R1',accountNumber:'100',email:'ana@example.test'},{accountNumber:'100'},
      {region:'R1',accountNumber:'x'},{region:'R1',accountNumber:'1000000'},{region:'R1',surname:'Diaz',limit:'1'}])
      await request('READER',q(o),400);
    await request(null,q({region:'R1',accountNumber:'100'}),401);
    await request('SCOPED',q({region:'R1',accountNumber:'100'}),403);                    // lacks notes.read
  }
  console.log('PROTOCOL_SELECTION_PASS '+target+' '+domain);
}finally{
  if(started)try{docker('down','--volumes','--remove-orphans');}catch(e){console.error(redact(e.message));}
  rmSync(scratch,{recursive:true,force:true});
}
