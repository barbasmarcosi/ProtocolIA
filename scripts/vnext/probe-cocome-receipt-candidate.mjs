import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {planReceipt,emitReceiptCandidate} from '../../experiments/cocome-order-receipt/plan.mjs';
const [root,project,envFile]=process.argv.slice(2);
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH;
assert.equal(process.env.COCOME_DISPOSABLE,'yes');assert.ok(auth&&new URL(base).hostname==='127.0.0.1');
const ir=JSON.parse(readFileSync(join(resolve(root),'protocolia-contract-ir.json'),'utf8'));
const binding={order:'PurchaseOrder',line:'OrderLine',stock:'StockEntry',scope:'Store',orderScope:'storeCode',stockScope:'storeCode',lineParent:'orderCode',lineProduct:'product',stockProduct:'productCode',lineQuantity:'units',stockQuantity:'quantity',state:'status'};
const apiSpec=JSON.parse(readFileSync(join(resolve(root),'protocolia-contract-openapi.json'),'utf8'));
const plan=planReceipt(ir,binding,apiSpec);
const integrated=ir.operations.some(o=>o.behavior.kind==='commitPricedDocument');
for(const mutate of [
 x=>x.entities.find(e=>e.name==='StockEntry').uniqueTogether=undefined,
 x=>x.entities.find(e=>e.name==='OrderLine').fields.find(f=>f.name==='units').min=0,
 x=>x.operations.find(o=>o.name==='createPurchaseOrder').behavior.createDetails.versioned=false,
 x=>x.operations.find(o=>o.name==='closePurchaseOrder').behavior.to='received',
 x=>x.operations.find(o=>o.name==='changePrice').behavior.field='quantity',
 x=>x.operations.find(o=>o.name==='createOrderLine').behavior.audit=[]
]){const copy=structuredClone(ir);mutate(copy);assert.throws(()=>planReceipt(copy,binding,apiSpec),/UNSAFE_RECEIPT_CANDIDATE/);}
function sql(command){
 return new Promise((resolvePromise,reject)=>{
  const child=spawn('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,stdio:['pipe','pipe','pipe']});
  let out='',err='';const timer=setTimeout(()=>{child.kill();reject(Error('psql timeout'));},25000);
  child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
  child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',status=>{clearTimeout(timer);resolvePromise({status,out:out.trim(),err});});
  child.stdin.end('\\set VERBOSITY verbose\n'+command+'\n');
 });
}
async function ok(command){const r=await sql(command);assert.equal(r.status,0,r.err);return r.out;}
async function denied(command,code){const r=await sql(command);assert.notEqual(r.status,0);assert.match(r.err,new RegExp(code));}
async function api(method,path,body,status,tag){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json',...(tag?{'If-Match':tag}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
 const raw=await r.text();assert.equal(r.status,status,raw.slice(0,300));return raw?JSON.parse(raw):null;
}
async function order(code,lines,store='A'){
 await api('POST','/api/orders',{code,storeCode:store,supplierCode:'S1',title:code,lines:lines.map(([product,units],i)=>({lineCode:code+'-'+i,product,units}))},201);
 return api('POST','/api/orders/'+code+'/close',undefined,200,'"1"');
}
const snapshot=()=>ok("SELECT entry_code||':'||quantity FROM public.stock_entry ORDER BY entry_code; SELECT order_id||':'||document_version FROM receipt_candidate.journal ORDER BY order_id;");
const call=(id,version,confirmed=true)=>"SELECT receipt_candidate.receive_order('"+id+"',"+version+","+confirmed+");";
await ok(emitReceiptCandidate(plan));
const o=await api('GET','/api/orders/O1',undefined,200);
const before=await snapshot();
await denied(call('O1',o.documentVersion,false),'22023');await denied(call('O1',o.documentVersion-1),'23514');await denied(call('O2',1),'23514');await denied(call('ABSENT',1),'23514');
assert.equal(await snapshot(),before);
const missing=await order('MISSING-PRODUCT',[['P',1],['UNKNOWN',1]]);
await denied(call('MISSING-PRODUCT',missing.documentVersion),'23514');assert.equal(await snapshot(),before);
const a=await order('RECEIPT-A',[['P',2],['P',3],['Q',4]]);
const race=await Promise.all([sql(call('RECEIPT-A',a.documentVersion)),sql(call('RECEIPT-A',a.documentVersion))]);
assert.equal(race.filter(r=>r.status===0).length,1);assert.match(race.find(r=>r.status!==0).err,/23505/);
assert.equal((await api('GET','/api/stock/A-P',undefined,200)).quantity,15);assert.equal((await api('GET','/api/stock/A-Q',undefined,200)).quantity,14);assert.equal((await api('GET','/api/stock/B-P',undefined,200)).quantity,10);
const received=await snapshot();await denied(call('RECEIPT-A',a.documentVersion),'23505');assert.equal(await snapshot(),received);
const rollback=await order('RECEIPT-FAIL',[['P',1],['Q',1]]);
await ok("CREATE FUNCTION receipt_candidate.fail_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback' USING ERRCODE='23514'; END; $$; CREATE TRIGGER fail_insert BEFORE INSERT ON receipt_candidate.journal FOR EACH ROW EXECUTE FUNCTION receipt_candidate.fail_insert();");
await denied(call('RECEIPT-FAIL',rollback.documentVersion),'23514');assert.equal(await snapshot(),received);
await ok("DROP TRIGGER fail_insert ON receipt_candidate.journal; DROP FUNCTION receipt_candidate.fail_insert();");
await ok(call('RECEIPT-FAIL',rollback.documentVersion));
assert.equal((await api('GET','/api/stock/A-P',undefined,200)).quantity,16);
await api('POST','/api/stock',{entryCode:'A-FULL',storeCode:'A',productCode:'FULL',description:'full',quantity:1000000,priceMinor:125},201);
const overflow=await order('OVERFLOW',[['P',1],['FULL',1]]);const full=await snapshot();
await denied(call('OVERFLOW',overflow.documentVersion),'23514');assert.equal(await snapshot(),full);
const b=await order('RECEIPT-B',[['P',2],['Q',1]]),c=await order('RECEIPT-C',[['Q',1],['P',2]]);
const pair=await Promise.all([sql(call('RECEIPT-B',b.documentVersion)),sql(call('RECEIPT-C',c.documentVersion))]);assert.ok(pair.every(r=>r.status===0),JSON.stringify(pair));
assert.equal((await api('GET','/api/stock/A-P',undefined,200)).quantity,20);
assert.equal((await api('GET','/api/stock/A-Q',undefined,200)).quantity,17);
assert.equal(await ok('SELECT count(*) FROM receipt_candidate.journal;'),'4');
if(integrated){
 // These are generated HTTP sales, not a test-only SQL debit. The receipt
 // is still a laboratory SQL call and is explicitly reported as such.
 const mixed=await order('MIXED-RECEIPT',[['P',2],['Q',3]]);
 const sale={saleCode:'MIXED-SALE',storeCode:'A',tenderMinor:500,lines:[{entryCode:'A-Q',units:1,expectedPriceMinor:125},{entryCode:'A-P',units:1,expectedPriceMinor:125}]};
 const both=await Promise.all([sql(call('MIXED-RECEIPT',mixed.documentVersion)),api('POST','/api/sales',sale,201)]);
 assert.equal(both[0].status,0,both[0].err);assert.equal(both[1].totalMinor,250);assert.equal(both[1].changeMinor,250);
 assert.equal((await api('GET','/api/stock/A-P',undefined,200)).quantity,21);
 assert.equal((await api('GET','/api/stock/A-Q',undefined,200)).quantity,19);
 assert.equal((await api('GET','/api/stock/B-P',undefined,200)).quantity,10);
 assert.equal((await api('GET','/api/sales/MIXED-SALE',undefined,200)).totalMinor,250);
 assert.equal((await api('GET','/api/sale-lines/search?saleCode=MIXED-SALE',undefined,200)).total,2);
 assert.equal(await ok('SELECT count(*) FROM receipt_candidate.journal;'),'5');
 console.log('COCOME_COMPOSED_CASH_RECEIPT_RACE_PASS (generated cash, experimental SQL receipt)');
}
console.log('COCOME_RECEIPT_CANDIDATE_SQL_PASS (explicit binding, generated schema; not generated HTTP or supplier dispatch)');
