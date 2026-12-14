import { chromium } from 'playwright';
// S29b browser probe: the generated entry screen of a contract that declares
// @account (sign-up, sign-in, authenticated screens) and the generic task
// runner for delimited text import/export and related toggles. It runs against
// a generated app in a random disposable Compose project and requires
// Playwright with Chromium. The server remains the authority: every assertion
// is confirmed against the generated HTTP API too.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-account-ui-browser.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const hasAccount=ir.entities.some(e=>e.account);
const domain=ir.operations.some(o=>o.name==='favorite')?'account':ir.operations.some(o=>o.name==='importCatalog')?'wolf-files':null;
assert.ok(domain,'unexpected S29b contract '+ir.namespace);
const operation=name=>ir.operations.find(o=>o.name===name);
const label=name=>operation(name).uiTask.label;
const required=domain==='account'?['favorite','unfavorite']:['importCatalog','exportSchedule'];
assert.ok(required.every(n=>operation(n)?.uiTask),'S29b tasks must be declared');
const project='pia_s29b_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-s29b-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'s29b_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'s29b_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')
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
  for(let i=0;i<180;i++){
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),2000);
    try{if((await fetch(base+'/health',{signal:abort.signal})).status===200)return;}catch{}finally{clearTimeout(timer);}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw Error('Generated app not healthy');
}
const basic='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
let checks=0;
const ok=name=>{checks++;console.log('ok '+name);};
async function axe(page,state){
  await page.addScriptTag({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
  const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));
  assert.deepEqual(result.violations.map(v=>({state,id:v.id,nodes:v.nodes.map(n=>n.target)})),[],'accessibility violations in '+state);
}
let started=false,browser;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  const api=async(method,path,body,authorization=basic)=>{
    const r=await fetch(base+path,{method,headers:{Authorization:authorization,...(body!==undefined?{'Content-Type':'application/json'}:{})},
      ...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const text=await r.text();let data=null;try{data=text?JSON.parse(text):null;}catch{}
    return {status:r.status,data,text};
  };
  const manifest=await (await fetch(base+'/protocolia-ui.json')).json();
  // Presentation metadata is derived from the reviewed contract, never invented.
  if(hasAccount){
    assert.equal(manifest.account?.entity,ir.entities.find(e=>e.account).name);
    assert.equal(manifest.account?.loginField,ir.entities.find(e=>e.account).account.login);
    assert.equal(manifest.account?.scheme,ir.entities.find(e=>e.account).account.scheme);
  }else assert.equal(manifest.account,undefined);
  assert.deepEqual(manifest.tasks.map(t=>t.name),ir.operations.filter(o=>o.uiTask)
    .sort((a,b)=>a.uiTask.order-b.uiTask.order||(a.uiTask.label<b.uiTask.label?-1:1)).map(o=>o.name));
  ok('manifest publishes the account entry screen and the declared runner tasks');

  browser=await chromium.launch();
  const pages=[];
  const newPage=async(viewport={width:1280,height:900})=>{
    const page=await browser.newPage({viewport,locale:'es-AR'});
    page.setDefaultTimeout(20000);
    page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
    page.on('dialog',d=>d.accept());
    pages.push(page);
    return page;
  };
  const home=page=>page.getByTestId('task-home');
  async function startTask(page,name){
    await home(page).waitFor();
    await home(page).getByRole('button',{name:new RegExp('^'+label(name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}).click();
  }
  async function backHome(page,name){
    await home(page).waitFor();
    await page.getByTestId('task-notice').waitFor();
    assert.match(await page.getByTestId('task-notice').innerText(),new RegExp('^'+label(name)+': listo\\.'));
    await page.waitForFunction(()=>document.activeElement?.id==='task-home-title');
  }
  const noteOwners=async authorization=>(await api('GET','/api/notes?limit=50&offset=0',undefined,authorization)).data.items.map(n=>n.owner);

  if(domain==='account'){
    const page=await newPage();
    let token="";
    page.on('request',request=>{
      const value=request.headers().authorization;
      if(typeof value==='string'&&value.startsWith('Token '))token=value;
    });
    await page.goto(base+'/',{waitUntil:'networkidle'});
    // The published account screen replaces the Basic form of a demo session.
    const login=page.getByTestId('account-login');await login.waitFor();
    assert.equal(await page.getByTestId('login-provider').count(),0);
    assert.match(await login.innerText(),/Email/);
    await axe(page,'account sign-in');
    await page.getByTestId('account-signup-open').click();
    const signup=page.getByTestId('account-signup');await signup.waitFor();
    await page.getByTestId('signup-username').fill('ana');
    await page.getByTestId('signup-email').fill('ana@example.test');
    await page.getByTestId('signup-bio').fill('notas privadas');
    await page.getByTestId('signup-password').fill('short');
    await page.getByTestId('signup-submit').click();
    await signup.getByText('Usá entre 8 y 256 caracteres.').waitFor();
    await axe(page,'account sign-up');
    await page.getByTestId('signup-password').fill('correct horse 1');
    await page.getByTestId('signup-submit').click();
    await home(page).waitFor();
    assert.match(token,/^Token [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    ok('sign-up creates the account, signs in once and keeps the token in memory');
    // The session is a real account token: the server reports its grants.
    const me=await api('GET','/api/_protocolia/me',undefined,token);
    assert.equal(me.status,200);
    assert.ok(me.data.capabilities.includes('notes.write')&&me.data.capabilities.includes('favorites.write'));
    assert.equal(me.data.username,'ana');
    // A note created from the generated screen belongs to that account.
    const noteView=manifest.resources.find(r=>r.entity.name==='Note').view||'Note';
    await page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button',{name:noteView,exact:true}).click();
    await page.getByTestId('open-create').click();
    const create=page.getByTestId('create-dialog');await create.waitFor();
    await create.getByTestId('create-code').fill('n1');
    await create.getByTestId('create-text').fill('ana only');
    await create.getByRole('button',{name:'Crear',exact:true}).click();
    await create.waitFor({state:'detached'});
    assert.deepEqual(await noteOwners(token),['ana']);
    ok('an authenticated screen uses the account session and the server binds the owner');
    // Sign out and sign in again through the published account form.
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await page.getByTestId('account-login').waitFor();
    await page.getByTestId('username').fill('ana@example.test');
    await page.getByTestId('password').fill('correct horse 1');
    await page.getByTestId('login-submit').click();
    await home(page).waitFor();
    assert.equal(await page.getByTestId('login-submit').count(),0);
    ok('sign-out returns to the account form and sign-in restores the session');
    // Related toggles from the menu: the runner names the related row in the path.
    assert.equal((await api('POST','/api/articles',{slug:'hello',title:'Hello'})).status,201);
    await startTask(page,'favorite');
    let dialog=page.getByTestId('task-dialog-'+operation('favorite').name);await dialog.waitFor();
    await dialog.getByTestId('task-input-slug').fill('hello');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByTestId('task-result').waitFor();
    assert.match(await dialog.getByTestId('task-result').innerText(),/Hello/);
    await axe(page,'related toggle dialog');
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page,'favorite');
    const favorites=await api('GET','/api/favorites?limit=50&offset=0',undefined,token);
    assert.deepEqual(favorites.data.items.map(f=>[f.article,f.member]),[['hello','ana']]);
    await startTask(page,'unfavorite');
    dialog=page.getByTestId('task-dialog-'+operation('unfavorite').name);await dialog.waitFor();
    await dialog.getByTestId('task-input-slug').fill('hello');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByTestId('task-result').waitFor();
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page,'unfavorite');
    assert.deepEqual((await api('GET','/api/favorites?limit=50&offset=0',undefined,token)).data.items,[]);
    ok('favorite and unfavorite run from the menu with review and server authority');
    // Mobile keeps the account entry screen usable.
    const mobile=await newPage({width:390,height:844});
    await mobile.goto(base+'/',{waitUntil:'networkidle'});
    await mobile.getByTestId('account-login').waitFor();
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)<=1,
      'mobile account screen overflows horizontally');
    ok('mobile account screen has no horizontal overflow');
  }

  if(domain==='wolf-files'){
    const page=await newPage();
    await page.goto(base+'/',{waitUntil:'networkidle'});
    await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
    await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await home(page).waitFor();
    await startTask(page,'importCatalog');
    let dialog=page.getByTestId('task-dialog-'+operation('importCatalog').name);await dialog.waitFor();
    await dialog.getByTestId('task-import').fill([
      'CSC 116,Intro to Programming - Java,001,3,jdyoung2,MW,0910,1100',
      'CSC 216,Programming Concepts - Java,601,4,jep,A',
      'CSC 316,Too many credits,001,6,x,MW,0910,1000'
    ].join('\n'));
    await axe(page,'text import dialog');
    await dialog.getByRole('button',{name:'Revisar'}).click();
    await dialog.getByRole('button',{name:'Confirmar'}).click();
    await dialog.getByTestId('task-import-summary').waitFor();
    const summary=await dialog.getByTestId('task-import-summary').innerText();
    assert.match(summary,/Creados: 2/);assert.match(summary,/Salteados: 1/);
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page,'importCatalog');
    const courses=(await api('GET','/api/courses?limit=50&offset=0')).data.items;
    assert.deepEqual(courses.map(c=>[c.code,c.startMinute??null]),[['CSC 116-001',550],['CSC 216-601',null]]);
    ok('delimited text import from the menu creates rows and reports skipped lines');
    assert.equal((await api('POST','/api/schedules',{code:'S1',title:'Otoño'})).status,201);
    assert.equal((await api('POST','/api/scheduled-courses',{code:'SC1',scheduleCode:'S1',courseCode:'CSC 116-001',courseName:'CSC 116'})).status,201);
    assert.equal((await api('POST','/api/events',{code:'E1',scheduleCode:'S1',title:'Tutoría',meetingDays:'F',startMinute:900,endExclusive:960,details:'aula 2'})).status,201);
    await startTask(page,'exportSchedule');
    dialog=page.getByTestId('task-dialog-'+operation('exportSchedule').name);await dialog.waitFor();
    await dialog.getByTestId('task-input-code').fill('S1');
    const [download]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Descargar'}).click()]);
    assert.match(download.suggestedFilename(),/^exportSchedule-S1-\d{4}-\d{2}-\d{2}\.txt$/);
    const file=readFileSync(await download.path(),'utf8');
    assert.deepEqual(file.split('\n').filter(Boolean),[
      'CSC 116,001,Intro to Programming - Java,3,jdyoung2,MW,0910,1100',
      'Tutoría,F,1500,1600,aula 2'
    ]);
    assert.match(await dialog.getByTestId('task-download').innerText(),/\.txt$/);
    await dialog.getByRole('button',{name:'Cerrar'}).click();
    await backHome(page,'exportSchedule');
    ok('delimited text export from the menu downloads the declared file');
  }

  for(const page of pages)assert.deepEqual(page.errors,[],'browser errors: '+page.errors.join(' | '));
  ok('no browser errors');
  console.log('ACCOUNT_UI_PASS '+JSON.stringify({target,domain,checks}));
}catch(error){
  if(browser)for(const page of browser.contexts().flatMap(c=>c.pages()))
    console.error('ACCOUNT_UI_PAGE '+JSON.stringify(redact((await page.locator('body').innerText().catch(()=>'')).slice(0,1500))));
  if(process.env.ACCOUNT_UI_SHOTS&&browser)for(const [i,page] of browser.contexts().flatMap(c=>c.pages()).entries())
    await page.screenshot({path:join(process.env.ACCOUNT_UI_SHOTS,'account-ui-'+target+'-'+domain+'-'+i+'.png'),fullPage:true}).catch(()=>{});
  throw error;
}finally{
  if(browser)await browser.close().catch(()=>{});
  if(started)try{docker('down','--volumes','--remove-orphans');}catch(e){console.error(redact(e.message));}
  rmSync(scratch,{recursive:true,force:true});
}
