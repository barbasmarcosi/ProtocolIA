// Acceptance shared by both candidates, independent of implementation internals.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH,maker=process.env.COCOME_SCOPED_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&manager&&reader&&maker&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:120000});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
async function request(path,{body,credential=reader,status=200}={}){
 const r=await fetch(base+path,{method:body?'POST':'GET',headers:{connection:'close',...(credential?{authorization:credential}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 const text=await r.text();if(Array.isArray(status))assert.ok(status.includes(r.status),path+' '+r.status);else assert.equal(r.status,status,path+' '+text.slice(0,400));
 return r.ok?JSON.parse(text):null;
}
const schedule='/api/credit-cases/LOAD-0/schedule',journal='/api/cash-pools/LP0/journal',closures='/api/cash-pools/LP0/closures';
const get=(path,limit=50,offset=0,credential=reader)=>request(path+'?limit='+limit+'&offset='+offset,{credential});
const first=await get(schedule),second=await get(schedule,50,50);
assert.equal(first.items.length,50);assert.equal(first.hasMore,true);assert.equal(second.items.length,10);assert.equal(second.hasMore,false);
const rows=[...first.items,...second.items];assert.deepEqual(rows.map(r=>r.number),Array.from({length:60},(_,i)=>String(i+1)));
assert.equal(rows.reduce((n,r)=>n+BigInt(r.principal),0n),100001n);
assert.ok(rows.every(r=>r.actor==='cocome_manager'&&r.command==='L-B-0'));
assert.deepEqual(await get(schedule,50,60),{items:[],hasMore:false});
assert.deepEqual(await get(schedule,50,0,maker),first);
const posting=await get(journal,1);assert.equal(posting.items.length,1);assert.equal(posting.hasMore,true);assert.match(posting.items[0].signed_amount,/^-?[0-9]+$/);
const close=await get(closures);assert.equal(close.items.length,1);assert.equal(close.hasMore,false);assert.equal(close.items[0].closed_through,'100');assert.equal(close.items[0].business_day,'101');
assert.equal((await request('/api/branches/b1')).id,'b1');
await request('/api/branches/b2',{status:404});
await request('/api/credit-cases/ABSENT/schedule?limit=50&offset=0',{status:404});
for(const suffix of ['?limit=51&offset=0','?limit=0&offset=0','?limit=1&offset=-1','?limit=1&offset=0&extra=x','?limit=1&limit=2&offset=0','?limit=1'])await request(schedule+suffix,{status:400});
await request(schedule+'?limit=1&offset=0',{credential:null,status:401});
const snapshot=()=>sql("SELECT encode(sha256(convert_to(jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_journal t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t))::text,'UTF8')),'hex');");
const before=snapshot(),body={command:'MATCHED-FAULT',pool_id:'MATCHED-FAULT',business_day:'100'};
for(const [credential,status] of [[null,401],[reader,403],[maker,403]])await request('/api/create-cash-pool',{body,credential,status});
await request('/api/create-cash-pool',{body:{...body,available:'1'},credential:manager,status:400});
sql("CREATE FUNCTION comparison_commit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.command_key='MATCHED-FAULT' THEN RAISE EXCEPTION 'injected comparison commit fault'; END IF; RETURN NEW; END; $$; CREATE CONSTRAINT TRIGGER comparison_commit_fault AFTER INSERT ON pia_atomic_command_outcome DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION comparison_commit_fault();");
try{await request('/api/create-cash-pool',{body,credential:manager,status:[409,500]});}
finally{sql('DROP TRIGGER comparison_commit_fault ON pia_atomic_command_outcome; DROP FUNCTION comparison_commit_fault();');}
assert.equal(snapshot(),before);
console.log('CREDIT_COMPARISON_SHARED_ACCEPTANCE_PASS historical pages, exact amounts, scope, wire, role and commit rollback');
