import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{...(credential?{authorization:credential}:{}),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),method+' '+path+' '+r.status+' '+t.slice(0,300));return {status:r.status,body:r.ok&&t?JSON.parse(t):null};
}
const get=async p=>(await req('GET',p)).body;
const post=async(p,b)=>(await req('POST',p,b,201)).body;
const qty=async id=>(await get('/api/stock/'+id)).quantity;
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
await post('/api/stores',{code:'CROSS',name:'Composition',enterpriseCode:'E1'});
for(const [entryCode,productCode,quantity] of [['CROSS-P','P',20],['CROSS-Q','Q',20],['CROSS-R','R',999999]])await post('/api/stock',{entryCode,storeCode:'CROSS',productCode,description:productCode,quantity,minStock:5,maxStock:1000000,priceMinor:125});
const place=async(id,lines)=>(await post('/api/placements',{batchCode:id,storeCode:'CROSS',lines})).items;
const receipt=(id,order,status=201,credential=auth)=>req('POST','/api/receipts',{receiptCode:id,orderCode:order,confirmation:'complete'},status,credential);
const line=(entryCode,units,expectedPriceMinor=125)=>({entryCode,units,expectedPriceMinor});
const sell=(id,lines,status=201,credential=auth)=>req('POST','/api/sales',{saleCode:id,storeCode:'CROSS',tenderMinor:100000,lines},status,credential);
const snapshot=async()=>JSON.stringify(await Promise.all(['/api/stock/CROSS-P','/api/stock/CROSS-Q','/api/stock/CROSS-R','/api/sales?limit=50','/api/sale-lines?limit=50','/api/receipts?limit=50'].map(get)));
const pending=(await place('CROSS-INIT',[{product:'P',units:3},{product:'Q',units:4}]))[0];
assert.equal(await qty('CROSS-P'),20);assert.equal(await qty('CROSS-Q'),20);
const before=await snapshot();
await sell('DENIED',[line('CROSS-P',1)],403,reader);await sell('DENIED2',[line('CROSS-P',1)],403,scoped);
await sell('ANON',[line('CROSS-P',1)],401,'');
await sell('WRONG-SCOPE',[line('A-P',1)],409);
await sell('STALE-PRICE',[line('CROSS-P',1,124)],409);
await sell('PARTIAL',[line('CROSS-P',1),line('CROSS-Q',99)],409);
assert.equal(await snapshot(),before);
const results=await Promise.all([receipt('CROSS-RECEIPT',pending.code),sell('CROSS-SALE',[line('CROSS-Q',2),line('CROSS-P',5)])]);
assert.equal(results[1].body.totalMinor,875);
assert.equal(await qty('CROSS-P'),18);assert.equal(await qty('CROSS-Q'),22);
const persisted=await get('/api/sale-lines/search?saleCode=CROSS-SALE');
assert.deepEqual(persisted.items.map(x=>[x.entryCode,x.units,x.snapshotPrice,x.subtotalMinor]).sort(),[['CROSS-P',5,125,625],['CROSS-Q',2,125,250]]);
assert.equal((await get('/api/receipts/CROSS-RECEIPT')).orderCode,pending.code);
// Both operations acquire the same inventory row locks even with reversed client line order.
for(let i=0;i<6;i++){
 const order=(await place('CROSS-B'+i,[{product:'Q',units:2},{product:'P',units:2}]))[0];
 const a=i%2?[line('CROSS-Q',2),line('CROSS-P',2)]:[line('CROSS-P',2),line('CROSS-Q',2)];
 const jobs=[()=>sell('CROSS-S'+i,a),()=>receipt('CROSS-R'+i,order.code)];
 if(i%2)jobs.reverse();
 await Promise.all(jobs.map(job=>job()));
 assert.equal(await qty('CROSS-P'),18);assert.equal(await qty('CROSS-Q'),22);
}
// Overflow must roll back both receipt and every other row in that receipt.
const overflow=(await place('CROSS-OVERFLOW',[{product:'R',units:2}]))[0];
const beforeOverflow=await snapshot();await receipt('OVERFLOW',overflow.code,409);assert.equal(await snapshot(),beforeOverflow);
// Database-trigger failure after decrement proves whole sale rollback.
sql("CREATE FUNCTION public.test_cross_sale_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entry_code='CROSS-Q' THEN RAISE EXCEPTION 'test cross sale failure' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$; CREATE TRIGGER test_cross_sale_failure BEFORE INSERT ON sale_line FOR EACH ROW EXECUTE FUNCTION public.test_cross_sale_failure();");
const beforeRollback=await snapshot();await sell('CROSS-ROLLBACK',[line('CROSS-P',1),line('CROSS-Q',1)],409);assert.equal(await snapshot(),beforeRollback);
sql("DROP TRIGGER test_cross_sale_failure ON sale_line; DROP FUNCTION public.test_cross_sale_failure();");
// Two competing buyers cannot spend the same last units.
const race=await Promise.all([sell('CROSS-LAST1',[line('CROSS-P',18)],[201,409]),sell('CROSS-LAST2',[line('CROSS-P',18)],[201,409])]);
assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);assert.equal(await qty('CROSS-P'),0);
const retry=(await place('CROSS-REFILL',[{product:'P',units:7}]))[0];
await receipt('CROSS-REFILL',retry.code);await sell('CROSS-AFTER',[line('CROSS-P',7)]);assert.equal(await qty('CROSS-P'),0);
assert.equal(await qty('CROSS-Q'),22);assert.equal(await qty('CROSS-R'),999999);
assert.equal(sql("SELECT count(*) FROM sale WHERE sale_code IN ('CROSS-LAST1','CROSS-LAST2');"),'1');
assert.equal(sql("SELECT count(*) FROM sale WHERE sale_code='CROSS-ROLLBACK';"),'0');
assert.equal(sql("SELECT count(*) FROM goods_receipt WHERE receipt_code='OVERFLOW';"),'0');
assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='GoodsReceipt' AND actor='cocome_manager' AND resource_id LIKE 'CROSS-%';"),'8');
const report=await get('/api/enterprises/E1/completed-order-duration');
assert.equal(report.items.find(x=>x.supplier==='S1').sampleCount,'10');
console.log('COCOME_NORMALIZED_COMPOSITION_HTTP_PASS (shared inventory, real concurrent receipt/sale, exact stock and persisted lines, failed sale/receipt rollback, oversell protection, duration composition)');
