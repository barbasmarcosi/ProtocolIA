// F4 on the generated screens of examples/vnext/print-quotes: a clerk added to
// a shop by typing the account's username (accounts are not listed to other
// people; the server checks the name), a quote and its lines created from the
// screen with each line offering only what the line schema carries, the
// quote's moment shown in the reader's own time zone, a recomputation run from
// the record, and a field above the reader's level left out of the record.
// Each step is checked over HTTP. Requires Playwright with Chromium; runs
// against a generated app in a random disposable Compose project.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-print-quotes-browser.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const project='pia_quoteui_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-quoteui-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'quoteui_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'quoteui_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const run=(...args)=>spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),...args],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));}
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
const esc=t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
let started=false,browser;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  for(let i=0;;i++){try{if((await fetch(base+'/health')).status===200)break;}catch{}if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  const api=async(method,path,body,token)=>{
    const r=await fetch(base+path,{method,headers:{...(token?{Authorization:token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await r.text();return {status:r.status,data:text?JSON.parse(text):null};
  };
  browser=await chromium.launch();
  const errors=[];
  const open=async()=>{
    const page=await browser.newPage({viewport:{width:1280,height:900},locale:'es-AR',timezoneId:'America/Argentina/Buenos_Aires'});
    page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    page.token=null;page.on('request',r=>{const v=r.headers().authorization;if(typeof v==='string'&&/^(Bearer|Token) \S+$/.test(v))page.token=v;});
    await page.goto(base+'/',{waitUntil:'networkidle'});
    return page;
  };
  const section=(page,name)=>page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button',{name,exact:true}).click();
  const pick=async(scope,page,field,text)=>{
    await scope.getByTestId('create-'+field).click();
    await page.getByRole('option').filter({hasText:new RegExp('^\\s*'+esc(text)+'(\\s|\\d|$)','i')}).first().click();
  };
  const create=async(page,fill)=>{
    await page.getByTestId('open-create').click();
    const dialog=page.getByTestId('create-dialog');await dialog.waitFor();
    await fill(dialog);
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  };
  const signUp=async(page,name)=>{
    await page.getByTestId('account-signup-open').click();
    await page.getByTestId('account-signup').waitFor();
    await page.getByTestId('signup-username').fill(name);
    await page.getByTestId('signup-email').fill(name+'@quotes.test');
    await page.getByTestId('signup-password').fill('pass-'+name+'-1234');
    await page.getByTestId('signup-submit').click();
    await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
  };
  const mia=await open();await signUp(mia,'mia');
  const leo=await open();await signUp(leo,'leo');
  await section(mia,'Imprentas');
  await create(mia,async d=>{await d.getByTestId('create-name').fill('Centro');});
  const shop=(await api('GET','/api/shops',undefined,mia.token)).data.items[0];
  assert.equal(shop.name,'Centro');
  // Accounts are not listed to other people: the clerk is named by username.
  await section(mia,'Equipo');
  await create(mia,async d=>{
    await pick(d,mia,'shop','Centro');
    const clerk=d.getByTestId('create-clerk');
    assert.equal(await clerk.evaluate(e=>e.tagName),'INPUT','a typed username, not a list of accounts');
    await clerk.fill('leo');
    await pick(d,mia,'role','clerk');
  });
  assert.deepEqual((await api('GET','/api/desks',undefined,mia.token)).data.items.map(x=>[x.clerk,x.role]),[['leo','clerk']]);
  await section(mia,'Materiales');
  await create(mia,async d=>{await pick(d,mia,'shop','Centro');await d.getByTestId('create-name').fill('Cartulina');
    await pick(d,mia,'unit','sheet');await d.getByTestId('create-price').fill('120');await pick(d,mia,'active','Sí');});
  const card=(await api('GET','/api/materials',undefined,mia.token)).data.items[0];
  // The clerk writes a quote of two lines; a line offers its material,
  // quantity and unit only, never its identity or its derived amount.
  await leo.reload({waitUntil:'networkidle'});
  if(await leo.getByTestId('account-login-open').count())await leo.getByTestId('account-login-open').click();
  if(await leo.getByTestId('username').count()){
    await leo.getByTestId('username').fill('leo');await leo.getByTestId('password').fill('pass-leo-1234');
    await leo.getByTestId('login-submit').click();await leo.getByRole('button',{name:'Cerrar sesión'}).waitFor();
  }
  await section(leo,'Presupuestos');
  await create(leo,async d=>{
    await pick(d,leo,'shop','Centro');await d.getByTestId('create-customer').fill('Club');
    let row=d.getByTestId('detail-row-0');
    const offered=await row.locator('[data-testid^="create-"]').evaluateAll(es=>es.map(e=>e.dataset.testid).sort());
    assert.deepEqual(offered,['create-material','create-quantity','create-unit']);
    await pick(row,leo,'material','Cartulina');await row.getByTestId('create-quantity').fill('10');await pick(row,leo,'unit','sheet');
    await d.getByTestId('add-detail-row').click();row=d.getByTestId('detail-row-1');
    await pick(row,leo,'material','Cartulina');await row.getByTestId('create-quantity').fill('2');await pick(row,leo,'unit','sheet');
  });
  const quote=(await api('GET','/api/quotes',undefined,leo.token)).data.items[0];
  assert.equal(quote.total,'1440.00');
  assert.equal(quote.lineCount,undefined,'a clerk does not get the managers\' figure');
  // The record shows the moment in the reader's zone and leaves out what the
  // reader may not see.
  await leo.getByTestId('open-detail-'+quote.id).click();
  const detail=leo.getByTestId('detail-dialog');await detail.waitFor();
  const shown=await detail.locator('time').first().getAttribute('datetime');
  assert.equal(shown,quote.quotedAt);
  // Chromium and Node may space the time with different blanks (U+202F, U+00A0).
  const plain=t=>t.replace(/[\s\u00a0\u202f]+/g,' ').trim();
  assert.equal(plain(await detail.locator('time').first().innerText()),
    plain(new Date(quote.quotedAt).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Buenos_Aires'})));
  assert.equal(await detail.getByText('Line count',{exact:true}).count(),0,'no row for a field above the reader');
  await leo.keyboard.press('Escape');
  // A new price, then the quote's value recomputed from its record.
  assert.equal((await api('PUT','/api/materials/'+card.id+'/price',{price:'150'},mia.token)).status,200);
  await section(mia,'Presupuestos');
  await mia.getByTestId('open-detail-'+quote.id).click();
  await mia.getByTestId('detail-dialog').waitFor();
  assert.ok(await mia.getByTestId('detail-dialog').getByText('Line count',{exact:true}).count()>=1,'a manager sees the figure');
  await mia.getByTestId('recompute').click();
  await mia.getByText('Operación realizada correctamente.').waitFor();
  const revalued=(await api('GET','/api/quotes/'+quote.id,undefined,mia.token)).data;
  assert.deepEqual([revalued.total,revalued.currentValue],['1440.00','1800.00']);
  assert.deepEqual(errors,[]);
  console.log('PRINT_QUOTES_BROWSER_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(browser)await browser.close();
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
