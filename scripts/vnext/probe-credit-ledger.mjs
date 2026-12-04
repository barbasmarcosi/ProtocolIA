import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const [root,project,envFile]=process.argv.slice(2);
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&process.env.COCOME_DISPOSABLE==='yes');
function sql(statement){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:120000,maxBuffer:128*1024*1024});assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
function verify(expectFailure=false){
 const snapshot=sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM cash_pool t),'loans',(SELECT jsonb_agg(t) FROM credit_case t),'outcomes',(SELECT jsonb_agg(t) FROM pia_atomic_command_outcome t),'schedule',(SELECT jsonb_agg(t) FROM pia_append_installment t),'journal',(SELECT jsonb_agg(t) FROM pia_journal t),'balances',(SELECT jsonb_agg(t) FROM pia_journal_balance t))::text;");
 const p=spawnSync('python',['experiments/fineract-credit-grand-challenge/reconcile_generated.py'],{input:snapshot,encoding:'utf8',timeout:180000,maxBuffer:32*1024*1024});
 if(expectFailure){assert.notEqual(p.status,0);assert.match(p.stderr,/cash drift/);return;}
 assert.equal(p.status,0,p.stderr);process.stdout.write(p.stdout);
}
verify();
if(process.env.CREDIT_LOAD==='full')process.exit(0);
// Deliberately tamper in this disposable database to prove the witness detects
// drift, then restore it. This is not an application mutation or production path.
sql("UPDATE cash_pool SET available=available+1 WHERE id='UI';");
try{verify(true);}finally{sql("UPDATE cash_pool SET available=available-1 WHERE id='UI';");}
verify();
