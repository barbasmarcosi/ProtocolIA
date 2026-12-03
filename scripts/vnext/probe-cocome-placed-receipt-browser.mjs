import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(base&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const t=await r.text();assert.equal(r.status,method==='POST'?201:200,t.slice(0,300));return JSON.parse(t);
}
const placement=await req('POST','/api/placements',{batchCode:'BROWSER-RC',storeCode:'A',lines:[{product:'P',units:2},{product:'Q',units:3}]});
const order=placement.items[0],beforeP=(await req('GET','/api/stock/A-P')).quantity,beforeQ=(await req('GET','/api/stock/A-Q')).quantity;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  const [username,password]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(username);await p.getByTestId('password').fill(password);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'Recepciones',exact:true}).click();await p.getByRole('heading',{name:/Registros/}).waitFor();return p;
 }
 const page=await login(auth),errors=[];page.on('pageerror',e=>errors.push(e.message));const t=n=>page.getByTestId(n);
 await t('receipt-order').fill(order.code);await t('receipt-load').click();await t('receipt-confirm').waitFor();
 assert.match(await t('frozen-receipt-panel').innerText(),/Colocada:/);assert.match(await t('frozen-receipt-panel').innerText(),/2 unidades/);assert.match(await t('frozen-receipt-panel').innerText(),/3 unidades/);
 assert.equal(await t('receipt-submit').isEnabled(),false);assert.equal((await req('GET','/api/stock/A-P')).quantity,beforeP);
 await t('receipt-confirm').check();const id=await t('receipt-id').textContent();await t('receipt-submit').click();await t('receipt-success').waitFor();
 const journal=await req('GET','/api/receipts/'+id);assert.equal(journal.orderCode,order.code);assert.ok(Date.parse(journal.receivedAt)>=Date.parse(order.orderedAt));assert.equal(Object.hasOwn(journal,'reviewedVersion'),false);
 assert.equal((await req('GET','/api/stock/A-P')).quantity,beforeP+2);assert.equal((await req('GET','/api/stock/A-Q')).quantity,beforeQ+3);
 for(const credential of [reader,scoped]){const p=await login(credential);assert.equal(await p.getByTestId('frozen-receipt-panel').count(),0);}
 assert.deepEqual(errors,[]);console.log('COCOME_PLACED_RECEIPT_BROWSER_PASS (review immutable placed order and persisted journal)');
}finally{await browser.close();}
