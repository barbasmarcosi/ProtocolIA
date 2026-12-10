// Conventional control delivery/recovery, external to the application.
// Only the explicit disposable source and a fresh random destination.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,manager=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&manager&&reader&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const scratch=mkdtempSync(join(tmpdir(),'control-restore-')),dest=join(scratch,'app'),destEnv=join(scratch,'env'),destProject='pia_cocome_'+randomBytes(8).toString('hex');
const originalEnv=readFileSync(envFile,'utf8');
const secrets=originalEnv.split('\n').filter(l=>l.includes('PASSWORD=')).map(l=>l.slice(l.indexOf('=')+1)).filter(Boolean);
const redact=s=>secrets.reduce((t,x)=>t.replaceAll(x,'[redacted]'),s);
const hash=b=>createHash('sha256').update(b).digest('hex');
function run(bin,args,opts={}){
 const r=spawnSync(bin,args,{timeout:600000,maxBuffer:128*1024*1024,...opts});
 assert.equal(r.status,0,redact(String(r.stderr??'').slice(-2000)));return r.stdout;
}
const compose=(cwd,p,e,args,opts={})=>run('docker',['compose','--project-name',p,'--env-file',e,...args],{cwd,...opts});
const source=(args,opts)=>compose(root,project,envFile,args,opts);
const target=(args,opts)=>compose(dest,destProject,destEnv,args,opts);
const sql=(fn,s)=>fn(['exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{input:s+'\n',encoding:'utf8'}).trim();
const snapshot=fn=>sql(fn,"SELECT encode(sha256(convert_to(jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM branch t),(SELECT jsonb_agg(t ORDER BY id) FROM customer t),(SELECT jsonb_agg(t ORDER BY id) FROM product_version t),(SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM journal t),(SELECT jsonb_agg(t ORDER BY scope_key,pool_key,account_code) FROM pia_journal_balance t))::text,'UTF8')),'hex');");
const retryBody={command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'};
async function retry(url,credential,status=200){
 const res=await fetch(url+'/api/repay-credit',{method:'POST',headers:{connection:'close',authorization:credential,'content-type':'application/json'},body:JSON.stringify(retryBody),signal:AbortSignal.timeout(20000)});
 const raw=await res.text();assert.equal(res.status,status);return res.ok?JSON.parse(raw):null;
}
async function ready(url){
 for(let i=0;i<120;i++){try{const r=await fetch(url+'/health',{headers:{connection:'close'},signal:AbortSignal.timeout(2000)});await r.text();if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}
 throw Error('restore health timeout');
}
function reconcile(){
 const r=spawnSync(process.execPath,[resolve('scripts/vnext/probe-credit-ledger.mjs'),dest,destProject,destEnv],{env:{...process.env,CREDIT_LOAD:'full',COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:300000});
 assert.equal(r.status,0,'independent restore reconciliation');
}
let started=false;
try{
 const before=snapshot(source),original=await retry(base,manager);
 const files=['Dockerfile','compose.yaml','schema.sql','finance.mjs','service.mjs','server.mjs','package.json','package-lock.json','public/index.html','public/app.js','public/style.css'];
 const hashes=Object.fromEntries(files.map(f=>[f,hash(readFileSync(join(root,f)))]));
 const archive=join(scratch,'app.tar.gz');
 run('tar',['-czf',archive,'-C',root,...files]);const digest=hash(readFileSync(archive));
 mkdirSync(dest);run('tar',['-xzf',archive,'-C',dest]);
 for(const [f,h] of Object.entries(hashes))assert.equal(hash(readFileSync(join(dest,f))),h);
 assert.equal(hash(readFileSync(archive)),digest);
 // Integrity negative control, no claim of signed provenance.
 assert.notEqual(hash(Buffer.concat([readFileSync(archive),Buffer.from('tamper')])),digest);
 const dump=source(['exec','-T','db','pg_dump','-U','protocolia','-d','protocolia','--format=custom','--no-owner','--no-acl']);
 assert.equal(dump.subarray(0,5).toString(),'PGDMP');const dumpHash=hash(dump);
 const dumpPath=join(scratch,'db.dump');writeFileSync(dumpPath,dump,{mode:0o600});
 assert.equal(hash(readFileSync(dumpPath)),dumpHash);
 const socket=createServer();
 const port=await new Promise((ok,fail)=>{socket.once('error',fail);socket.listen(0,'127.0.0.1',()=>{const n=socket.address().port;socket.close(e=>e?fail(e):ok(n));});});
 assert.match(originalEnv,/^PROTOCOLIA_HOST_PORT=\d+$/m);
 writeFileSync(destEnv,originalEnv.replace(/^PROTOCOLIA_HOST_PORT=\d+$/m,'PROTOCOLIA_HOST_PORT='+port),{mode:0o600});
 const url='http://127.0.0.1:'+port;
 started=true;target(['up','--detach','--wait','db']);
 // The fresh container initializes its baseline. Remove only its disposable
 // public schema before the single-transaction restore.
 sql(target,'DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
 target(['exec','-T','db','pg_restore','-U','protocolia','-d','protocolia','--no-owner','--no-acl','--exit-on-error','--single-transaction'],{input:readFileSync(dumpPath)});
 assert.equal(snapshot(target),before);target(['up','--detach','--build','app']);await ready(url);
 assert.deepEqual(await retry(url,manager),original);await retry(url,reader,403);assert.equal(snapshot(target),before);
 reconcile();
 console.log('CONVENTIONAL_CREDIT_PORTABLE_RESTORE_PASS '+JSON.stringify({files:files.length,archiveSha256:digest,dumpSha256:dumpHash,tables:9}));
 // Handwritten V2 migration rehearsed on the restored clone, never source.
 // The release is a fixed allowlisted migration, not a general policy compiler.
 const migration='ALTER TABLE branch ADD COLUMN memo varchar(120);';
 const approve=candidate=>{assert.equal(candidate,migration,'only reviewed metadata migration admitted');return candidate;};
 assert.throws(()=>approve('ALTER TABLE cash_pool ALTER COLUMN available TYPE integer;'));
 const financial=fn=>sql(fn,"SELECT encode(sha256(convert_to(jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM journal t))::text,'UTF8')),'hex');");
 const beforeFinancial=financial(target);
 sql(target,'BEGIN; '+approve(migration)+' COMMIT;');
 const service=join(dest,'service.mjs'),old=readFileSync(service,'utf8'),anchor="'SELECT id,name FROM branch WHERE id=$1'";
 assert.equal(old.split(anchor).length,2);
 writeFileSync(service,old.replace(anchor,"'SELECT id,name,memo FROM branch WHERE id=$1'"));
 assert.equal(hash(readFileSync(join(dest,'schema.sql'))),hashes['schema.sql']);
 target(['up','--detach','--build','--force-recreate','app']);await ready(url);
 const res=await fetch(url+'/api/branches/b1',{headers:{connection:'close',authorization:manager},signal:AbortSignal.timeout(10000)});
 assert.equal(res.status,200);assert.equal((await res.json()).memo,null);
 assert.equal(sql(target,'SELECT count(*) FROM branch WHERE memo IS NOT NULL;'),'0');
 assert.deepEqual(await retry(url,manager),original);assert.equal(financial(target),beforeFinancial);assert.equal(snapshot(source),before);
 reconcile();
 console.log('CONVENTIONAL_CREDIT_METADATA_EVOLUTION_PASS reviewed fixed migration on isolated restored clone, unchanged source and financial rows');
}finally{try{if(started)target(['down','--volumes','--remove-orphans']);}finally{rmSync(scratch,{recursive:true,force:true});}}
