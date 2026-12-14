import { chromium } from 'playwright';
// S29 browser probe: the main task menu declared with @uiTask in a generated
// React UI. It checks the generic contract (order, per-role visibility, server
// authority, return to the menu) and then walks every declared task of the
// candidate end to end. Runs only against a generated app in a random
// disposable Compose project; requires Playwright with Chromium.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-task-menu-browser.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const declared=ir.operations.filter(o=>o.uiTask).sort((a,b)=>a.uiTask.order-b.uiTask.order||(a.uiTask.label<b.uiTask.label?-1:1));
const names=new Set(declared.map(o=>o.name));
const domain=names.has('purchase')?'coffee':names.has('finalSchedule')?'wolf':null;
const composed=ir.namespace==='WolfComposed';
assert.ok(domain,'unexpected task contract '+ir.namespace);
const project='pia_taskmenu_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-taskmenu-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'task_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'task_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  // A referenced timer keeps the process alive while a connection is pending
  // (AbortSignal.timeout timers are unreferenced).
  for(let i=0;i<180;i++){
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2000);
    try{if((await fetch(base+'/health',{signal:abort.signal})).status===200)return;}catch{}finally{clearTimeout(timer);}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw Error('Generated app not healthy');
}
const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
let checks=0;
// WCAG 2.0/2.1 A and AA with axe-core, the same rule set as the workshop probe.
async function axe(page,state){
  await page.addScriptTag({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
  const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
  assert.deepEqual(result.violations.map(v=>({state,id:v.id,nodes:v.nodes.map(n=>n.target)})),[],'accessibility violations in '+state);
}
const ok=(name)=>{checks++;console.log('ok '+name);};
let started=false,browser;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  const api=async(method,path,body,role='MANAGER')=>{
    const r=await fetch(base+path,{method,headers:{Authorization:basic(role),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const text=await r.text();let data=null;try{data=text?JSON.parse(text):null;}catch{}
    return {status:r.status,data};
  };
  const me=async role=>(await api('GET','/api/_protocolia/me',undefined,role)).data?.capabilities??null;
  const manifest=await (await fetch(base+'/protocolia-ui.json')).json();
  // The published menu is exactly the declared tasks, in declared order.
  assert.deepEqual(manifest.tasks.map(t=>t.name),declared.map(o=>o.name));
  assert.deepEqual(manifest.tasks.map(t=>t.label),declared.map(o=>o.uiTask.label));
  ok('manifest publishes declared tasks in order');

  browser=await chromium.launch();
  const pages=[];
  async function login(role){
    const page=await browser.newPage({viewport:role==='MOBILE'?{width:390,height:844}:{width:1280,height:900},locale:'es-AR'});
    page.setDefaultTimeout(15000);
    page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
    page.on('dialog',d=>d.accept());
    const user=role==='MOBILE'?'MANAGER':role;
    await page.goto(base+'/',{waitUntil:'networkidle'});
    await page.getByTestId('username').fill(env['PROTOCOLIA_'+user+'_USERNAME']);
    await page.getByTestId('password').fill(env['PROTOCOLIA_'+user+'_PASSWORD']);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    if(composed&&role!=='READER')await page.getByTestId('nav-home').waitFor();
    else await page.getByRole('navigation',{name:'Secciones de la aplicación'}).waitFor();
    await page.waitForLoadState('networkidle');
    pages.push(page);
    return page;
  }
  const home=page=>page.getByTestId('task-home');
  async function menuLabels(page){
    await home(page).waitFor();
    return home(page).locator('.task-card-label').allTextContents();
  }
  async function start(page,label){
    await home(page).waitFor();
    await home(page).getByRole('button',{name:new RegExp('^'+label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click();
  }
  async function backHome(page,label){
    await home(page).waitFor();
    const notice=page.getByTestId('task-notice');
    if(label){await notice.waitFor();assert.match(await notice.innerText(),new RegExp('^'+label+': listo\\.'));}
    // Focus returns to the menu heading so keyboard users continue from there.
    await page.waitForFunction(()=>document.activeElement?.id==='task-home-title');
    return label?notice.innerText():'';
  }
  const visibleFor=caps=>declared.filter(o=>caps.includes(o.capability)).map(o=>o.uiTask.label);

  // Generic: per-role menus follow capabilities, and the server stays authoritative.
  const manager=await login('MANAGER');
  if(composed){
    let dialog=manager.getByTestId('task-dialog-importCatalog');
    await dialog.waitFor(); // Declared startup import on an empty catalog, not a menu click.
    // Inject only the host's missing-file error. A subsequent valid file uses
    // Chromium's actual FileReader with the existing server importer.
    async function missingFile(){
      await manager.evaluate(()=>{
        const read=FileReader.prototype.readAsText;
        FileReader.prototype.readAsText=function(){
          FileReader.prototype.readAsText=read;
          Object.defineProperty(this,'error',{value:new DOMException('File disappeared','NotFoundError')});
          queueMicrotask(()=>this.onerror?.(new Event('error')));
        };
      });
      await dialog.getByTestId('task-import-file').setInputFiles({name:'missing.txt',mimeType:'text/plain',buffer:Buffer.from('cannot be read')});
      await dialog.getByRole('alert').waitFor();
      assert.match(await dialog.getByRole('alert').innerText(),/No se encuentra el archivo/);
      assert.equal(await dialog.getByTestId('task-import').inputValue(),'');
      assert.equal((await api('GET','/api/courses?limit=1&offset=0')).data.total,0);
    }
    await missingFile();
    await dialog.getByRole('button',{name:'Salir',exact:true}).click();
    await manager.getByTestId('username').waitFor();
    assert.equal(await dialog.count(),0);
    await manager.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
    await manager.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
    await manager.getByRole('button',{name:'Entrar',exact:true}).click();
    await dialog.waitFor();
    await missingFile(); // Retry in the same startup dialog.
      await dialog.getByTestId('task-import-file').setInputFiles({name:'catalog.txt',mimeType:'text/plain',buffer:Buffer.from([
        'CSC 216,Software Development Fundamentals,001,3,sesmith5,MW,1000,1114',
        'CSC 226,Discrete Mathematics,002,4,tmbarnes,TH,1300,1414',
        'CSC 230,Arranged course,001,3,teacher,A',
        'CSC 216,Duplicate course section,002,3,teacher,F,1000,1114',
        'CSC 231,Overlapping course,001,3,teacher,M,1114,1200','invalid'
      ].join('\n'))});
      await manager.waitForFunction(()=>document.querySelector('[data-testid="task-import"]')?.value.includes('Arranged course'));
      await dialog.getByRole('button',{name:'Revisar'}).click();
      await dialog.getByRole('button',{name:'Confirmar'}).click();
      await dialog.getByTestId('task-import-summary').waitFor();
      assert.match(await dialog.getByTestId('task-import-summary').innerText(),/Creados: 5/);
      assert.match(await dialog.getByTestId('task-import-summary').innerText(),/Salteados: 1/);
      await dialog.getByRole('button',{name:'Cerrar'}).click();
      await backHome(manager,'Importar catálogo');
    assert.equal((await api('GET','/api/courses?limit=1&offset=0')).data.total,5);
    ok('Wolf startup import handles missing file, exit and retry with real valid file');
    console.log('WOLF_BROWSER_CRITERION UC1.file');
  }
  const managerCaps=await me('MANAGER'),readerCaps=await me('READER');
  assert.ok(Array.isArray(managerCaps)&&Array.isArray(readerCaps));
  assert.deepEqual(await menuLabels(manager),visibleFor(managerCaps));
  assert.equal(await manager.getByRole('heading',{level:1}).innerText(),'Inicio');
  assert.equal(await manager.getByTestId('nav-home').getAttribute('aria-current'),'page');
  await axe(manager,'task menu');
  ok('manager menu lists every permitted task in order (axe clean)');
  const reader=await login('READER');
  const readerTasks=visibleFor(readerCaps);
  if(readerTasks.length){assert.deepEqual(await menuLabels(reader),readerTasks);}
  else{assert.equal(await reader.getByTestId('task-home').count(),0);assert.equal(await reader.getByTestId('nav-home').count(),0);}
  for(const op of declared.filter(o=>!readerCaps.includes(o.capability))){
    // Hiding a task is presentation only: the server must refuse it too.
    const path=op.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,'nonexistent');
    const r=await api(op.method.toUpperCase(),path,['GET','DELETE'].includes(op.method.toUpperCase())?undefined:{},'READER');
    assert.equal(r.status,403,op.name+' must be refused for the reader');
  }
  ok('reader menu follows capabilities and hidden tasks are refused by the server ('+readerTasks.length+' visible)');

  if(domain==='coffee'){
    const page=manager;
    // With no recipe yet, a selection task explains that nothing can be chosen.
    await start(page,'Eliminar recetas');
    assert.match(await page.getByTestId('task-banner').innerText(),/No hay registros disponibles/);
    await axe(page,'task banner');
    await page.getByTestId('task-leave').click();await backHome(page);
    // UC7: add ingredients repeatedly from the menu; an invalid one stays in the form.
    for(const [name,units] of [['coffee','20'],['milk','20'],['sugar','3']]){
      await start(page,'Agregar ingrediente');
      const dialog=page.getByTestId('create-dialog');
      await dialog.getByTestId('create-name').fill(name);await dialog.getByTestId('create-units').fill(units);
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await backHome(page,'Agregar ingrediente');
    }
    await start(page,'Agregar ingrediente');
    let dialog=page.getByTestId('create-dialog');
    await dialog.getByTestId('create-name').fill('cocoa');await dialog.getByTestId('create-units').fill('0');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await dialog.getByRole('alert').first().waitFor();assert.ok(await dialog.isVisible());
    await dialog.getByTestId('create-units').fill('4');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await backHome(page,'Agregar ingrediente');
    assert.equal((await api('GET','/api/ingredients/cocoa')).data?.units,4);
    ok('UC7 repeated ingredient creation, invalid input kept in form, return to menu');
    // UC2: two ingredient selections, remove one, edit amounts, invalid stays.
    await start(page,'Agregar receta');
    dialog=page.getByTestId('create-dialog');
    await dialog.getByTestId('create-code').fill('latte');await dialog.getByTestId('create-price').fill('5');
    await dialog.getByTestId('add-detail-row').click();
    const a=dialog.getByTestId('detail-row-0'),b=dialog.getByTestId('detail-row-1');
    await a.getByTestId('create-lineCode').fill('latte-coffee');await b.getByTestId('create-lineCode').fill('latte-sugar');
    await a.getByTestId('create-units').fill('2');await b.getByTestId('create-units').fill('1');
    await a.getByTestId('create-ingredient').click();await page.getByRole('option',{name:/coffee/i}).click();
    await b.getByTestId('create-ingredient').click();await page.getByRole('option',{name:/sugar/i}).click();
    await dialog.getByTestId('add-detail-row').click();
    const c=dialog.getByTestId('detail-row-2');
    await c.getByTestId('create-lineCode').fill('latte-milk');await c.getByTestId('create-units').fill('3');
    await c.getByTestId('create-ingredient').click();await page.getByRole('option',{name:/milk/i}).click();
    await dialog.getByRole('button',{name:'Quitar renglón 2'}).click();
    assert.equal(await dialog.getByTestId('detail-row-2').count(),0);
    await a.getByTestId('create-units').fill('0');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await dialog.getByRole('alert').first().waitFor();assert.ok(await dialog.isVisible());
    await a.getByTestId('create-units').fill('3');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await backHome(page,'Agregar receta');
    const lines=(await api('GET','/api/recipe-ingredients?limit=50&offset=0')).data.items.filter(l=>l.recipeCode==='latte');
    assert.deepEqual(lines.map(l=>[l.ingredient,l.units]).sort(),[['coffee',3],['milk',3]]);
    assert.equal((await api('POST','/api/recipes',{code:'mocha',price:4,lines:[{lineCode:'mocha-c',ingredient:'coffee',units:1},{lineCode:'mocha-k',ingredient:'cocoa',units:1}]})).status,201);
    ok('UC2 selections added, one removed, amounts edited, invalid kept, created and returned');
    // UC1: each of the six actions opens its form and returns to the menu.
    for(const op of declared){
      await start(page,op.uiTask.label);
      const kind=op.behavior.kind;
      // Escape is pressed once the dialog holds focus, i.e. after it mounted.
      const dismiss=async id=>{await page.getByTestId(id).waitFor();
        await page.waitForFunction(()=>document.activeElement?.closest('[role="dialog"]'));await page.keyboard.press('Escape');};
      if(kind==='create')await dismiss('create-dialog');
      else if(['atomicBatchIncrement','ownedCollectionDelete','atomicRelatedDecrement'].includes(kind))await dismiss('dialog-'+kind);else{await page.getByTestId('task-banner').waitFor();await page.getByTestId('task-leave').click();}
      await backHome(page);
    }
    ok('UC1 six actions open their forms and return to the menu');
    // UC5: current amounts shown, invalid kept, addition applied, return to menu.
    await start(page,'Agregar inventario');
    dialog=page.getByTestId('dialog-atomicBatchIncrement');await dialog.waitFor();
    assert.match(await dialog.innerText(),/coffee · Unidades · 20/);
    await dialog.getByLabel('Sumar a coffee').fill('0');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('alert').waitFor();
    await dialog.getByLabel('Sumar a coffee').fill('5');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByRole('status').waitFor();
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    assert.match(await backHome(page,'Agregar inventario'),/Registros actualizados: 1/);
    assert.equal((await api('GET','/api/ingredients/coffee')).data?.units,25);
    ok('UC5 amounts shown, invalid kept, inventory added and returned');
    // UC6: insufficient payment is refused with a refund and stays; then change is shown.
    await start(page,'Preparar bebida');
    dialog=page.getByTestId('dialog-atomicRelatedDecrement');await dialog.waitFor();
    await dialog.getByRole('radio',{name:/^latte/}).check();
    await dialog.getByTestId('supplied-amount').fill('3');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').innerText(),/Devolución: 3/);
    assert.ok(await dialog.getByTestId('supplied-amount').isVisible(),'purchase form stays open after refusal');
    assert.equal((await api('GET','/api/ingredients/coffee')).data?.units,25);
    await dialog.getByTestId('supplied-amount').fill('7');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByRole('status').waitFor();
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    assert.match(await backHome(page,'Preparar bebida'),/· 2$/);
    assert.equal((await api('GET','/api/ingredients/coffee')).data?.units,22);
    assert.equal((await api('GET','/api/ingredients/milk')).data?.units,17);
    ok('UC6 refusal refunds and stays, success shows change and returns');
    // UC4: prefilled edit, stale detection, then a successful edit returns.
    await start(page,'Editar receta');
    await page.getByTestId('task-banner').waitFor();
    await page.getByTestId('open-detail-latte').click();
    dialog=page.getByTestId('create-dialog');await dialog.waitFor();
    assert.equal(await dialog.getByTestId('create-price').inputValue(),'5');
    await dialog.getByTestId('create-price').fill('6');
    assert.equal((await api('PUT','/api/recipes/latte',{price:9,lines:[{lineCode:'latte-coffee',ingredient:'coffee',units:3},{lineCode:'latte-milk',ingredient:'milk',units:3}]})).status,200);
    await dialog.getByRole('button',{name:'Guardar cambios'}).click();
    await dialog.getByRole('alert').first().waitFor();
    assert.match(await dialog.innerText(),/El registro cambió/);
    await dialog.getByRole('button',{name:'Cancelar'}).click();
    if(await page.getByRole('button',{name:'Descartar cambios'}).count())await page.getByRole('button',{name:'Descartar cambios'}).click();
    await backHome(page);
    await start(page,'Editar receta');
    await page.getByTestId('open-detail-latte').click();
    dialog=page.getByTestId('create-dialog');await dialog.waitFor();
    assert.equal(await dialog.getByTestId('create-price').inputValue(),'9');
    // The original UC4 includes editing ingredient selection and quantities, not only price.
    const editRows=dialog.locator('[data-testid^="detail-row-"]');
    assert.equal(await editRows.count(),2);
    const byCode=new Map();
    for(let i=0;i<2;i++){
      const row=editRows.nth(i);
      byCode.set(await row.getByTestId('create-lineCode').inputValue(),row);
      assert.equal(await row.getByTestId('create-units').inputValue(),'3');
    }
    const coffeeRow=byCode.get('latte-coffee'), milkRow=byCode.get('latte-milk');
    assert.ok(coffeeRow&&milkRow,'Existing ingredients must be prefilled');
    await dialog.getByTestId('create-price').fill('8');
    await coffeeRow.getByTestId('create-units').fill('0');
    await dialog.getByRole('button',{name:'Guardar cambios'}).click();
    await dialog.getByRole('alert').first().waitFor();
    assert.ok(await dialog.isVisible(),'Invalid edit must stay open');
    assert.equal((await api('GET','/api/recipes/latte')).data?.price,9);
    await coffeeRow.getByTestId('create-units').fill('4');
    await milkRow.getByTestId('create-ingredient').click();
    await page.getByRole('option',{name:/cocoa/i}).click();
    await milkRow.getByTestId('create-units').fill('2');
    await dialog.getByRole('button',{name:'Guardar cambios'}).click();
    await backHome(page,'Editar receta');
    assert.equal((await api('GET','/api/recipes/latte')).data?.price,8);
    const edited=(await api('GET','/api/recipe-ingredients?limit=50&offset=0')).data.items.filter(l=>l.recipeCode==='latte');
    assert.deepEqual(edited.map(l=>[l.ingredient,l.units]).sort(),[['cocoa',2],['coffee',4]]);
    ok('UC4 prefilled composition, invalid edit stayed, stale edit refused, ingredient and amounts updated and returned');
    // UC3: multiple selection with confirmation; a stale selection is reported.
    assert.equal((await api('POST','/api/recipes',{code:'flat',price:3,lines:[{lineCode:'flat-c',ingredient:'coffee',units:1}]})).status,201);
    await start(page,'Eliminar recetas');
    dialog=page.getByTestId('dialog-ownedCollectionDelete');await dialog.waitFor();
    await dialog.getByRole('checkbox',{name:'flat'}).check();
    await dialog.getByRole('button',{name:'Revisar'}).click();
    assert.equal((await api('POST','/api/recipes/delete',{codes:['flat']})).status,204);
    await dialog.getByRole('button',{name:'Confirmar eliminación'}).click();
    await dialog.getByRole('alert').waitFor();
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await page.getByTestId('open-detail-latte').waitFor();
    assert.equal(await page.getByTestId('open-detail-flat').count(),0,'stale row refreshed away');
    assert.equal(await page.getByTestId('task-banner').count(),0);
    await page.getByTestId('nav-home').click();await backHome(page);
    await start(page,'Eliminar recetas');
    dialog=page.getByTestId('dialog-ownedCollectionDelete');await dialog.waitFor();
    await dialog.getByRole('checkbox',{name:'latte'}).check();await dialog.getByRole('checkbox',{name:'mocha'}).check();
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar eliminación'}).click();
    await dialog.getByRole('status').waitFor();
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    assert.match(await backHome(page,'Eliminar recetas'),/Registros eliminados: 2/);
    assert.equal((await api('GET','/api/recipes/latte')).status,404);
    assert.equal((await api('GET','/api/recipes/mocha')).status,404);
    ok('UC3 multiple selection confirmed, stale deletion reported and refreshed, success returns');
  }

  if(domain==='wolf'){
    const page=manager;
    const firstCourse=composed?'CSC 216-001':'C1',secondCourse=composed?'CSC 226-002':'C2';
    const firstName=composed?'CSC 216':'CSC216',secondName=composed?'CSC 226':'CSC226';
    let dialog;
    if(composed){
      await start(page,'Ver catálogo');
      await page.getByTestId('open-detail-'+firstCourse).click();
      const detail=page.getByTestId('detail-dialog');
      const visible=await detail.innerText();
      for(const value of [firstName,'001','Software Development Fundamentals','sesmith5','10:00AM','11:14AM'])assert.ok(visible.includes(value),value);
      await detail.getByRole('button',{name:'Cerrar detalle'}).click();
      await page.getByTestId('open-detail-CSC 230-001').click();
      const arrangedDetail=await detail.innerText();assert.match(arrangedDetail,/Arranged course/);assert.match(arrangedDetail,/\bA\b/);
      assert.ok(await detail.locator('dd').filter({hasText:/^Sin dato$/}).count()>=2);
      await detail.getByRole('button',{name:'Cerrar detalle'}).click();
      await page.getByTestId('nav-home').click();
      await backHome(page);
      ok('Wolf composed catalog file, validation and clock detail');
      console.log('WOLF_BROWSER_CRITERION UC3.ui');
    }else{
      assert.equal((await api('POST','/api/courses',{code:'C1',courseName:'CSC216',section:'001',title:'Software Development Fundamentals',credits:3,instructor:'sesmith5',meetingDays:'MW',startMinute:600,endExclusive:675})).status,201);
      assert.equal((await api('POST','/api/courses',{code:'C2',courseName:'CSC226',section:'002',title:'Discrete Mathematics',credits:4,instructor:'tmbarnes',meetingDays:'TH',startMinute:780,endExclusive:855})).status,201);
    }
    await start(page,'Crear horario');
    dialog=page.getByTestId('create-dialog');
    await dialog.getByTestId('create-code').fill('S1');await dialog.getByTestId('create-title').fill('Otoño');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await backHome(page,'Crear horario');
    for(const [code,course,name] of [['SC1',firstCourse,firstName],['SC2',secondCourse,secondName]]){
      await start(page,'Agregar curso al horario');
      dialog=page.getByTestId('create-dialog');
      await dialog.getByTestId('create-code').fill(code);
      await dialog.getByTestId('create-scheduleCode').click();await page.getByRole('option',{name:/S1/}).click();
      await dialog.getByTestId('create-courseCode').click();await page.getByRole('option',{name:new RegExp(course)}).click();
      if(composed)assert.equal(await dialog.getByTestId('create-courseName').count(),0,'canonical name is derived');
      else await dialog.getByTestId('create-courseName').fill(name);
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await backHome(page,'Agregar curso al horario');
    }
    if(composed){
      // Different section of the same course and overlapping different course:
      // real backend conflicts must remain visible and leave the form open.
      await start(page,'Agregar curso al horario');
      dialog=page.getByTestId('create-dialog');
      await dialog.getByTestId('create-code').fill('SC3');
      await dialog.getByTestId('create-scheduleCode').click();await page.getByRole('option',{name:/S1/}).click();
      for(const code of ['CSC 216-002','CSC 231-001']){
        await dialog.getByTestId('create-courseCode').click();await page.getByRole('option',{name:code,exact:true}).click();
        await dialog.getByRole('button',{name:'Crear',exact:true}).click();
        await dialog.getByRole('alert').first().waitFor();
        assert.match(await dialog.getByRole('alert').first().innerText(),/Conflicto/i);
        assert.ok(await dialog.isVisible());
        assert.equal((await api('GET','/api/scheduled-courses/SC3')).status,404);
      }
      await dialog.getByTestId('create-courseCode').click();await page.getByRole('option',{name:'CSC 230-001',exact:true}).click();
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await backHome(page,'Agregar curso al horario');
      assert.equal((await api('GET','/api/scheduled-courses/SC3')).data.courseName,'CSC 230');
      // Remove arranged course through the menu to restore the final-view scenario.
      await start(page,'Quitar curso');
      await page.getByTestId('open-detail-SC3').click();
      await page.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).click();
      await backHome(page,'Quitar curso');
      console.log('WOLF_BROWSER_CRITERION UC4.ui');
    }
    await start(page,'Agregar evento');
    dialog=page.getByTestId('create-dialog');
    await dialog.getByTestId('create-code').fill('E1');
    await dialog.getByTestId('create-scheduleCode').click();await page.getByRole('option',{name:/S1/}).click();
    await dialog.getByTestId('create-title').fill('Tutoría');await dialog.getByTestId('create-meetingDays').fill('F');
    await dialog.getByTestId('create-startMinute').fill(composed?'15:00':'900');await dialog.getByTestId('create-endExclusive').fill(composed?'15:59':'960');
    await dialog.getByRole('button',{name:'Crear',exact:true}).click();
    await backHome(page,'Agregar evento');
    ok('schedule, two courses and an event created from the menu');
    if(composed){
      const e=(await api('GET','/api/events/E1')).data;assert.deepEqual([e.startMinute,e.endExclusive],[900,960]);
      await start(page,'Agregar evento');
      dialog=page.getByTestId('create-dialog');
      await dialog.getByTestId('create-code').fill('E3');
      await dialog.getByTestId('create-scheduleCode').click();await page.getByRole('option',{name:/S1/}).click();
      await dialog.getByTestId('create-title').fill('Evento en conflicto');
      await dialog.getByTestId('create-meetingDays').fill('M');
      await dialog.getByTestId('create-startMinute').fill('11:14');
      await dialog.getByTestId('create-endExclusive').fill('11:00');
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await dialog.getByRole('alert').first().waitFor();
      assert.ok(await dialog.isVisible());
      assert.equal((await api('GET','/api/events/E3')).status,404);
      await dialog.getByTestId('create-endExclusive').fill('11:30');
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await dialog.getByRole('alert').first().waitFor();
      assert.match(await dialog.getByRole('alert').first().innerText(),/Conflicto/i);
      assert.equal((await api('GET','/api/events/E3')).status,404);
      await dialog.getByTestId('create-meetingDays').fill('T');
      await dialog.getByRole('button',{name:'Crear',exact:true}).click();
      await backHome(page,'Agregar evento');
      assert.equal((await api('GET','/api/events/E3')).status,200);
      await start(page,'Quitar evento');
      await page.getByTestId('open-detail-E3').click();
      await page.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).click();
      await backHome(page,'Quitar evento');
    }
    await start(page,'Cambiar título');
    await page.getByTestId('task-banner').waitFor();
    await page.getByTestId('open-detail-S1').click();
    const input=page.getByTestId('detail-dialog').getByTestId('rename');
    await input.fill('Otoño 2026');await input.press('Enter');
    await backHome(page,'Cambiar título');
    assert.equal((await api('GET','/api/schedules/S1')).data?.title,'Otoño 2026');
    ok('rename picks a record from the list and returns');
    await start(page,'Quitar curso');
    await page.getByTestId('open-detail-SC2').click();
    await page.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).click();
    await backHome(page,'Quitar curso');
    assert.equal((await api('GET','/api/scheduled-courses/SC2')).status,404);
    assert.equal((await api('POST','/api/events',{code:'E2',scheduleCode:'S1',title:'Laboratorio',meetingDays:'T',startMinute:600,endExclusive:650})).status,201);
    await start(page,'Quitar evento');
    await page.getByTestId('open-detail-E2').click();
    await page.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).click();
    await backHome(page,'Quitar evento');
    assert.equal((await api('GET','/api/events/E2')).status,404);
    ok('course and event removal return to the menu');
    // Runner: a read-only view with nested collections and an aggregate.
    await start(page,'Ver horario final');
    dialog=page.getByTestId('task-dialog-finalSchedule');await dialog.waitFor();
    await dialog.getByRole('button',{name:'Consultar'}).click();
    await dialog.getByTestId('task-message').waitFor();
    assert.match(await dialog.getByTestId('task-message').innerText(),/Revisá los datos/);
    await dialog.getByTestId('task-input-code').fill('NOPE');
    await dialog.getByRole('button',{name:'Consultar'}).click();
    await dialog.getByRole('alert').waitFor();
    assert.match(await dialog.getByRole('alert').innerText(),/No existe/);
    await dialog.getByTestId('task-input-code').fill('S1');
    await dialog.getByRole('button',{name:'Consultar'}).click();
    const result=dialog.getByTestId('task-result');await result.waitFor();
    const text=await result.innerText();
    assert.match(text,/Otoño 2026/);assert.ok(text.includes(firstName));assert.ok(!text.includes(secondName));
    if(composed){assert.match(text,/10:00AM/);assert.match(text,/11:14AM/);assert.match(text,/3:00PM/);assert.match(text,/3:59PM/);}
    assert.match(text,/Tutoría/);assert.doesNotMatch(text,/Laboratorio/);assert.match(text,/Total credits\s*3/i);
    assert.equal(await result.getByRole('table').count(),2);
    await axe(page,'task result dialog');
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page);
    ok('final view rendered from the response (missing input, 404 and nested tables)');
    if(composed)for(const id of ['UC2.ui','UC5.ui','UC6.ui','UC7.ui','UC9.ui'])console.log('WOLF_BROWSER_CRITERION '+id);
    if(composed){
      const before=(await api('GET','/api/schedules/S1/final')).data;
      // Playwright cannot operate native OS file dialogs. Inject their return
      // values/errors only; successful writes use Chromium's real OPFS handle.
      await page.evaluate(()=>{
        window.__wolfSaveAttempts=0;window.__wolfAbortCalls=0;
        Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:async options=>{
          if(!options.suggestedName.endsWith('.txt'))throw Error('missing filename');
          const attempt=++window.__wolfSaveAttempts;
          if(attempt===1)return {name:'wolf.txt',createWritable:async()=>({
            write:async()=>{throw new DOMException('Write denied','NotAllowedError');},
            abort:async()=>{window.__wolfAbortCalls++;}
          })};
          if(attempt===2)throw new DOMException('Canceled','AbortError');
          const dir=await navigator.storage.getDirectory();
          return await dir.getFileHandle('wolf.txt',{create:true});
        }});
      });
      await start(page,'Exportar horario');
      dialog=page.getByTestId('task-dialog-exportSchedule');
      await dialog.getByTestId('task-input-code').fill('NOPE');
      await dialog.getByRole('button',{name:'Preparar archivo'}).click();
      await dialog.getByRole('alert').waitFor();
      assert.match(await dialog.getByRole('alert').innerText(),/No existe/);
      assert.equal(await page.evaluate(()=>window.__wolfSaveAttempts),0);
      await dialog.getByTestId('task-input-code').fill('S1');
      await dialog.getByRole('button',{name:'Preparar archivo'}).click();
      const save=dialog.getByTestId('task-save-file');await save.waitFor();
      await save.click();
      await dialog.getByRole('alert').waitFor();
      assert.match(await dialog.getByRole('alert').innerText(),/No se pudo guardar/);
      assert.equal(await page.evaluate(()=>window.__wolfAbortCalls),1);
      await save.click();
      await dialog.getByRole('alert').waitFor();
      assert.match(await dialog.getByRole('alert').innerText(),/Guardado cancelado/);
      assert.deepEqual((await api('GET','/api/schedules/S1/final')).data,before);
      await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();await backHome(page);
      await start(page,'Exportar horario');
      dialog=page.getByTestId('task-dialog-exportSchedule');
      await dialog.getByTestId('task-input-code').fill('S1');
      await dialog.getByRole('button',{name:'Preparar archivo'}).click();
      await dialog.getByTestId('task-save-file').click();
      await dialog.getByTestId('task-download').waitFor();
      assert.match(await dialog.getByTestId('task-message').innerText(),/Archivo guardado/);
      const exported=await page.evaluate(async()=>{
        const dir=await navigator.storage.getDirectory();
        return await (await (await dir.getFileHandle('wolf.txt')).getFile()).text();
      });
      assert.equal(exported,['CSC 216,001,Software Development Fundamentals,3,sesmith5,MW,1000,1114','Tutoría,F,1500,1559'].join('\n')+'\n');
      assert.deepEqual((await api('GET','/api/schedules/S1/final')).data,before);
      await dialog.getByRole('button',{name:'Cerrar'}).click();await backHome(page,'Exportar horario');
      // Unsupported-browser fallback remains a real download, never claims a disk write.
      await page.evaluate(()=>Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:undefined}));
      await start(page,'Exportar horario');dialog=page.getByTestId('task-dialog-exportSchedule');
      await dialog.getByTestId('task-input-code').fill('S1');
      await dialog.getByRole('button',{name:'Preparar archivo'}).click();
      const [download]=await Promise.all([page.waitForEvent('download'),dialog.getByTestId('task-save-file').click()]);
      assert.equal(readFileSync(await download.path(),'utf8'),exported);
      await dialog.getByTestId('task-download').waitFor();
      assert.match(await dialog.getByTestId('task-message').innerText(),/Descarga iniciada/);
      await dialog.getByRole('button',{name:'Cerrar'}).click();await backHome(page,'Exportar horario');
      ok('Wolf export handles host write failure, abort, retry, real file write and browser download fallback');
      console.log('WOLF_BROWSER_CRITERION UC10.file');
    }
    // Runner: a write asks for review before applying, then returns with a notice.
    await start(page,'Reiniciar horario');
    dialog=page.getByTestId('task-dialog-reset');await dialog.waitFor();
    await dialog.getByTestId('task-input-code').fill('S1');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByTestId('task-review').waitFor();
    assert.equal((await api('GET','/api/schedules/S1')).data?.title,'Otoño 2026','nothing applied before confirmation');
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByTestId('task-result').waitFor();
    assert.match(await dialog.getByTestId('task-result').innerText(),/My Schedule/);
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page,'Reiniciar horario');
    const final=(await api('GET','/api/schedules/S1/final')).data?.schedule;
    assert.deepEqual([final?.title,final?.courses?.length,final?.events?.length,final?.totalCredits],['My Schedule',0,0,0]);
    ok('reset reviewed, applied once and returned');
    if(composed){
      await start(page,'Ver horario final');
      dialog=page.getByTestId('task-dialog-finalSchedule');
      await dialog.getByTestId('task-input-code').fill('S1');
      await dialog.getByRole('button',{name:'Consultar'}).click();
      const empty=dialog.getByTestId('task-result');await empty.waitFor();
      assert.match(await empty.innerText(),/My Schedule/);
      assert.equal(await empty.getByText('Sin elementos.',{exact:true}).count(),2);
      await dialog.getByRole('button',{name:'Cerrar'}).click();await backHome(page);
      console.log('WOLF_BROWSER_CRITERION UC8.ui');
    }
    // The reader can run the read-only view from its own menu.
    await start(reader,'Ver horario final');
    dialog=reader.getByTestId('task-dialog-finalSchedule');
    await dialog.getByTestId('task-input-code').fill('S1');
    await dialog.getByRole('button',{name:'Consultar'}).click();
    await dialog.getByTestId('task-result').waitFor();
    ok('reader runs its permitted read task');
  }

  // Mobile: the menu stays usable without horizontal overflow.
  const mobile=await login('MOBILE');
  await home(mobile).waitFor();
  const overflow=await mobile.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  assert.ok(overflow<=1,'mobile menu overflows horizontally by '+overflow+'px');
  await mobile.keyboard.press('Tab');
  ok('mobile menu has no horizontal overflow');
  for(const page of pages)assert.deepEqual(page.errors,[],'browser errors: '+page.errors.join(' | '));
  ok('no browser errors');
  console.log('TASK_MENU_PASS '+JSON.stringify({target,domain,checks}));
}catch(error){
  // Visible text of each open page, then optional screenshots, for diagnosis
  // (never part of the verdict).
  if(browser)for(const page of browser.contexts().flatMap(c=>c.pages()))
    console.error('TASK_MENU_PAGE '+JSON.stringify(redact((await page.locator('body').innerText().catch(()=>'')).slice(0,1500))));
  // Optional failure screenshots for diagnosis (never part of the verdict).
  if(process.env.TASK_MENU_SHOTS&&browser)for(const [i,page] of browser.contexts().flatMap(c=>c.pages()).entries())
    await page.screenshot({path:join(process.env.TASK_MENU_SHOTS,'task-menu-'+target+'-'+domain+'-'+i+'.png'),fullPage:true}).catch(()=>{});
  throw error;
}finally{
  if(browser)await browser.close().catch(()=>{});
  if(started)try{docker('down','--volumes','--remove-orphans');}catch(e){console.error(redact(e.message));}
  rmSync(scratch,{recursive:true,force:true});
}
