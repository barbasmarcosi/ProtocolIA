import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{...(credential?{authorization:credential}:{}),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),method+' '+path+' '+t.slice(0,300));return {status:r.status,body:r.ok&&t?JSON.parse(t):null};
}
const get=async path=>(await req('GET',path)).body;
const order=(await get('/api/placed-orders/search?batchCode=BATCH1')).items;
assert.equal(order.length,2);
const s1=order.find(x=>x.supplierCode==='S1'),s2=order.find(x=>x.supplierCode==='S2');
const body=(receiptCode,orderCode)=>({receiptCode,orderCode,confirmation:'complete'});
const receive=(b,status=201,credential=auth)=>req('POST','/api/receipts',b,status,credential);
const snapshot=async()=>JSON.stringify(await Promise.all(['/api/stock?limit=50','/api/receipts?limit=50','/api/placed-orders?limit=50','/api/placed-lines?limit=50'].map(get)));
const initial=await snapshot();
for(const [b,status,credential] of [[body('BAD1','ABSENT'),409,auth],[{...body('BAD2',s1.code),confirmation:'partial'},400,auth],[{...body('BAD3',s1.code),reviewedVersion:1},400,auth],[{...body('BAD4',s1.code),receivedAt:'2020-01-01T00:00:00Z'},400,auth],[body('BAD5',s1.code),403,reader],[body('BAD6',s1.code),403,scoped],[body('BAD7',s1.code),401,'']]){
 await receive(b,status,credential);assert.equal(await snapshot(),initial);
}
const results=await Promise.all(['R1','R2'].map(id=>receive(body(id,s1.code),[201,409])));
assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);
const record=results.find(x=>x.status===201).body;
assert.equal(record.orderCode,s1.code);assert.ok(Date.parse(record.receivedAt)>=Date.parse(s1.orderedAt));assert.equal((await get('/api/receipts/'+record.receiptCode)).orderCode,s1.code);
assert.equal((await get('/api/stock/A-P')).quantity,7);assert.equal((await get('/api/stock/A-Q')).quantity,7);assert.equal((await get('/api/stock/A-R')).quantity,0);
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const after=await snapshot();
sql("CREATE FUNCTION public.test_placed_receipt_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_name='GoodsReceipt' THEN RAISE EXCEPTION 'test audit failure' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$; CREATE TRIGGER test_placed_receipt_failure BEFORE INSERT ON protocolia_audit_event FOR EACH ROW EXECUTE FUNCTION public.test_placed_receipt_failure();");
await receive(body('R3',s2.code),409);assert.equal(await snapshot(),after);
sql("DROP TRIGGER test_placed_receipt_failure ON protocolia_audit_event; DROP FUNCTION public.test_placed_receipt_failure();");
await receive(body('R3',s2.code));assert.equal((await get('/api/stock/A-R')).quantity,7);assert.equal((await get('/api/stock/B-Y')).quantity,0);
const done=await snapshot();await receive(body('DUP',s2.code),409);assert.equal(await snapshot(),done);
assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='GoodsReceipt' AND actor='cocome_manager';"),'2');
console.log('COCOME_PLACED_RECEIPT_HTTP_PASS (immutable order, exact stock, duplicate race and atomic actor audit)');
