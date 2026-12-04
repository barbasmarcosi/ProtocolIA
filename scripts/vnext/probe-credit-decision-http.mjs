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
const decision=(kind,command,case_id,c=auth,status=200)=>req('/api/'+kind+'-credit',{command,case_id,pool_id:'UI'},status,c);
const dis=(command,case_id,status=200,c=auth)=>req('/api/disburse-credit',{command,case_id,pool_id:'UI'},status,c);
const customer=(command,customer_id,label,c=auth,status=200)=>req('/api/create-customer',{command,customer_id,label},status,c);
const version=(command,product_id,version,rate,status=200)=>req('/api/create-product-version',{command,product_id,family:'Standard',version:String(version),count:'3',period:'30',rate:String(rate),fee:'50',priority:'0'},status);
const application=(command,case_id,product_id,c=beta,status=200,customer_id='NEW-CUSTOMER')=>req('/api/create-application',{command,case_id,pool_id:'UI',customer_id,product_id,amount:'10001'},status,c);
await customer('CUST','NEW-CUSTOMER','Synthetic');
await customer('CUST-DUP','NEW-CUSTOMER','Different',auth,409);
await customer('CUST-DENY','NO','No',reader,403);
await version('V1','STANDARD-1',1,100);
await version('V1-DUP','STANDARD-X',1,200,409);
const draft=(await application('CREATE','ORIG','STANDARD-1')).body;
assert.equal(draft.effects.credit.state,'draft');assert.equal(draft.effects.credit.rate,'100');
assert.deepEqual((await application('CREATE','ORIG','STANDARD-1')).body,draft);
await version('V2','STANDARD-2',2,200);
await application('CREATE2','REJECT','STANDARD-2');await application('CREATE3','SELF','STANDARD-2',auth);
await application('BAD-CUST','BAD','STANDARD-2',beta,404,'LEGACY2');
await application('BAD-PROD','BAD2','LEGACY2',beta,404);
assert.equal(sql("SELECT rate FROM credit_case WHERE id='ORIG';"),'100');
assert.equal(sql("SELECT rate FROM credit_case WHERE id='REJECT';"),'200');
const before=sql("SELECT available FROM cash_pool WHERE id='UI';");
await dis('PRE','ORIG',409);await decision('approve','NO-SUB','ORIG',auth,409);await decision('submit','NO-AUTH','ORIG',reader,403);
const submit=(await decision('submit','SUB','ORIG',beta)).body;assert.equal(submit.actor,'atomic_scoped');assert.equal(submit.effects.credit.state,'submitted');
assert.deepEqual((await decision('submit','SUB','ORIG',beta)).body,submit);
await decision('approve','NO-ROLE','ORIG',beta,403);await decision('submit','DUP','ORIG',beta,409);
const approved=(await decision('approve','APP','ORIG')).body;assert.equal(approved.actor,'cocome_manager');assert.equal(approved.effects.credit.state,'approved');
assert.deepEqual((await decision('approve','APP','ORIG')).body,approved);
await decision('reject','LATE-REJECT','ORIG',auth,409);
await req('/api/close-period',{command:'NEXT-DAY',pool_id:'UI',through_day:'1001'});
const disbursed=(await dis('ORIG-DIS','ORIG')).body;assert.equal(disbursed.effects.credit.day,'1002');assert.equal(disbursed.collections.installment[0].day,'1032');assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI';"),String(BigInt(before)-10001n));
await decision('submit','SUB2','REJECT',beta);await decision('reject','REJ','REJECT');await dis('REJECT-DIS','REJECT',409);
await decision('submit','SELF-SUB','SELF');await decision('approve','SELF-APP','SELF',auth,409);await decision('reject','SELF-REJ','SELF',auth,409);
assert.equal(sql("SELECT state FROM credit_case WHERE id='SELF';"),'submitted');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key IN ('SUB','APP','SUB2','REJ','SELF-SUB');"),'5');
// Pool provisioning has independent authority; no injected cash or summaries.
const provision={command:'POOL-RACE',pool_id:'CASH-RACE',business_day:'100'};
const beforePool=sql("SELECT count(*) FROM cash_pool;");
await req('/api/create-cash-pool',provision,403,reader);
await req('/api/create-cash-pool',provision,403,beta);
await req('/api/create-cash-pool',{...provision,available:'10001'},400);
await req('/api/create-cash-pool',{...provision,business_day:'100001'},400);
assert.equal(sql("SELECT count(*) FROM cash_pool;"),beforePool);
const created=(await req('/api/create-cash-pool',provision)).body;
assert.deepEqual(created.effects.pool,{available:'0',business_day:'100',closed_through:'-1',arrears:'0',outstanding:'0',delinquent:'0',active_count:'0'});
assert.deepEqual((await req('/api/create-cash-pool',provision)).body,created);
await req('/api/create-cash-pool',{...provision,business_day:'101'},409);
await req('/api/create-cash-pool',{...provision,command:'POOL-DUP'},409);
await req('/api/create-cash-pool',{command:'POOL-FAULT',pool_id:'CASH-FAULT',business_day:'100'});
assert.equal(sql("SELECT count(*) FROM pia_journal WHERE pool_key IN ('CASH-RACE','CASH-FAULT');"),'0');
console.log('CREDIT_SCOPED_POOL_PROVISIONING_PASS');
for(const [pool,amount] of [['CASH-RACE','10001'],['CASH-FAULT','100000']])await req('/api/open-cash',{command:'OPEN-'+pool,pool_id:pool,amount,effective_day:'100'});
async function approveDraft(id,pool){
 const link={case_id:id,pool_id:pool};
 await req('/api/create-application',{command:'CREATE-'+id,...link,customer_id:'NEW-CUSTOMER',product_id:'STANDARD-1',amount:'10001'},200,beta);
 await req('/api/submit-credit',{command:'SUB-'+id,...link},200,beta);
 await req('/api/approve-credit',{command:'APP-'+id,...link});
 return link;
}
const links=await Promise.all([approveDraft('RACE-A','CASH-RACE'),approveDraft('RACE-B','CASH-RACE')]);
const draw=(command,link,status=200)=>req('/api/disburse-credit',{command,...link},status);
const race=await Promise.all(links.map((link,i)=>draw('DRAW-RACE-'+i,link,null)));
assert.deepEqual(race.map(r=>r.status).sort((a,b)=>a-b),[200,409]);
const winning=race.findIndex(r=>r.status===200),losing=1-winning;
assert.equal(sql("SELECT available FROM cash_pool WHERE id='CASH-RACE';"),'0');
assert.equal(sql("SELECT count(*) FROM credit_case WHERE pool='CASH-RACE' AND state='active';"),'1');
assert.equal(sql("SELECT count(*) FROM pia_append_installment WHERE scope_key='b1' AND command_key LIKE 'DRAW-RACE-%';"),'3');
assert.equal(sql("SELECT count(*) FROM pia_append_posting WHERE scope_key='b1' AND command_key LIKE 'DRAW-RACE-%';"),'2');
assert.deepEqual((await draw('DRAW-RACE-'+winning,links[winning])).body,race[winning].body);
await draw('DRAW-SECOND',links[winning],409);await draw('DRAW-NOCASH',links[losing],409);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key LIKE 'DRAW-%';"),'1');
console.log('CREDIT_DISBURSEMENT_CASH_CONTENTION_PASS');
const faultLink=await approveDraft('FAULT-LOAN','CASH-FAULT');
const tables=['branch','customer','product_version','cash_pool','credit_case','pia_atomic_command_outcome','pia_append_installment','pia_append_posting','pia_append_payment_posting','pia_append_reversal_posting','pia_append_opening_posting'];
const snap=()=>sql('SELECT jsonb_build_array('+tables.map(t=>"(SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM "+t+" x)").join(',')+')::text;');
async function inject(table,key,kind,call){
 assert.ok(['pia_append_installment','pia_atomic_command_outcome'].includes(table)&&/^FAULT-[A-Z]+$/.test(key));
 const trigger=kind==='deferred'?'CREATE CONSTRAINT TRIGGER test_commit_failure AFTER INSERT ON '+table+' DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION test_credit_boundary_failure();':'CREATE TRIGGER test_commit_failure BEFORE INSERT ON '+table+' FOR EACH ROW EXECUTE FUNCTION test_credit_boundary_failure();';
 sql("CREATE FUNCTION test_credit_boundary_failure() RETURNS trigger LANGUAGE plpgsql AS $fault$ BEGIN IF NEW.command_key='"+key+"' THEN RAISE EXCEPTION 'injected boundary failure'; END IF; RETURN NEW; END; $fault$; "+trigger);
 const before=snap();
 try{const result=await call();assert.ok(result.status>=400&&result.status<600,JSON.stringify(result));assert.equal(snap(),before,'No partial persistent effects at '+kind);}
 finally{sql('DROP TRIGGER test_commit_failure ON '+table+'; DROP FUNCTION test_credit_boundary_failure();');}
}
await inject('pia_append_installment','FAULT-ALLOC','append',()=>draw('FAULT-ALLOC',faultLink,null));
const drawn=(await draw('FAULT-ALLOC',faultLink)).body;assert.equal(drawn.effects.credit.state,'active');
const payment={command:'FAULT-COMMIT',...faultLink,payment:'200',effective_day:'100'};
await inject('pia_atomic_command_outcome','FAULT-COMMIT','deferred',()=>req('/api/repay-credit',payment,null));
const recovered=(await req('/api/repay-credit',payment)).body;
assert.equal(recovered.effects.credit.received,'200');assert.deepEqual((await req('/api/repay-credit',payment)).body,recovered);
assert.equal(sql("SELECT available FROM cash_pool WHERE id='CASH-FAULT';"),'90199');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE scope_key='b1' AND command_key='FAULT-COMMIT';"),'1');
console.log('CREDIT_ALLOCATION_AND_DEFERRED_COMMIT_ROLLBACK_PASS');

 // Boundary witnesses through real generated HTTP, not a copied schedule algorithm.
 // Only structural pools are seeded. All cash, registry and credit writes are commands.
 const vectors=[
  {id:'MIN',amount:1,count:1,period:1,rate:0,fee:0,day:0,priority:0},
  {id:'BELOW',amount:4,count:1,period:1,rate:1000,fee:0,day:100,priority:0},
  {id:'TIE',amount:5,count:1,period:1,rate:1000,fee:0,day:100,priority:1},
  {id:'ABOVE',amount:6,count:1,period:1,rate:1000,fee:0,day:100,priority:0},
  {id:'SMALL',amount:1,count:60,period:1,rate:0,fee:0,day:100,priority:1},
  {id:'MAX',amount:1000000000000,count:60,period:90,rate:1000,fee:100000000,day:94600,priority:1},
  {id:'OVER-DATE',amount:1000000000000,count:60,period:90,rate:1000,fee:100000000,day:94601,priority:0}
 ];
 const oracle=spawnSync('python',['-c',[
  'import json,sys',
  'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
  'from credit_oracle import Terms,PRIORITIES,schedule',
  'out={}',
  'for v in json.load(sys.stdin):',
  ' try: out[v["id"]]=[{k:str(n) for k,n in row.items()} for row in schedule(Terms(v["amount"],v["count"],v["period"],v["rate"],v["fee"],PRIORITIES[v["priority"]],v["day"]))]',
  ' except ValueError: out[v["id"]]=None',
  'print(json.dumps(out))'
 ].join('\n')],{input:JSON.stringify(vectors),encoding:'utf8',timeout:30000});
 assert.equal(oracle.status,0,oracle.stderr);const expectedSchedules=JSON.parse(oracle.stdout);
 assert.deepEqual(Object.entries(expectedSchedules).filter(([,v])=>v===null).map(([k])=>k),['OVER-DATE']);
 assert.deepEqual(['BELOW','TIE','ABOVE'].map(k=>expectedSchedules[k][0].interest),['0','1','1']);
 const stringFields=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,String(v)]));
 for(const v of vectors){
  const id='EDGE-'+v.id,pool='POOL-'+id,product='PROD-'+id,link={case_id:id,pool_id:pool};
  await req('/api/create-cash-pool',stringFields({command:'CREATE-POOL-'+id,pool_id:pool,business_day:v.day}));
  await req('/api/open-cash',stringFields({command:'OPEN-'+id,pool_id:pool,amount:v.amount,effective_day:v.day}));
  await req('/api/create-product-version',stringFields({command:'VERSION-'+id,product_id:product,family:product,version:1,count:v.count,period:v.period,rate:v.rate,fee:v.fee,priority:v.priority}));
  await req('/api/create-application',stringFields({command:'CREATE-'+id,...link,customer_id:'NEW-CUSTOMER',product_id:product,amount:v.amount}),200,beta);
  await req('/api/submit-credit',{command:'SUB-'+id,...link},200,beta);
  await req('/api/approve-credit',{command:'APP-'+id,...link});
  const key='DIS-'+id,before=snap(),want=expectedSchedules[v.id];
  if(want===null){
   await draw(key,link,409);assert.equal(snap(),before,'Invalid dependent date must roll back every effect');
   continue;
  }
  const result=(await draw(key,link)).body;
  assert.deepEqual(result.collections.installment,want,id);
  assert.equal(result.effects.credit.day,String(v.day));
  assert.equal(result.effects.pool.available,'0');
  // Read all persisted rows through the generated protected endpoint, even
  // when the 60-row schedule crosses the maximum page size.
  const actual=[];
  for(let offset=0;;offset+=50){
   const response=await fetch(base+'/api/credit-cases/'+id+'/schedule?limit=50&offset='+offset,{headers:{authorization:reader},signal:AbortSignal.timeout(20000)});
   assert.equal(response.status,200,id);const page=await response.json();
   assert.equal(page.hasMore,offset+50<want.length);
   assert.equal(page.items.length,Math.min(50,want.length-offset));
   for(const {command,actor,...row} of page.items){assert.equal(command,key);assert.equal(actor,'cocome_manager');actual.push(row);}
   if(!page.hasMore)break;
  }
  assert.deepEqual(actual,want,id);
  assert.deepEqual((await draw(key,link)).body,result);
 }
 console.log('CREDIT_HTTP_SCHEDULE_BOUNDARY_PASS vectors='+vectors.length);
 // A wire/admission failure must not alter any registry or financial table.
 const guarded=snap(),validPayment={command:'EDGE-DENIED',...faultLink,payment:'1',effective_day:'100'};
 await req('/api/repay-credit',validPayment,401,null);
 await req('/api/repay-credit',validPayment,403,reader);
 for(const patch of [{payment:1},{payment:'01'},{payment:'1.0'},{payment:'1e0'},{payment:'0'},{payment:'-1'},{payment:'1000000000000001'},{actor:'forged'},{scope:'b2'},{received:'0'},{event_seq:'1'},{available:'0'}]){
  await req('/api/repay-credit',{...validPayment,...patch},400);
  assert.equal(snap(),guarded,JSON.stringify(patch));
 }
 await req('/api/repay-credit',{...payment,payment:'201'},409);
 assert.equal(snap(),guarded);
 console.log('CREDIT_HTTP_WIRE_AUTHORITY_BOUNDARY_PASS');

console.log('CREDIT_MAKER_CHECKER_GENERATED_HTTP_PASS');
