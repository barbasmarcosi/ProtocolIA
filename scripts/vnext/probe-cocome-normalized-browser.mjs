import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(base&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
async function req(method,path,body){const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const t=await r.text();assert.equal(r.status,method==='POST'?201:200,t.slice(0,300));return JSON.parse(t);}
const get=p=>req('GET',p);
const qty=async id=>(await get('/api/stock/'+id)).quantity;
// Only fixture setup through HTTP; every business operation below uses the UI.
await req('POST','/api/stores',{code:'UI-CROSS',enterpriseCode:'E1',name:'UI-CROSS'});
for(const [productCode,quantity] of [['P',1],['R',0]])await req('POST','/api/stock',{entryCode:'UI-'+productCode,storeCode:'UI-CROSS',productCode,description:productCode,quantity,minStock:5,maxStock:20,priceMinor:125});
const before=await get('/api/enterprises/E1/completed-order-duration');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){const page=await browser.newPage({viewport:{width:390,height:844}});page.on('pageerror',e=>errors.push(e.message));const [u,p]=Buffer.from(credential.slice(6),'base64').toString().split(':');await page.goto(base);await page.getByTestId('username').fill(u);await page.getByTestId('password').fill(p);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.getByRole('heading',{name:/Registros/}).waitFor();return page;}
 const page=await login(auth),t=n=>page.getByTestId(n);
 const nav=async name=>page.getByRole('button',{name,exact:true}).click();
 await nav('Pedidos colocados');await t('placement-panel').waitFor();
 await t('placement-scope').fill('UI-CROSS');await t('placement-start').click();
 await t('placement-product-P').waitFor();assert.equal(await t('placement-low').count(),2);
 for(const [product,units] of [['P','4'],['R','2']]){const row=t('placement-product-'+product);await row.getByRole('spinbutton',{name:'Cantidad '+product}).fill(units);await row.getByRole('button',{name:'Agregar '+product,exact:true}).click();}
 const batch=await t('placement-batch').textContent();await t('placement-submit').click();await t('placement-success').waitFor();
 assert.equal(await t('placement-order').count(),2);
 const persisted=(await get('/api/placed-orders/search?batchCode='+batch)).items;
 assert.deepEqual(persisted.map(x=>x.supplierCode).sort(),['S1','S2']);assert.equal(await qty('UI-P'),1);assert.equal(await qty('UI-R'),0);
 const order=persisted.find(x=>x.supplierCode==='S1');assert.ok(await t('placement-order-id').filter({hasText:order.code}).count());
 await nav('Recepciones');await t('receipt-order').fill(order.code);await t('receipt-load').click();await t('receipt-confirm').check();
 await t('receipt-submit').click();await t('receipt-success').waitFor();assert.equal(await qty('UI-P'),5);assert.equal(await qty('UI-R'),0);
 await nav('Sales');await t('priced-scope').fill('UI-CROSS');await t('priced-start').click();
 for(let i=1;i<=2;i++){await t('priced-code').fill('P');await t('priced-add').click();await t('priced-total').filter({hasText:new RegExp('^'+125*i+'$')}).waitFor();}
 const saleId=await t('priced-id').textContent();await t('priced-finish').click();await t('priced-tender').fill('300');await t('priced-commit').click();await t('priced-receipt').waitFor();
 assert.equal(await t('priced-receipt-total').textContent(),'250');assert.equal(await t('priced-receipt-change').textContent(),'50');
 assert.equal(await qty('UI-P'),3);assert.equal(await qty('UI-R'),0);
 assert.equal((await get('/api/sales/'+saleId)).totalMinor,250);
 const lines=(await get('/api/sale-lines/search?saleCode='+saleId)).items;assert.deepEqual(lines.map(x=>[x.entryCode,x.units,x.snapshotPrice]),[['UI-P',2,125]]);
 await nav('Empresas');await t('duration-code').fill('E1');await t('duration-load').click();await t('duration-results').waitFor();
 const after=await get('/api/enterprises/E1/completed-order-duration');
 assert.equal(BigInt(after.items.find(x=>x.supplier==='S1').sampleCount),BigInt(before.items.find(x=>x.supplier==='S1').sampleCount)+1n);
 assert.equal(after.items.find(x=>x.supplier==='S2').sampleCount,before.items.find(x=>x.supplier==='S2').sampleCount);
 for(const credential of [reader,scoped]){const p=await login(credential);await p.getByRole('button',{name:'Pedidos colocados',exact:true}).click();assert.equal(await p.getByTestId('placement-panel').count(),0);}
 assert.deepEqual(errors,[]);
 console.log('COCOME_NORMALIZED_FULL_BROWSER_PASS (mobile catalog, low-stock indicator, grouped order, receipt, cash sale, persisted stock and delivery report)');
}finally{await browser.close();}
