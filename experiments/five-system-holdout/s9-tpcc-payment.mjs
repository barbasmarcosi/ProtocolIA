import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/tpcc-local-payment-s9';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={system:'tpcc',scope:'Selected local customer-ID payment deltas, clause 2.5; one generated history amount row, NOT full History layout or full transaction',contractSha256:hash(candidate+'/contracts/main.tsp'),oracleSha256:hash('experiments/five-system-holdout/tpcc_oracle.py'),fullSystem:'NOT_APPROVED',results:[]};
const save=()=>writeFileSync(join(reports,'s9-tpcc-payment.json'),JSON.stringify(report,null,2)+'\n');
function oracle(before,amount){
 const p=exec('python',['-c','import json,sys; from tpcc_oracle import payment_after; print(json.dumps(payment_after(*json.loads(sys.argv[1]),int(sys.argv[2]))))',JSON.stringify(before),String(amount)],{cwd:resolve('experiments/five-system-holdout')});
 assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
}
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
let infrastructure=false;
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,build:'NOT_RUN',checks:[],fullSystem:'NOT_APPROVED'};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s9-tpcc-'+target+'-build.log'),log);
 row.buildExit=build.status;row.diagnostics=log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(s=>/error|unsupported|unsafe|invalid|required|failed/i.test(s)).slice(-40);
 if(build.error||/Java 21 is required|EAI_AGAIN|ENOSPC|ECONNRESET|Could not resolve dependencies/i.test(log)){row.build='INFRA_ERROR';infrastructure=true;}
 else if(build.status!==0)row.build='BLOCKED_BUILD';
 else if(!existsSync(join(root,'protocolia-contract-ir.json'))){row.build='MISSING_OUTPUT';infrastructure=true;}
 else{
  row.build='GENERATED';row.irSha256=hash(join(root,'protocolia-contract-ir.json'));
  const project='pia_tpcc_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-tpcc-')),envFile=join(scratch,'env');
  const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'tpcc_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'tpcc_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_USERNAME:'tpcc_other',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_CAPABILITIES:'scopes.read,warehouses.read,districts.read,customers.read,payments.command',PROTOCOLIA_TEST_TENANT_MANAGER:'b1',PROTOCOLIA_TEST_TENANT_READER:'b1',PROTOCOLIA_TEST_TENANT_SCOPED:'b2',PROTOCOLIA_HOST_PORT:String(await port())};
  writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  const docker=(...args)=>{const p=exec('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},timeout:600000});assert.equal(p.status,0,'Compose '+args[0]+' failed');return p.stdout.trim();};
  const sql=statement=>{const p=exec('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',timeout:30000});assert.equal(p.status,0,p.stderr);return p.stdout.trim();};
  const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
  const input=(command,amount,customer_id='C1',district_id='D1',warehouse_id='W1')=>({command,customer_id,district_id,warehouse_id,amount_cents:String(amount)});
  const call=async(body,expected=200,auth=basic('MANAGER'))=>{const p=await fetch(base+'/api/local-payment',{method:'POST',headers:{'content-type':'application/json',...(auth?{authorization:auth}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const raw=await p.text();assert.equal(p.status,expected,raw.slice(0,300));return p.ok?JSON.parse(raw):null;};
  const ready=async()=>{for(let i=0;i<120;i++){try{const x=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});if(x.ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error('Health not ready');};
  const check=async(id,fn)=>{try{await fn();row.checks.push({id,status:'PASS'});}catch(e){row.checks.push({id,status:'FAIL',reason:String(e.message).slice(0,300)});}finally{save();}};
  let started=false;
  try{
   started=true;docker('up','--detach','--build');await ready();row.runtime='DEPLOYED';
   sql("INSERT INTO warehouse_scope(id,name) VALUES ('b1','Local'),('b2','Remote'); INSERT INTO warehouse_ledger(id,warehouse_scope_id,ytd_cents) VALUES ('W1','b1',1000),('W2','b2',0); INSERT INTO district_ledger(id,warehouse_scope_id,ytd_cents) VALUES ('D1','b1',200),('D-OTHER','b1',0),('D2','b2',0); INSERT INTO payment_customer(id,warehouse_scope_id,warehouse_id,district_id,balance_cents,paid_cents,payment_count) VALUES ('C1','b1','W1','D1',500,20,2),('C2','b2','W2','D2',0,0,0),('C-LIMIT','b1','W1','D1',0,0,2147483647);");
   const values=()=>JSON.parse(sql("SELECT json_build_array(w.ytd_cents,d.ytd_cents,c.balance_cents,c.paid_cents,c.payment_count) FROM payment_customer c JOIN warehouse_ledger w ON c.warehouse_id=w.id JOIN district_ledger d ON c.district_id=d.id WHERE c.id='C1';"));
   const snap=()=>sql("SELECT jsonb_build_object('w',(SELECT jsonb_agg(t ORDER BY id) FROM warehouse_ledger t),'d',(SELECT jsonb_agg(t ORDER BY id) FROM district_ledger t),'c',(SELECT jsonb_agg(t ORDER BY id) FROM payment_customer t),'history',(SELECT coalesce(jsonb_agg(t ORDER BY scope_key,command_key,ordinal),'[]'::jsonb) FROM pia_append_payment_history t),'outcomes',(SELECT coalesce(jsonb_agg(t ORDER BY scope_key,command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t))::text;");
   const history=key=>sql("SELECT amount_cents::text FROM pia_append_payment_history WHERE scope_key='b1' AND command_key='"+key+"';");
   await check('source_minimum_and_maximum_vs_frozen_oracle',async()=>{
    for(const [key,amount] of [['P-MIN',100],['P-MAX',500000]]){
     const expected=oracle(values(),amount);const result=await call(input(key,amount));
     assert.deepEqual(values(),expected);assert.equal(history(key),String(amount));
     assert.deepEqual(result.collections.payment_history,[{amount_cents:String(amount)}]);
     assert.deepEqual(result.effects,{warehouse:{ytd_cents:String(expected[0])},district:{ytd_cents:String(expected[1])},customer:{balance_cents:String(expected[2]),paid_cents:String(expected[3]),payment_count:String(expected[4])}});
    }
   });
   await check('invalid_amount_authority_and_canonical_links_no_effect',async()=>{
    const before=snap();await call(input('BAD-LOW',99),400);await call(input('BAD-HIGH',500001),400);
    await call(input('NO-AUTH',100),401,'');await call(input('READER',100),403,basic('READER'));
    await call(input('WRONG-DISTRICT',100,'C1','D-OTHER'),409);
    await call(input('REMOTE',100,'C2','D2','W2'),404);assert.equal(snap(),before);
   });
   await check('counter_overflow_rollback_no_history',async()=>{const before=snap();await call(input('OVERFLOW',100,'C-LIMIT'),409);assert.equal(snap(),before);});
   await check('concurrent_distinct_payments_equal_oracle',async()=>{const before=values(),amounts=[101,201,301,401];await Promise.all(amounts.map((a,i)=>call(input('RACE-'+i,a))));assert.deepEqual(values(),amounts.reduce((state,a)=>oracle(state,a),before));for(let i=0;i<amounts.length;i++)assert.equal(history('RACE-'+i),String(amounts[i]));});
   await check('same_key_retries_single_history_and_restart',async()=>{const body=input('REPLAY',500),expected=oracle(values(),500);const results=await Promise.all(Array.from({length:4},()=>call(body)));for(const x of results)assert.deepEqual(x,results[0]);assert.deepEqual(values(),expected);assert.equal(history('REPLAY'),'500');const before=snap();await call(input('REPLAY',501),409);docker('restart','app');await ready();assert.deepEqual(await call(body),results[0]);assert.equal(snap(),before);});
  }catch(e){row.runtimeError=String(e.message).slice(0,400);infrastructure=true;}
  finally{if(started)try{docker('down','--volumes','--remove-orphans');}catch{infrastructure=true;}rmSync(scratch,{recursive:true,force:true});}
 }
 row.selectedWitness=row.build==='GENERATED'&&row.checks.length===5&&row.checks.every(x=>x.status==='PASS')?'PASS':row.build==='BLOCKED_BUILD'?'BLOCKED_BUILD':'NOT_APPROVED';
 save();console.log('S9_TPCC_PAYMENT '+JSON.stringify(row));
}
assert.equal(infrastructure,false,'TPC-C infrastructure incomplete');
