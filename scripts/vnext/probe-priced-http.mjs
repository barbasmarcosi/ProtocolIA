import assert from 'node:assert/strict';
const base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(base&&manager&&reader&&process.env.COCOME_DISPOSABLE==='yes');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname));
async function req(method,path,body,allowed,auth=manager){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(auth?{authorization:auth}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();
 assert.ok(allowed.includes(r.status),method+' '+path+' expected '+allowed+' got '+r.status+' '+t.slice(0,300));
 return {status:r.status,body:r.ok&&t?JSON.parse(t):null};
}
const get=async p=>(await req('GET',p,undefined,[200])).body;
const catalog=(code,scopeCode,available,priceMinor)=>req('POST','/api/catalog',{code,scopeCode,available,priceMinor},[201]);
const line=(catalogCode,units)=>({catalogCode,units});
const sale=(number,scopeCode,tenderMinor,lines)=>({number,scopeCode,tenderMinor,lines});
const post=(body,codes,auth=manager)=>req('POST','/api/priced-documents',body,codes,auth);
const snapshot=async()=>JSON.stringify(await Promise.all(['/api/catalog?limit=50','/api/priced-documents?limit=50','/api/priced-lines?limit=50'].map(get)));
await catalog('A-P','A',10,125);await catalog('A-Q','A',8,230);await catalog('B-P','B',10,150);
await catalog('R-P','R',10,125);await catalog('R-Q','R',10,230);await catalog('L-P','L',1,125);
const a=(await post(sale('S1','A',500,[line('A-P',1),line('A-P',1),line('A-Q',1)]),[201])).body;
assert.deepEqual(a,{number:'S1',scopeCode:'A',tenderMinor:500,totalMinor:480,changeMinor:20});
assert.deepEqual(await get('/api/priced-documents/S1'),a);
assert.equal((await get('/api/catalog/A-P')).available,8);
assert.equal((await get('/api/catalog/A-Q')).available,7);
assert.equal((await get('/api/catalog/B-P')).available,10);
const lines=(await get('/api/priced-lines?limit=50')).items.filter(x=>x.documentNumber==='S1').sort((a,b)=>a.catalogCode.localeCompare(b.catalogCode));
assert.deepEqual(lines.map(({catalogCode,units,snapshotPrice,subtotalMinor})=>({catalogCode,units,snapshotPrice,subtotalMinor})),[{catalogCode:'A-P',units:2,snapshotPrice:125,subtotalMinor:250},{catalogCode:'A-Q',units:1,snapshotPrice:230,subtotalMinor:230}]);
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
 [sale('bad11','A',5000,[line('A-P',1),line('A-Q',99)]),409,manager]
 ]){await post(body,[status],auth);assert.equal(await snapshot(),before);}
await req('POST','/api/priced-lines',{lineCode:'forged',documentNumber:'S1',catalogCode:'A-P',units:1,snapshotPrice:1,subtotalMinor:1},[404,405,403]);
assert.equal(await snapshot(),before);
await req('PATCH','/api/catalog/A-P/price',{expected:125,priceMinor:175},[200]);
assert.equal((await post(sale('S2','A',200,[line('A-P',1)]),[201])).body.totalMinor,175);
assert.equal((await get('/api/priced-lines/'+lines[0].lineCode)).snapshotPrice,125);
const races=await Promise.all([post(sale('R1','R',500,[line('R-P',1),line('R-Q',1)]),[201]),post(sale('R2','R',500,[line('R-Q',1),line('R-P',1)]),[201])]);
assert.ok(races.every(r=>r.body.totalMinor===355));
assert.equal((await get('/api/catalog/R-P')).available,8);
assert.equal((await get('/api/catalog/R-Q')).available,8);
const last=await Promise.all(['L1','L2'].map(id=>post(sale(id,'L',200,[line('L-P',1)]),[201,409])));
assert.deepEqual(last.map(r=>r.status).sort(),[201,409]);assert.equal((await get('/api/catalog/L-P')).available,0);
const dupe=await Promise.all([1,2].map(()=>post(sale('DUP','R',200,[line('R-P',1)]),[201,409])));
assert.deepEqual(dupe.map(r=>r.status).sort(),[201,409]);assert.equal((await get('/api/catalog/R-P')).available,7);
console.log('PRICED_DOCUMENT_GENERATED_HTTP_PASS (local bounded cash; not full CoCoME UC1)');
