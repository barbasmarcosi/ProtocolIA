import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,maker=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&manager&&reader&&maker&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
async function req(path,credential=reader,status=200,body){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{connection:'close',...(credential?{authorization:credential}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 const text=await r.text();assert.equal(r.status,status,path+' '+text.slice(0,300));return r.ok?JSON.parse(text):null;
}
const path='/api/credit-cases/LOAD-0/repayment-postings';
const snapshot=()=>sql("SELECT encode(sha256(convert_to(jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_journal t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t))::text,'UTF8')),'hex');");
const before=snapshot();
const expected=JSON.parse(sql("SELECT coalesce(jsonb_agg(jsonb_build_object('command',j.command_key,'actor',j.actor_key,'account_code',j.account_code::text,'signed_amount',j.signed_amount::text) ORDER BY j.command_key,j.ordinal),'[]'::jsonb) FROM pia_journal j JOIN pia_atomic_command_outcome o USING(scope_key,command_key) WHERE j.scope_key='b1' AND j.operation='repay_credit' AND o.payload->>'case_id'='LOAD-0';"));
assert.equal(expected.length,8);assert.deepEqual([...new Set(expected.map(r=>r.command))],['L-E-0-0','L-E-1-0']);assert.equal(expected.filter(r=>r.command==='L-E-0-0').length,4); // reversal in round 2 must not erase original
const page=async(limit,offset,credential=reader)=>req(path+'?limit='+limit+'&offset='+offset,credential);
assert.deepEqual(await page(50,0),{items:expected,hasMore:false});
assert.deepEqual(await page(3,0),{items:expected.slice(0,3),hasMore:true});
assert.deepEqual(await page(3,3),{items:expected.slice(3,6),hasMore:true});
assert.deepEqual(await page(3,6),{items:expected.slice(6),hasMore:false});
assert.deepEqual(await page(50,8),{items:[],hasMore:false});
assert.deepEqual(await page(50,0,manager),await page(50,0,maker));
for(const q of ['limit=0&offset=0','limit=51&offset=0','limit=1&offset=-1','limit=1&offset=1000001','limit=1&limit=2&offset=0','limit=1','limit=1&offset=0&extra=x'])await req(path+'?'+q,reader,400);
await req(path+'?limit=1&offset=0',null,401);
await req('/api/credit-cases/ABSENT/repayment-postings?limit=1&offset=0',reader,404);
await req('/api/credit-cases/X/repayment-postings?limit=1&offset=0',reader,404);
const retry=await req('/api/repay-credit',manager,200,{command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'});
assert.equal(retry.command,'L-E-0-0');assert.deepEqual(await page(50,0),{items:expected,hasMore:false});assert.equal(snapshot(),before);
console.log('CREDIT_PROSPECTIVE_REPAYMENT_EVIDENCE_PASS '+JSON.stringify({rows:expected.length,scope:'same smoke workload, exact original entries and read-only paging'}));
