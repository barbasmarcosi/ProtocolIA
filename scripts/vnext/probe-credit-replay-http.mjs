import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2);
const base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,beta=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&reader&&beta&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
async function req(path,body,status=200,credential=auth){
 const r=await fetch(new URL(path,base),{method:'POST',headers:{'content-type':'application/json',...(credential?{authorization:credential}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 const text=await r.text();if(status!==null)assert.equal(r.status,status,path+' '+text.slice(0,500));return {status:r.status,body:r.ok?JSON.parse(text):null};
}
const dis=(command,case_id,pool_id,status=200,c=auth)=>req('/api/disburse-credit',{command,case_id,pool_id},status,c);
const pay=(command,case_id,pool_id,amount,day,status=200,c=auth)=>req('/api/repay-credit',{command,case_id,pool_id,payment:String(amount),effective_day:String(day)},status,c);
const rev=(command,case_id,pool_id,target,day,status=200,c=auth)=>req('/api/reverse-credit',{command,case_id,pool_id,target,effective_day:String(day)},status,c);
const close=(command,pool_id,day,status=200,c=auth)=>req('/api/close-period',{command,pool_id,through_day:String(day)},status,c);
const open=(command,pool_id,amount,day,status=200,c=auth)=>req('/api/open-cash',{command,pool_id,amount:String(amount),effective_day:String(day)},status,c);
const snapshot=()=>sql("SELECT jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_payment_posting t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_reversal_posting t))::text;");
// Branch roots come from the explicit installation profile. Pools, customers
// and versions use generated commands. Only historical approved loan fixtures
// are seeded to preserve the frozen replay vectors; full origination is tested
// separately with two actors and no direct loan INSERT.
for(const [pool,credential] of [['P',auth],['UI',auth],['X',beta]])
 await req('/api/create-cash-pool',{command:'BOOT-POOL-'+pool,pool_id:pool,business_day:'100'},200,credential);
for(const [id,credential] of [['LEGACY1',auth],['LEGACY2',beta]])
 await req('/api/create-customer',{command:'BOOT-CUSTOMER-'+id,customer_id:id,label:id},200,credential);
for(const [id,version,priority,credential] of [['LEGACY1','1','0',auth],['LEGACY1B','2','1',auth],['LEGACY2','1','0',beta]])
 await req('/api/create-product-version',{command:'BOOT-PRODUCT-'+id,product_id:id,family:'Legacy',version,count:'3',period:'30',rate:'100',fee:'50',priority},200,credential);
sql("INSERT INTO credit_case(id,branch,pool,customer,product,state,amount,allocated,received,priority,event_seq,last_day,count,period,rate,fee,day) VALUES ('C0','b1','P','LEGACY1','LEGACY1','approved',10001,0,0,0,0,0,3,30,100,50,100),('C1','b1','P','LEGACY1','LEGACY1B','approved',10001,0,0,1,0,0,3,30,100,50,100),('UI','b1','UI','LEGACY1','LEGACY1','approved',10001,0,0,0,0,0,3,30,100,50,100),('X','b2','X','LEGACY2','LEGACY2','approved',10001,0,0,0,0,0,3,30,100,50,100);");
const py=spawnSync('python',['-c',[
'import json,sys',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,Payment,Reversal,replay,journal_delta,PRIORITIES',
'out=[]',
'for i in range(2):',
' t=Terms(10001,3,30,100,50,PRIORITIES[i],100);h=[];before=replay(t,h,1000);cases=[]',
' for e in [Payment("A",140,1,200),Payment("B",110,2,100),Reversal("R",150,3,"A"),Payment("F",160,4,10151),Reversal("RF",180,5,"F"),Payment("T",110,6,200)]:',
'  h.append(e);after=replay(t,h,1000);d=journal_delta(before,after)',
'  cases.append({"id":e.id,"day":e.day,"amount":e.amount if isinstance(e,Payment) else None,"target":e.target if isinstance(e,Reversal) else None,"received":str(after["received"]),"status":after["status"],"postings":[{"account_code":str(j+1),"signed_amount":str(d[k])} for j,k in enumerate(["CASH","RECEIVABLE","INTEREST","FEES"])]});before=after',
' out.append(cases)',
'print(json.dumps(out))'].join('\n')],{encoding:'utf8'});assert.equal(py.status,0,py.stderr);
const initial=snapshot();await open('OPEN-DENY','P',1,100,403,reader);await open('OPEN-X','X',1,100,404);await open('OPEN-FUT','P',1,101,409);assert.equal(snapshot(),initial);
const opened=(await open('OPEN-P','P',1000000,100)).body;
assert.deepEqual(opened.collections.opening_posting,[{account_code:'1',signed_amount:'1000000'},{account_code:'2',signed_amount:'-1000000'}]);
assert.deepEqual((await open('OPEN-P','P',1000000,100)).body,opened);
const openedState=snapshot();await open('OPEN-P2','P',1,100,409);await open('OPEN-P','P',1000001,100,409);assert.equal(snapshot(),openedState);
await open('OPEN-UI','UI',100000,100);await open('OPEN-BETA','X',1000000,100,200,beta);
await dis('D0','C0','P');await dis('D1','C1','P');await dis('DX','X','X',200,beta);await dis('DUI','UI','UI');
// The old differential vectors start on day 100 and use a future business date.
sql("UPDATE cash_pool SET business_day=1000;");
let available=979998n;
for(const [i,cases] of JSON.parse(py.stdout).entries()){
 const id='C'+i;
 for(const [j,e] of cases.entries()){
  const key=id+'-'+e.id;
  const call=()=>e.target?rev(key,id,'P',id+'-'+e.target,e.day):pay(key,id,'P',e.amount,e.day);
  const actual=(await call()).body;available+=BigInt(e.postings[0].signed_amount);
  assert.deepEqual(actual.effects.credit,{received:e.received,event_seq:String(j+1),state:e.status});
  assert.equal(actual.effects.pool.available,String(available));
  assert.deepEqual(actual.collections[e.target?'reversal_posting':'payment_posting'],e.postings);
  const before=snapshot();assert.deepEqual((await call()).body,actual);assert.equal(snapshot(),before);
 }
}
const before=snapshot();await rev('BAD','C0','P','C0-A',200,409);await rev('WRONG','C0','P','C1-B',200,409);await pay('C0-A','C0','P',201,140,409);
await pay('FUT','C0','P',1,1001,409);await pay('DENY','C0','P',1,200,403,reader);await rev('DENY2','C0','P','C0-B',200,403,beta);assert.equal(snapshot(),before);
await pay('CROSS','X','X',1,200,404);
const denied=snapshot();await close('DENY-CLOSE','P',1000,403,reader);await close('DENY-CLOSE2','X',1000,403,beta);await close('FUT-CLOSE','P',1001,409);assert.equal(snapshot(),denied);
const closeResult=(await close('CLOSE','P',1000)).body;assert.deepEqual(closeResult.effects.pool,{closed_through:'1000',business_day:'1001',arrears:'19902',outstanding:'19902',delinquent:'2',active_count:'2'});
const sealed=snapshot();assert.deepEqual((await close('CLOSE','P',1000)).body,closeResult);await close('STALE','P',1000,409);await rev('SEALED','C0','P','C0-B',1001,409);await pay('SEALED2','C0','P',1,1000,409);assert.equal(snapshot(),sealed);
await pay('OPEN','C0','P',1,1001);
sql("CREATE FUNCTION test_reverse_fail() RETURNS trigger LANGUAGE plpgsql AS $fault$ BEGIN IF NEW.command_key='FAULT' THEN RAISE EXCEPTION 'injected posting failure'; END IF; RETURN NEW; END; $fault$; CREATE TRIGGER test_reverse_fail BEFORE INSERT ON pia_append_reversal_posting FOR EACH ROW EXECUTE FUNCTION test_reverse_fail();");
const fault=snapshot();const rejected=await rev('FAULT','C0','P','OPEN',1001,null);assert.ok(rejected.status>=400&&rejected.status<600);assert.equal(snapshot(),fault);
sql("DROP TRIGGER test_reverse_fail ON pia_append_reversal_posting; DROP FUNCTION test_reverse_fail();");
assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,command_key FROM (SELECT scope_key,command_key,signed_amount FROM pia_append_payment_posting UNION ALL SELECT scope_key,command_key,signed_amount FROM pia_append_reversal_posting)t GROUP BY scope_key,command_key HAVING sum(signed_amount)<>0)x;"),'0');
// Race a close and a payment for the current business day. Either ordering
// is legal, but no payment may commit after its effective date is sealed.
const racing=await Promise.all([close('CLOSE2','P',1001,null),pay('RACE-CLOSE','C0','P',1,1001,null)]);
assert.equal(racing[0].status,200);assert.ok([200,409].includes(racing[1].status));
assert.equal(sql("SELECT closed_through||':'||business_day FROM cash_pool WHERE id='P';"),'1001:1002');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='RACE-CLOSE';"),racing[1].status===200?'1':'0');
const afterClose=snapshot();await pay('LATE-RACE','C0','P',1,1001,409);assert.equal(snapshot(),afterClose);
console.log('CREDIT_REPLAY_GENERATED_HTTP_PASS both priorities, backdating, reversal, close/reopen, scoped denial, exact journals, idempotency and rollback');
