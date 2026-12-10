// Same independent workload and reconciliation driver, separate handwritten app.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync,readFileSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
const source=resolve('research/credit-conventional'),project='pia_cocome_'+randomBytes(8).toString('hex');
const locked=process.env.CREDIT_COMPARISON_LOCK_ROOT;
assert.ok(locked,'Use the exact generated dependency lock for comparison');
const scratch=mkdtempSync(join(tmpdir(),'credit-control-')),envFile=join(scratch,'env'),root=join(scratch,'app');
cpSync(source,root,{recursive:true});
for(const file of ['package.json','package-lock.json'])cpSync(join(locked,file),join(root,file));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(24).toString('hex'),CONTROL_MANAGER_USERNAME:'cocome_manager',CONTROL_READER_USERNAME:'cocome_reader',CONTROL_MAKER_USERNAME:'atomic_scoped',CONTROL_BETA_USERNAME:'control_beta'};
for(const role of ['MANAGER','READER','MAKER','BETA'])env['CONTROL_'+role+'_PASSWORD']=randomBytes(24).toString('hex');
const server=createServer();
const port=await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',()=>{const n=server.address().port;server.close(e=>e?fail(e):ok(n));});});
env.PROTOCOLIA_HOST_PORT=String(port);
writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const base='http://127.0.0.1:'+port;
const basic=r=>'Basic '+Buffer.from(env['CONTROL_'+r+'_USERNAME']+':'+env['CONTROL_'+r+'_PASSWORD']).toString('base64');
const childEnv={...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('MAKER'),COCOME_DISPOSABLE:'yes',CREDIT_LOAD:process.argv.includes('--full')?'full':'smoke',CREDIT_LOAD_TARGET:'conventional-nestjs'};
const full=childEnv.CREDIT_LOAD==='full';
function compose(args,input){
 const p=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,encoding:'utf8',input,timeout:600000,maxBuffer:32*1024*1024});
 let err=p.stderr??'';for(const [key,val] of Object.entries(env))if(key.endsWith('PASSWORD'))err=err.replaceAll(val,'[redacted]');
 assert.equal(p.status,0,err.slice(-3000));return p.stdout.trim();
}
const sql=s=>compose(['exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],s+'\n');
function probe(path,extra={}){
 const p=spawnSync(process.execPath,[resolve(path),root,project,envFile],{env:{...childEnv,...extra},stdio:'inherit',timeout:full?3300000:300000});
 if(p.error)throw p.error;assert.equal(p.status,0,path);
}
async function ready(){
 for(let i=0;i<120;i++){try{const res=await fetch(base+'/health',{headers:{connection:'close'},signal:AbortSignal.timeout(2000)});await res.text();if(res.status===200)return;}catch{}await new Promise(r=>setTimeout(r,1000));}
 throw Error('control health timeout');
}
async function request(path,body,status=200,credential=basic('MANAGER')){
 // This orchestration process performs blocking Docker/SQL subprocesses.
 // Never reuse an idle HTTP socket across a blocked event loop. The measured
 // workload runs in a separate process and retains its original keep-alive.
 let r;
 try{r=await fetch(base+path,{method:'POST',headers:{connection:'close','content-type':'application/json',...(credential?{authorization:credential}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});}
 catch(e){throw new Error('control HTTP transport '+path+' command '+body.command+' '+(e.cause?.code??e.name),{cause:e});}
 const text=await r.text();assert.equal(r.status,status,path+' '+text.slice(0,300));return r.ok?JSON.parse(text):null;
}
const snapshot=()=>sql("SELECT encode(sha256(convert_to(jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM journal t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t))::text,'UTF8')),'hex');");
try{
 compose(['up','--detach','--build']);await ready();
 const empty=snapshot(),body={command:'DENIED',pool_id:'DENIED',business_day:'100'};
 await request('/api/create-cash-pool',body,401,null);
 await request('/api/create-cash-pool',body,403,basic('READER'));
 await request('/api/create-cash-pool',body,403,basic('MAKER'));
 await request('/api/create-cash-pool',{...body,available:'1'},400);
 await request('/api/create-cash-pool',{...body,business_day:'01'},400);
 await request('/api/open-cash',{command:'CROSS',pool_id:'MISSING',effective_day:'100',amount:'1'},404);
 assert.equal(snapshot(),empty);
 if(process.env.CREDIT_CHANGE_PROBE==='yes')probe('research/credit-conventional/change/foreign.mjs',{CREDIT_FOREIGN_AUTH:basic('BETA')});
 probe('scripts/vnext/probe-credit-load.mjs');
 if(process.env.CREDIT_CHANGE_PROBE==='yes')probe('research/credit-conventional/change/probe.mjs');
 probe('research/credit-conventional/probe-shared.mjs');
 const retry={command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'};
 console.log('CONVENTIONAL_ACCEPTANCE_PHASE retry-and-denial');
 const before=snapshot(),original=await request('/api/repay-credit',retry);
 await request('/api/repay-credit',{...retry,payment:'1'},409);
 await request('/api/repay-credit',{...retry,command:'DENY-READ'},403,basic('READER'));
 await request('/api/repay-credit',{...retry,command:'STALE'},409);
 assert.equal(snapshot(),before);
 // Commit-time failure on a new outcome must roll back the pool insert.
 sql("CREATE FUNCTION injected_control_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.command_key='FAULT-CONTROL' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END; $$; CREATE CONSTRAINT TRIGGER injected_control_failure AFTER INSERT ON pia_atomic_command_outcome DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION injected_control_failure();");
 try{await request('/api/create-cash-pool',{command:'FAULT-CONTROL',pool_id:'FAULT-CONTROL',business_day:'100'},500);assert.equal(snapshot(),before);}
 finally{sql('DROP TRIGGER injected_control_failure ON pia_atomic_command_outcome; DROP FUNCTION injected_control_failure();');}
 console.log('CONVENTIONAL_ACCEPTANCE_PHASE reconcile-before-restart');
 probe('scripts/vnext/probe-credit-ledger.mjs',{CREDIT_LOAD:'full'});
 function appIdentity(){
  const id=compose(['ps','-q','app']);
  const result=spawnSync('docker',['inspect','--format','{{.State.StartedAt}} {{.RestartCount}} {{.State.Running}}',id],{encoding:'utf8',timeout:15000});
  assert.equal(result.status,0);assert.match(result.stdout.trim(),/ true$/);
  return id+' '+result.stdout.trim();
 }
 const appBefore=appIdentity();
 console.log('CONVENTIONAL_ACCEPTANCE_PHASE restart');
 compose(['restart','db']);await ready();
 let recovered;
 // Same bounded recovery policy as the generated runner, restricted to
 // replay of a command already committed and verified before restart.
 for(let i=0;i<30;i++){try{recovered=await request('/api/repay-credit',retry);break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,1000));}}
 assert.equal(appIdentity(),appBefore);
 assert.deepEqual(recovered,original);assert.equal(snapshot(),before);
 console.log('CONVENTIONAL_ACCEPTANCE_PHASE reconcile-after-restart');
 probe('scripts/vnext/probe-credit-ledger.mjs',{CREDIT_LOAD:'full'});
 if(process.env.CREDIT_CONTROL_BROWSER==='yes'){
  // Actual foreign records, not just an unknown ID. No fixture SQL.
  const beta=basic('BETA');
  await request('/api/create-cash-pool',{command:'X-P',pool_id:'X',business_day:'100'},200,beta);
  await request('/api/open-cash',{command:'X-O',pool_id:'X',effective_day:'100',amount:'100000'},200,beta);
  await request('/api/create-customer',{command:'X-C',customer_id:'X',label:'BetaClient'},200,beta);
  await request('/api/create-product-version',{command:'X-V',product_id:'X',family:'BetaProduct',version:'1',count:'3',period:'30',rate:'100',fee:'50',priority:'0'},200,beta);
  await request('/api/create-application',{command:'X-A',case_id:'X',pool_id:'X',customer_id:'X',product_id:'X',amount:'10001'},200,beta);
  const foreign=await fetch(base+'/api/credit-cases/X',{headers:{authorization:beta,connection:'close'}});
  assert.equal(foreign.status,200);assert.equal((await foreign.json()).branch,'b2');
  await request('/api/submit-credit',{command:'X-DENY',case_id:'X',pool_id:'X'},404,basic('MAKER'));
  probe('scripts/vnext/probe-credit-lifecycle-browser.mjs');
  probe('scripts/vnext/probe-credit-ledger.mjs',{CREDIT_LOAD:'full'});
  console.log('CONVENTIONAL_CREDIT_BROWSER_AND_FOREIGN_SCOPE_PASS');
 }
 if(process.env.CREDIT_CONTROL_PORTABILITY==='yes'){
  probe('research/credit-conventional/probe-portability.mjs');
 }
 if(process.env.CREDIT_LOAD_REPORT){
  const report=JSON.parse(readFileSync(process.env.CREDIT_LOAD_REPORT,'utf8'));
  report.status='reconciled_after_restart';report.recoveryVerified=true;
  writeFileSync(process.env.CREDIT_LOAD_REPORT,JSON.stringify(report,null,2)+'\n');
 }
 console.log('CONVENTIONAL_CREDIT_STAGE_A_PASS '+JSON.stringify({full,scope:'workload and independent ledger; negative wire, role, retry, rollback and restart subset; no browser/evolution parity'}));
 }catch(error){
  // Bounded diagnostic: do not print environment, credentials or raw logs.
  try{console.error('CONVENTIONAL_FAILURE_SERVICE_STATE',compose(['ps','--all','--format','{{.Service}} {{.State}} {{.Status}}']));}catch{}
  throw error;
 }finally{try{compose(['down','--volumes','--remove-orphans']);}finally{rmSync(scratch,{recursive:true,force:true});}}
