import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(base&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function api(method,path,body,status=200,tag){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json',...(tag?{'If-Match':tag}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const t=await r.text();assert.equal(r.status,status,t.slice(0,300));return r.ok&&t?JSON.parse(t):null;
}
await api('POST','/api/orders',{code:'WEB-RC',storeCode:'A',supplierCode:'S1',title:'Browser receipt',lines:[{lineCode:'WEB-RC-P',product:'P',units:2},{lineCode:'WEB-RC-Q',product:'Q',units:3}]},201);
await api('POST','/api/orders/WEB-RC/close',undefined,200,'"1"');
const beforeP=(await api('GET','/api/stock/A-P')).quantity,beforeQ=(await api('GET','/api/stock/A-Q')).quantity;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  const [username,password]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(username);await p.getByTestId('password').fill(password);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'Recepciones',exact:true}).click();
  return p;
 }
 const page=await login(auth),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const t=n=>page.getByTestId(n);
 await t('receipt-order').fill('O2');await t('receipt-load').click();await page.waitForFunction(()=>document.querySelector('[data-testid="receipt-message"]')?.textContent.includes('cerrada'));
 await t('receipt-order').fill('WEB-RC');await t('receipt-load').click();await t('receipt-confirm').waitFor();
 assert.equal(await t('receipt-submit').isEnabled(),false);
 assert.match(await t('frozen-receipt-panel').innerText(),/2 unidades/);
 assert.match(await t('frozen-receipt-panel').innerText(),/3 unidades/);
 assert.equal((await api('GET','/api/stock/A-P')).quantity,beforeP);
 await t('receipt-confirm').check();const id=await t('receipt-id').textContent();
 await t('receipt-submit').click();await t('receipt-success').waitFor();
 assert.equal((await api('GET','/api/receipts/'+id)).orderCode,'WEB-RC');
 assert.equal((await api('GET','/api/stock/A-P')).quantity,beforeP+2);
 assert.equal((await api('GET','/api/stock/A-Q')).quantity,beforeQ+3);
 await t('receipt-new').click();await t('receipt-order').fill('WEB-RC');await t('receipt-load').click();await t('receipt-confirm').check();await t('receipt-submit').click();await t('receipt-verify').waitFor();
 assert.equal((await api('GET','/api/stock/A-P')).quantity,beforeP+2);
 for(const credential of [reader,scoped]){const p=await login(credential);await p.getByRole('heading',{name:/Registros/}).waitFor();assert.equal(await p.getByTestId('frozen-receipt-panel').count(),0);}
 assert.deepEqual(errors,[]);
 console.log('COCOME_RECEIPT_BROWSER_PASS (physical confirmation, immutable receipt, duplicate conflict and privilege gate)');
}finally{await browser.close();}
