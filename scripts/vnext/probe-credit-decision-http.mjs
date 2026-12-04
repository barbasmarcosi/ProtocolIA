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
// Every command below is real HTTP; seed only empty structural pools.
sql("INSERT INTO cash_pool(id,branch,available,business_day,closed_through,arrears,outstanding,delinquent,active_count) VALUES ('CASH-RACE','b1',0,100,-1,0,0,0,0),('CASH-FAULT','b1',0,100,-1,0,0,0,0);");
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
const tables=['cash_pool','credit_case','pia_atomic_command_outcome','pia_append_installment','pia_append_posting','pia_append_payment_posting','pia_append_reversal_posting','pia_append_opening_posting'];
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
console.log('CREDIT_MAKER_CHECKER_GENERATED_HTTP_PASS');
