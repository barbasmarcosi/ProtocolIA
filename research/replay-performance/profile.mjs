import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const [root,project,envFile,stage]=process.argv.slice(2),mode=process.env.CREDIT_REPLAY_PROFILE,base=process.env.COCOME_URL;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&['prepare','measure'].includes(stage)&&['baseline','index'].includes(mode)&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){
 const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
const indexName='pia_experiment_replay_identity';
const indexPresent=()=>sql("SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND tablename='pia_atomic_command_outcome' AND indexname='"+indexName+"';");
if(stage==='prepare'){
 assert.equal(sql('SELECT count(*) FROM public.pia_atomic_command_outcome;'),'0');
 assert.equal(indexPresent(),'0');
 const indexes=JSON.parse(sql("SELECT jsonb_agg(indexdef ORDER BY indexname) FROM pg_indexes WHERE schemaname='public' AND tablename='pia_atomic_command_outcome';"));
 // Guard against an accidental already-indexed baseline.
 assert.ok(indexes.every(s=>!s.includes('payload')));
 if(mode==='index')sql("CREATE INDEX "+indexName+" ON public.pia_atomic_command_outcome (scope_key, (payload->>'case_id'), operation);");
 assert.equal(indexPresent(),mode==='index'?'1':'0');
 console.log('REPLAY_PROFILE_PREPARED '+JSON.stringify({mode,indexes}));
}else{
 assert.equal(indexPresent(),mode==='index'?'1':'0');
 assert.equal(sql("SELECT count(*) FROM public.pia_atomic_command_outcome WHERE operation IN ('repay_credit','reverse_credit');"),'10000');
 sql('ANALYZE public.pia_atomic_command_outcome;');
 const indexes=JSON.parse(sql("SELECT jsonb_agg(jsonb_build_object('name',indexrelname,'bytes',pg_relation_size(indexrelid),'scans',idx_scan) ORDER BY indexrelname) FROM pg_stat_user_indexes WHERE schemaname='public' AND relname='pia_atomic_command_outcome';"));
 const samples=[];
 // This is the same aggregation and predicate emitted by the frozen planner
 // with literal scope/identity standing in for PL/pgSQL variables.
 for(const id of ['LOAD-0','LOAD-499','LOAD-999']){
  const query="SELECT count(*),COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',command_key,'day',payload->>'effective_day','sequence',result->'effects'->'credit'->>'event_seq','kind',CASE WHEN operation='repay_credit' THEN 'pay' ELSE 'reverse' END,'amount',CASE WHEN operation='repay_credit' THEN payload->>'payment' END,'target',CASE WHEN operation='reverse_credit' THEN payload->>'target' END))),'[]'::jsonb) FROM public.pia_atomic_command_outcome WHERE scope_key='b1' AND operation IN ('repay_credit','reverse_credit') AND payload->>'case_id'='"+id+"'";
  assert.equal(sql("SELECT count(*) FROM public.pia_atomic_command_outcome WHERE scope_key='b1' AND operation IN ('repay_credit','reverse_credit') AND payload->>'case_id'='"+id+"';"),'10');
  // Warm each lookup equally and retain all five observed plans.
  sql('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+query+';');
  for(let repeat=0;repeat<5;repeat++){
   const plan=JSON.parse(sql('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+query+';'))[0];
   const nodes=[];function visit(p){nodes.push({type:p['Node Type'],index:p['Index Name']??null,rows:p['Actual Rows'],filtered:p['Rows Removed by Filter']??0});for(const child of p.Plans??[])visit(child);}visit(plan.Plan);
   samples.push({id,repeat,ms:plan['Execution Time'],hit:plan.Plan['Shared Hit Blocks']??0,read:plan.Plan['Shared Read Blocks']??0,nodes,plan});
  }
 }
 const report={mode,indexes,samples};
 assert.ok(process.env.CREDIT_REPLAY_PROFILE_REPORT);
 writeFileSync(process.env.CREDIT_REPLAY_PROFILE_REPORT,JSON.stringify(report,null,2)+'\n');
 const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
 console.log('REPLAY_HISTORY_LOOKUP_PROFILE '+JSON.stringify({mode,indexes,medianMs:median(samples.map(x=>x.ms)),medianHit:median(samples.map(x=>x.hit)),sampleNodes:samples[0].nodes}));
}
