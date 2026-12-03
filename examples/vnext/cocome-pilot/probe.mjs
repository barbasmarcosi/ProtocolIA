import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
// Disposable instance only; no seed or mutation against production.
const base = process.env.COCOME_URL;
const auth = process.env.COCOME_AUTH;
if (!base || !auth || process.env.COCOME_DISPOSABLE !== 'yes') throw new Error('Set COCOME_URL, COCOME_AUTH and COCOME_DISPOSABLE=yes for an isolated test app');
const url = new URL(base);
if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw new Error('Local disposable endpoint only');
const tag = randomUUID().slice(0, 12);
const a = 'A-'+tag, b = 'B-'+tag, x = 'X-'+tag, y = 'Y-'+tag;
async function request(method, path, body, statuses, authorization = auth) {
  const response = await fetch(new URL(path,url), {
    method, headers: { 'content-type':'application/json', ...(authorization ? {authorization} : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect:'error', signal:AbortSignal.timeout(10000)
  });
  assert.ok(statuses.includes(response.status), method+' '+path+' returned '+response.status);
  return response.status === 204 ? null : await response.json();
}
const get = p => request('GET',p,undefined,[200]);
const stock = (entryCode,storeCode) => ({entryCode,storeCode,productCode:'P-'+tag,description:'Test product',quantity:10,priceMinor:125});
await request('POST','/api/stores',{code:a,name:'Store A'},[201]);
await request('POST','/api/stores',{code:b,name:'Store B'},[201]);
await request('POST','/api/stock',stock(x,a),[201]);
await request('POST','/api/stock',stock(y,b),[201]);
const path = '/api/stock/'+x, price = path+'/price';
const list = await get('/api/stock/search?storeCode='+encodeURIComponent(a));
assert.equal(list.total,1);
assert.deepEqual(list.items.map(i=>i.entryCode),[x]);
const updated = await request('PATCH',price,{expected:125,priceMinor:175},[200]);
assert.equal(updated.priceMinor,175);
assert.equal((await get(path)).priceMinor,175);
assert.equal((await get('/api/stock/'+y)).priceMinor,125);
await request('PATCH',price,{expected:125,priceMinor:190},[409]);
await request('PATCH',price,{expected:175,priceMinor:0},[400]);
await request('PATCH',price,{expected:175,priceMinor:200},[401],'');
assert.equal((await get(path)).priceMinor,175);
assert.equal((await get(path)).quantity,10);
console.log('COCOME_B0_STOCK_PRICE_HTTP_PASS (partial C10/C12 only; not native CoCoME tests)');
