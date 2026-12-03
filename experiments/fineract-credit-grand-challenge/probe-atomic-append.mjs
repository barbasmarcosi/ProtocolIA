import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync,spawn} from 'node:child_process';
import {compileAtomicAppend} from './atomic-append-candidate.mjs';
const P=name=>({op:'param',name}),F=(row,field)=>({op:'field',row,field}),N=value=>({op:'integer',value:String(value)}),T=value=>({op:'text',value}),E=(op,a,b)=>({op,a,b});
const int=(name,min,max)=>({name,type:'int',min:String(min),max:String(max)});
const source=readFileSync('examples/vnext/credit-exact-preview/contracts/main.tsp','utf8');
const schedule=JSON.parse(JSON.parse(source.match(/@exactTable\(("(?:[^"\\]|\\.)*")\)/)[1]));
const literal=value=>({op:'literal',value:String(value)});
const posting={version:'exact-table/v1',parameters:[{name:'count',min:'2',max:'2'},{name:'amount',min:'1',max:'1000000000000'}],count:'count',guards:[],columns:[
 {name:'account_code',min:'1',max:'2',expression:E('add',{op:'index'},literal(1))},
 {name:'signed_amount',min:'-1000000000000',max:'1000000000000',expression:E('mul',P('amount'),E('sub',literal(1),E('mul',literal(2),{op:'index'})))}
]};
const spec={version:'atomic-append/v0',name:'disburse_fixture',parameters:[{name:'case_id',type:'id'},{name:'pool_id',type:'id'}],
resources:[
 {alias:'credit',table:'credit_case',key:'id',scope:'scope_key',parameter:'case_id',fields:[{name:'pool',type:'id'},{name:'state',type:'enum',values:['approved','active']},int('amount',1,10n**12n),int('allocated',0,10n**12n),int('count',1,60),int('period',1,90),int('rate',0,1000),int('fee',0,100000000),int('day',0,100000)]},
 {alias:'pool',table:'cash_pool',key:'id',scope:'scope_key',parameter:'pool_id',fields:[int('available',0,10n**15n)]}
],
guards:[E('eq',F('credit','pool'),P('pool_id')),E('eq',F('credit','state'),T('approved')),E('eq',F('credit','allocated'),N(0)),E('gte',F('pool','available'),F('credit','amount'))],
effects:[{row:'credit',field:'state',value:T('active')},{row:'credit',field:'allocated',value:F('credit','amount')},{row:'pool',field:'available',value:E('sub',F('pool','available'),F('credit','amount'))}],
appends:[
 {table:'installment',projection:schedule,bindings:{principal:F('credit','amount'),count:F('credit','count'),period:F('credit','period'),rate:F('credit','rate'),fee:F('credit','fee'),day:F('credit','day')},invariants:[{column:'principal',equals:F('credit','amount')}]},
 {table:'posting',projection:posting,bindings:{count:N(2),amount:F('credit','amount')},invariants:[{column:'signed_amount',equals:N(0)}]}
]};
const plan=compileAtomicAppend(spec);
const mutate=fn=>{const x=structuredClone(spec);fn(x);assert.throws(()=>compileAtomicAppend(x));};
mutate(x=>x.effects.push({row:'credit',field:'pool',value:P('pool_id')}));
mutate(x=>x.appends[0].table='cash_pool');
mutate(x=>x.appends[0].table='x"; DROP TABLE x;--');
mutate(x=>x.appends[1].table='installment');
mutate(x=>x.appends[0].bindings.principal=F('credit','state'));
mutate(x=>delete x.appends[0].bindings.day);
mutate(x=>x.appends[0].invariants[0].column='absent');
mutate(x=>x.appends[0].invariants=[]);
mutate(x=>x.appends[0].projection.columns[0].name='ordinal');
mutate(x=>x.appends[0].invariants[0].equals={op:'raw',sql:'SELECT 1'});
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
const baseColumns='scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,ordinal bigint NOT NULL';
const key=',PRIMARY KEY(scope_key,command_key,ordinal)';
sql([
 'CREATE TABLE pia_atomic_command_outcome(scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key));',
 'CREATE TABLE cash_pool(id text PRIMARY KEY,scope_key text NOT NULL,available numeric(30,0) NOT NULL CHECK(available>=0));',
 "CREATE TABLE credit_case(id text PRIMARY KEY,scope_key text NOT NULL,pool text NOT NULL REFERENCES cash_pool(id),state text NOT NULL,amount numeric(30,0) NOT NULL,allocated numeric(30,0) NOT NULL,count integer NOT NULL,period integer NOT NULL,rate integer NOT NULL,fee integer NOT NULL,day integer NOT NULL);",
 'CREATE TABLE installment('+baseColumns+',number numeric NOT NULL,day numeric NOT NULL,principal numeric NOT NULL,interest numeric NOT NULL,fee numeric NOT NULL'+key+');',
 'CREATE TABLE posting('+baseColumns+',account_code numeric NOT NULL,signed_amount numeric NOT NULL'+key+');',
 plan.ddl,
 "INSERT INTO cash_pool VALUES ('P1','B1',100000),('P2','B1',20000);",
 "INSERT INTO credit_case VALUES ('C1','B1','P1','approved',10001,0,3,30,100,50,100),('BADDATE','B1','P1','approved',10001,0,3,30,100,50,99911),('FAIL','B1','P1','approved',10001,0,3,30,100,50,100),('MISMATCH','B1','P1','approved',10001,0,3,30,100,50,100);",
 "INSERT INTO credit_case SELECT 'R'||i,'B1','P2','approved',10000,0,3,30,100,50,100 FROM generate_series(1,4)i;",
 "CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'IMMUTABLE'; END$$;",
 "CREATE TRIGGER installment_immutable BEFORE UPDATE OR DELETE ON installment FOR EACH ROW EXECUTE FUNCTION reject_mutation(); CREATE TRIGGER posting_immutable BEFORE UPDATE OR DELETE ON posting FOR EACH ROW EXECUTE FUNCTION reject_mutation();",
 "CREATE FUNCTION inject_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='FAIL' THEN RAISE EXCEPTION 'INJECTED_POSTING_FAILURE'; END IF; IF NEW.command_key='MISMATCH' THEN NEW.signed_amount=NEW.signed_amount+1; END IF; RETURN NEW; END$$;",
 "CREATE TRIGGER posting_fail BEFORE INSERT ON posting FOR EACH ROW EXECUTE FUNCTION inject_failure();"
].join('\n'));
const snapshot=()=>sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'installments',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM installment ORDER BY command_key,ordinal)t),'postings',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM posting ORDER BY command_key,ordinal)t),'commands',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY command_key)t))::text;");
const before=snapshot();
sql(statement('WRONG','C1','P2'),'GUARD_FAILED');assert.equal(snapshot(),before);
sql(statement('MISMATCH','MISMATCH'),'APPEND_MISMATCH');assert.equal(snapshot(),before);
sql(statement('BADDATE','BADDATE'),'PROJECTION_ROW_COUNT');assert.equal(snapshot(),before);
sql(statement('FAIL','FAIL'),'INJECTED_POSTING_FAILURE');assert.equal(snapshot(),before);
const outcome=sql(statement('OK','C1'));assert.equal(JSON.parse(outcome).effects.pool.available,'89999');
const golden=spawnSync('python',['-c','import sys,json;sys.path.insert(0,"experiments/fineract-credit-grand-challenge");from credit_oracle import Terms,schedule,PRIORITIES;print(json.dumps([{k:str(v) for k,v in r.items()} for r in schedule(Terms(10001,3,30,100,50,PRIORITIES[0],100))]))'],{encoding:'utf8'});
assert.equal(golden.status,0,golden.stderr);
const persisted=JSON.parse(sql("SELECT jsonb_agg(jsonb_build_object('number',number::text,'day',day::text,'principal',principal::text,'interest',interest::text,'fee',fee::text) ORDER BY ordinal)::text FROM installment WHERE command_key='OK';"));
assert.deepEqual(persisted,JSON.parse(golden.stdout));
assert.equal(sql("SELECT string_agg(signed_amount::text,',' ORDER BY account_code) FROM posting WHERE command_key='OK';"),'10001,-10001');
assert.equal(sql(statement('OK','C1')),outcome);
assert.equal(sql("SELECT count(*) FROM installment WHERE command_key='OK';"),'3');
sql("UPDATE installment SET principal=1 WHERE command_key='OK';",'IMMUTABLE');
sql("DELETE FROM posting WHERE command_key='OK';",'IMMUTABLE');
const race=await Promise.all(Array.from({length:4},(_,i)=>asyncSQL(statement('R'+(i+1),'R'+(i+1),'P2'))));
assert.equal(race.filter(r=>r.code===0).length,2);
for(const r of race.filter(r=>r.code!==0))assert.match(r.err,/GUARD_FAILED/);
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P2';"),'0');
assert.equal(sql("SELECT count(*) FROM installment;"),'9');
assert.equal(sql("SELECT count(*) FROM posting;"),'6');
assert.equal(sql("SELECT count(*) FROM (SELECT command_key FROM posting GROUP BY command_key HAVING sum(signed_amount)<>0)t;"),'0');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'3');
assert.equal(sql("SELECT sum(principal) FROM installment;"),'30001');
console.log('ATOMIC_APPEND_CANDIDATE_PASS (10 invalid plans, mandatory pool link, persisted oracle schedule, balanced signed postings, idempotent retry, immutable fixture rows, invalid dates, final append failure and corrupted row rollback, 4-way shared cash race; SQL fixture only)');
