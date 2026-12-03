import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
assert.ok(base&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [username,password]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(username);await p.getByTestId('password').fill(password);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();
  await p.getByRole('button',{name:'Empresas',exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();return p;
 }
 const page=await login(reader),t=n=>page.getByTestId(n);
 await t('duration-panel').waitFor();
 const conf=await fetch(new URL('/protocolia-ui.json',base),{headers:{authorization:reader}}).then(r=>r.json());
 const op=conf.resources.find(r=>r.operations.completedOrderDurationPage).operations.completedOrderDurationPage;
 assert.deepEqual(op.requiredRead,['enterprises.read','stores.read','suppliers.read','placements.read','receipts.read']);
 const path=id=>op.path.replace(/\{[^}]+\}/g,encodeURIComponent(id));
 async function expected(id,limit,offset){
  const r=await fetch(new URL(path(id)+'?limit='+limit+'&offset='+offset,base),{headers:{authorization:reader},signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,200);return r.json();
 }
 async function load(id,limit=25){
  await t('duration-code').fill(id);await t('duration-limit').selectOption(String(limit));await t('duration-load').click();
  await t('duration-scope').filter({hasText:id}).waitFor();
 }
 async function verify(id,limit,offset){
  const x=await expected(id,limit,offset);
  assert.equal(await t('duration-total').textContent(),x.total);
  if(!x.items.length){await t('duration-empty').waitFor();assert.equal(await t('duration-results').count(),0);return;}
  const rows=await t('duration-results').locator('tbody tr').all();
  assert.equal(rows.length,x.items.length);
  for(let i=0;i<rows.length;i++){
   const item=x.items[i];assert.deepEqual(await rows[i].locator('td').allTextContents(),[item.supplier,item.sampleCount,item.elapsedMicroseconds,item.averageSeconds]);
  }
 }
 await load('E1',1);await verify('E1',1,0);assert.equal(await t('duration-prev').isEnabled(),false);
 await t('duration-next').click();await t('duration-page').filter({hasText:'Página 2'}).waitFor();await verify('E1',1,1);
 assert.equal(await t('duration-next').isEnabled(),false);
 await t('duration-prev').click();await t('duration-page').filter({hasText:'Página 1'}).waitFor();await verify('E1',1,0);
 await t('duration-refresh').click();await t('duration-scope').filter({hasText:'E1'}).waitFor();await verify('E1',1,0);
 await load('D4');await verify('D4',25,0);
 assert.deepEqual(await t('duration-results').locator('tbody tr').first().locator('td').allTextContents(),['S1','1','1000001','1.000001']);
 await load('D2');await verify('D2',25,0);
 await load('D3');await verify('D3',25,0);
 await t('duration-code').fill('ABSENT');await t('duration-load').click();await t('duration-error').waitFor();
 assert.match(await t('duration-error').textContent(),/No se encontró/);assert.equal(await t('duration-results').count(),0);
 await t('duration-code').fill('D1');await t('duration-load').click();await t('duration-error').waitFor();
 assert.match(await t('duration-error').textContent(),/fechas inconsistentes/);assert.equal(await t('duration-results').count(),0);
 await load('E1');await verify('E1',25,0);
 await page.getByRole('button',{name:'Stores',exact:true}).click();
 await page.getByRole('button',{name:'Empresas',exact:true}).click();await t('duration-panel').waitFor();
 assert.equal(await t('duration-results').count(),0);
 const restricted=await login(scoped);assert.equal(await restricted.getByTestId('duration-panel').count(),0);
 assert.deepEqual(errors,[]);
 console.log('COCOME_COMPLETED_ORDER_DURATION_BROWSER_PASS (mobile reader, exact microseconds, paging, refresh, scope, 404/409 recovery, restricted grants)');
}finally{await browser.close();}
