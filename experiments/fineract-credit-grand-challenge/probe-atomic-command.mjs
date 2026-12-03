import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {compileAtomicCommand} from './atomic-command-candidate.mjs';
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
const sql=command=>{const r=spawnSync('psql',args,{input:command+'\n',encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const quote=s=>"'"+s.replaceAll("'","''")+"'";
const F=(row,field)=>({op:'field',row,field}),T=value=>({op:'text',value}),N=value=>({op:'integer',value:String(value)}),E=(op,a,b)=>({op,a,b});
const int=(name,min,max)=>({name,type:'int',min:String(min),max:String(max)});
function definition(name,caseTable,poolTable){
 return {version:'atomic-command/v0',name,parameters:[{name:'case_id',type:'id'},{name:'pool_id',type:'id'}],
 resources:[{alias:'request',table:caseTable,key:'id',scope:'scope_key',parameter:'case_id',fields:[
   {name:'state',type:'enum',values:['approved','active']},int('amount',1,1000000000000n),int('allocated',0,1000000000000n)]},
  {alias:'pool',table:poolTable,key:'id',scope:'scope_key',parameter:'pool_id',fields:[int('available',0,1000000000000000n)]}],
 guards:[E('eq',F('request','state'),T('approved')),E('eq',F('request','allocated'),N(0)),E('gte',F('pool','available'),F('request','amount'))],
 effects:[{row:'request',field:'state',value:T('active')},{row:'request',field:'allocated',value:F('request','amount')},
  {row:'pool',field:'available',value:E('sub',F('pool','available'),F('request','amount'))}]};
}
const def=definition('activate_credit','credit_case','cash_pool'),plan=compileAtomicCommand(def);
assert.deepEqual(plan.lockOrder,['cash_pool','credit_case']);
const alt=definition('allocate_work','work_request','capacity_pool'),alternate=compileAtomicCommand(alt);
assert.deepEqual(alternate.lockOrder,['capacity_pool','work_request']);
const mutate=fn=>{const x=structuredClone(def);fn(x);assert.throws(()=>compileAtomicCommand(x));};
mutate(x=>x.resources[0].table='bad"; DROP TABLE x;--');
mutate(x=>x.resources[0].scope=x.resources[0].key);
mutate(x=>x.resources[1].table=x.resources[0].table);
mutate(x=>x.resources[0].parameter='absent');
mutate(x=>x.effects.push(x.effects[0]));
mutate(x=>x.effects[0].field='scope_key');
mutate(x=>x.effects[0].value=N(1));
mutate(x=>x.effects[1].value={op:'raw',sql:'select 1'});
mutate(x=>x.guards[0].op='gte');
mutate(x=>x.guards[1].a=F('pool','absent'));
mutate(x=>x.parameters[0].name='x\n');
mutate(x=>x.resources[1].fields[0].max='-1');
mutate(x=>x.effects[1].value=E('add',N('1000000000000000000000000000000'),N(1)));
mutate(x=>x.extra='unsafe');
sql([
 'CREATE TABLE public.pia_atomic_command_outcome(scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key));',
 ...['cash_pool','capacity_pool'].map(t=>'CREATE TABLE public.'+t+'(id text PRIMARY KEY,scope_key text NOT NULL,available numeric(30,0) NOT NULL CHECK(available>=0));'),
 ...['credit_case','work_request'].map(t=>'CREATE TABLE public.'+t+"(id text PRIMARY KEY,scope_key text NOT NULL,state text NOT NULL CHECK(state IN ('approved','active')),amount numeric(30,0) NOT NULL CHECK(amount>0),allocated numeric(30,0) NOT NULL CHECK(allocated>=0));"),
 plan.ddl,alternate.ddl,
 "INSERT INTO cash_pool VALUES ('P1','B1',100000),('P2','B1',50000),('P3','B2',50000),('P4','B1',50000),('P5','B1',50000);",
 "INSERT INTO credit_case SELECT 'R'||i,'B1','approved',10000,0 FROM generate_series(1,20) i;",
 "INSERT INTO credit_case VALUES ('SAME','B1','approved',10000,0),('RETRY','B1','approved',10000,0),('OTHER','B2','approved',10000,0),('FAIL','B1','approved',10000,0),('GUARD','B1','approved',60000,0);",
 "INSERT INTO capacity_pool VALUES ('CP','B1',17); INSERT INTO work_request VALUES ('W','B1','approved',5,0);"
].join('\n'));
function command(p,scope,actor,key,body){
 const statement='SELECT public."'+p.functionName+'"('+[scope,actor,key,JSON.stringify(body)].map(quote).join(',')+'::jsonb);';
 return new Promise((resolve,reject)=>{
  const child=spawn('psql',args,{stdio:['pipe','pipe','pipe']});let out='',err='';
  const timeout=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Command timeout'));},30000);
  child.stdout.on('data',c=>out+=c);child.stderr.on('data',c=>err+=c);child.on('error',e=>{clearTimeout(timeout);reject(e);});
  child.on('close',code=>{clearTimeout(timeout);resolve({code,out:out.trim(),err});});
  child.stdin.end(statement+'\n');
 });
}
const call=(key,case_id,pool_id,scope='B1',actor='CLERK')=>command(plan,scope,actor,key,{case_id,pool_id});
const checkError=(r,code)=>{assert.notEqual(r.code,0,r.out);assert.match(r.err,new RegExp(code));};
const snapshot=()=>JSON.parse(sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'events',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY scope_key,command_key)t))::text;"));
const original=snapshot();
checkError(await call('WRONG','OTHER','P1'),'ROW_NOT_FOUND');
checkError(await call('WRONG2','R1','P3'),'ROW_NOT_FOUND');
checkError(await call('GUARD','GUARD','P4'),'GUARD_FAILED');
checkError(await command(plan,'B1','CLERK','FORGED',{case_id:'R1',pool_id:'P1',actor:'ADMIN'}),'INVALID_INPUT');
checkError(await command(plan,'B1','CLERK','INJECT',{case_id:"R1';--",pool_id:'P1'}),'INVALID_INPUT');
assert.deepEqual(snapshot(),original);

const race=await Promise.all(Array.from({length:20},(_,i)=>call('C'+(i+1),'R'+(i+1),'P1')));
assert.equal(race.filter(r=>r.code===0).length,10);
for(const r of race.filter(r=>r.code!==0))checkError(r,'GUARD_FAILED');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P1';"),'0');
assert.equal(sql("SELECT count(*) FROM credit_case WHERE id LIKE 'R%' AND id<>'RETRY' AND state='active' AND allocated=amount;"),'10');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'10');

