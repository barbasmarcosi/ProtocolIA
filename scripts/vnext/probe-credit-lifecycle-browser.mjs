import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,maker=process.env.COCOME_SCOPED_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&manager&&maker&&reader&&manager!==maker&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const errors=[];
const pool='BROWSER-POOL',loan='BROWSER-LOAN';
try{
 // All registry and financial writes below are real generated browser operations.
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);await p.getByRole('button',{name:'Entrar',exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();return p;
 }
 async function navigate(p,resource){await p.getByRole('button',{name:resource,exact:true}).click();await p.getByRole('heading',{name:/Registros/}).waitFor();}
 const managerPage=await login(manager),makerPage=await login(maker),readPage=await login(reader);
 async function execute(p,resource,name,key,fields,expectedActor,expectedError){
  await navigate(p,resource);
  const panel=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name,exact:true})}),t=n=>panel.getByTestId(n);
  await panel.waitFor();
  if(await t('atomic-new').count())await t('atomic-new').click();
  await t('atomic-command-id').fill(key);
  for(const [k,v] of Object.entries(fields))await t('atomic-input-'+k).fill(String(v));
  await t('atomic-execute').click();
  if(expectedError){await t('atomic-error').waitFor();assert.match(await t('atomic-error').innerText(),expectedError);assert.equal(await t('atomic-result').count(),0);return t;}
  await t('atomic-result').waitFor();
  assert.match(await t('atomic-result').innerText(),new RegExp('Actor: '+expectedActor));
  return t;
 }
 const m='cocome_manager',s='atomic_scoped',link={case_id:loan,pool_id:pool};
 const poolCreated=await execute(managerPage,'CashPool','Create cash pool','B-POOL',{pool_id:pool,business_day:100},m);
 assert.equal(await poolCreated('atomic-result-pool-available').innerText(),'0');
 assert.equal(await poolCreated('atomic-result-pool-closed_through').innerText(),'-1');
 const cash=await execute(managerPage,'CashPool','Open cash','B-OPEN',{pool_id:pool,effective_day:100,amount:100000},m);
 assert.equal(await cash('atomic-result-pool-available').innerText(),'100000');
 await execute(managerPage,'Customer','Create customer','B-CUSTOMER',{customer_id:'BROWSER-CUSTOMER',label:'BrowserClient'},m);
 const product=await execute(managerPage,'ProductVersion','Create product version','B-PRODUCT',{product_id:'BROWSER-PRODUCT',family:'BrowserProduct',version:1,count:3,period:30,rate:100,fee:50,priority:0},m);
 assert.equal(await product('atomic-result-product-rate').innerText(),'100');
 const draft=await execute(makerPage,'CreditCase','Create application','B-APPLICATION',{...link,customer_id:'BROWSER-CUSTOMER',product_id:'BROWSER-PRODUCT',amount:10001},s);
 assert.equal(await draft('atomic-result-credit-state').innerText(),'draft');
 assert.equal(await draft('atomic-result-credit-rate').innerText(),'100');
 const submitted=await execute(makerPage,'CreditCase','Submit credit','B-SUBMIT',link,s);
 assert.equal(await submitted('atomic-result-credit-state').innerText(),'submitted');
 assert.equal(await makerPage.getByRole('heading',{name:'Approve credit',exact:true}).count(),0);
 const approval=await execute(managerPage,'CreditCase','Approve credit','B-APPROVE',link,m);
 assert.equal(await approval('atomic-result-credit-state').innerText(),'approved');
 const draw=await execute(managerPage,'CreditCase','Disburse credit','B-DRAW',link,m);
 assert.equal(await draw('atomic-result-credit-state').innerText(),'active');
 assert.equal(await draw('atomic-collection-installment-0-day').innerText(),'130');
 assert.equal(await draw('atomic-collection-installment-0-principal').innerText(),'3334');
 assert.equal(await draw('atomic-collection-installment-2-principal').innerText(),'3333');
 const paid=await execute(managerPage,'CreditCase','Repay credit','B-PAY',{...link,payment:10251,effective_day:100},m);
 assert.equal(await paid('atomic-result-credit-state').innerText(),'closed');
 assert.equal(await paid('atomic-collection-payment_posting-0-signed_amount').innerText(),'10251');
 const reversed=await execute(managerPage,'CreditCase','Reverse credit','B-REVERSE',{...link,target:'B-PAY',effective_day:100},m);
 assert.equal(await reversed('atomic-result-credit-state').innerText(),'active');
 assert.equal(await reversed('atomic-collection-reversal_posting-0-signed_amount').innerText(),'-10251');
 const repaid=await execute(managerPage,'CreditCase','Repay credit','B-REPAY',{...link,payment:10251,effective_day:100},m);
 assert.equal(await repaid('atomic-result-credit-state').innerText(),'closed');
 const closed=await execute(managerPage,'CashPool','Close period','B-CLOSE',{pool_id:pool,through_day:100},m);
 for(const k of ['arrears','outstanding','delinquent','active_count'])assert.equal(await closed('atomic-result-pool-'+k).innerText(),'0');
 assert.equal(await closed('atomic-result-pool-business_day').innerText(),'101');
 // Read-only operator consults generated protected records after reload;
 // no mutation panels, no cross-scope record, no reliance on write response.
 await readPage.reload();
 // Demo sessions may intentionally require a fresh login after reload.
 const loginField=readPage.getByTestId('username'),navButton=readPage.getByRole('button',{name:'CreditCase',exact:true});
 await Promise.any([loginField.waitFor({state:'visible'}),navButton.waitFor({state:'visible'})]);
 if(await loginField.isVisible()){
  const [u,pw]=Buffer.from(reader.slice(6),'base64').toString().split(':');
  await readPage.getByTestId('username').fill(u);await readPage.getByTestId('password').fill(pw);await readPage.getByRole('button',{name:'Entrar',exact:true}).click();
 }
 await navigate(readPage,'CreditCase');
 assert.equal(await readPage.getByTestId('atomic-command-panel').count(),0);
 await readPage.getByTestId('open-detail-'+loan).click();
 const detail=readPage.getByTestId('detail-dialog');await detail.waitFor();
 assert.match(await detail.innerText(),/closed/i);assert.match(await detail.innerText(),/10251/);
 const scopeDenied=await readPage.request.get(base+'/api/credit-cases/X',{headers:{authorization:reader}});assert.equal(scopeDenied.status(),404);
 const fetched=await readPage.request.get(base+'/api/cash-pools/'+pool,{headers:{authorization:reader}});
 assert.equal(fetched.status(),200);const state=await fetched.json();assert.equal(String(state.available),'100250');assert.equal(String(state.outstanding),'0');
 // Verify real immutable audit, roles and journal, not only the DOM.
 assert.equal(sql("SELECT state||':'||received||':'||event_seq FROM credit_case WHERE id='BROWSER-LOAN';"),'closed:10251:3');
 assert.equal(sql("SELECT actor_key FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key='B-SUBMIT';"),s);
 assert.equal(sql("SELECT actor_key FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key='B-APPROVE';"),m);
 assert.equal(sql("SELECT count(*) FROM pia_journal WHERE scope_key='b1' AND pool_key='BROWSER-POOL';"),'16');
 assert.equal(sql("SELECT sum(signed_amount) FROM pia_journal WHERE scope_key='b1' AND pool_key='BROWSER-POOL';"),'0');
 await readPage.keyboard.press('Escape');
 async function history(resource,name,id){
  await navigate(readPage,resource);
  const panel=readPage.getByTestId('atomic-history-'+name);
  await panel.getByTestId('history-id').fill(id);
  await panel.getByTestId('history-query').click();
  await panel.getByTestId('history-result').waitFor();return panel;
 }
 const schedule=await history('CreditCase','creditSchedule',loan);assert.equal(await schedule.getByTestId('history-0-principal').innerText(),'3334');
 assert.equal(await schedule.getByTestId('history-2-day').innerText(),'190');
 const journal=await history('CashPool','cashJournal',pool);assert.equal(await journal.locator('tbody tr').count(),16);
 const closes=await history('CashPool','cashClosures',pool);assert.equal(await closes.getByTestId('history-0-outstanding').innerText(),'0');
 async function read(path,status=200){const r=await readPage.request.get(base+path,{headers:{authorization:reader}});assert.equal(r.status(),status,path);return r.ok()?r.json():null;}
 const first=await read('/api/cash-pools/'+pool+'/journal?limit=3&offset=0');assert.equal(first.items.length,3);assert.equal(first.hasMore,true);
 const next=await read('/api/cash-pools/'+pool+'/journal?limit=3&offset=3');assert.notDeepEqual(first.items,next.items);
 const last=await read('/api/cash-pools/'+pool+'/journal?limit=3&offset=15');assert.equal(last.items.length,1);assert.equal(last.hasMore,false);
 await read('/api/cash-pools/X/journal?limit=50&offset=0',404);await read('/api/credit-cases/X/schedule?limit=50&offset=0',404);
 await read('/api/cash-pools/'+pool+'/journal?limit=51&offset=0',400);await read('/api/cash-pools/'+pool+'/journal?limit=1&limit=2&offset=0',400);
 assert.deepEqual(errors,[]);
 console.log('CREDIT_BROWSER_HISTORICAL_READ_PASS');
 console.log('CREDIT_BROWSER_LIFECYCLE_PASS registry, two actors, application, disbursement, schedule, payoff, reversal, close, protected read, immutable audit');
}finally{await browser.close();}
