import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {compileReplayJournal} from '../../experiments/fineract-credit-grand-challenge/replay-journal-candidate.mjs';
const spec={version:'bounded-replay/v0',components:['principal','interest','fee'],priority:['fee','interest','principal'],maxRows:60,maxEvents:32};
const replay=compileReplayJournal(spec,{supply:'CASH',principal:'RECEIVABLE',interest:'INTEREST',fee:'FEES'});
const fixture=resolve('examples/vnext/credit-append-boundary');
const out=mkdtempSync(resolve('examples/vnext/.unified-witness-'));
const baseArgs=['-X','-qAt','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'];
let db='boundary';
function sql(statement,expected){
 const r=spawnSync('psql',[...baseArgs,'-d',db],{input:statement+'\n',encoding:'utf8',timeout:60000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
const q=s=>"'"+s.replaceAll("'","''")+"'";
const stmt=(id,payload,scope='B1',actor='CLERK')=>"SELECT witness_execute("+[scope,actor,id,JSON.stringify(payload)].map(q).join(',')+"::jsonb)::text;";
const run=(...args)=>JSON.parse(sql(stmt(...args)));
const disburse=stream=>({kind:'disburse',stream}),pay=(stream,day,amount)=>({kind:'supply',stream,day,amount}),reverse=(stream,day,target)=>({kind:'cancel',stream,day,target}),close=day=>({kind:'close',day});
const snapshot=()=>sql("SELECT jsonb_build_object('cash',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'credits',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'clock',(SELECT jsonb_agg(t) FROM (SELECT * FROM pia_replay_clock ORDER BY scope_key)t),'commands',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM witness_command ORDER BY scope_key,command_key)t),'events',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_event ORDER BY scope_key,stream_key,seq)t),'postings',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM witness_ledger ORDER BY scope_key,operation,command_key,account)t),'outcomes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY scope_key,command_key)t),'installments',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_installment ORDER BY scope_key,command_key,ordinal)t),'streams',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_stream ORDER BY scope_key,stream_key)t),'links',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM witness_stream ORDER BY scope_key,stream_key)t),'closes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_close ORDER BY scope_key,day)t))::text;");
function concurrent(statement){return new Promise((resolve,reject)=>{
 const c=spawn('psql',[...baseArgs,'-d',db],{stdio:['pipe','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>{c.kill('SIGKILL');reject(Error('timeout'));},30000);
 c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>err+=x);c.on('error',e=>{clearTimeout(timer);reject(e);});c.on('close',code=>{clearTimeout(timer);resolve({code,out:out.trim(),err});});c.stdin.end(statement+'\n');
});}
try{
 // Real TypeSpec emission; use exact current compiler and both schema generators.
 const c=spawnSync(resolve('node_modules/.bin/tsp'),['compile',fixture,'--output-dir',join(out,'emit')],{encoding:'utf8',timeout:60000});
 assert.equal(c.status,0,c.stdout+c.stderr);
 const ir=JSON.parse(readFileSync(join(out,'emit/@protocolia/compiler/ir.json'),'utf8')),api=JSON.parse(readFileSync(join(out,'emit/@typespec/openapi3/openapi.json'),'utf8'));
 const outputs=[];
 for(const [target,generate,schema] of [['nest',nest,'src/schema.sql'],['spring',spring,'src/main/resources/db/migration/V1__contract_baseline.sql']]){
  const path=join(out,target);generate(ir,api,path);
  db='boundary';sql('CREATE DATABASE witness_'+target+';');db='witness_'+target;
  sql(readFileSync(join(path,schema),'utf8'));
  sql(replay.ddl);
  sql(readFileSync('experiments/fineract-credit-grand-challenge/unified-ledger-witness.sql','utf8'));
  sql("INSERT INTO branch(id,name) VALUES ('B1','Alpha'),('B2','Beta'),('RACE','Race'); INSERT INTO cash_pool(id,branch,available) VALUES ('P1','B1',11000),('P2','B2',10000),('PR','RACE',20000); INSERT INTO witness_opening VALUES ('B1','P1',11000),('B2','P2',10000),('RACE','PR',20000); INSERT INTO pia_replay_clock VALUES ('B1',100,-1),('B2',100,-1),('RACE',100,-1); INSERT INTO credit_case(id,branch,pool,state,amount,allocated,count,period,rate,fee,day) VALUES ('L1','B1','P1','approved',10001,0,3,30,100,50,100),('L2','B1','P1','approved',1200,0,1,30,100,0,100),('L3','B1','P1','approved',2000,0,1,30,0,0,100),('OTHER','B2','P2','approved',1000,0,1,30,0,0,100),('LR','RACE','PR','approved',1000,0,1,30,0,0,100);");
  const initial=snapshot();sql(stmt('X',pay('L1',100,'1')),'NOT_FOUND');sql(stmt('X',disburse('OTHER')),'NOT_FOUND');assert.equal(snapshot(),initial);
  const first=run('D1',disburse('L1'));assert.equal(first.ledger.CASH,'999');assert.equal(first.result.collections.installment.length,3);
  assert.deepEqual(run('D1',disburse('L1')),first);
  sql(stmt('D1',pay('L1',100,'1')),'IDEMPOTENCY_CONFLICT');
  const a=run('A',pay('L1',100,'200')),b=run('B',pay('L1',100,'100'));assert.equal(a.ledger.CASH,'1199');assert.equal(b.ledger.CASH,'1299');
  assert.equal(run('D2',disburse('L2')).ledger.CASH,'99');
  const pre=snapshot();sql(stmt('R',reverse('L1',100,'A')),'INSUFFICIENT_SHARED_CASH');sql(stmt('D3',disburse('L3')),'GUARD_FAILED');assert.equal(snapshot(),pre);
  run('C',pay('L2',100,'200'));const r=run('R',reverse('L1',100,'A'));assert.equal(r.ledger.CASH,'99');
  assert.deepEqual(r.result.journal,{CASH:'-200',RECEIVABLE:'150',INTEREST:'50',FEES:'0'});
  const payoff=run('FULL',pay('L1',100,'10151'));assert.equal(payoff.result.state.status,'settled');
  const reopen=run('REOPEN',reverse('L1',100,'FULL'));assert.equal(reopen.result.state.status,'open');assert.equal(reopen.ledger.CASH,'99');
  const expected={CASH:'99',RECEIVABLE:'11013',INTEREST:'-62',FEES:'-50',EQUITY:'-11000'};
  assert.deepEqual(reopen.ledger,expected);
  const closed=run('CLOSE',close(100),'B1','APPROVER');assert.deepEqual(closed.result.unified_journal,expected);assert.equal(closed.result.next_day,101);
  assert.deepEqual(run('CLOSE',close(100),'B1','APPROVER'),closed);
  const sealed=snapshot();sql(stmt('OLD',pay('L1',100,'1')),'CLOSED_OR_INVALID_DAY');sql(stmt('OLD',reverse('L2',101,'C')),'INVALID_CANCELLATION');sql(stmt('LATE',disburse('L3')),'STALE_OR_WRONG_POOL');assert.equal(snapshot(),sealed);
  assert.equal(run('D1',disburse('OTHER'),'B2').ledger.CASH,'9000');
  // Race close versus actual generated disbursement: either sealed before
  // command, or command appears in the reconciled close snapshot.
  const race=await Promise.all([concurrent(stmt('RCLOSE',close(100),'RACE','APPROVER')),concurrent(stmt('RD',disburse('LR'),'RACE'))]);
  assert.equal(race[0].code,0,race[0].err);
  const raceClose=JSON.parse(race[0].out);
  if(race[1].code===0){assert.equal(raceClose.ledger.CASH,'19000');assert.ok(raceClose.result.streams.LR);}
  else{assert.match(race[1].err,/STALE_OR_WRONG_POOL/);assert.equal(raceClose.ledger.CASH,'20000');assert.equal(raceClose.result.streams.LR,undefined);}
  // Failure after replay and cash updates must revert both.
  sql("CREATE FUNCTION witness_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='INJECT' THEN RAISE EXCEPTION 'INJECTED_FINAL_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_witness BEFORE INSERT ON witness_command FOR EACH ROW EXECUTE FUNCTION witness_fail();");
  const failed=snapshot();sql(stmt('INJECT',pay('L1',101,'1')),'INJECTED_FINAL_FAILURE');assert.equal(snapshot(),failed);
  sql('DROP TRIGGER fail_witness ON witness_command;');assert.equal(run('INJECT',pay('L1',101,'1')).ledger.CASH,'100');
  assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,operation,command_key FROM witness_ledger GROUP BY 1,2,3 HAVING sum(amount)<>0)t;"),'0');
  outputs.push({target,ledger:closed.result.unified_journal,final:run('INJECT',pay('L1',101,'1')).ledger});
  console.log('UNIFIED_LEDGER_SCHEMA_PASS '+target+' (actual generated schema and disbursement, test-only bridge, shared cash, reversal guard, close, reconciliation, replay and rollback)');
 }
 assert.deepEqual(outputs[0].ledger,outputs[1].ledger);assert.deepEqual(outputs[0].final,outputs[1].final);
 console.log('UNIFIED_LEDGER_WITNESS_PASS (both emitted schemas; no generated replay or public route; operator-seeded)');
}finally{rmSync(out,{recursive:true,force:true});}
