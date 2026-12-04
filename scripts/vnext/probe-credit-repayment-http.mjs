import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){
 const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
async function req(method,path,body,status,credential=auth){
 const r=await fetch(new URL(path,base),{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 const text=await r.text();if(status!==null&&status!==undefined)assert.equal(r.status,status,method+' '+path+' '+text.slice(0,300));
 if(r.ok){assert.ok(r.headers.get('cache-control')?.includes('no-store'));return {status:r.status,body:JSON.parse(text)};}return {status:r.status};
}
const disburse=(command,case_id,pool_id,status=200,c=auth)=>req('POST','/api/disburse-credit',{command,case_id,pool_id},status,c);
const payment=(command,case_id,pool_id,amount,day,status=200,c=auth)=>req('POST','/api/repay-credit',{command,case_id,pool_id,payment:String(amount),effective_day:String(day)},status,c);
const snapshot=()=>sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'outcomes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY scope_key,command_key)t),'allocation',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_payment_allocation ORDER BY scope_key,command_key,ordinal)t),'posting',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_payment_posting ORDER BY scope_key,command_key,ordinal)t))::text;");
sql([
 "INSERT INTO branch VALUES ('b1','Alpha'),('b2','Beta');",
 "INSERT INTO cash_pool(id,branch,available,business_day) VALUES ('P1','b1',1000000,200),('P2','b2',1000000,200),('RACE','b1',100000,200),('UI','b1',100000,200);",
 "INSERT INTO credit_case(id,branch,pool,state,amount,allocated,received,priority,last_day,count,period,rate,fee,day) VALUES ('C1','b1','P1','approved',10001,0,0,0,0,3,30,100,50,100),('C2','b1','P1','approved',10001,0,0,1,0,3,30,100,50,100),('CROSS','b2','P2','approved',10001,0,0,0,0,3,30,100,50,100),('RACE','b1','RACE','approved',1000,0,0,0,0,1,30,0,0,100),('UI','b1','UI','approved',10001,0,0,0,0,3,30,100,50,100);"
].join('\n'));
const initial=snapshot();
await payment('EARLY','C1','P1',1,100,409);await payment('ANON','C1','P1',1,100,401,'');
await payment('DENY','C1','P1',1,100,403,reader);await payment('DENY-BETA','CROSS','P2',1,100,403,beta);
assert.equal(snapshot(),initial);
function oracle(priority,history){
 const p=spawnSync('python',['-c','import sys,json;sys.path.insert(0,"experiments/fineract-credit-grand-challenge");from credit_oracle import Terms,Payment,replay,PRIORITIES;t=Terms(10001,3,30,100,50,PRIORITIES[int(sys.argv[1])],100);h=[Payment(x[0],x[1],i+1,x[2]) for i,x in enumerate(json.loads(sys.argv[2]))];r=replay(t,h,200);print(json.dumps({"allocations":r["allocations"],"outstanding":r["outstanding"],"received":r["received"]}))',String(priority),JSON.stringify(history)],{encoding:'utf8'});
 assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
}
for(const [i,id] of ['C1','C2'].entries()){
 const d=await disburse('D'+id,id,'P1');
 assert.equal(d.body.effects.credit.last_day,'100');
 const history=[];
 for(const [j,amount] of [200,3333,1,6717].entries()){
  const key='PAY-'+id+'-'+j,day=[110,130,160,190][j];
  history.push([key,day,amount]);const expected=oracle(i,history);
  const r=await payment(key,id,'P1',amount,day);
  assert.equal(r.body.effects.credit.received,String(expected.received));
  const actual=r.body.collections.payment_allocation.flatMap(row=>['principal','interest','fee'].filter(c=>row[c]!=='0').map(c=>[Number(row.number),c,Number(row[c])]));
  const sorted=x=>x.sort((a,b)=>a[0]-b[0]||a[1].localeCompare(b[1]));
  assert.deepEqual(sorted(actual),sorted(expected.allocations[key]));
  const totals=Object.fromEntries(['principal','interest','fee'].map(c=>[c,actual.filter(x=>x[1]===c).reduce((s,x)=>s+x[2],0)]));
  assert.deepEqual(r.body.collections.payment_posting,[{account_code:'1',signed_amount:String(amount)},...['principal','interest','fee'].map((c,k)=>({account_code:String(k+2),signed_amount:String(-totals[c])}))]);
  assert.deepEqual((await payment(key,id,'P1',amount,day)).body,r.body);
 }
 const before=snapshot();
 await payment('OVER-'+id,id,'P1',1,200,409);await payment('BACK-'+id,id,'P1',1,100,409);
 await payment('FUTURE-'+id,id,'P1',1,201,409);await payment('ZERO-'+id,id,'P1',0,200,400);
 await payment('PAY-'+id+'-0',id,'P1',201,110,409);assert.equal(snapshot(),before);
 assert.equal(sql("SELECT received FROM credit_case WHERE id='"+id+"';"),'10251');
}
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P1';"),'1000500');
await disburse('DR','RACE','RACE');
const raced=await Promise.all([1,2].map(i=>payment('R'+i,'RACE','RACE',600,120,null)));
assert.deepEqual(raced.map(x=>x.status).sort(),[200,409]);
const winner=raced.find(x=>x.status===200).body;
assert.deepEqual((await payment(winner.command,'RACE','RACE',600,120)).body,winner);
assert.equal(sql("SELECT received FROM credit_case WHERE id='RACE';"),'600');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key IN ('R1','R2');"),'1');
assert.equal(sql("SELECT count(*) FROM pia_append_payment_posting WHERE command_key IN ('R1','R2');"),'4');
assert.equal(sql("SELECT count(*) FROM pia_append_payment_allocation WHERE command_key IN ('R1','R2');"),'1');
const raceBefore=snapshot();
const loser=winner.command==='R1'?'R2':'R1';
await payment(loser,'RACE','RACE',600,120,409);
assert.equal(snapshot(),raceBefore);
assert.equal(sql("SELECT available FROM cash_pool WHERE id='RACE';"),'99600');
assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,command_key FROM pia_append_payment_posting GROUP BY scope_key,command_key HAVING sum(signed_amount)<>0)t;"),'0');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='repay_credit';"),'9');
await disburse('DUI','UI','UI');
await disburse('DX','CROSS','P2',200,beta);
const scopedBefore=snapshot();
await payment('CROSS-DENY','CROSS','P2',200,120,404);
assert.equal(snapshot(),scopedBefore);
// Inject a failure at the final append: the cash and loan updates, allocation,
// postings and outcome must all roll back together. No generated runtime change.
sql("CREATE FUNCTION test_reject_payment_posting() RETURNS trigger LANGUAGE plpgsql AS $fault$ BEGIN IF NEW.command_key='INJECT-FAIL' THEN RAISE EXCEPTION 'synthetic append failure'; END IF; RETURN NEW; END; $fault$; CREATE TRIGGER test_reject_payment_posting BEFORE INSERT ON pia_append_payment_posting FOR EACH ROW EXECUTE FUNCTION test_reject_payment_posting();");
const beforeFault=snapshot();
const failure=await payment('INJECT-FAIL','UI','UI',200,120,null);
assert.ok(failure.status>=400&&failure.status<600,'injected append failure accepted');
assert.equal(snapshot(),beforeFault,'partial write after injected failure');
sql("DROP TRIGGER test_reject_payment_posting ON pia_append_payment_posting; DROP FUNCTION test_reject_payment_posting();");
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='INJECT-FAIL';"),'0');
console.log('CREDIT_REPAYMENT_HTTP_PASS: both priority policies, exact differential allocation, successive early payments, payoff amount, rejection, balanced postings, replay, concurrency and scope authority');
