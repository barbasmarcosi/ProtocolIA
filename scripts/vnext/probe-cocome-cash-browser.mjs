import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(base&&auth&&reader&&process.env.COCOME_DISPOSABLE==='yes');
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname));
async function api(method,path,body,status=200){
 const r=await fetch(new URL(path,base),{method,headers:{authorization:auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.equal(r.status,status,method+' '+path+' '+text.slice(0,300));return JSON.parse(text);
}
await api('POST','/api/stores',{code:'WEB',name:'Browser store',...(process.env.COCOME_ENTERPRISE_INTEGRATED==='yes'?{enterpriseCode:'E1'}:{})},201);
for(const [entryCode,productCode,priceMinor] of [['WEB-P','P',125],['WEB-Q','Q',230]])
 await api('POST','/api/stock',{entryCode,storeCode:'WEB',productCode,description:'Browser '+productCode,quantity:10,priceMinor},201);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 async function login(p,header){
  const [username,password]=Buffer.from(header.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(username);await p.getByTestId('password').fill(password);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'Sales',exact:true}).click();
 }
 await login(page,auth);
 const test=id=>page.getByTestId(id);
 const scan=async code=>{await test('priced-code').fill(code);await test('priced-add').click();};
 const expectText=async(id,value)=>{await page.waitForFunction(({id,value})=>document.querySelector('[data-testid="'+id+'"]')?.textContent?.includes(value),{id,value});};
 await test('priced-scope').fill('WEB');await test('priced-start').click();
 await scan('NOT-FOUND');await expectText('priced-message','Código no encontrado');await expectText('priced-total','0');
 await scan('P');await expectText('priced-total','125');
 await scan('P');await expectText('priced-total','250');
 await scan('Q');await expectText('priced-total','480');
 await test('priced-finish').click();await test('priced-tender').fill('500');
 const id=await test('priced-id').textContent();await test('priced-commit').click();
 await expectText('priced-receipt-total','480');await expectText('priced-receipt-change','20');
 assert.equal((await api('GET','/api/sales/'+id)).totalMinor,480);
 assert.equal((await api('GET','/api/stock/WEB-P')).quantity,8);
 assert.equal((await api('GET','/api/stock/WEB-Q')).quantity,9);
 assert.equal((await api('GET','/api/sale-lines/search?saleCode='+id)).total,2);
 // A real price change between scanning and committing must not alter any stock or create a sale.
 await test('priced-new').click();await test('priced-start').click();await scan('P');await expectText('priced-total','125');
 await api('PATCH','/api/stock/WEB-P/price',{expected:125,priceMinor:175});
 await test('priced-finish').click();await test('priced-tender').fill('200');
 const stale=await test('priced-id').textContent();await test('priced-commit').click();await expectText('priced-message','Conflicto');
 assert.equal((await api('GET','/api/stock/WEB-P')).quantity,8);
 const absent=await fetch(new URL('/api/sales/'+stale,base),{headers:{authorization:auth}});assert.equal(absent.status,404);
 await test('priced-verify').click();await test('priced-review').click();await expectText('priced-total','175');
 await test('priced-finish').click();await test('priced-tender').fill('200');await test('priced-commit').click();await expectText('priced-receipt-total','175');await expectText('priced-receipt-change','25');
 assert.equal((await api('GET','/api/stock/WEB-P')).quantity,7);
 assert.equal((await api('GET','/api/sales/'+stale)).totalMinor,175);
 await page.getByRole('button',{name:'Stock',exact:true}).click();
 const filters=page.getByTestId('query-filters');
 await filters.locator('summary').click();
 await filters.getByLabel('Sucursal',{exact:true}).fill('WEB');
 await filters.getByLabel('Existencias',{exact:true}).fill('7');
 const filtered=page.waitForResponse(r=>r.url().includes('/api/stock/search?')&&new URL(r.url()).searchParams.get('maxQuantity')==='7');
 await filters.getByRole('button',{name:'Filtrar',exact:true}).click();assert.equal((await filtered).status(),200);
 await page.getByRole('row').filter({hasText:'WEB-P'}).waitFor();
 assert.equal(await page.getByRole('row').filter({hasText:'WEB-Q'}).count(),0);
 assert.equal(await page.getByRole('columnheader',{name:'Existencias',exact:true}).count(),1);
 assert.match(await page.getByRole('row').filter({hasText:'WEB-P'}).innerText(),/\b7\b/);
 console.log('COCOME_STOCK_REPORT_BROWSER_PASS (selected store, threshold filter; no enterprise aggregate)');
 const readPage=await browser.newPage();await login(readPage,reader);
 await readPage.getByRole('heading',{name:/Registros/}).waitFor();
 assert.equal(await readPage.getByTestId('priced-panel').count(),0);
 assert.deepEqual(errors,[]);
 console.log('COCOME_LOCAL_CASH_BROWSER_PASS (bounded browser checkout and receipt; no card/offline/hardware)');
}finally{await browser.close();}
