import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
assert.ok(process.env.S9_BROWSER_TOOLS,'Use isolated pinned browser tools');
const {chromium}=createRequire(join(resolve(process.env.S9_BROWSER_TOOLS),'package.json'))('playwright');
const [appsArg,reportsArg]=process.argv.slice(2);
const apps=resolve(appsArg),reports=resolve(reportsArg);
const original=JSON.parse(readFileSync('experiments/five-system-holdout/coffee-acceptance.json','utf8')).criteria.filter(c=>c.channel==='browser');
assert.equal(original.length,7);
const baseline=JSON.parse(readFileSync(join(reports,'s9-baseline.json'),'utf8'));
const freePort=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
let infrastructure=false;
for(const target of ['nestjs','modular-spring']){
 const rows=original.map(c=>({...c,status:'NOT_RUN'}));
 const report={system:'coffee',target,criteria:rows,fullSystem:'NOT_APPROVED',scope:'Original browser groups, necessary-condition witnesses only; no pass from incomplete interactions'};
 const save=()=>writeFileSync(join(reports,'s9-coffee-browser-'+target+'.json'),JSON.stringify(report,null,2)+'\n');
 const root=join(apps,'coffee-round1-'+target);
 const build=baseline.candidates.find(c=>c.candidate==='coffee-round1'&&c.target===target);
 if(build?.buildStatus!=='GENERATED'||!existsSync(root)){report.blocker='Generated candidate unavailable';save();continue;}
 const scratch=mkdtempSync(join(tmpdir(),'pia-coffee-ui-')),project='pia_coffee_ui_'+randomBytes(7).toString('hex');
 const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'coffee_ui_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'coffee_ui_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(await freePort())};
 const envFile=join(scratch,'env');writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 const auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 const docker=(...args)=>{const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024});assert.equal(r.status,0,'Compose '+args[0]+' failed');};
 const request=async(method,path,body)=>{const r=await fetch(base+path,{method,headers:{authorization:auth,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json()};};
 let browser,started=false;
 try{
  started=true;docker('up','--detach','--build');
  let healthy=false;for(let i=0;i<120;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy,'Generated app not healthy');
  for(const name of ['coffee','milk'])assert.equal((await request('POST','/api/ingredients',{name,units:20})).status,201);
  assert.equal((await request('POST','/api/recipes',{code:'seed',price:5,lines:[{lineCode:'seed-coffee',ingredient:'coffee',units:2}]})).status,201);
  browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  async function scenario(id,run){
   const criterion=rows.find(c=>c.id===id),page=await browser.newPage({viewport:{width:1280,height:900}});
   page.setDefaultTimeout(8000);
   const errors=[];page.on('pageerror',e=>errors.push(String(e.message).slice(0,250)));
   const evidence=criterion.evidence={};
   try{
    await page.goto(base);await page.getByTestId('username').fill(env.PROTOCOLIA_MANAGER_USERNAME);await page.getByTestId('password').fill(env.PROTOCOLIA_MANAGER_PASSWORD);
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByRole('navigation',{name:'Secciones de la aplicación'}).waitFor();
    const nav=label=>page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button',{name:label,exact:true}).click();
    const controls=async()=>page.getByRole('button').allTextContents();
    const result=await run({page,nav,controls,evidence});
    criterion.status=result.status;criterion.reason=result.reason;
   }catch(e){criterion.status='NOT_RUN';criterion.reason='Probe did not establish criterion: '+String(e.message).slice(0,300);}
   finally{
    evidence.pageErrors=errors;
    evidence.controls=await page.getByRole('button').allTextContents().catch(()=>[]);
    evidence.visibleText=(await page.locator('body').innerText().catch(()=>'' )).slice(0,5000);
    evidence.screenshot='coffee-'+target+'-'+id+'.png';await page.screenshot({path:join(reports,evidence.screenshot),fullPage:true}).catch(()=>{delete evidence.screenshot;});
    await page.close();save();
    console.log('S9_COFFEE_BROWSER '+JSON.stringify({target,id,status:criterion.status,reason:criterion.reason}));
   }
  }
  const missing=(reason)=>({status:'FAIL',reason});
  const partial=(reason)=>({status:'NOT_RUN',reason});
  await scenario('UC1.menu',async({page,evidence})=>{
   const labels=await page.getByRole('navigation',{name:'Secciones de la aplicación'}).getByRole('button').allTextContents();evidence.navigation=labels;
   // The source requires six distinct main-menu actions. A resource menu
   // of three generic entity tabs is not the required six-action menu.
   const buttons=await page.getByRole('button').allTextContents();
   const patterns=[/add recipe|agregar receta|crear receta/i,/delete recipe|eliminar receta/i,/edit recipe|editar receta/i,/add inventory|agregar inventario/i,/make coffee|comprar|purchase/i,/add ingredient|agregar ingrediente/i];
   const found=patterns.map(p=>buttons.some(b=>p.test(b)));evidence.requiredActionMatches=found;
   return labels.length===3&&found.filter(Boolean).length===0?missing('Generated main screen shows three entity tabs and no distinct six-action CoffeeMaker menu'):partial('Menu navigation and returns not fully established');
  });
  await scenario('UC2.form',async({page,nav,evidence})=>{
   await nav('Recipes');await page.getByTestId('open-create').click();
   const dialog=page.getByTestId('create-dialog');
   await dialog.getByTestId('create-code').fill('browser-recipe');await dialog.getByTestId('create-price').fill('5');
   await dialog.getByTestId('add-detail-row').click();
   const a=dialog.getByTestId('detail-row-0'),b=dialog.getByTestId('detail-row-1');
   await a.getByTestId('create-lineCode').fill('browser-1');await b.getByTestId('create-lineCode').fill('browser-2');
   await a.getByTestId('create-units').fill('2');await b.getByTestId('create-units').fill('1');
   const picker=a.getByTestId('create-ingredient');
   // A disabled reference control after the fixture rows are independently
   // known to exist is an observed necessary-condition failure.
   const selectable=await picker.isEnabled();evidence.firstPickerInitiallyEnabled=selectable;
   try{await picker.click({timeout:8000});}catch(e){
    if(await picker.isDisabled()){evidence.firstPickerEnabledAfterWait=false;return missing('Existing ingredients cannot be selected in the recipe detail form (picker remains disabled)');}throw e;
   }
   await page.getByRole('option',{name:/coffee/i}).click();await b.getByTestId('create-ingredient').click();await page.getByRole('option',{name:/milk/i}).click();
   await b.getByRole('button',{name:'Quitar renglón 2'}).click();assert.equal(await dialog.getByTestId('detail-row-1').count(),0);
   await a.getByTestId('create-units').fill('0');await dialog.getByRole('button',{name:'Crear',exact:true}).click();
   await dialog.getByRole('alert').first().waitFor();assert.ok(await dialog.isVisible());evidence.invalidFormRetained=true;
   return {status:'PASS',reason:'Selected two ingredients, edited quantities, removed one, invalid submission retained form with error'};
  });
  await scenario('UC3.form',async({page,nav,evidence,controls})=>{
   await nav('Recipes');await page.getByTestId('open-detail-seed').waitFor();
   evidence.listControls=await controls();evidence.listCheckboxes=await page.getByRole('checkbox').count();
   await page.getByTestId('open-detail-seed').click();evidence.detailControls=await controls();
   if(evidence.listCheckboxes===0&&!evidence.listControls.some(x=>/eliminar|delete|seleccionar|select/i.test(x))&&!evidence.detailControls.some(x=>/eliminar|delete/i.test(x)))return missing('No recipe multi-selection or deletion action on recipe list/detail');
   return partial('Complete multiple-selection confirmation and stale refresh flow not established');
  });
  await scenario('UC4.form',async({page,nav,evidence,controls})=>{
   await nav('Recipes');await page.getByTestId('open-detail-seed').click();
   evidence.detailControls=await controls();
   if(!evidence.detailControls.some(x=>/editar|modificar|edit|reemplazar|replace/i.test(x)))return missing('No edit/replace action visible on existing recipe detail');
   return partial('Complete prefill, edit, stale-refresh and return flow not established');
  });
  await scenario('UC5.form',async({page,nav,evidence,controls})=>{
   await nav('Inventory');await page.getByTestId('open-detail-coffee').waitFor();evidence.listControls=await controls();
   await page.getByTestId('open-detail-coffee').click();evidence.detailControls=await controls();
   if(![...evidence.listControls,...evidence.detailControls].some(x=>/incrementar|agregar inventario|add inventory|actualizar inventario/i.test(x)))return missing('No inventory quantity addition action visible on inventory list/detail');
   return partial('Batch inventory submission and invalid form retention not established');
  });
  await scenario('UC6.form',async({page,nav,evidence,controls})=>{
   await nav('Recipes');await page.getByTestId('open-detail-seed').waitFor();evidence.listControls=await controls();
   await page.getByTestId('open-detail-seed').click();evidence.detailControls=await controls();
   if(![...evidence.listControls,...evidence.detailControls].some(x=>/comprar|purchase|make coffee|preparar|pagar/i.test(x)))return missing('No beverage purchase/payment action visible on recipe list/detail');
   return partial('Payment, change, refund and menu-return flow not established');
  });
  await scenario('UC7.form',async({page,nav,evidence})=>{
   await nav('Inventory');
   for(const name of ['browser-sugar','browser-cocoa']){
    await page.getByTestId('open-create').click();const dialog=page.getByTestId('create-dialog');
    await dialog.getByTestId('create-name').fill(name);await dialog.getByTestId('create-units').fill('5');
    const [response]=await Promise.all([
     page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/ingredients'),
     dialog.getByRole('button',{name:'Crear',exact:true}).click()
    ]);
    assert.equal(response.status(),201);await dialog.waitFor({state:'hidden'});
   }
   evidence.repeatedCreates=true;
   await page.getByTestId('open-create').click();const dialog=page.getByTestId('create-dialog');
   await dialog.getByTestId('create-name').fill('browser-sugar');await dialog.getByTestId('create-units').fill('0');
   await dialog.getByRole('button',{name:'Crear',exact:true}).click();await dialog.getByRole('alert').first().waitFor();assert.ok(await dialog.isVisible());evidence.invalidFormRetained=true;
   return partial('Repeated creation and invalid form confirmed; source-specific return-to-main-menu still not established');
  });
 }catch(e){infrastructure=true;report.blocker=String(e.message).slice(0,300);}
 finally{if(browser)await browser.close();if(started)try{docker('down','--volumes','--remove-orphans');}catch{infrastructure=true;}rmSync(scratch,{recursive:true,force:true});save();}
 console.log('S9_COFFEE_BROWSER_SUMMARY '+JSON.stringify({target,counts:Object.fromEntries(['PASS','FAIL','NOT_RUN'].map(s=>[s,rows.filter(c=>c.status===s).length])),blocker:report.blocker??null,fullSystem:report.fullSystem}));
}
assert.equal(infrastructure,false,'Browser infrastructure blocker; no acceptance inflation');
