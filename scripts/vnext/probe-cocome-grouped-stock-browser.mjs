import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,scoped=process.env.COCOME_SCOPED_AUTH;
const integrated=process.env.COCOME_ENTERPRISE_INTEGRATED==='yes';
assert.ok(base&&auth&&reader&&scoped&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  const [username,password]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(username);await p.getByTestId('password').fill(password);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();return p;
 }
 const page=await login(reader),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByRole('button',{name:'Empresas',exact:true}).click();
 const t=n=>page.getByTestId(n);
 async function load(code){
  await t('grouped-stock-code').fill(code);await t('grouped-stock-load').click();
  await t('grouped-stock-enterprise').filter({hasText:code}).waitFor();
 }
 async function expected(code,offset=0){
  const r=await fetch(new URL('/api/enterprises/'+code+'/stock-report?limit=25&offset='+offset,base),{headers:{authorization:reader},signal:AbortSignal.timeout(15000)});assert.equal(r.status,200);return r.json();
 }
 async function verify(code,offset=0){
  const x=await expected(code,offset);assert.equal(await t('grouped-stock-total').textContent(),x.total);
  const rows=await t('grouped-stock-results').locator('tbody tr').all();assert.equal(rows.length,x.items.length);
  for(let i=0;i<rows.length;i++)assert.deepEqual(await rows[i].locator('td').allTextContents(),[x.items[i].product,x.items[i].units]);
 }
 await load('E1');await verify('E1');
 if(!integrated){
  assert.equal(await t('grouped-stock-total').textContent(),'58');
  assert.equal(await t('grouped-stock-results').getByRole('row').filter({hasText:'2150000000'}).count(),1);
  await t('grouped-stock-next').click();await t('grouped-stock-page').filter({hasText:'Página 2'}).waitFor();await verify('E1',25);
  await t('grouped-stock-next').click();await t('grouped-stock-page').filter({hasText:'Página 3'}).waitFor();await verify('E1',50);
  assert.equal(await t('grouped-stock-next').isEnabled(),false);
  await t('grouped-stock-prev').click();await t('grouped-stock-page').filter({hasText:'Página 2'}).waitFor();await verify('E1',25);
 }
 await load('E2');await verify('E2');
 if(!integrated){assert.match(await t('grouped-stock-results').innerText(),/999/);await load('EMPTY');await t('grouped-stock-empty').waitFor();assert.equal(await t('grouped-stock-total').textContent(),'0');}
 await t('grouped-stock-code').fill('ABSENT');await t('grouped-stock-load').click();await t('grouped-stock-error').waitFor();assert.equal(await t('grouped-stock-results').count(),0);
 const restricted=await login(scoped);
 if(!integrated)await restricted.getByRole('button',{name:'Empresas',exact:true}).click();
 assert.equal(await restricted.getByTestId('grouped-stock-panel').count(),0);
 assert.deepEqual(errors,[]);
 console.log('COCOME_ENTERPRISE_REPORT_BROWSER_PASS (read-only user, exact values, scope change and denied UI)');
}finally{await browser.close();}
