import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {validateAtomicCommandBindings,compileAtomicCommandOperations,atomicCommandRuntime,atomicAppendStorage} from '../../packages/adapters/atomic-command.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';
const fixture=resolve('examples/vnext/credit-append-boundary');
const source=readFileSync(join(fixture,'contracts/main.tsp'),'utf8'),cfg=readFileSync(join(fixture,'tspconfig.yaml'),'utf8');
function compile(src,diagnostic){
 const root=mkdtempSync(resolve('examples/vnext/.atomic-native-'));
 try{
  mkdirSync(join(root,'contracts'));writeFileSync(join(root,'contracts/main.tsp'),src);writeFileSync(join(root,'tspconfig.yaml'),cfg);
  const r=spawnSync(resolve('node_modules/.bin/tsp'),['compile',root],{encoding:'utf8',timeout:60000});
  if(r.error)throw r.error;const log=(r.stdout??'')+(r.stderr??'');
  if(diagnostic){assert.notEqual(r.status,0,log);assert.ok(log.includes(diagnostic),log);return;}
  assert.equal(r.status,0,log);
  const dir=join(root,'tsp-output');
  return {ir:JSON.parse(readFileSync(join(dir,'@protocolia/compiler/ir.json'),'utf8')),api:JSON.parse(readFileSync(join(dir,'@typespec/openapi3/openapi.json'),'utf8'))};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const {ir,api}=compile(source);
validateIr(ir);
const op=ir.operations.find(o=>o.name==='disburseCredit'),spec=op.behavior.atomicCommand.spec;
const b=compileAtomicCommandOperations(ir,api).get(op.name),plan=b.plan;
assert.deepEqual(plan.lockOrder,['cash_pool','credit_case']);
assert.deepEqual(b.resultRows,{credit:['state','allocated'],pool:['available']});
assert.equal(spec.version,'atomic-command/v2');
assert.deepEqual(plan.appendCollections.map(a=>[a.table,a.countMax]),[['pia_append_installment',60],['pia_append_posting',2]]);
const decorator=source.match(/@atomicCommand\(("(?:[^"\\]|\\.)*")\)/)?.[0];assert.ok(decorator);
const F=(row,field)=>({op:'field',row,field}),P=name=>({op:'param',name});
const mutate=fn=>{const x=structuredClone(spec);fn(x);compile(source.replace(decorator,'@atomicCommand('+JSON.stringify(JSON.stringify(x))+')'),'protocolia-invalid-atomic-command');};
mutate(x=>x.effects.push({row:'credit',field:'pool',value:P('pool_id')}));
mutate(x=>x.appends[0].collection='x"; DROP TABLE x;--');
mutate(x=>x.appends[1].collection='installment');
mutate(x=>x.appends[0].bindings.principal=F('credit','state'));
mutate(x=>delete x.appends[0].bindings.day);
mutate(x=>x.appends[0].invariants[0].column='absent');
mutate(x=>x.appends[0].invariants=[]);
mutate(x=>x.appends[0].projection.columns[0].name='ordinal');
mutate(x=>x.appends[0].invariants[0].equals={op:'raw',sql:'SELECT 1'});
mutate(x=>x.appends[0].bindings.principal=F('credit','missing'));
const altered=structuredClone(ir);altered.operations.find(o=>o.name===op.name).behavior.atomicCommand.spec.appends[0].bindings.day={op:'raw',sql:'select 1'};
assert.throws(()=>validateAtomicCommandBindings(altered));
const invalidApi=structuredClone(api);invalidApi.components.schemas.AllocationInput.properties.case_id.type='number';assert.throws(()=>compileAtomicCommandOperations(ir,invalidApi));
const out=mkdtempSync(resolve('examples/vnext/.append-denial-'));
try{
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
  const bad=structuredClone(api);bad.components.schemas.AppendRow0.properties.principal.type='number';assert.throws(()=>generate(ir,bad,join(out,name+'-invalid')));
  generate(ir,api,join(out,name));
 }
 assert.throws(()=>diffContracts(ir,ir));
}finally{rmSync(out,{recursive:true,force:true});}
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
function sql(statement,expected){
 const r=spawnSync('psql',args,{input:statement+'\n',encoding:'utf8',timeout:60000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const statement=(cmd,id,pool='P1')=>'SELECT public."'+plan.functionName+'"('+['B1','CLERK',cmd,JSON.stringify({case_id:id,pool_id:pool})].map(quote).join(',')+'::jsonb);';
function asyncSQL(statement){return new Promise((resolve,reject)=>{
 const child=spawn('psql',args,{stdio:['pipe','pipe','pipe']});let out='',err='';const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('timeout'));},30000);
 child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);child.on('error',e=>{clearTimeout(timer);reject(e);});child.on('close',code=>{clearTimeout(timer);resolve({code,out:out.trim(),err});});child.stdin.end(statement+'\n');
});}
sql([
 'CREATE TABLE pia_atomic_command_outcome(scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key),UNIQUE(scope_key,command_key,actor_key));',
 'CREATE TABLE cash_pool(id text PRIMARY KEY,branch text NOT NULL,available numeric(30,0) NOT NULL CHECK(available>=0));',
 "CREATE TABLE credit_case(id text PRIMARY KEY,branch text NOT NULL,pool text NOT NULL REFERENCES cash_pool(id),state text NOT NULL,amount numeric(30,0) NOT NULL,allocated numeric(30,0) NOT NULL,count integer NOT NULL,period integer NOT NULL,rate integer NOT NULL,fee integer NOT NULL,day integer NOT NULL);",
 "CREATE FUNCTION public.pia_atomic_immutable() RETURNS trigger LANGUAGE plpgsql AS $immutable$ BEGIN RAISE EXCEPTION 'IMMUTABLE'; END; $immutable$;",
 ...atomicAppendStorage(plan),
 plan.ddl,
 "INSERT INTO cash_pool VALUES ('P1','B1',100000),('P2','B1',20000);",
 "INSERT INTO credit_case VALUES ('C1','B1','P1','approved',10001,0,3,30,100,50,100),('BADDATE','B1','P1','approved',10001,0,3,30,100,50,99911),('FAIL','B1','P1','approved',10001,0,3,30,100,50,100),('MISMATCH','B1','P1','approved',10001,0,3,30,100,50,100);",
 "INSERT INTO credit_case SELECT 'R'||i,'B1','P2','approved',10000,0,3,30,100,50,100 FROM generate_series(1,4)i;",
 "CREATE FUNCTION inject_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='FAIL' THEN RAISE EXCEPTION 'INJECTED_POSTING_FAILURE'; END IF; IF NEW.command_key='MISMATCH' THEN NEW.signed_amount=NEW.signed_amount+1; END IF; RETURN NEW; END$$;",
 "CREATE TRIGGER posting_fail BEFORE INSERT ON pia_append_posting FOR EACH ROW EXECUTE FUNCTION inject_failure();"
].join('\n'));
const snapshot=()=>sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'installments',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_installment ORDER BY command_key,ordinal)t),'postings',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_posting ORDER BY command_key,ordinal)t),'commands',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY command_key)t))::text;");
const before=snapshot();
sql("INSERT INTO pia_append_posting(scope_key,command_key,actor_key,ordinal,account_code,signed_amount) VALUES ('B1','ORPHAN','CLERK',1,1,1);",'foreign key');assert.equal(snapshot(),before);
sql(statement('WRONG','C1','P2'),'GUARD_FAILED');assert.equal(snapshot(),before);
sql(statement('MISMATCH','MISMATCH'),'APPEND_MISMATCH');assert.equal(snapshot(),before);
sql(statement('BADDATE','BADDATE'),'PROJECTION_ROW_COUNT');assert.equal(snapshot(),before);
sql(statement('FAIL','FAIL'),'INJECTED_POSTING_FAILURE');assert.equal(snapshot(),before);
const outcome=sql(statement('OK','C1'));assert.equal(JSON.parse(outcome).effects.pool.available,'89999');
const golden=spawnSync('python',['-c','import sys,json;sys.path.insert(0,"experiments/fineract-credit-grand-challenge");from credit_oracle import Terms,schedule,PRIORITIES;print(json.dumps([{k:str(v) for k,v in r.items()} for r in schedule(Terms(10001,3,30,100,50,PRIORITIES[0],100))]))'],{encoding:'utf8'});
assert.equal(golden.status,0,golden.stderr);
const persisted=JSON.parse(sql("SELECT jsonb_agg(jsonb_build_object('number',number::text,'day',day::text,'principal',principal::text,'interest',interest::text,'fee',fee::text) ORDER BY ordinal)::text FROM pia_append_installment WHERE command_key='OK';"));
assert.deepEqual(persisted,JSON.parse(golden.stdout));
assert.deepEqual(JSON.parse(outcome).collections.installment,persisted);
assert.equal(sql("SELECT string_agg(signed_amount::text,',' ORDER BY account_code) FROM pia_append_posting WHERE command_key='OK';"),'10001,-10001');
assert.equal(sql(statement('OK','C1')),outcome);
assert.equal(sql("SELECT count(*) FROM pia_append_installment WHERE command_key='OK';"),'3');
sql("INSERT INTO pia_append_installment(scope_key,command_key,actor_key,ordinal,number,day,principal,interest,fee) VALUES ('B1','OK','CLERK',4,4,220,1,0,0);",'APPEND_CLOSED');
sql("UPDATE pia_append_installment SET principal=1 WHERE command_key='OK';",'IMMUTABLE');
sql("DELETE FROM pia_append_posting WHERE command_key='OK';",'IMMUTABLE');
sql("TRUNCATE pia_append_installment;",'IMMUTABLE');
sql("INSERT INTO pia_append_posting(scope_key,command_key,actor_key,ordinal,account_code,signed_amount) VALUES ('B1','OK','FORGED',1,1,1);",'APPEND_CLOSED');
const race=await Promise.all(Array.from({length:4},(_,i)=>asyncSQL(statement('R'+(i+1),'R'+(i+1),'P2'))));
assert.equal(race.filter(r=>r.code===0).length,2);
for(const r of race.filter(r=>r.code!==0))assert.match(r.err,/GUARD_FAILED/);
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P2';"),'0');
assert.equal(sql("SELECT count(*) FROM pia_append_installment;"),'9');
assert.equal(sql("SELECT count(*) FROM pia_append_posting;"),'6');
assert.equal(sql("SELECT count(*) FROM (SELECT command_key FROM pia_append_posting GROUP BY command_key HAVING sum(signed_amount)<>0)t;"),'0');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'3');
assert.equal(sql("SELECT sum(principal) FROM pia_append_installment;"),'30001');
console.log('ATOMIC_APPEND_NATIVE_PASS (real TypeSpec/IR/OpenAPI, 10 compiler rejects, 1 IR and 1 wire reject, mandatory pool link, persisted oracle schedule, balanced signed postings, idempotent retry, generated immutable collection storage, deferred outcome FK, invalid dates, final append failure and corrupted row rollback, 4-way shared cash race; native SQL fixture; both generators emitted; HTTP separate)');
