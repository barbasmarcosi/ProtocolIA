// GEN-2 typed storage witness (inspection log): database-assigned int32
// identities that a client can never supply or forge, persisted booleans,
// a declared default for an omitted property versus an explicit null, a typed
// int32 reference with restrict, integer path parsing before any SQL,
// concurrent inserts and the generated screens for booleans.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-inspection-log-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'InspectionLog');
const project='pia_inspection_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-inspection-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'site_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'site_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const psql=q=>run('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);
const sql=q=>{const r=psql(q);if(r.status!==0)throw Error('psql failed: '+r.stderr);return r.stdout.trim();};
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const port=Number(env.PROTOCOLIA_HOST_PORT);
  const send=(method,path,body,headers={})=>new Promise((ok,ko)=>{
    const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...headers,...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
      let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,text}));});
    r.on('error',ko);if(payload!==undefined)r.write(payload);r.end();});
  for(let i=0;;i++){try{if((await send('GET','/health')).status===200)break;}catch{}
    if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  const basic=(u,p)=>'Basic '+Buffer.from(u+':'+p).toString('base64');
  const manager=basic(env.PROTOCOLIA_MANAGER_USERNAME,env.PROTOCOLIA_MANAGER_PASSWORD);
  const reader=basic(env.PROTOCOLIA_READER_USERNAME,env.PROTOCOLIA_READER_PASSWORD);
  async function call(method,path,status,body,auth=manager){
    const r=await send(method,path,body,auth?{Authorization:auth}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    return r.text?JSON.parse(r.text):null;
  };
  const count=t=>Number(sql('SELECT count(*) FROM '+t));
  // Both targets report the same field and code for each typed refusal.
  async function issue(method,path,body,field,code,auth=manager){
    const r=await send(method,path,body,auth?{Authorization:auth}:{});
    assert.equal(r.status,400,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,300));
    assert.deepEqual(JSON.parse(r.text).issues,[{field,code}],'Consistent Nest/Spring typed refusal '+method+' '+path+' '+JSON.stringify(body));
  }

  // Storage is typed in PostgreSQL itself: identity column (ALWAYS), booleans,
  // a NOT NULL column with the declared default, a nullable boolean, an int FK.
  const column=(t,c)=>sql("SELECT data_type||'|'||is_nullable||'|'||coalesce(column_default,'')||'|'||is_identity||'|'||coalesce(identity_generation,'') FROM information_schema.columns WHERE table_name='"+t+"' AND column_name='"+c+"'");
  assert.equal(column('site','id'),'integer|NO||YES|ALWAYS');
  assert.equal(column('site','active'),'boolean|NO|true|NO|');
  assert.equal(column('site','hazardous'),'boolean|NO||NO|');
  assert.equal(column('inspection','follow_up'),'boolean|YES||NO|');
  assert.equal(column('inspection','site'),'integer|NO||NO|');

  // Absence stores the declared default; the identity comes from the database.
  const first=await call('POST','/api/sites',201,{name:'North yard',hazardous:false});
  assert.ok(Number.isInteger(first.id)&&first.id>0);
  assert.deepEqual(first,{id:first.id,name:'North yard',active:true,hazardous:false});
  const second=await call('POST','/api/sites',201,{name:'Tank farm',active:false,hazardous:true});
  assert.equal(second.active,false);assert.equal(second.hazardous,true);assert.ok(second.id>first.id);
  // A client identity is refused, whatever its value, and nothing is stored.
  const before=count('site');
  for(const id of [second.id+100,first.id,'7',null])await issue('POST','/api/sites',{id,name:'Forged',hazardous:false},'id','server_managed');
  // Explicit null is not absence: a non-nullable defaulted boolean refuses it.
  await issue('POST','/api/sites',{name:'Null active',active:null,hazardous:false},'active','required');
  for(const hazardous of ['true',1,0,'yes'])await issue('POST','/api/sites',{name:'Typed',hazardous},'hazardous','invalid_type');
  await issue('POST','/api/sites',{name:'Typed',hazardous:null},'hazardous','required');
  await issue('POST','/api/sites',{name:'Missing'},'hazardous','required');
  assert.equal(count('site'),before);
  // The database refuses a forged identity too (GENERATED ALWAYS).
  assert.notEqual(psql("INSERT INTO site (id,name,hazardous) VALUES (999999,'Raw',false)").status,0);
  assert.equal(count('site'),before);

  // Integer path identities parse before any lookup.
  assert.deepEqual(await call('GET','/api/sites/'+first.id,200,undefined,reader),first);
  for(const bad of ['abc','1.5','01','-','2147483648',encodeURIComponent(' 1')])await issue('GET','/api/sites/'+bad,undefined,'id','invalid_type',reader);
  await call('GET','/api/sites/2147483647',404,undefined,reader);
  await call('GET','/api/sites/'+first.id,401,undefined,null);
  await call('POST','/api/sites',403,{name:'Denied',hazardous:false},reader);

  // A boolean patch: typed, never null, never the identity.
  assert.equal((await call('PATCH','/api/sites/'+first.id+'/active',200,{active:false})).active,false);
  assert.equal((await call('GET','/api/sites/'+first.id,200,undefined,reader)).active,false);
  for(const active of ['false',0])await issue('PATCH','/api/sites/'+first.id+'/active',{active},'active','invalid_type');
  await issue('PATCH','/api/sites/'+first.id+'/active',{active:null},'active','required');
  await call('PATCH','/api/sites/'+first.id+'/active',400,{active:true,id:5});
  await issue('PATCH','/api/sites/abc/active',{active:true},'id','invalid_type');
  await call('PATCH','/api/sites/2147483000/active',404,{active:true});
  assert.equal((await call('PATCH','/api/sites/'+first.id+'/active',200,{active:true})).active,true);

  // A typed reference: int32, to an existing site, restrict on delete.
  const omitted=await call('POST','/api/inspections',201,{site:first.id,passed:true,notes:'Fence intact'});
  assert.deepEqual(omitted,{id:omitted.id,site:first.id,passed:true,followUp:null,notes:'Fence intact'});
  const explicitNull=await call('POST','/api/inspections',201,{site:first.id,passed:false,followUp:null,notes:'Gate rusted'});
  assert.equal(explicitNull.followUp,null);
  const flagged=await call('POST','/api/inspections',201,{site:second.id,passed:false,followUp:true,notes:'Valve leak'});
  assert.equal(flagged.followUp,true);
  const inspections=count('inspection');
  for(const site of [String(first.id),first.id+0.5])await issue('POST','/api/inspections',{site,passed:true,notes:'Typed reference'},'site','invalid_type');
  await issue('POST','/api/inspections',{site:null,passed:true,notes:'Typed reference'},'site','required');
  const missingStatus=(await send('POST','/api/inspections',{site:2147480000,passed:true,notes:'Missing site'},{Authorization:manager})).status;
  assert.ok([400,409,422].includes(missingStatus),'missing reference '+missingStatus);console.log('INSPECTION_LOG_MISSING_REFERENCE_STATUS='+missingStatus);
  assert.equal(count('inspection'),inspections);
  // A refused insert may consume an identity value: identities increase, they are not gapless.
  const next=await call('POST','/api/inspections',201,{site:second.id,passed:true,notes:'Valve replaced'});
  assert.ok(next.id>flagged.id);
  const page=await call('GET','/api/inspections?limit=50&offset=0',200,undefined,reader);
  assert.equal(page.total,4);assert.ok(page.items.every(x=>Number.isInteger(x.id)&&typeof x.passed==='boolean'&&Number.isInteger(x.site)));

  // Restrict: a referenced site is not deleted; an unreferenced one is.
  await call('DELETE','/api/sites/'+first.id,409);
  assert.equal((await call('GET','/api/sites/'+first.id,200,undefined,reader)).id,first.id);
  const spare=await call('POST','/api/sites',201,{name:'Spare lot',hazardous:false});
  await call('DELETE','/api/sites/'+spare.id,403,undefined,reader);
  await call('DELETE','/api/sites/'+spare.id,204);
  await call('DELETE','/api/sites/'+spare.id,404);
  await issue('DELETE','/api/sites/x1',undefined,'id','invalid_type');

  // Concurrent inserts get distinct identities; each committed row is readable.
  const burst=await Promise.all(Array.from({length:24},(_,i)=>send('POST','/api/sites',{name:'Burst '+i,hazardous:i%2===0},{Authorization:manager})));
  assert.ok(burst.every(r=>r.status===201),burst.map(r=>r.status).join());
  const ids=burst.map(r=>JSON.parse(r.text).id);
  assert.equal(new Set(ids).size,24);assert.ok(ids.every(id=>id>spare.id));
  assert.equal(Number(sql('SELECT count(DISTINCT id) FROM site WHERE name LIKE \'Burst %\'')),24);
  const sites=await call('GET','/api/sites?limit=50&offset=0',200,undefined,reader);
  assert.equal(sites.total,26);
  assert.deepEqual(sites.items.map(x=>x.id),[...sites.items.map(x=>x.id)].sort((a,b)=>a-b));

  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[],posts=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/sites'))posts.push(r.postDataJSON());});
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);
      await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
      await page.getByRole('button',{name:'Entrar'}).click();
      await page.getByTestId('open-create').first().waitFor();
      await page.getByRole('button',{name:'Sitios',exact:true}).click();
      await page.getByTestId('open-create').click();
      // The database-assigned identity is not a form field; booleans are Sí/No choices.
      await page.getByTestId('create-name').waitFor();
      assert.equal(await page.getByTestId('create-id').count(),0);
      await page.getByTestId('create-name').fill('Browser depot');
      await page.getByTestId('create-hazardous').click();
      await page.getByRole('option',{name:'Sí',exact:true}).click();
      await page.getByRole('button',{name:'Crear',exact:true}).click();
      await page.getByText('Registro creado correctamente.').waitFor();
      // The new row sorts after the 26 earlier sites, on the second page.
      await page.getByRole('button',{name:'Siguiente'}).click();
      const created=page.locator('table tbody tr').filter({hasText:'Browser depot'}).first();
      await created.waitFor();
      assert.equal(posts.length,1);assert.equal(Object.hasOwn(posts[0],'id'),false);
      assert.equal(posts[0].hazardous,true);assert.equal(posts[0].active,true);
      const stored=JSON.parse(sql("SELECT row_to_json(s) FROM site s WHERE name='Browser depot'"));
      assert.equal(stored.hazardous,true);assert.equal(stored.active,true);assert.ok(Number.isInteger(stored.id));
      await page.getByTestId('open-detail-'+stored.id).click();
      const detail=page.locator('dl').first();await detail.waitFor();
      assert.match(await detail.innerText(),/Material peligroso\s*Sí/);
      assert.match(await detail.innerText(),/Activo\s*Sí/);
      await page.getByTestId('rename').selectOption('false');
      await page.getByRole('button',{name:'Guardar cambios'}).click();
      for(let i=0;i<50&&sql('SELECT active FROM site WHERE id='+stored.id)!=='f';i++)await new Promise(r=>setTimeout(r,200));
      assert.equal(sql('SELECT active FROM site WHERE id='+stored.id),'f');
      await page.waitForFunction(()=>/Activo\s*No/.test(document.querySelector('dl')?.innerText??''));
      console.log('INSPECTION_LOG_BROWSER_PASS '+target);
      assert.deepEqual(errors,[]);
    }finally{await browser.close();}
  }
  console.log('INSPECTION_LOG_TYPED_STORAGE_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