const one=await Promise.all(Array.from({length:8},(_,i)=>call('S'+i,'SAME','P2')));
assert.equal(one.filter(r=>r.code===0).length,1);
for(const r of one.filter(r=>r.code!==0))checkError(r,'GUARD_FAILED');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P2';"),'40000');

const retries=await Promise.all(Array.from({length:8},()=>call('RETRY-CMD','RETRY','P5')));
assert.ok(retries.every(r=>r.code===0&&r.out===retries[0].out));
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P5';"),'40000');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='RETRY-CMD';"),'1');
checkError(await call('RETRY-CMD','SAME','P5'),'IDEMPOTENCY_CONFLICT');
checkError(await call('RETRY-CMD','RETRY','P5','B1','OTHER_ACTOR'),'IDEMPOTENCY_CONFLICT');
checkError(await command(alternate,'B1','CLERK','RETRY-CMD',{case_id:'W',pool_id:'CP'}),'IDEMPOTENCY_CONFLICT');

sql("CREATE FUNCTION public.fail_outcome() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='FAIL-CMD' THEN RAISE EXCEPTION 'INJECTED_OUTCOME_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_outcome BEFORE INSERT ON pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION public.fail_outcome();");
const preFailure=snapshot();
checkError(await call('FAIL-CMD','FAIL','P4'),'INJECTED_OUTCOME_FAILURE');
assert.deepEqual(snapshot(),preFailure,'transaction must roll back both updates and outcome on final insert failure');
sql('DROP TRIGGER fail_outcome ON pia_atomic_command_outcome;');
assert.equal((await call('FAIL-CMD','FAIL','P4')).code,0);
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P4';"),'40000');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='FAIL-CMD';"),'1');
const result=await command(alternate,'B1','CLERK','WORK-CMD',{case_id:'W',pool_id:'CP'});
assert.equal(result.code,0,result.err);
assert.equal(JSON.parse(result.out).effects.pool.available,'12');
assert.equal(sql("SELECT allocated FROM work_request WHERE id='W';"),'5');
assert.equal(sql("SELECT sum(allocated) FROM credit_case;"),'130000');
assert.equal(sql("SELECT sum(available) FROM cash_pool;"),'170000');
console.log('ATOMIC_COMMAND_CANDIDATE_PASS '+JSON.stringify({invalidPlans:14,concurrentSharedPool:20,sameRowRace:8,idempotentRetries:8,rollback:true,scopeDenial:true,alternateDomain:true,scope:'disposable SQL function, no generated credit runtime or full C04/C08 gate'}));
