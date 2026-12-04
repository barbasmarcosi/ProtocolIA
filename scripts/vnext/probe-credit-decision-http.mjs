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
sql("INSERT INTO credit_case(id,branch,pool,state,amount,allocated,received,priority,event_seq,last_day,count,period,rate,fee,day) VALUES ('ORIG','b1','UI','draft',10001,0,0,0,0,0,3,30,100,50,1001),('REJECT','b1','UI','draft',10001,0,0,0,0,0,3,30,100,50,1001),('SELF','b1','UI','draft',10001,0,0,0,0,0,3,30,100,50,1001);");
const before=sql("SELECT available FROM cash_pool WHERE id='UI';");
await dis('PRE','ORIG',409);await decision('approve','NO-SUB','ORIG',auth,409);await decision('submit','NO-AUTH','ORIG',reader,403);
const submit=(await decision('submit','SUB','ORIG',beta)).body;assert.equal(submit.actor,'atomic_scoped');assert.equal(submit.effects.credit.state,'submitted');
assert.deepEqual((await decision('submit','SUB','ORIG',beta)).body,submit);
await decision('approve','NO-ROLE','ORIG',beta,403);await decision('submit','DUP','ORIG',beta,409);
const approved=(await decision('approve','APP','ORIG')).body;assert.equal(approved.actor,'cocome_manager');assert.equal(approved.effects.credit.state,'approved');
assert.deepEqual((await decision('approve','APP','ORIG')).body,approved);
await decision('reject','LATE-REJECT','ORIG',auth,409);
await dis('ORIG-DIS','ORIG');assert.equal(sql("SELECT available FROM cash_pool WHERE id='UI';"),String(BigInt(before)-10001n));
await decision('submit','SUB2','REJECT',beta);await decision('reject','REJ','REJECT');await dis('REJECT-DIS','REJECT',409);
await decision('submit','SELF-SUB','SELF');await decision('approve','SELF-APP','SELF',auth,409);await decision('reject','SELF-REJ','SELF',auth,409);
assert.equal(sql("SELECT state FROM credit_case WHERE id='SELF';"),'submitted');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key IN ('SUB','APP','SUB2','REJ','SELF-SUB');"),'5');
console.log('CREDIT_MAKER_CHECKER_GENERATED_HTTP_PASS');
