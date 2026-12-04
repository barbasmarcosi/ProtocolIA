import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {availableParallelism,totalmem,release,arch} from 'node:os';
import {writeFileSync} from 'node:fs';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,maker=process.env.COCOME_SCOPED_AUTH;
const full=process.env.CREDIT_LOAD==='full';
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&manager&&maker&&manager!==maker&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const n=full?1000:10,clients=full?100:5,rounds=full?10:3,pools=full?10:2;
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:120000,maxBuffer:128*1024*1024});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const q=s=>"'"+s.replaceAll("'","''")+"'";
const pool=i=>'LP'+i%pools,loan=i=>'LOAD-'+i,customer=i=>'LC-'+i;
const metrics={version:1,mode:full?'full':'smoke',seed:923104,target:process.env.CREDIT_LOAD_TARGET??'unknown',hardware:{logicalCpus:availableParallelism(),memoryBytes:totalmem(),kernel:release(),arch:arch()},workload:{loans:n,clients,rounds,pools},phases:[],failures:0,retries:0,peakInFlight:0};
let inflight=0,phase;
const start=performance.now();
const publish=()=>{metrics.durationMs=Math.round(performance.now()-start);if(process.env.CREDIT_LOAD_REPORT)writeFileSync(process.env.CREDIT_LOAD_REPORT,JSON.stringify(metrics,null,2)+'\n');console.log('CREDIT_LOAD_METRICS '+JSON.stringify(metrics));};
async function request(path,body,credential=manager){
 const t=performance.now();inflight++;metrics.peakInFlight=Math.max(metrics.peakInFlight,inflight);phase.attempts++;
 try{
  const r=await fetch(base+path,{method:'POST',headers:{authorization:credential,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  const txt=await r.text();
  if(r.status!==200)throw Error(path+' '+r.status+' '+txt.slice(0,300));
  const result=JSON.parse(txt);assert.equal(result.command,body.command);phase.success++;return result;
 }catch(e){phase.failures++;metrics.failures++;throw e;}finally{inflight--;phase.latencies.push(performance.now()-t);}
}
async function run(name,count,fn){
 phase={name,attempts:0,success:0,failures:0,latencies:[]};const t=performance.now();
 let cursor=0,error;
 async function worker(){while(!error){const i=cursor++;if(i>=count)return;try{await fn(i);}catch(e){error??=e;}}}
 await Promise.all(Array.from({length:Math.min(clients,count)},()=>worker()));
 const l=phase.latencies.sort((a,b)=>a-b),percentile=p=>l.length?Math.round(l[Math.ceil(l.length*p)-1]*100)/100:null,elapsed=performance.now()-t;
 metrics.phases.push({name,attempts:phase.attempts,success:phase.success,failures:phase.failures,durationMs:Math.round(elapsed),requestsPerSecond:Math.round(phase.success*100000/elapsed)/100,p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)});
 console.log('CREDIT_LOAD_PHASE '+JSON.stringify(metrics.phases.at(-1)));
 if(error)throw error;
}
const stats=()=>JSON.parse(sql("SELECT jsonb_build_object('database_bytes',pg_database_size(current_database()),'commits',xact_commit,'rollbacks',xact_rollback,'deadlocks',deadlocks,'blocks_read',blks_read,'blocks_hit',blks_hit) FROM pg_stat_database WHERE datname=current_database();"));
try{
 // Only structural institution/pool records are seeded. All customers,
 // versions, applications, approvals, disbursements and postings use HTTP.
 sql("INSERT INTO branch(id,name) VALUES ('b1','Load') ON CONFLICT DO NOTHING; INSERT INTO cash_pool(id,branch,available,business_day,closed_through,arrears,outstanding,delinquent,active_count) VALUES "+Array.from({length:pools},(_,i)=>"("+q(pool(i))+",'b1',0,100,-1,0,0,0,0)").join(',')+";");
 metrics.dbBefore=stats();
 await run('opening',pools,i=>request('/api/open-cash',{command:'L-O-'+i,pool_id:pool(i),effective_day:'100',amount:'1000000000'}));
 await run('product_versions',2,i=>request('/api/create-product-version',{command:'L-V-'+i,product_id:'L-PROD-'+i,family:'LoadProduct',version:String(i+1),count:'60',period:'1',rate:'100',fee:'50',priority:String(i)}));
 await run('customers',n,i=>request('/api/create-customer',{command:'L-C-'+i,customer_id:customer(i),label:customer(i)}));
 await run('applications',n,i=>request('/api/create-application',{command:'L-A-'+i,case_id:loan(i),pool_id:pool(i),customer_id:customer(i),product_id:'L-PROD-'+i%2,amount:'100001'},maker));
 await run('submission',n,i=>request('/api/submit-credit',{command:'L-S-'+i,case_id:loan(i),pool_id:pool(i)},maker));
 await run('approval',n,i=>request('/api/approve-credit',{command:'L-D-'+i,case_id:loan(i),pool_id:pool(i)}));
 await run('disbursement',n,i=>request('/api/disburse-credit',{command:'L-B-'+i,case_id:loan(i),pool_id:pool(i)}));
 // Each logical client sees one event at a time for a given loan, while
 // different loans race for the same pool. One round reverses the first
 // payment; all other rounds pay deterministic amounts within obligation.
 for(let j=0;j<rounds;j++){
  await run('event_round_'+j,n,i=>j===2?request('/api/reverse-credit',{command:'L-E-'+j+'-'+i,case_id:loan(i),pool_id:pool(i),target:'L-E-0-'+i,effective_day:'100'}):request('/api/repay-credit',{command:'L-E-'+j+'-'+i,case_id:loan(i),pool_id:pool(i),payment:String(100+(i*17+j*31+923104)%401),effective_day:'100'}));
 }
 const original=await (async()=>{await run('exact_retries',n,i=>request('/api/repay-credit',{command:'L-E-0-'+i,case_id:loan(i),pool_id:pool(i),payment:String(100+(i*17+923104)%401),effective_day:'100'}));return sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key LIKE 'L-E-%';");})();
 assert.equal(Number(original),n*rounds);
 await run('period_close',pools,i=>request('/api/close-period',{command:'L-Z-'+i,pool_id:pool(i),through_day:'100'}));
 metrics.persisted=JSON.parse(sql("SELECT jsonb_build_object('loans',(SELECT count(*) FROM credit_case WHERE id LIKE 'LOAD-%'),'schedule',(SELECT count(*) FROM pia_append_installment WHERE command_key LIKE 'L-B-%'),'journal',(SELECT count(*) FROM pia_journal WHERE command_key LIKE 'L-%'),'events',(SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key LIKE 'L-E-%'),'outcomes',(SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key LIKE 'L-%'));"));
 assert.equal(metrics.persisted.loans,n);assert.equal(metrics.persisted.schedule,60*n);assert.equal(metrics.persisted.events,n*rounds);assert.equal(metrics.persisted.journal,2*pools+2*n+4*n*rounds);
 metrics.persisted.countedRows=metrics.persisted.schedule+metrics.persisted.journal+metrics.persisted.outcomes+metrics.persisted.loans;
 if(full){assert.ok(metrics.persisted.countedRows>=100000);assert.ok(metrics.persisted.events>=10000);assert.equal(metrics.peakInFlight,100);}
 assert.equal(metrics.failures,0);metrics.retries=n;metrics.dbAfter=stats();assert.equal(metrics.dbAfter.deadlocks,metrics.dbBefore.deadlocks);
 metrics.status='workload_complete_pending_independent_reconciliation';
}catch(e){metrics.status='failed';metrics.error=String(e.message).slice(0,500);throw e;}finally{publish();}
