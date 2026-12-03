import assert from 'node:assert/strict';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH;
assert.ok(auth&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body,status=200,tag){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json',...(tag?{'If-Match':tag}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});
 const t=await r.text();assert.equal(r.status,status,method+' '+path+' '+t.slice(0,300));return r.ok&&t?JSON.parse(t):null;
}
const get=p=>req('GET',p),post=(p,b)=>req('POST',p,b,201);
const report=code=>get('/api/enterprises/'+code+'/stock-report?limit=50');
const units=async(code,product)=>(await report(code)).items.find(x=>x.product===product)?.units;
await post('/api/stores',{code:'A2',enterpriseCode:'E1',name:'Second E1 store'});
await post('/api/stock',{entryCode:'A2-P',storeCode:'A2',productCode:'P',description:'P',quantity:13,priceMinor:125});
const a=await get('/api/stock/A-P'),b=await get('/api/stock/B-P');
const first=BigInt(await units('E1','P')),second=await units('E2','P');
assert.equal(first,BigInt(a.quantity)+13n);assert.equal(second,String(b.quantity));
const order={code:'REPORT-ORDER',storeCode:'A',supplierCode:'S1',title:'Composed report',lines:[{lineCode:'REPORT-LINE',product:'P',units:5}]};
await post('/api/orders',order);await req('POST','/api/orders/REPORT-ORDER/close',undefined,200,'"1"');
assert.equal(await units('E1','P'),String(first),'Draft/close must not alter aggregate');
const frozen=await get('/api/orders/REPORT-ORDER');
const receipt={receiptCode:'REPORT-RC',orderCode:'REPORT-ORDER',reviewedVersion:frozen.documentVersion,confirmation:'complete'};
const sale={saleCode:'REPORT-SALE',storeCode:'A',tenderMinor:500,lines:[{entryCode:'A-P',units:2,expectedPriceMinor:a.priceMinor}]};
const [r,s]=await Promise.all([post('/api/receipts',receipt),post('/api/sales',sale)]);
assert.equal(r.orderCode,'REPORT-ORDER');assert.equal(s.totalMinor,2*a.priceMinor);
assert.equal(await units('E1','P'),String(first+3n));assert.equal(await units('E2','P'),second);
assert.equal((await get('/api/stock/A-P')).quantity,a.quantity+3);
await req('POST','/api/receipts',{...receipt,receiptCode:'REPORT-DUP'},409);
assert.equal(await units('E1','P'),String(first+3n));
await req('POST','/api/stores',{code:'ORPHAN',enterpriseCode:'MISSING',name:'Orphan'},409);
console.log('COCOME_ENTERPRISE_COMPOSED_HTTP_PASS (actual concurrent sale/receipt reflected in enterprise report)');
