import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
assert.ok(process.env.S9_BROWSER_TOOLS,'Use isolated pinned browser tools');
const {chromium}=createRequire(join(resolve(process.env.S9_BROWSER_TOOLS),'package.json'))('playwright');
// Supplemental smoke check for a freshly generated coffee-round1 app.
// Uses a disposable Compose project. Never targets an existing deployment.
const [app]=process.argv.slice(2);
assert.ok(app,'Pass a generated coffee-round1 app directory');
const root=resolve(app);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'CoffeePartial');
const freePort=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
 const scratch=mkdtempSync(join(tmpdir(),'pia-coffee-ui-')),project='pia_actions_'+randomBytes(7).toString('hex');
 const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'coffee_ui_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'coffee_ui_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(await freePort())};
 const envFile=join(scratch,'env');writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 const auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 const docker=(...args)=>{const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024});assert.equal(r.status,0,'Compose '+args[0]+' failed');};
 const request=async(method,path,body)=>{const r=await fetch(base+path,{method,headers:{authorization:auth,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,data:r.status===204?null:await r.json()};};
 let browser,started=false;
 try{
  started=true;docker('up','--detach','--build');
  let healthy=false;for(let i=0;i<120;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy,'Generated app not healthy');
  for(const name of ['coffee','milk'])assert.equal((await request('POST','/api/ingredients',{name,units:20})).status,201);
  assert.equal((await request('POST','/api/recipes',{code:'seed',price:5,lines:[{lineCode:'seed-coffee',ingredient:'coffee',units:2}]})).status,201);
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  assert.equal((await request('POST','/api/recipes',{code:'second',price:8,lines:[{lineCode:'second-milk',ingredient:'milk',units:1}]})).status,201);
  const reader=await browser.newPage({viewport:{width:390,height:844}});
  reader.setDefaultTimeout(6000);
  await reader.goto(base);
  await reader.getByTestId('username').fill(env.PROTOCOLIA_READER_USERNAME);
  await reader.getByTestId('password').fill(env.PROTOCOLIA_READER_PASSWORD);
  await reader.getByRole('button',{name:'Entrar',exact:true}).click();
  await reader.getByTestId('open-detail-coffee').waitFor();
  assert.equal(await reader.getByTestId('open-atomicBatchIncrement').count(),0);
  await reader.getByRole('navigation').getByRole('button',{name:'Recipes',exact:true}).click();
  await reader.getByTestId('open-detail-seed').waitFor();
  for(const op of ['ownedCollectionDelete','atomicRelatedDecrement'])
    assert.equal(await reader.getByTestId('open-'+op).count(),0);
  await reader.getByTestId('open-detail-seed').click();
  await reader.getByTestId('detail-dialog').waitFor();
  assert.equal(await reader.getByTestId('open-ownedCollectionReplace').count(),0);
  await reader.close();
  console.log('READER_OK');

  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  const failures=[];page.on('pageerror',err=>failures.push(err.message));
  await page.goto(base);
  await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
  await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  const nav=name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
  const start=async kind=>{
    await page.getByTestId('open-'+kind).waitFor();
    const overflow=await page.locator('.records-heading .toolbar').evaluate(el=>el.scrollWidth-el.clientWidth);
    assert.ok(overflow<=1,kind+' mobile toolbar overflow: '+overflow);
    await page.getByTestId('open-'+kind).click();
    return page.getByTestId('dialog-'+kind);
  };
  const button=(dialog,name)=>dialog.getByRole('button',{name,exact:true}).click();
  const stock=async()=>Object.fromEntries((await request('GET','/api/ingredients?limit=50&offset=0')).data.items.map(x=>[x.name,x.units]));
  const d=await start('atomicBatchIncrement');
  await d.getByLabel('Sumar a coffee').fill('0');
  await d.getByLabel('Sumar a milk').fill('7');
  await button(d,'Revisar');await d.getByRole('alert').waitFor();
  assert.deepEqual(await stock(),{coffee:20,milk:20});
  await d.getByLabel('Sumar a coffee').fill('4');
  await button(d,'Revisar');await button(d,'Confirmar');
  await d.getByRole('status').waitFor();await button(d,'Cerrar');
  assert.deepEqual(await stock(),{coffee:24,milk:27});
  console.log('BATCH_OK');
  await nav('Recipes');
  const pay=await start('atomicRelatedDecrement');
  await pay.getByRole('radio',{name:/seed/}).check();
  await pay.getByTestId('supplied-amount').fill('3');
  await button(pay,'Revisar');await button(pay,'Confirmar');
  assert.match(await pay.getByRole('alert').innerText(),/Devolución: 3/);
  assert.deepEqual(await stock(),{coffee:24,milk:27});
  await pay.getByTestId('supplied-amount').fill('9');
  await button(pay,'Revisar');await button(pay,'Confirmar');
  assert.match(await pay.getByRole('status').innerText(),/4$/);
  await button(pay,'Cerrar');
  assert.deepEqual(await stock(),{coffee:22,milk:27});
  console.log('CONSUME_OK');
  const edit=page.getByTestId('create-dialog');
  const openEdit=async()=>{
    await page.getByTestId('open-detail-seed').click();
    await page.getByTestId('open-ownedCollectionReplace').click();
    await edit.waitFor();
    assert.equal(await edit.getByTestId('create-code').count(),0);
    assert.equal(await edit.getByTestId('detail-row-1').count(),0);
    assert.equal(await edit.getByTestId('create-lineCode').inputValue(),'seed-coffee');
    assert.match(await edit.getByTestId('create-ingredient').innerText(),/coffee/i);
  };
  await openEdit();
  assert.equal(await edit.getByTestId('create-price').inputValue(),'5');
  assert.equal(await edit.getByTestId('create-units').inputValue(),'2');
  await edit.getByTestId('create-price').fill('7');
  await edit.getByTestId('create-units').fill('3');
  await button(edit,'Guardar cambios');
  await edit.waitFor({state:'hidden'});
  assert.equal((await request('GET','/api/recipes/seed')).data.price,7);
  assert.equal((await request('GET','/api/recipe-ingredients/seed-coffee')).data.units,3);
  assert.equal((await request('GET','/api/recipe-ingredients/second-milk')).data.units,1);
  await openEdit();
  await edit.getByTestId('create-price').fill('12');
  const newer={price:9,lines:[{lineCode:'seed-coffee',ingredient:'coffee',units:6}]};
  assert.equal((await request('PUT','/api/recipes/seed',newer)).status,200);
  await button(edit,'Guardar cambios');
  assert.match(await edit.getByRole('alert').innerText(),/registro cambió/);
  assert.equal((await request('GET','/api/recipes/seed')).data.price,9);
  await button(edit,'Cancelar');await button(edit,'Descartar cambios');
  await edit.waitFor({state:'hidden'});
  console.log('REPLACE_AND_STALE_OK');
  const del=await start('ownedCollectionDelete');
  await del.getByRole('checkbox').first().check();
  await button(del,'Revisar');await button(del,'Cancelar');
  const total=async path=>(await request('GET','/api/'+path+'?limit=50&offset=0')).data.total;
  assert.equal(await total('recipes'),2);
  // Another authenticated client deletes a record after the UI reviews both.
  await start('ownedCollectionDelete');
  for(const box of await del.getByRole('checkbox').all())await box.check();
  await button(del,'Revisar');
  assert.equal((await request('POST','/api/recipes/delete',{codes:['second']})).status,204);
  await button(del,'Confirmar eliminación');
  assert.match(await del.getByRole('alert').innerText(),/actualizar la lista/);
  assert.equal(await del.getByRole('button',{name:'Confirmar eliminación'}).count(),0);
  assert.equal(await total('recipes'),1);
  assert.equal(await total('recipe-ingredients'),1);
  assert.equal((await request('GET','/api/recipes/seed')).status,200);
  await button(del,'Cerrar');
  await page.getByTestId('open-detail-second').waitFor({state:'detached'});
  await page.getByTestId('open-detail-seed').waitFor();
  console.log('STALE_DELETE_REFRESH_OK');
  // Restore a second fixture and retain the original successful multi-delete check.
  assert.equal((await request('POST','/api/recipes',{code:'second',price:8,lines:[{lineCode:'second-milk',ingredient:'milk',units:1}]})).status,201);
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await page.getByTestId('open-detail-second').waitFor();
  await start('ownedCollectionDelete');
  for(const box of await del.getByRole('checkbox').all())await box.check();
  await button(del,'Revisar');await button(del,'Confirmar eliminación');
  await del.getByRole('status').waitFor();await button(del,'Cerrar');
  await page.getByText('Todavía no hay registros',{exact:true}).waitFor();
  assert.equal(await total('recipes'),0);assert.equal(await total('recipe-ingredients'),0);
  assert.deepEqual(failures,[]);
  console.log('DELETE_OK');
  await page.close();

 }finally{
  try{if(browser)await browser.close();}
  finally{
   try{if(started)docker('down','--volumes','--remove-orphans');}
   finally{rmSync(scratch,{recursive:true,force:true});}
  }
 }
