import { chromium } from 'playwright';
// S24b browser probe: two sessions edit the same versioned draft in the
// generated React UI. Runs only against a generated app in a random
// disposable Compose project; requires Playwright with Chromium.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-versioned-ui.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]);
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const domain={VersionedPurchaseDraft:'drafts'}[ir.namespace];
assert.ok(domain,'unexpected contract '+ir.namespace);
const project='pia_versionui_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-versionui-'));
const env={
  PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',
  PROTOCOLIA_MANAGER_USERNAME:'version_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'version_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'version_scoped',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES:domain+'.read'
};
const secrets=()=>Object.entries(env).filter(([k])=>k.endsWith('PASSWORD')).map(([,v])=>v);
const redact=t=>secrets().reduce((s,v)=>s.replaceAll(v,'[redacted]'),t);
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
function docker(...args){
  const r=spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
  if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+redact((r.stderr||r.error?.message||'').slice(-1800)));
}
function sql(statement){
  return spawnSync('docker',compose('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',statement),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000});
}
const writeEnv=()=>writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
async function ready(base){
  for(let i=0;i<180;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200)return;}catch{}await new Promise(r=>setTimeout(r,1000));}
  throw Error('Generated app not healthy');
}
const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
let started=false,browser;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());writeEnv();
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;await ready(base);
  const api=async(method,path,body)=>{const r=await fetch(base+'/api/'+path,{method,headers:{Authorization:basic('MANAGER'),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const t=await r.text();return {status:r.status,body:t?JSON.parse(t):null};};
  assert.equal((await api('POST','drafts',{code:'UI1',title:'Original'})).status,201);
  browser=await chromium.launch();
  async function login(){
    const page=await browser.newPage({viewport:{width:1280,height:900},locale:'es-AR'});
    page.errors=[];page.on('pageerror',e=>page.errors.push(e.message));
    await page.goto(base+'/',{waitUntil:'networkidle'});
    await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
    await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
    await page.getByRole('button',{name:'Entrar'}).click();
    await page.getByRole('navigation',{name:'Secciones de la aplicación'}).waitFor();
    await page.waitForLoadState('networkidle');
    return page;
  }
  async function open(page){
    for(let i=0;i<3&&await page.getByTestId('detail-dialog').count();i++){await page.getByRole('button',{name:'Cerrar detalle'}).click().catch(()=>{});await page.waitForTimeout(300);}
    await page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button',{name:/^Draft$/}).click();
    await page.waitForLoadState('networkidle');await page.waitForTimeout(400);
    await page.getByTestId('open-detail-UI1').click();
    await page.getByTestId('detail-dialog').waitFor();await page.waitForTimeout(300);
  }
  async function rename(page,value){
    const input=page.getByTestId('detail-dialog').getByTestId('rename');
    await input.fill(value);await input.press('Enter');
    await page.waitForLoadState('networkidle');await page.waitForTimeout(700);
  }
  const conflict=page=>page.getByText(/El documento cambió desde que lo cargaste/).count();
  const a=await login(),b=await login();
  await open(a);await open(b);                         // both editors read revision 1
  await rename(a,'From A');
  let state=await api('GET','drafts/UI1');
  assert.deepEqual([state.body.title,state.body.documentVersion],['From A',2]);
  await rename(b,'From B (stale)');
  assert.ok(await conflict(b)>0,'stale editor is told the document changed');
  state=await api('GET','drafts/UI1');
  assert.deepEqual([state.body.title,state.body.documentVersion],['From A',2],'a stale write changes nothing');
  const shown=await b.getByTestId('detail-dialog').innerText();
  assert.ok(shown.includes('From A')&&!shown.includes('Original'),'the open record is reloaded');
  await open(b);await rename(b,'From B');
  state=await api('GET','drafts/UI1');
  assert.deepEqual([state.body.title,state.body.documentVersion],['From B',3]);
  await rename(a,'From A again');                       // A still works from revision 2
  assert.ok(await conflict(a)>0,'the first editor is protected as well');
  assert.deepEqual([...a.errors,...b.errors],[]);
  console.log('VERSIONED_UI_PASS',metadata.target);
}finally{
  try{await browser?.close();}catch{}
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
