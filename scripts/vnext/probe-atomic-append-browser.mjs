import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
sql("INSERT INTO cash_pool(id,branch,available) VALUES ('UI-P','b1',10000); INSERT INTO credit_case(id,branch,pool,state,amount,allocated,count,period,rate,fee,day) VALUES ('UI-C','b1','UI-P','approved',4321,0,3,30,100,50,100);");
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();
  await p.getByRole('button',{name:'CreditCase',exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();
  return p;
 }
 const p=await login(auth),disbursement=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name:'Disburse credit',exact:true})}),t=n=>n==='atomic-command-panel'?disbursement:disbursement.getByTestId(n);
 await t('atomic-command-panel').waitFor();
 await t('atomic-command-id').fill('UI-RETRY');
 await t('atomic-input-case_id').fill('UI-C');await t('atomic-input-pool_id').fill('UI-P');
 // Execute a real command and drop ONLY its response in the browser.
 // No fake successful HTTP payload; PostgreSQL must already contain the result.
 let lost=false,deniedRetry=false;
 await p.route('**/api/disburse-credit',async route=>{
  if(!lost){lost=true;const response=await route.fetch();assert.equal(response.status(),200);await route.abort('failed');}
  else if(!deniedRetry){
   // The real backend rejects the replay with reader authority. That is not
   // evidence that the original manager operation failed to commit.
   deniedRetry=true;const response=await route.fetch({headers:{...route.request().headers(),authorization:reader}});
   assert.equal(response.status(),403);await route.fulfill({response});
  }else await route.continue();
 });
 await t('atomic-execute').click();
 await t('atomic-error').waitFor();
 assert.match(await t('atomic-error').innerText(),/No pudimos confirmar/);
 assert.equal(await t('atomic-new').count(),0);
 assert.ok(await t('atomic-command-id').isDisabled());
 assert.ok(await t('atomic-input-case_id').isDisabled());
 assert.equal(sql("SELECT state||':'||allocated::text FROM credit_case WHERE id='UI-C';"),'active:4321');
 assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI-P';"),'5679');
 await t('atomic-execute').click();
 await p.getByText(/El resultado anterior sigue sin confirmarse/).waitFor();
 assert.ok(deniedRetry);assert.equal(await t('atomic-new').count(),0);
 assert.ok(await t('atomic-command-id').isDisabled());
 assert.ok(await t('atomic-input-case_id').isDisabled());
 assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-RETRY' AND scope_key='b1';"),'1');
 assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI-P';"),'5679');
 await t('atomic-execute').click();await t('atomic-result').waitFor();
 assert.equal(await t('atomic-result-credit-allocated').innerText(),'4321');
 assert.equal(await t('atomic-result-credit-state').innerText(),'active');
 assert.equal(await t('atomic-result-pool-available').innerText(),'5679');
 const pyo=spawnSync('python',['-c','import sys,json;sys.path.insert(0,"experiments/fineract-credit-grand-challenge");from credit_oracle import Terms,schedule,PRIORITIES;print(json.dumps([{k:str(v) for k,v in r.items()} for r in schedule(Terms(4321,3,30,100,50,PRIORITIES[0],100))]))'],{encoding:'utf8'});
 assert.equal(pyo.status,0,pyo.stderr);
 const expected=JSON.parse(pyo.stdout);
 await t('atomic-collection-installment').waitFor();await t('atomic-collection-posting').waitFor();
 for(let i=0;i<expected.length;i++)for(const [k,v] of Object.entries(expected[i]))assert.equal(await t('atomic-collection-installment-'+i+'-'+k).innerText(),v);
 assert.equal(await t('atomic-collection-posting-0-signed_amount').innerText(),'4321');
 assert.equal(await t('atomic-collection-posting-1-signed_amount').innerText(),'-4321');
 assert.equal(sql("SELECT count(*) FROM pia_append_installment WHERE command_key='UI-RETRY' AND scope_key='b1';"),'3');
 assert.equal(sql("SELECT count(*) FROM pia_append_posting WHERE command_key='UI-RETRY' AND scope_key='b1';"),'2');
 assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-RETRY' AND actor_key='cocome_manager' AND scope_key='b1';"),'1');
 assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI-P';"),'5679');
 await t('atomic-new').click();assert.equal(await t('atomic-result').count(),0);
 await t('atomic-command-id').fill('UI-CROSS');
 await t('atomic-input-case_id').fill('C2');await t('atomic-input-pool_id').fill('P3');
 await t('atomic-execute').click();await t('atomic-error').waitFor();
 assert.match(await t('atomic-error').innerText(),/Registro no disponible/);
 assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-CROSS';"),'0');
 const rp=await login(reader);assert.equal(await rp.getByTestId('atomic-command-panel').count(),0);
 const bp=await login(beta);await bp.getByTestId('atomic-command-panel').waitFor();
 await bp.getByTestId('atomic-command-id').fill('UI-BETA-CROSS');
 await bp.getByTestId('atomic-input-case_id').fill('UI-C');await bp.getByTestId('atomic-input-pool_id').fill('UI-P');
 await bp.getByTestId('atomic-execute').click();await bp.getByTestId('atomic-error').waitFor();
 assert.match(await bp.getByTestId('atomic-error').innerText(),/Registro no disponible/);
 assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-BETA-CROSS';"),'0');
 if(process.env.PROTOCOLIA_COMPOSITION_TEST==='yes'){
  const review=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name:'Review credit',exact:true})});
  const rt=n=>review.getByTestId(n);
  await review.waitFor();
  await rt('atomic-command-id').fill('UI-RETRY');
  await rt('atomic-input-case_id').fill('UI-C');await rt('atomic-input-pool_id').fill('UI-P');
  await rt('atomic-execute').click();await rt('atomic-error').waitFor();
  assert.match(await rt('atomic-error').innerText(),/conflicto/);
  await rt('atomic-new').click();await rt('atomic-command-id').fill('UI-REVIEW');
  await rt('atomic-input-case_id').fill('UI-C');await rt('atomic-input-pool_id').fill('UI-P');
  await rt('atomic-execute').click();await rt('atomic-result').waitFor();
  assert.equal(await rt('atomic-result-credit-state').innerText(),'reviewed');
  assert.equal(sql("SELECT state FROM credit_case WHERE id='UI-C';"),'reviewed');
  assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI-P';"),'5679');
  const res=await fetch(base+'/api/review-credit',{method:'POST',headers:{authorization:beta,'content-type':'application/json'},body:JSON.stringify({command:'DENIED-REVIEW',case_id:'C2',pool_id:'P3'})});
  assert.equal(res.status,403);
  assert.equal(await bp.getByRole('heading',{name:'Review credit',exact:true}).count(),0);
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-REVIEW';"),'1');
  console.log('COMPOSED_HTTP_BROWSER_PASS');
 }
 assert.deepEqual(errors,[]);
 console.log('ATOMIC_APPEND_BROWSER_PASS (mobile generated form, actual committed response lost, authorized replay temporarily denied by real backend, identical retry recovered, unchanged balance and persisted schedules/postings, scoped denial and reader gate)');
}finally{await browser.close();}
