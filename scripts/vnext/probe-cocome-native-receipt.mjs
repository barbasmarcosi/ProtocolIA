import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2);
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,codes,credential=auth,tag){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{}),...(tag?{'If-Match':tag}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const raw=await r.text();assert.ok(codes.includes(r.status),method+' '+path+' expected '+codes+' got '+r.status+' '+raw.slice(0,300));return {status:r.status,body:r.ok&&raw?JSON.parse(raw):null};
}
const get=async p=>(await req('GET',p,undefined,[200])).body;
const snap=async()=>JSON.stringify(await Promise.all(['/api/stock?limit=50','/api/receipts?limit=50','/api/sales?limit=50'].map(get)));
async function order(code,lines,storeCode='A'){
 await req('POST','/api/orders',{code,storeCode,supplierCode:'S1',title:code,lines:lines.map(([product,units],i)=>({lineCode:code+'-'+i,product,units}))},[201]);
 return (await req('POST','/api/orders/'+code+'/close',undefined,[200],auth,'"1"')).body;
}
const body=(receiptCode,orderCode,reviewedVersion,confirmation='complete')=>({receiptCode,orderCode,reviewedVersion,confirmation});
const receive=(b,codes=[201],credential=auth)=>req('POST','/api/receipts',b,codes,credential);
const initial=await snap();
const o=await get('/api/orders/O1');
await receive(body('SCOPED','O1',o.documentVersion),[403],scoped);assert.equal(await snap(),initial);
for(const [b,code,credential] of [[body('BAD1','O1',o.documentVersion,'incomplete'),400,auth],[body('BAD2','O1',o.documentVersion-1),409,auth],[body('BAD3','O2',1),409,auth],[body('BAD4','ABSENT',1),409,auth],[body('BAD5','O1',o.documentVersion),403,reader],[body('BAD6','O1',o.documentVersion),401,''],[{...body('BAD7','O1',o.documentVersion),receivedAt:'2020-01-01T00:00:00Z'},400,auth]]){
 await receive(b,[code],credential);assert.equal(await snap(),initial);
}
const missing=await order('BAD-PRODUCT',[['P',1],['UNKNOWN',1]]);
await receive(body('BAD8','BAD-PRODUCT',missing.documentVersion),[409]);assert.equal(await snap(),initial);
const a=await order('NATIVE-A',[['P',2],['P',3],['Q',4]]);
const race=await Promise.all(['RC1','RC2'].map(id=>receive(body(id,'NATIVE-A',a.documentVersion),[201,409])));
assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
const accepted=race.find(r=>r.status===201).body;
assert.equal(accepted.orderCode,'NATIVE-A');assert.equal(accepted.reviewedVersion,a.documentVersion);assert.ok(Number.isFinite(Date.parse(accepted.receivedAt)));
const persisted=await get('/api/receipts/'+accepted.receiptCode);assert.equal(persisted.orderCode,accepted.orderCode);assert.equal(Date.parse(persisted.receivedAt),Date.parse(accepted.receivedAt));
assert.equal((await get('/api/stock/A-P')).quantity,15);assert.equal((await get('/api/stock/A-Q')).quantity,14);assert.equal((await get('/api/stock/B-P')).quantity,10);
const after=await snap();await receive(body('REPEAT','NATIVE-A',a.documentVersion),[409]);assert.equal(await snap(),after);
const rollback=await order('NATIVE-FAIL',[['P',1],['Q',1]]);
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:25000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
sql("CREATE FUNCTION public.test_receipt_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test receipt failure' USING ERRCODE='23514'; END; $$; CREATE TRIGGER test_receipt_failure BEFORE INSERT ON goods_receipt FOR EACH ROW EXECUTE FUNCTION public.test_receipt_failure();");
await receive(body('FAIL','NATIVE-FAIL',rollback.documentVersion),[409]);assert.equal(await snap(),after);
sql("DROP TRIGGER test_receipt_failure ON goods_receipt; DROP FUNCTION public.test_receipt_failure();");
await receive(body('FAIL','NATIVE-FAIL',rollback.documentVersion));
const auditOrder=await order('AUDIT-FAIL',[['P',1],['Q',1]]);const auditBefore=await snap();
sql("CREATE FUNCTION public.test_receipt_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_name='GoodsReceipt' THEN RAISE EXCEPTION 'test audit failure' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$; CREATE TRIGGER test_receipt_audit_failure BEFORE INSERT ON protocolia_audit_event FOR EACH ROW EXECUTE FUNCTION public.test_receipt_audit_failure();");
await receive(body('AUDIT-FAIL','AUDIT-FAIL',auditOrder.documentVersion),[409]);assert.equal(await snap(),auditBefore);
sql("DROP TRIGGER test_receipt_audit_failure ON protocolia_audit_event; DROP FUNCTION public.test_receipt_audit_failure();");
await req('POST','/api/stock',{entryCode:'A-FULL',storeCode:'A',productCode:'FULL',description:'full',quantity:1000000,priceMinor:125},[201]);
const overflow=await order('NATIVE-OVERFLOW',[['P',1],['FULL',1]]);const full=await snap();await receive(body('OVERFLOW','NATIVE-OVERFLOW',overflow.documentVersion),[409]);assert.equal(await snap(),full);
const mixed=await order('NATIVE-MIX',[['P',2],['Q',3]]);
const sale={saleCode:'NATIVE-SALE',storeCode:'A',tenderMinor:500,lines:[{entryCode:'A-Q',units:1,expectedPriceMinor:125},{entryCode:'A-P',units:1,expectedPriceMinor:125}]};
const both=await Promise.all([receive(body('MIX','NATIVE-MIX',mixed.documentVersion)),req('POST','/api/sales',sale,[201])]);
assert.equal(both[1].body.totalMinor,250);assert.equal((await get('/api/stock/A-P')).quantity,17);assert.equal((await get('/api/stock/A-Q')).quantity,17);assert.equal((await get('/api/stock/B-P')).quantity,10);
assert.equal((await get('/api/receipts?limit=50')).total,3);
assert.equal((await get('/api/sales/NATIVE-SALE')).totalMinor,250);
assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='GoodsReceipt' AND operation_name='receiveGoods' AND actor='cocome_manager' AND before_value IS NULL;"),'3');
assert.equal(sql("SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl WHERE p.proname='protocolia_receive_receive_goods' AND acl.grantee=0 AND acl.privilege_type='EXECUTE';"),'0');
console.log('COCOME_GENERATED_RECEIPT_HTTP_PASS (local complete confirmation, atomic stock and immutable journal; no supplier dispatch)');
