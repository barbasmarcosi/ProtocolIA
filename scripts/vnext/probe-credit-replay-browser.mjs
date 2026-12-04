import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const errors=[];
 async function login(c){const p=await browser.newPage({viewport:{width:390,height:844}});p.on('pageerror',e=>errors.push(e.message));const [u,pw]=Buffer.from(c.slice(6),'base64').toString().split(':');await p.goto(base);await p.getByTestId('username').fill(u);await p.getByTestId('password').fill(pw);await p.getByRole('button',{name:'Entrar',exact:true}).click();await p.getByRole('button',{name:'CreditCase',exact:true}).click();await p.getByRole('heading',{name:/Registros/}).waitFor();return p;}
 const p=await login(auth);
 async function execute(name,key,fields){const panel=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name,exact:true})});const t=n=>panel.getByTestId(n);await panel.waitFor();await t('atomic-command-id').fill(key);for(const [k,v] of Object.entries({case_id:'UI',pool_id:'UI',...fields}))await t('atomic-input-'+k).fill(v);await t('atomic-execute').click();await t('atomic-result').waitFor();return t;}
 const a=await execute('Repay credit','UI-PAY',{payment:'200',effective_day:'140'});assert.equal(await a('atomic-result-credit-received').innerText(),'200');
 const b=await execute('Reverse credit','UI-REVERSE',{target:'UI-PAY',effective_day:'150'});assert.equal(await b('atomic-result-credit-received').innerText(),'0');assert.equal(await b('atomic-collection-reversal_posting-0-signed_amount').innerText(),'-200');
 assert.equal(sql("SELECT received||':'||event_seq FROM credit_case WHERE id='UI';"),'0:2');assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI';"),'89999');
 await p.getByRole('button',{name:'CashPool',exact:true}).click();
 const closePanel=p.getByTestId('atomic-command-panel').filter({has:p.getByRole('heading',{name:'Close period',exact:true})}),ct=n=>closePanel.getByTestId(n);
 await closePanel.waitFor();await ct('atomic-command-id').fill('UI-CLOSE');await ct('atomic-input-pool_id').fill('UI');await ct('atomic-input-through_day').fill('1000');await ct('atomic-execute').click();await ct('atomic-result').waitFor();
 assert.equal(await ct('atomic-result-pool-closed_through').innerText(),'1000');assert.equal(await ct('atomic-result-pool-business_day').innerText(),'1001');assert.equal(await ct('atomic-result-pool-arrears').innerText(),'10251');assert.equal(await ct('atomic-result-pool-outstanding').innerText(),'10251');
 const rp=await login(reader);assert.equal(await rp.getByRole('heading',{name:'Reverse credit',exact:true}).count(),0);assert.deepEqual(errors,[]);
 console.log('CREDIT_REPLAY_GENERATED_BROWSER_PASS');
}finally{await browser.close();}
