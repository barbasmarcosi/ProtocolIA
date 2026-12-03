import assert from 'node:assert/strict';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(base&&auth&&reader&&process.env.COCOME_DISPOSABLE==='yes');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname));
async function req(method,path,body,statuses=[200],tag,authorization=auth){
 const response=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(authorization?{authorization}:{}),...(tag?{'If-Match':tag}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const raw=await response.text();
 assert.ok(statuses.includes(response.status),method+' '+path+' expected '+statuses+' got '+response.status+' '+raw.slice(0,350));
 return {status:response.status,etag:response.headers.get('etag'),body:response.ok&&raw?JSON.parse(raw):null};
}
const get=async p=>(await req('GET',p)).body;
const create=(p,b)=>req('POST',p,b,[201]);
const line=(lineCode,product,units)=>({lineCode,product,units});
const order=(code,storeCode,supplierCode,lines)=>({code,storeCode,supplierCode,title:'Purchase '+code,lines});
const header=code=>req('GET','/api/orders/'+code);
const rows=async code=>(await get('/api/order-lines/query/by-order?orderCode='+code+'&limit=50')).items;
const stock=()=>get('/api/stock?limit=50');
const hierarchical=process.env.COCOME_ENTERPRISE_INTEGRATED==='yes';
if(hierarchical){for(const code of ['E1','E2'])await create('/api/enterprises',{code,name:code});}
for(const code of ['A','B'])await create('/api/stores',{code,name:'Store '+code,...(hierarchical?{enterpriseCode:code==='A'?'E1':'E2'}:{})});
for(const code of ['S1','S2'])await create('/api/suppliers',{code,name:'Supplier '+code});
for(const [entryCode,storeCode,productCode] of [['A-P','A','P'],['A-Q','A','Q'],['B-P','B','P']])
 await create('/api/stock',{entryCode,storeCode,productCode,description:productCode,quantity:10,priceMinor:125});
const initial=await stock();
const x=await create('/api/orders',order('O1','A','S1',[line('L1','P',3),line('L2','Q',4)]));
assert.equal(x.body.documentVersion,1);assert.equal(x.etag,'"1"');assert.equal(x.body.storeCode,'A');assert.equal(x.body.supplierCode,'S1');assert.equal(x.body.status,'draft');
await create('/api/orders',order('O2','A','S2',[line('L3','P',2)]));
assert.equal((await rows('O1')).length,2);assert.equal((await rows('O2')).length,1);
assert.equal(Number((await get('/api/orders/O1/total')).totalUnits),7);
assert.deepEqual(await stock(),initial,'Preparing an order must not add available stock');
const ordersBefore=await get('/api/orders?limit=50'),linesBefore=await get('/api/order-lines?limit=50');
for(const [body,statuses,credential] of [
 [order('BAD-STORE','MISSING','S1',[line('BAD-L1','P',1)]),[400,409],auth],
 [order('BAD-SUPPLIER','A','MISSING',[line('BAD-L2','P',1)]),[400,409],auth],
 [order('BAD-EMPTY','A','S1',[]),[400],auth],
 [order('BAD-UNITS','A','S1',[line('BAD-L3','P',0)]),[400],auth],
 [order('BAD-DUP','A','S1',[line('ROLLBACK','P',1),line('L1','Q',1)]),[409],auth],
 [order('BAD-READER','A','S1',[line('BAD-L4','P',1)]),[403],reader],
 [order('BAD-NOAUTH','A','S1',[line('BAD-L5','P',1)]),[401],'']
]){
 await req('POST','/api/orders',body,statuses,undefined,credential);
 assert.deepEqual(await get('/api/orders?limit=50'),ordersBefore);
 assert.deepEqual(await get('/api/order-lines?limit=50'),linesBefore);
}
const append=(code,tag)=>req('POST','/api/order-lines',{...line(code,'P',1),orderCode:'O1'},[201,409],tag);
const race=await Promise.all([append('RACE-A','"1"'),append('RACE-B','"1"')]);
assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
assert.equal((await header('O1')).body.documentVersion,2);
assert.equal((await rows('O1')).length,3);
const close=tag=>req('POST','/api/orders/O1/close',undefined,[200,409],tag);
assert.equal((await close('"1"')).status,409);
const closes=await Promise.all([close('"2"'),close('"2"')]);assert.deepEqual(closes.map(r=>r.status).sort(),[200,409]);
const frozen=await header('O1');assert.equal(frozen.body.status,'closed');assert.equal(frozen.body.documentVersion,3);
const frozenRows=await rows('O1');
await req('POST','/api/order-lines',{...line('AFTER-CLOSE','P',1),orderCode:'O1'},[409],frozen.etag);
await req('PATCH','/api/order-lines/L1/units',{expected:3,units:5},[409],frozen.etag);
await req('DELETE','/api/order-lines/L2',undefined,[409],frozen.etag);
await req('PUT','/api/orders/O1/lines',{lines:[line('REPLACEMENT','P',2)]},[409],frozen.etag);
assert.deepEqual(await rows('O1'),frozenRows);assert.deepEqual((await header('O1')).body,frozen.body);
assert.deepEqual(await stock(),initial,'Closing an order is not physical receipt');
assert.equal((await header('O2')).body.status,'draft');
console.log('COCOME_PROCUREMENT_DRAFT_HTTP_PASS (manual supplier selection, versioned freeze; no dispatch or stock receipt)');
