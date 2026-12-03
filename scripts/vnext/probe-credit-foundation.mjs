import assert from 'node:assert/strict';
const base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(base&&new URL(base).hostname==='127.0.0.1'&&manager&&reader&&process.env.COCOME_DISPOSABLE==='yes');
async function req(method,path,body,statuses,credential=manager){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const t=await r.text();assert.ok(statuses.includes(r.status),method+' '+path+' '+r.status+' '+t.slice(0,200));return r.ok&&t?JSON.parse(t):null;
}
const create=(p,b,s=[201],c=manager)=>req('POST','/api/'+p,b,s,c);
const get=(p,c=manager)=>req('GET','/api/'+p,undefined,[200],c);
const branch={code:'TEST-1',name:'Synthetic branch'},customer={code:'FAKE-1',branchCode:branch.code,displayName:'Synthetic customer'},policy={code:'DRAFT-1',name:'Synthetic draft',installments:12,periodDays:30,rateBps:125};
for(const [p,b] of [['branches',branch],['customers',customer],['loan-policy-drafts',policy]]){
 assert.deepEqual(await create(p,b),b);
 assert.deepEqual(await get(p+'/'+b.code),b);
 assert.equal((await get(p)).total,1);
 await create(p,b,[409]);
 assert.deepEqual(await get(p+'/'+b.code,reader),b);
 await create(p,{...b,code:'DENIED'},[403],reader);
}
await create('customers',{...customer,code:'INVALID',branchCode:'ABSENT'},[400,409]);
await create('loan-policy-drafts',{...policy,code:'INVALID',installments:61},[400]);
await create('loan-policy-drafts',{...policy,code:'INVALID',rateBps:1001},[400]);
assert.equal((await get('customers')).total,1);
assert.equal((await get('loan-policy-drafts')).total,1);
await req('GET','/api/customers',undefined,[401],'');
await req('POST','/api/loans',{},[404],manager);
console.log('CREDIT_FOUNDATION_HTTP_PASS (synthetic registry only, FK, bounds, uniqueness, read/write grants; C01 PARTIAL, no loan commands)');
