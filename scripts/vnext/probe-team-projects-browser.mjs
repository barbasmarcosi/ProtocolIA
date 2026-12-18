// F4.A R10 (docs/vnext/s33r/ACCEPTANCE.md, case 27) on the generated screens
// of examples/vnext/team-projects: sign-up, sign-in and sign-out; a project
// and a task created from the screens; the task marked done; tasks listed
// and searched; a project shared with a team; a comment; and a person who
// reads the project through the team sees no edit, transition or removal
// control, while the API refuses the same change. Requires Playwright with
// Chromium; runs against a generated app in a random disposable Compose
// project. The server stays the authority: each step is checked over HTTP.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-team-projects-browser.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const project='pia_teamui_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-teamui-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'teamui_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'teamui_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const run=(...args)=>spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),...args],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));}
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
const wait=async(check,what)=>{for(let i=0;i<75;i++){if(await check())return;await new Promise(r=>setTimeout(r,200));}throw Error('Timed out: '+what);};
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
    const page=await browser.newPage({viewport:{width:1280,height:900},locale:'es-AR'});
    page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
    page.token=null;page.on('request',r=>{const v=r.headers().authorization;if(typeof v==='string'&&/^(Bearer|Token) \S+$/.test(v))page.token=v;});
    await page.goto(base+'/',{waitUntil:'networkidle'});
    await page.getByTestId('account-login').waitFor();
    return page;
  };
  const section=(page,name)=>page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button',{name,exact:true}).click();
  const pick=async(scope,page,field,text)=>{
    await scope.getByTestId('create-'+field).click();
    // The accessible name: a record's name, without its code shown beside it.
    await page.getByRole('option',{name:new RegExp('^\\s*'+text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*$','i')}).first().click();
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
    await page.getByTestId('signup-email').fill(name+'@teams.test');
    await page.getByTestId('signup-password').fill('pass-'+name+'-1234');
    await page.getByTestId('signup-submit').click();
    await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
    assert.ok(page.token,'the screen keeps the account token');
  };
  // Sign-up of two people from the screens.
  const ana=await open();await signUp(ana,'ana');
  const ben=await open();await signUp(ben,'ben');
  await ben.getByRole('button',{name:'Cerrar sesión'}).click();
  await ben.getByTestId('account-login').waitFor();
  // A project and a task created from the screens.
  await section(ana,'Proyectos');
  await create(ana,async d=>{await d.getByTestId('create-title').fill('Launch plan');});
  const launch=(await api('GET','/api/projects?q=Launch',undefined,ana.token)).data.items[0];
  assert.deepEqual([launch.title,launch.level,launch.archived],['Launch plan','admin',false]);
  await section(ana,'Tareas');
  await create(ana,async d=>{
    await pick(d,ana,'project',String(launch.id));
    await d.getByTestId('create-title').fill('Write brief');
    await pick(d,ana,'done','No');
    await d.getByTestId('create-priority').fill('3');
    await d.getByTestId('create-percentDone').fill('0');
  });
  assert.equal((await api('POST','/api/tasks',{project:launch.id,title:'Order chairs',done:false,priority:1,percentDone:0},ana.token)).status,201);
  const tasks=async(q='')=>(await api('GET','/api/tasks?limit=50'+q,undefined,ana.token)).data.items;
  const brief=(await tasks()).find(t=>t.title==='Write brief');
  assert.deepEqual([brief.project,brief.done,brief.doneAt??null,brief.level],[launch.id,false,null,'admin']);
  // Marked done from the detail; the server stamps the moment.
  await ana.getByTestId('open-detail-'+brief.id).click();
  const edit=ana.getByTestId('generic-edit-changeTask');await edit.waitFor();
  await pick(edit,ana,'done','Sí');
  await edit.getByTestId('save-changeTask').click();
  await wait(async()=>(await tasks()).find(t=>t.id===brief.id).done===true,'task done');
  assert.ok((await tasks()).find(t=>t.id===brief.id).doneAt);
  await ana.keyboard.press('Escape');
  // Listed and searched from the screen.
  await section(ana,'Proyectos');await section(ana,'Tareas');
  const chairs=(await tasks()).find(t=>t.title==='Order chairs');
  await ana.getByTestId('open-detail-'+chairs.id).waitFor();
  const filters=ana.getByTestId('query-filters');
  await filters.locator('summary').click();
  await filters.locator('input[type=text]').first().fill('brief');
  await filters.getByRole('button',{name:'Filtrar',exact:true}).click();
  await wait(async()=>await ana.getByTestId('open-detail-'+chairs.id).count()===0,'search result');
  assert.ok(await ana.getByTestId('open-detail-'+brief.id).count()===1);
  // Shared with a team; ben joins the team (the team screen covers membership over HTTP).
  await section(ana,'Equipos');
  await create(ana,async d=>{await d.getByTestId('create-name').fill('Core');});
  const core=(await api('GET','/api/teams?limit=50',undefined,ana.token)).data.items.find(t=>t.name==='Core');
  assert.equal((await api('POST','/api/team-members',{team:core.id,person:'ben',level:'read'},ana.token)).status,201);
  await section(ana,'Compartido con equipos');
  await create(ana,async d=>{
    await pick(d,ana,'project',String(launch.id));
    await pick(d,ana,'team','Core');
    await pick(d,ana,'level','read');
  });
  const shares=(await api('GET','/api/project-team-shares?limit=50',undefined,ana.token)).data.items;
  assert.deepEqual(shares.map(s=>[s.project,s.team,s.level]),[[launch.id,core.id,'read']]);
  // A comment from the screen.
  await section(ana,'Comentarios');
  await create(ana,async d=>{await pick(d,ana,'task',String(brief.id));await d.getByTestId('create-text').fill('Looks good');});
  const comments=(await api('GET','/api/comments?limit=50',undefined,ana.token)).data.items;
  assert.deepEqual(comments.map(c=>[c.task,c.text,c.author]),[[brief.id,'Looks good','ana']]);
  // Sign-out, and ben signs in: read-only through the team, no change controls.
  await ana.getByRole('button',{name:'Cerrar sesión'}).click();
  await ana.getByTestId('account-login').waitFor();
  await ben.getByTestId('username').fill('ben');
  await ben.getByTestId('password').fill('pass-ben-1234');
  await ben.getByTestId('login-submit').click();
  await ben.getByRole('button',{name:'Cerrar sesión'}).waitFor();
  await section(ben,'Proyectos');
  await ben.getByTestId('open-detail-'+launch.id).click();
  await ben.getByTestId('detail-dialog').waitFor();
  assert.equal(await ben.locator('[data-testid^="generic-edit-"]').count(),0,'a reader sees no edit form');
  assert.equal(await ben.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).count(),0,'a reader sees no removal');
  await ben.keyboard.press('Escape');
  await section(ben,'Tareas');
  await ben.getByTestId('open-detail-'+brief.id).click();
  await ben.getByTestId('detail-dialog').waitFor();
  assert.equal(await ben.locator('[data-testid^="generic-edit-"]').count(),0,'a reader sees no task edit');
  assert.equal(await ben.locator('[data-testid^="transition-"]').count(),0);
  assert.equal(await ben.getByTestId('detail-dialog').getByRole('button',{name:'Eliminar',exact:true}).count(),0);
  // The API refuses the same change.
  assert.equal((await api('PATCH','/api/tasks/'+brief.id,{title:'Hijacked'},ben.token)).status,403);
  assert.equal((await api('PATCH','/api/projects/'+launch.id,{title:'Hijacked'},ben.token)).status,403);
  assert.equal((await tasks()).find(t=>t.id===brief.id).title,'Write brief');
  // Sign-in again as ana restores the session after a sign-out.
  await ana.getByTestId('username').fill('ana');
  await ana.getByTestId('password').fill('pass-ana-1234');
  await ana.getByTestId('login-submit').click();
  await ana.getByRole('button',{name:'Cerrar sesión'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('TEAM_PROJECTS_BROWSER_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(browser)await browser.close();
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
