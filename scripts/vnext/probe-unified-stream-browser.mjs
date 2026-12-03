import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
sql("INSERT INTO credit_case(id,branch,pool,state,amount,allocated,count,period,rate,fee,day) VALUES ('UI-C','b1','P1','approved',50,0,1,30,0,0,101);");
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(credential,entity='CreditCase'){
  const p=await browser.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>errors.push(e.message));
  const [u,pw]=Buffer.from(credential.slice(6),'base64').toString().split(':');
  await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);
  await p.getByRole('button',{name:'Entrar',exact:true}).click();
  await p.getByRole('button',{name:entity,exact:true}).click();
  await p.getByRole('heading',{name:/Registros/}).waitFor();
  return p;
 }
 const p=await login(auth),t=n=>p.getByTestId(n);
 async function fill(prefix,command,fields){
  await t(prefix+'-command-panel').waitFor();
  await t(prefix+'-command-id').fill(command);
  for(const [k,v] of Object.entries(fields))await t(prefix+'-input-'+k).fill(v);
 }
 await fill('atomic','UI-D',{case_id:'UI-C',pool_id:'P1'});
 await t('atomic-execute').click();await t('atomic-result').waitFor();
 assert.equal(await t('atomic-collection-installment-0-principal').innerText(),'50');
 assert.equal(await t('atomic-result-pool-available').innerText(),'50');
 await fill('streamPayment','UI-P',{stream:'UI-C',amount:'50',day:'101'});
 let lost=false;
 await p.route('**/api/payments',async route=>{
  if(!lost){lost=true;const response=await route.fetch();assert.equal(response.status(),200);await route.abort('failed');}
  else await route.continue();
 });
 await t('streamPayment-execute').click();await t('streamPayment-error').waitFor();
 assert.match(await t('streamPayment-error').innerText(),/No pudimos confirmar/);
 assert.equal(await t('streamPayment-new').count(),0);
 assert.ok(await t('streamPayment-command-id').isDisabled());
 assert.equal(sql("SELECT state FROM credit_case WHERE id='UI-C';"),'closed');
 assert.equal(sql("SELECT available FROM cash_pool WHERE id='P1';"),'100');
 await t('streamPayment-execute').click();await t('streamPayment-result').waitFor();
 assert.equal(await t('streamPayment-result-outstanding').innerText(),'0');
 assert.equal(await t('streamPayment-result-cash').innerText(),'100');
 assert.equal(sql("SELECT count(*) FROM pia_replay_event WHERE scope_key='b1' AND event_id='UI-P';"),'1');
 await fill('streamReversal','UI-R',{stream:'UI-C',target:'UI-P',day:'101'});
 await t('streamReversal-execute').click();await t('streamReversal-result').waitFor();
 assert.equal(await t('streamReversal-result-outstanding').innerText(),'50');
 assert.equal(sql("SELECT state FROM credit_case WHERE id='UI-C';"),'active');
 await p.getByRole('button',{name:'Branch',exact:true}).click();
 await fill('streamClose','UI-CLOSE',{day:'101'});
 await t('streamClose-execute').click();await t('streamClose-result').waitFor();
 assert.equal(await t('streamClose-result-next_day').innerText(),'102');
 assert.equal(sql("SELECT closed_through FROM pia_replay_clock WHERE scope_key='b1';"),'101');
 const rp=await login(reader);assert.equal(await rp.getByTestId('atomic-command-panel').count(),0);assert.equal(await rp.getByTestId('streamPayment-command-panel').count(),0);
 const bp=await login(beta);await bp.getByTestId('atomic-command-panel').waitFor();
 assert.equal(await bp.getByTestId('streamPayment-command-panel').count(),0);assert.equal(await bp.getByTestId('streamReversal-command-panel').count(),0);
 await bp.getByRole('button',{name:'Branch',exact:true}).click();assert.equal(await bp.getByTestId('streamClose-command-panel').count(),0);
 assert.deepEqual(errors,[]);
 console.log('UNIFIED_STREAM_BROWSER_PASS (generated mobile disburse/pay/reverse/close forms, actual lost payment response and safe retry, persisted state transition, independent capability visibility)');
}finally{await browser.close();}
