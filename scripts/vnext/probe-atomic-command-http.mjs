import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement,expected){
 const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
async function req(method,path,body,status,credential=auth,extra={}){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();assert.equal(r.status,status,method+' '+path+' '+r.status+' '+text.slice(0,300));
 if(r.ok){assert.ok(r.headers.get('cache-control')?.includes('no-store'));return JSON.parse(text);}
}
const get=(path,status=200,c=auth)=>req('GET',path,undefined,status,c);
const input=(command,case_id,pool_id)=>({command,case_id,pool_id});
const execute=(body,status=200,c=auth,extra={})=>req('POST','/api/allocate-credit',body,status,c,extra);
const snapshot=()=>sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'outcomes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY scope_key,command_key)t))::text;");
sql([
 "INSERT INTO branch VALUES ('b1','Alpha synthetic branch'),('b2','Beta synthetic branch');",
 "INSERT INTO cash_pool(id,branch,available) VALUES ('P1','b1',100000),('P2','b1',100000),('P3','b2',100000),('RACE','b1',20000),('FAILPOOL','b1',10000);",
 "INSERT INTO credit_case(id,branch,pool,state,amount,allocated) VALUES ('C1','b1','P1','approved',12345,0),('C2','b2','P3','approved',23456,0),('FAIL','b1','FAILPOOL','approved',10000,0);",
 "INSERT INTO credit_case(id,branch,pool,state,amount,allocated) SELECT 'R'||i,'b1','RACE','approved',10000,0 FROM generate_series(1,4)i;",
 "CREATE FUNCTION inject_outcome_fail() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.command_key='FAIL-CMD' THEN RAISE EXCEPTION 'INJECTED_OUTCOME_FAILURE'; END IF; RETURN NEW; END$$;",
 "CREATE TRIGGER inject_outcome_fail BEFORE INSERT ON pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION inject_outcome_fail();"
].join('\n'));
const before=snapshot();
assert.deepEqual((await get('/api/branches')).items.map(x=>x.id),['b1']);
assert.deepEqual((await get('/api/branches',200,beta)).items.map(x=>x.id),['b2']);
assert.equal((await get('/api/cash-pools')).total,4);
assert.equal((await get('/api/credit-cases')).total,6);
assert.equal((await get('/api/credit-cases',200,beta)).total,1);
await get('/api/credit-cases/C2',404);await get('/api/credit-cases/C1',404,beta);
await get('/api/cash-pools/P3',404);
await get('/api/branches/b2',404);
await get('/api/credit-cases',401,'');
await get('/api/credit-cases?branch=b2',400);
await execute(input('WRONG','C1','P2'),409);
await execute(input('CROSS','C2','P3'),404);
await execute(input('CROSS','C1','P1'),404,beta);
await execute(input('CROSS','C2','P3'),404,auth,{'X-ProtocolIA-Tenant':'b2'});
await execute(input('DENIED','C1','P1'),403,reader);
await execute(input('ANON','C1','P1'),401,'');
for(const extra of [{actor:'forged'},{scope:'b2'},{branch:'b2'},{allocated:'0'},{command:'bad\n'},{case_id:42},{pool_id:null},{command:'x'.repeat(41)}])
 await execute({...input('BAD','C1','P1'),...extra},400);
await req('POST','/api/allocate-credit?scope=b2',input('BAD','C1','P1'),400);
await req('POST','/api/credit-cases',{},404);
await req('PATCH','/api/cash-pools/P1',{available:'1000000'},404);
assert.equal(snapshot(),before);
const body=input('EXACT-RETRY','C1','P1');
const accepted=await Promise.all(Array.from({length:8},()=>execute(body)));
for(const result of accepted)assert.deepEqual(result,{command:'EXACT-RETRY',actor:'cocome_manager',effects:{credit:{state:'active',allocated:'12345'},pool:{available:'87655'}}});
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key='EXACT-RETRY';"),'1');
assert.equal((await get('/api/credit-cases/C1')).state,'active');
assert.equal((await get('/api/cash-pools/P1')).available,'87655');
await execute(input('EXACT-RETRY','C1','P2'),409);
await execute(input('REPEAT','C1','P1'),409);
const other=await execute(input('EXACT-RETRY','C2','P3'),200,beta);
assert.deepEqual(other,{command:'EXACT-RETRY',actor:'atomic_scoped',effects:{credit:{state:'active',allocated:'23456'},pool:{available:'76544'}}});
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='EXACT-RETRY';"),'2');
const race=await Promise.all(Array.from({length:4},(_,i)=>fetch(new URL('/api/allocate-credit',base),{method:'POST',headers:{'content-type':'application/json',authorization:auth},body:JSON.stringify(input('R'+i,'R'+(i+1),'RACE')),signal:AbortSignal.timeout(15000)})));
assert.deepEqual(race.map(x=>x.status).sort(),[200,200,409,409]);await Promise.all(race.map(r=>r.text()));
assert.equal((await get('/api/cash-pools/RACE')).available,'0');
assert.equal(sql("SELECT count(*) FROM credit_case WHERE id LIKE 'R%' AND state='active' AND allocated=amount;"),'2');
const preFail=snapshot();
await execute(input('FAIL-CMD','FAIL','FAILPOOL'),500);
assert.equal(snapshot(),preFail);
sql("DROP TRIGGER inject_outcome_fail ON pia_atomic_command_outcome;");
assert.equal((await execute(input('FAIL-CMD','FAIL','FAILPOOL'))).effects.pool.available,'0');
sql("UPDATE pia_atomic_command_outcome SET actor_key='FORGED' WHERE command_key='FAIL-CMD';",'Immutable command outcome');
sql("DELETE FROM pia_atomic_command_outcome WHERE command_key='FAIL-CMD';",'Immutable command outcome');
sql("TRUNCATE pia_atomic_command_outcome;",'Immutable command outcome');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'5');
assert.equal(sql("SELECT sum(allocated) FROM credit_case;"),'65801');
console.log('ATOMIC_COMMAND_GENERATED_HTTP_PASS (scoped reads and totals, verified local demo identities, denied forgery and competing CRUD, 8 identical retries, cross-scope command identity, 4-way pool race, full rollback, immutable outcome; operator-seeded synthetic records)');
