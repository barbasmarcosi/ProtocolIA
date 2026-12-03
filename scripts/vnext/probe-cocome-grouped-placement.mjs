import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{...(credential?{authorization:credential}:{}),'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),method+' '+path+' '+t.slice(0,300));return {status:r.status,body:r.ok&&t?JSON.parse(t):null};
}
const get=async path=>(await req('GET',path)).body;
const post=async(path,body)=>(await req('POST',path,body,201)).body;
for(const code of ['E1','E2'])await post('/api/enterprises',{code,name:code});
for(const [code,enterpriseCode] of [['A','E1'],['B','E2']])await post('/api/stores',{code,name:code,enterpriseCode});
for(const code of ['S1','S2','S3'])await post('/api/suppliers',{code,name:code});
for(const [code,supplierCode] of [['P','S1'],['Q','S1'],['R','S2'],['X','S3'],['Y','S3']])await post('/api/products',{code,name:code,supplierCode});
for(const [code,enterpriseCode,supplierCode] of [['E1-S1','E1','S1'],['E1-S2','E1','S2'],['E2-S3','E2','S3']])await post('/api/supplier-enrollments',{code,enterpriseCode,supplierCode});
for(const [entryCode,storeCode,productCode,quantity] of [['A-P','A','P',3],['A-Q','A','Q',5],['A-R','A','R',0],['A-X','A','X',1],['B-Y','B','Y',0]])await post('/api/stock',{entryCode,storeCode,productCode,description:productCode,quantity,minStock:5,maxStock:20,priceMinor:125});
const stock=await get('/api/stock?limit=50'),snap=async()=>JSON.stringify(await Promise.all(['/api/placed-orders?limit=50','/api/placed-lines?limit=50','/api/stock?limit=50'].map(get)));
const row=(product,units)=>({product,units}),body=(batchCode,lines,storeCode='A')=>({batchCode,storeCode,lines});
const place=(b,status=201,credential=auth)=>req('POST','/api/placements',b,status,credential);
const initial=await snap();
for(const [b,status,credential] of [
 [body('BAD1',[row('P',1),row('X',1)]),409,auth],[body('BAD2',[row('Y',1)]),409,auth],[body('BAD3',[row('P',1),row('P',2)]),409,auth],[body('BAD4',[row('P',0)]),400,auth],[body('BAD5',[]),400,auth],[body('BAD6',[row('P',1.5)]),400,auth],[body('BAD7',[{...row('P',1),supplier:'S3'}]),400,auth],[{...body('BAD8',[row('P',1)]),orderedAt:'2020-01-01T00:00:00Z'},400,auth],[body('BAD9',[row('P',1)]),403,reader],[body('BAD10',[row('P',1)]),403,scoped],[body('BAD11',[row('P',1)]),401,''],[body('BAD12',[row('P',1)],'ABSENT'),409,auth]
]){await place(b,status,credential);assert.equal(await snap(),initial);}
const started=Date.now();
const a=(await place(body('BATCH1',[row('R',7),row('Q',2),row('P',4)]))).body.items;
assert.equal(a.length,2);assert.deepEqual(a.map(x=>x.supplierCode),['S1','S2']);assert.equal(new Set(a.map(x=>x.code)).size,2);
assert.ok(a.every(x=>x.batchCode==='BATCH1'&&x.storeCode==='A'&&Date.parse(x.orderedAt)>=started-5000&&Date.parse(x.orderedAt)<=Date.now()+5000));
assert.equal(a[0].orderedAt,a[1].orderedAt);
const persisted=(await get('/api/placed-orders/search?batchCode=BATCH1')).items;assert.equal(persisted.length,2);
for(const order of a){const lines=(await get('/api/placed-lines/search?orderCode='+order.code)).items.map(x=>({product:x.productCode,units:x.units})).sort((x,y)=>x.product.localeCompare(y.product));assert.deepEqual(lines,order.supplierCode==='S1'?[row('P',4),row('Q',2)]:[row('R',7)]);}
const after=await snap();await place(body('BATCH1',[row('P',1)]),409);assert.equal(await snap(),after);
const race=await Promise.all([place(body('RACE',[row('P',2),row('R',1)]),[201,409]),place(body('RACE',[row('P',2),row('R',1)]),[201,409])]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);assert.equal((await get('/api/placed-orders/search?batchCode=RACE')).total,2);
function sql(command){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-q','-U','protocolia','-d','protocolia','-At','-v','ON_ERROR_STOP=1'],{cwd:root,input:command,encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const beforeFailure=await snap();
sql("CREATE FUNCTION public.test_placement_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.product_code='R' THEN RAISE EXCEPTION 'test later supplier failure' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$; CREATE TRIGGER test_placement_failure BEFORE INSERT ON placed_line FOR EACH ROW EXECUTE FUNCTION public.test_placement_failure();");
await place(body('ROLLBACK',[row('P',1),row('R',1)]),409);assert.equal(await snap(),beforeFailure);assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE after_value='ROLLBACK';"),'0');
sql("DROP TRIGGER test_placement_failure ON placed_line; DROP FUNCTION public.test_placement_failure();");
await place(body('ROLLBACK',[row('P',1),row('R',1)]));
assert.equal(sql("SELECT count(*) FROM protocolia_audit_event WHERE entity_name='PlacedOrder' AND operation_name='placeOrders' AND actor='cocome_manager';"),'6');
assert.deepEqual(await get('/api/stock?limit=50'),stock);
await req('POST','/api/placed-orders',{code:'forged'},[403,404,405]);await req('POST','/api/placed-lines',{lineCode:'forged'},[403,404,405]);
assert.equal(sql("SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) acl WHERE p.proname='protocolia_place_place_orders' AND acl.grantee=0 AND acl.privilege_type='EXECUTE';"),'0');
console.log('COCOME_GROUPED_PLACEMENT_HTTP_PASS (local grouped orders, server IDs/time, atomic rollback, no external dispatch)');
