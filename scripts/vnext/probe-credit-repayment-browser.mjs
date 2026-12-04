import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'CreditCase',exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();return p;
 }
 const p=await login(auth),panel=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name:'Repay credit',exact:true})}),t=n=>panel.getByTestId(n);
 await panel.waitFor();await t('atomic-command-id').fill('UI-PAY');await t('atomic-input-case_id').fill('UI');await t('atomic-input-pool_id').fill('UI');await t('atomic-input-payment').fill('200');await t('atomic-input-effective_day').fill('120');
 // Lose the committed response once; confirm the retry is the same command.
 let lost=false;
 await p.route('**/api/repay-credit',async route=>{
  if(lost){await route.continue();return;}
  lost=true;const response=await route.fetch();assert.equal(response.status(),200);await route.abort('failed');
 });
 await t('atomic-execute').click();await t('atomic-error').waitFor();
 assert.match(await t('atomic-error').innerText(),/No pudimos confirmar/);
 assert.equal(await t('atomic-new').count(),0);
 assert.ok(await t('atomic-command-id').isDisabled());
 assert.equal(sql("SELECT received FROM credit_case WHERE id='UI';"),'200');
 await t('atomic-execute').click();await t('atomic-result').waitFor();
 assert.equal(await t('atomic-result-credit-received').innerText(),'200');
 assert.equal(await t('atomic-collection-payment_allocation-0-principal').innerText(),'50');
 assert.equal(await t('atomic-collection-payment_allocation-0-interest').innerText(),'100');
 assert.equal(await t('atomic-collection-payment_allocation-0-fee').innerText(),'50');
 assert.equal(await t('atomic-collection-payment_posting-0-signed_amount').innerText(),'200');
 assert.equal(sql("SELECT received FROM credit_case WHERE id='UI';"),'200');
 assert.equal(sql("SELECT count(*) FROM pia_append_payment_posting WHERE command_key='UI-PAY';"),'4');
 assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='UI-PAY' AND scope_key='b1';"),'1');
 assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI';"),'90199');
 const rp=await login(reader);assert.equal(await rp.getByRole('heading',{name:'Repay credit',exact:true}).count(),0);
 const bp=await login(beta);assert.equal(await bp.getByRole('heading',{name:'Repay credit',exact:true}).count(),0);
 assert.deepEqual(errors,[]);console.log('CREDIT_REPAYMENT_BROWSER_PASS');
}finally{await browser.close();}
