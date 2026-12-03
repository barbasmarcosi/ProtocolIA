import assert from 'node:assert/strict';
const base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(base&&manager&&reader&&process.env.COCOME_DISPOSABLE==='yes');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname));
async function req(method,path,body,codes,auth=manager){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(auth?{authorization:auth}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.ok(codes.includes(r.status),method+' '+path+' expected '+codes+' got '+r.status+' '+t.slice(0,250));
 return {status:r.status,body:r.ok&&t?JSON.parse(t):null};
}
const get=async p=>(await req('GET',p,undefined,[200])).body;
const stock=(entryCode,storeCode,productCode,quantity,priceMinor)=>req('POST','/api/stock',{entryCode,storeCode,productCode,description:'Test '+productCode,quantity,priceMinor},[201]);
const lookup=(storeCode,productCode)=>get('/api/stock/search?'+new URLSearchParams({storeCode,productCode}));
const line=(entryCode,units,expectedPriceMinor=entryCode.endsWith('-Q')?230:entryCode==='B-P'?150:125)=>({entryCode,units,expectedPriceMinor});
const sale=(saleCode,storeCode,tenderMinor,lines)=>({saleCode,storeCode,tenderMinor,lines});
const post=(body,codes,auth=manager)=>req('POST','/api/sales',body,codes,auth);
const snapshot=async()=>JSON.stringify(await Promise.all(['/api/stock?limit=50','/api/sales?limit=50','/api/sale-lines?limit=50'].map(get)));
for(const code of ['A','B','R','L'])await req('POST','/api/stores',{code,name:'Store '+code},[201]);
await stock('A-P','A','P',10,125);await stock('A-Q','A','Q',8,230);await stock('B-P','B','P',10,150);
await stock('R-P','R','P',10,125);await stock('R-Q','R','Q',10,230);await stock('L-P','L','P',1,125);
await req('POST','/api/stock',{entryCode:'DUP-CATALOG',storeCode:'A',productCode:'P',description:'Duplicate',quantity:1,priceMinor:1},[409]);
assert.equal((await lookup('A','unknown')).total,0);
const p=(await lookup('A','P')).items[0],q=(await lookup('A','Q')).items[0];
assert.equal(p.description,'Test P');assert.equal(p.priceMinor,125);assert.equal(q.priceMinor,230);
assert.equal((await lookup('B','P')).items[0].entryCode,'B-P');
const running=[p.priceMinor,p.priceMinor*2,p.priceMinor*2+q.priceMinor];assert.deepEqual(running,[125,250,480]);
const receipt=(await post(sale('S1','A',500,[line(p.entryCode,1),line(p.entryCode,1),line(q.entryCode,1)]),[201])).body;
assert.deepEqual(receipt,{saleCode:'S1',storeCode:'A',tenderMinor:500,totalMinor:480,changeMinor:20});
assert.deepEqual(await get('/api/sales/S1'),receipt);
assert.equal((await get('/api/stock/A-P')).quantity,8);assert.equal((await get('/api/stock/A-Q')).quantity,7);assert.equal((await get('/api/stock/B-P')).quantity,10);
const report=await get('/api/stock/search?storeCode=A&limit=50');assert.equal(report.total,2);assert.deepEqual(report.items.map(x=>[x.entryCode,x.quantity]),[['A-P',8],['A-Q',7]]);
const low=await get('/api/stock/search?storeCode=A&maxQuantity=7');assert.deepEqual(low.items.map(x=>x.entryCode),['A-Q']);
assert.equal((await get('/api/stock/search?storeCode=A&maxQuantity=6')).total,0);
await req('GET','/api/stock/search?storeCode=A&maxQuantity=-1',undefined,[400]);
const lines=(await get('/api/sale-lines/search?saleCode=S1&limit=50')).items.sort((a,b)=>a.entryCode.localeCompare(b.entryCode));
assert.deepEqual(lines.map(({entryCode,units,snapshotPrice,subtotalMinor})=>({entryCode,units,snapshotPrice,subtotalMinor})),[{entryCode:'A-P',units:2,snapshotPrice:125,subtotalMinor:250},{entryCode:'A-Q',units:1,snapshotPrice:230,subtotalMinor:230}]);
const before=await snapshot();
for(const [body,status,auth] of [
 [sale('bad1','A',500,[{...line('A-P',1),snapshotPrice:1}]),400,manager],
 [{...sale('bad2','A',500,[line('A-P',1)]),totalMinor:1},400,manager],
 [sale('bad3','A',500,[line('B-P',1)]),409,manager],
 [sale('bad4','A',500,[line('missing',1)]),409,manager],
 [sale('bad5','A',10,[line('A-P',1)]),409,manager],
 [sale('bad6','A',500,[line('A-P',0)]),400,manager],
 [sale('bad7','A',500,[line('A-P',1.5)]),400,manager],
 [sale('bad8','A',500,[]),400,manager],
 [sale('bad9','A',500,[line('A-P',1)]),403,reader],
 [sale('bad10','A',500,[line('A-P',1)]),401,''],
 [sale('S1','A',500,[line('A-P',1)]),409,manager],
 [sale('bad11','A',5000,[line('A-P',1),line('A-Q',99)]),409,manager],
 [sale('bad12','absent-store',500,[line('A-P',1)]),409,manager],
 [sale('bad13','A',500,[line('A-P',1,1)]),409,manager],
 [sale('bad14','A',500,[line('A-P',1,125),line('A-P',1,126)]),409,manager],
 [sale('bad15','A',500,[{entryCode:'A-P',units:1}]),400,manager]
 ]){await post(body,[status],auth);assert.equal(await snapshot(),before);}
await req('POST','/api/sale-lines',{lineCode:'forged',saleCode:'S1',entryCode:'A-P',units:1,snapshotPrice:1,subtotalMinor:1},[404,405,403]);assert.equal(await snapshot(),before);
await req('PATCH','/api/stock/A-P/price',{expected:125,priceMinor:175},[200]);
const reviewedBefore=await snapshot();await post(sale('STALE','A',200,[line('A-P',1,125)]),[409]);assert.equal(await snapshot(),reviewedBefore);
assert.equal((await post(sale('S2','A',200,[line('A-P',1,175)]),[201])).body.totalMinor,175);
assert.equal((await get('/api/sale-lines/'+lines[0].lineCode)).snapshotPrice,125);
const races=await Promise.all([post(sale('R1','R',500,[line('R-P',1),line('R-Q',1)]),[201]),post(sale('R2','R',500,[line('R-Q',1),line('R-P',1)]),[201])]);assert.ok(races.every(r=>r.body.totalMinor===355));
assert.equal((await get('/api/stock/R-P')).quantity,8);assert.equal((await get('/api/stock/R-Q')).quantity,8);
const last=await Promise.all(['L1','L2'].map(id=>post(sale(id,'L',200,[line('L-P',1)]),[201,409])));assert.deepEqual(last.map(r=>r.status).sort(),[201,409]);assert.equal((await get('/api/stock/L-P')).quantity,0);
const dupe=await Promise.all([1,2].map(()=>post(sale('DUP','R',200,[line('R-P',1)]),[201,409])));assert.deepEqual(dupe.map(r=>r.status).sort(),[201,409]);assert.equal((await get('/api/stock/R-P')).quantity,7);
console.log('COCOME_SCOPED_CASH_HTTP_PASS (local catalog + cash; no browser, card or offline claim)');
