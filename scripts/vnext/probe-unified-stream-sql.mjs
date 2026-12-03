import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {compileUnifiedStreamSql} from '../../experiments/fineract-credit-grand-challenge/unified-stream-sql.mjs';
const fixture=resolve('examples/vnext/credit-unified-boundary');
const out=mkdtempSync(resolve('examples/vnext/.unified-witness-'));
const baseArgs=['-X','-qAt','-h','127.0.0.1','-U','postgres','-v','ON_ERROR_STOP=1'];
let db='boundary';
function sql(statement,expected){
 const r=spawnSync('psql',[...baseArgs,'-d',db],{input:statement+'\n',encoding:'utf8',timeout:60000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
const q=s=>"'"+s.replaceAll("'","''")+"'";
const stmt=(id,payload,scope='B1',actor='CLERK')=>"SELECT pia_stream_execute("+[scope,actor,id,JSON.stringify(payload)].map(q).join(',')+"::jsonb)::text;";
const run=(...args)=>JSON.parse(sql(stmt(...args)));
const disburse=stream=>({kind:'disburse',stream}),pay=(stream,day,amount)=>({kind:'supply',stream,day,amount}),reverse=(stream,day,target)=>({kind:'cancel',stream,day,target}),close=day=>({kind:'close',day});
const snapshot=()=>sql("SELECT jsonb_build_object('cash',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'credits',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'clock',(SELECT jsonb_agg(t) FROM (SELECT * FROM pia_replay_clock ORDER BY scope_key)t),'commands',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_stream_command ORDER BY scope_key,command_key)t),'events',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_event ORDER BY scope_key,stream_key,seq)t),'postings',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_stream_ledger ORDER BY scope_key,operation,command_key,account)t),'outcomes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY scope_key,command_key)t),'installments',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_installment ORDER BY scope_key,command_key,ordinal)t),'streams',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_stream ORDER BY scope_key,stream_key)t),'links',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_stream_stream ORDER BY scope_key,stream_key)t),'closes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_close ORDER BY scope_key,day)t))::text;");
function concurrent(statement){return new Promise((resolve,reject)=>{
 const c=spawn('psql',[...baseArgs,'-d',db],{stdio:['pipe','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>{c.kill('SIGKILL');reject(Error('timeout'));},30000);
 c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>err+=x);c.on('error',e=>{clearTimeout(timer);reject(e);});c.on('close',code=>{clearTimeout(timer);resolve({code,out:out.trim(),err});});c.stdin.end(statement+'\n');
});}
// Hold a real committed-command transaction open until the second session
// is observed waiting on its lock. Test BOTH orders, not a lucky race.
async function orderedRace(first,second){
 const winner=spawn('psql',[...baseArgs,'-d',db],{stdio:['pipe','pipe','pipe']});
 let out='',err='',ready=false;
 const finished=new Promise((resolve,reject)=>{
  winner.stdout.on('data',x=>{out+=x;if(out.includes('\nREADY\n'))ready=true;});
  winner.stderr.on('data',x=>err+=x);
  winner.on('error',reject);winner.on('close',code=>resolve({code,out,err}));
 });
 const deadline=Date.now()+15000;
 let loser;
 try{
  winner.stdin.write("BEGIN;\n"+first+"\nSELECT 'READY';\n");
  while(!ready&&Date.now()<deadline){if(winner.exitCode!==null)throw Error(err);await new Promise(r=>setTimeout(r,50));}
  assert.ok(ready,'first session did not acquire lock '+err);
  loser=concurrent("SET application_name='pia_pia_stream_waiter';\n"+second);
  let blocked=false;
  while(Date.now()<deadline){
   blocked=sql("SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND application_name='pia_pia_stream_waiter' AND wait_event_type='Lock';")==='1';
   if(blocked)break;
   await new Promise(r=>setTimeout(r,50));
  }
  assert.ok(blocked,'second session never observed waiting');
  winner.stdin.end("COMMIT;\n");
  const w=await finished,l=await loser;
  assert.equal(w.code,0,w.err);
  return [JSON.parse(w.out.split('\n').find(x=>x.startsWith('{'))),l];
 }finally{if(winner.exitCode===null)winner.kill('SIGKILL');if(loser)await loser.catch(()=>{});}
}
try{
 // Real TypeSpec emission; use exact current compiler and both schema generators.
 const c=spawnSync(resolve('node_modules/.bin/tsp'),['compile',fixture,'--output-dir',join(out,'emit')],{encoding:'utf8',timeout:60000});
 assert.equal(c.status,0,c.stdout+c.stderr);
 const ir=JSON.parse(readFileSync(join(out,'emit/@protocolia/compiler/ir.json'),'utf8')),api=JSON.parse(readFileSync(join(out,'emit/@typespec/openapi3/openapi.json'),'utf8'));
 const native=compileUnifiedStreamSql(ir,api);
 // Existing v2 generators produce the identical base entities, activation
 // function and append storage. v3 remains fail-closed in app generators.
 const baseIr=structuredClone(ir),baseApi=structuredClone(api);
 for(const o of baseIr.operations.filter(o=>o.behavior.kind.startsWith('stream')))delete baseApi.paths[o.path];
 baseIr.operations=baseIr.operations.filter(o=>!o.behavior.kind.startsWith('stream'));
 const activation=baseIr.operations.find(o=>o.behavior.kind==='atomicCommand').behavior.atomicCommand.spec;
 activation.version='atomic-command/v2';delete activation.composition;
 const outputs=[];
 for(const [target,generate,schema] of [['nest',nest,'src/schema.sql'],['spring',spring,'src/main/resources/db/migration/V1__contract_baseline.sql']]){
  const path=join(out,target);generate(baseIr,baseApi,path);
  db='boundary';sql('CREATE DATABASE pia_stream_'+target+';');db='pia_stream_'+target;
  sql(readFileSync(join(path,schema),'utf8'));
  sql(native.ddl);
  sql("INSERT INTO branch(id,name) VALUES ('B1','Alpha'),('B2','Beta'),('RACE','Race'),('FIRST','First'),('LAST','Last'); INSERT INTO cash_pool(id,branch,available) VALUES ('P1','B1',11000),('P2','B2',10000),('PR','RACE',20000),('PF','FIRST',20000),('PL','LAST',20000); INSERT INTO pia_stream_opening VALUES ('B1','P1',11000),('B2','P2',10000),('RACE','PR',20000),('FIRST','PF',20000),('LAST','PL',20000); INSERT INTO pia_replay_clock VALUES ('B1',100,-1),('B2',100,-1),('RACE',100,-1),('FIRST',100,-1),('LAST',100,-1); INSERT INTO credit_case(id,branch,pool,state,amount,allocated,count,period,rate,fee,day) VALUES ('L1','B1','P1','approved',10001,0,3,30,100,50,100),('L2','B1','P1','approved',1200,0,1,30,100,0,100),('L3','B1','P1','approved',2000,0,1,30,0,0,100),('OTHER','B2','P2','approved',1000,0,1,30,0,0,100),('LR','RACE','PR','approved',1000,0,1,30,0,0,100),('LF','FIRST','PF','approved',1000,0,1,30,0,0,100),('LL','LAST','PL','approved',1000,0,1,30,0,0,100);");
  const initial=snapshot();sql(stmt('X',pay('L1',100,'1')),'NOT_FOUND');sql(stmt('X',disburse('OTHER')),'NOT_FOUND');assert.equal(snapshot(),initial);
  const first=run('D1',disburse('L1'));assert.equal(first.ledger.CASH,'999');assert.equal(first.result.collections.installment.length,3);
  assert.deepEqual(run('D1',disburse('L1')),first);
  sql(stmt('D1',pay('L1',100,'1')),'IDEMPOTENCY_CONFLICT');
  const a=run('A',pay('L1',100,'200')),b=run('B',pay('L1',100,'100'));assert.equal(a.ledger.CASH,'1199');assert.equal(b.ledger.CASH,'1299');
  assert.equal(run('D2',disburse('L2')).ledger.CASH,'99');
  const pre=snapshot();sql(stmt('R',reverse('L1',100,'A')),'INSUFFICIENT_SHARED_CASH');sql(stmt('D3',disburse('L3')),'GUARD_FAILED');assert.equal(snapshot(),pre);
  run('C',pay('L2',100,'200'));const r=run('R',reverse('L1',100,'A'));assert.equal(r.ledger.CASH,'99');
  assert.deepEqual(r.result.journal,{CASH:'-200',RECEIVABLE:'150',INTEREST:'50',FEES:'0'});
  const payoff=run('FULL',pay('L1',100,'10151'));assert.equal(payoff.result.state.status,'settled');assert.equal(sql("SELECT state FROM credit_case WHERE id='L1';"),'closed');
  const reopen=run('REOPEN',reverse('L1',100,'FULL'));assert.equal(reopen.result.state.status,'open');assert.equal(sql("SELECT state FROM credit_case WHERE id='L1';"),'active');assert.equal(reopen.ledger.CASH,'99');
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
  const [firstDisburse,secondClose]=await orderedRace(stmt('FD',disburse('LF'),'FIRST'),stmt('FC',close(100),'FIRST','APPROVER'));
  assert.equal(firstDisburse.ledger.CASH,'19000');assert.equal(secondClose.code,0,secondClose.err);
  const closeAfter=JSON.parse(secondClose.out);assert.equal(closeAfter.ledger.CASH,'19000');assert.ok(closeAfter.result.streams.LF);
  const [firstClose,secondDisburse]=await orderedRace(stmt('LC',close(100),'LAST','APPROVER'),stmt('LD',disburse('LL'),'LAST'));
  assert.equal(firstClose.ledger.CASH,'20000');assert.notEqual(secondDisburse.code,0);assert.match(secondDisburse.err,/STALE_OR_WRONG_POOL/);
  assert.equal(sql("SELECT state FROM credit_case WHERE id='LL';"),'approved');
  assert.equal(sql("SELECT count(*) FROM pia_stream_stream WHERE scope_key='LAST';"),'0');
  // Witness only: the original emitted operation still bypasses the bridge.
  // Calling it directly must be detected by reconciliation. Entire transaction
  // rolls back on the expected error; no unsafe endpoint is deployed.
  const beforeBypass=snapshot();
  sql("SELECT pia_cmd_disburse_credit('LAST','CLERK','BYPASS','{\"case_id\":\"LL\",\"pool_id\":\"PL\"}'::jsonb);",'UNCOORDINATED_COMMAND');
  sql("SELECT pia_replay_admit('B1','L1','CLERK','BYPASS-EVENT','{\"kind\":\"supply\",\"day\":101,\"amount\":\"1\"}'::jsonb);",'UNCOORDINATED_COMMAND');
  sql("SELECT pia_replay_close_day('B1','CLERK','BYPASS-CLOSE',101);",'UNCOORDINATED_COMMAND');
  assert.equal(snapshot(),beforeBypass);
  console.log('UNIFIED_STREAM_SQL_ORDERED_LOCKS_PASS '+target+' (observed lock waiter in both orders; direct activation, payment and close blocked at commit)');
  // Failure after replay and cash updates must revert both.
  sql("CREATE FUNCTION pia_stream_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='INJECT' THEN RAISE EXCEPTION 'INJECTED_FINAL_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_witness BEFORE INSERT ON pia_stream_command FOR EACH ROW EXECUTE FUNCTION pia_stream_fail();");
  const failed=snapshot();sql(stmt('INJECT',pay('L1',101,'1')),'INJECTED_FINAL_FAILURE');assert.equal(snapshot(),failed);
  sql('DROP TRIGGER fail_witness ON pia_stream_command;');assert.equal(run('INJECT',pay('L1',101,'1')).ledger.CASH,'100');
  assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,operation,command_key FROM pia_stream_ledger GROUP BY 1,2,3 HAVING sum(amount)<>0)t;"),'0');
  // SQL transport boundary follows the exact request/response wire,
  // keeping the full coordinator's audit record internal.
  sql("INSERT INTO branch(id,name) VALUES ('WIRE','Wire'); INSERT INTO cash_pool(id,branch,available) VALUES ('PW','WIRE',11000); INSERT INTO pia_stream_opening VALUES ('WIRE','PW',11000); INSERT INTO pia_replay_clock VALUES ('WIRE',100,-1); INSERT INTO credit_case(id,branch,pool,state,amount,allocated,count,period,rate,fee,day) VALUES ('LW','WIRE','PW','approved',10001,0,3,30,100,50,100);");
  const wireStmt=(kind,id,payload,scope='WIRE',actor='CLERK')=>"SELECT public."+native.wire[kind]+"("+[scope,actor,id,JSON.stringify(payload)].map(q).join(',')+"::jsonb)::text;";
  const wire=(...args)=>JSON.parse(sql(wireStmt(...args)));
  const denied=(kind,id,payload,code,scope='WIRE',actor='CLERK')=>{
   const before=snapshot();sql("\\set VERBOSITY verbose\n"+wireStmt(kind,id,payload,scope,actor),code);assert.equal(snapshot(),before);
  };
  denied('activation','BAD',{case_id:'LW',pool_id:'P1'},'PZ409');
  denied('activation','BAD',{case_id:'LW',pool_id:'PW',actor:'FORGED'},'PZ400');
  denied('activation','BAD',{case_id:'LW',pool_id:'PW'},'PZ404','NO-SCOPE');
  const act=wire('activation','D',{case_id:'LW',pool_id:'PW'});assert.deepEqual(Object.keys(act).sort(),['actor','collections','command','effects']);assert.equal(act.effects.pool.available,'999');
  assert.deepEqual(wire('activation','D',{case_id:'LW',pool_id:'PW'}),act);
  for(const bad of [{stream:'LW',day:100,amount:'200'},{stream:'LW',day:'0100',amount:'200'},{stream:'LW',day:'100',amount:'0200'},{stream:'LW',day:'100',amount:200},{stream:'LW',day:'100',amount:'0'},{stream:'LW',day:'100',amount:'200',scope:'WIRE'}])denied('payment','BAD',bad,'PZ400');
  denied('payment','BAD',{stream:'LW',day:'100',amount:'10252'},'PZ409');
  denied('payment','BAD',{stream:'L1',day:'100',amount:'1'},'PZ404');
  const payment=wire('payment','P',{stream:'LW',day:'100',amount:'200'});
  assert.deepEqual(payment,{command:'P',actor:'CLERK',day:'100',sequence:'1',cash:'1199',outstanding:'10051',received:'200'});
  assert.deepEqual(wire('payment','P',{stream:'LW',day:'100',amount:'200'}),payment);
  denied('payment','P',{stream:'LW',day:'100',amount:'201'},'PZ409');
  denied('payment','P',{stream:'LW',day:'100',amount:'200'},'PZ409','WIRE','OTHER');
  denied('reversal','R',{stream:'LW',day:'100',target:'D'},'PZ409');
  assert.deepEqual(wire('reversal','R',{stream:'LW',day:'100',target:'P'}),{command:'R',actor:'CLERK',day:'100',sequence:'2',cash:'999',outstanding:'10251',received:'0'});
  const finalClose=wire('close','C',{day:'100'},'WIRE','APPROVER');
  assert.deepEqual(finalClose,{command:'C',actor:'APPROVER',day:'100',next_day:'101',cash:'999',outstanding:'10251'});
  assert.deepEqual(wire('close','C',{day:'100'},'WIRE','APPROVER'),finalClose);
  denied('payment','NEW',{stream:'LW',day:'100',amount:'1'},'PZ409');
  assert.deepEqual(wire('payment','P',{stream:'LW',day:'100',amount:'200'}),payment);
  console.log('UNIFIED_STREAM_WIRE_PASS '+target+' (exact four command receipts; strict string wire, error SQLSTATE, scope denial and idempotent historical receipt)');
  outputs.push({target,ledger:closed.result.unified_journal,final:run('INJECT',pay('L1',101,'1')).ledger});
  console.log('UNIFIED_STREAM_SQL_SCHEMA_PASS '+target+' (actual v2 generated base schema and contract-derived v3 SQL, shared cash, reversal guard, close, reconciliation, replay and rollback)');
 }
 assert.deepEqual(outputs[0].ledger,outputs[1].ledger);assert.deepEqual(outputs[0].final,outputs[1].final);
 console.log('UNIFIED_STREAM_SQL_PASS (both emitted base schemas; native contract-derived coordinator; no generated HTTP; operator-seeded)');
}finally{rmSync(out,{recursive:true,force:true});}
