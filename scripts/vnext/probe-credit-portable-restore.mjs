// Disposable acceptance witness for a relocatable generated delivery.
// Uses only synthetic credit fixtures; never attaches to an operator database.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync,openSync,closeSync,existsSync,cpSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
import {verifyApp} from '../../packages/cli/ownership.mjs';
import {createCheckpoint,verifyCheckpoint} from '../../packages/cli/database-checkpoint.mjs';
const [rootArg,sourceProject,envArg]=process.argv.slice(2);
const auth=process.env.COCOME_AUTH,reader=process.env.COCOME_READER_AUTH;
assert.ok(rootArg&&envArg&&/^pia_cocome_[a-f0-9]{16}$/.test(sourceProject)&&process.env.COCOME_DISPOSABLE==='yes'&&auth&&reader);
const root=resolve(rootArg),sourceEnv=resolve(envArg);
const scratch=mkdtempSync(join(tmpdir(),'pia-credit-handoff-')),delivery=join(scratch,'delivery'),archive=join(scratch,'app.tar.gz'),dump=join(scratch,'credit.dump'),destEnv=join(scratch,'env');
const destProject='pia_cocome_'+randomBytes(8).toString('hex');
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.ok(['nestjs','modular-spring'].includes(metadata.target));
// Keep bounded diagnostics but redact all locally generated credentials.
const secrets=readFileSync(sourceEnv,'utf8').split('\n').filter(l=>/PASSWORD|SECRET|TOKEN|KEY/.test(l.split('=')[0])).map(l=>l.slice(l.indexOf('=')+1)).filter(Boolean);
secrets.push(auth,reader);
function diagnostic(value){let out=String(value??'');for(const s of secrets)out=out.replaceAll(s,'[redacted]');return out.slice(-3000);}
const run=(bin,args,opts={})=>{
 const p=spawnSync(bin,args,{encoding:'utf8',timeout:600000,maxBuffer:32*1024*1024,...opts});
 if(p.error)throw p.error;
 assert.equal(p.status,0,bin+' '+args[0]+' failed: '+diagnostic(p.stderr)+' '+diagnostic(p.stdout));return (p.stdout??'').trim();
};
const compose=(folder,project,env,...args)=>run('docker',['compose','--project-name',project,'--env-file',env,...args],{cwd:folder});
const query=(folder,project,env,statement)=>run('docker',['compose','--project-name',project,'--env-file',env,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:folder,input:statement+'\n'});
const tables=['branch','customer','product_version','cash_pool','credit_case','pia_atomic_command_outcome','pia_append_installment','pia_append_posting','pia_append_payment_posting','pia_append_reversal_posting','pia_append_opening_posting','pia_journal','pia_journal_balance'];
const statement="SELECT jsonb_build_array("+tables.map(t=>"(SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY to_jsonb(x)::text),'[]'::jsonb) FROM public."+t+" x)").join(',')+")::text;";
const snapshot=(folder,project,env)=>query(folder,project,env,statement);
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const freePort=()=>new Promise((ok,fail)=>{const s=createServer();s.once('error',fail);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(e=>e?fail(e):ok(port));});});
const retryBody={command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'};
async function retry(url,credential=auth){
 const r=await fetch(url+'/api/repay-credit',{method:'POST',headers:{authorization:credential,'content-type':'application/json'},body:JSON.stringify(retryBody),signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,200);return r.json();
}
let started=false;
try{
 const sealed=verifyApp(root),paths=[...Object.keys(sealed.files),'protocolia-ownership.json'];
 const binary=metadata.target==='nestjs'?'dist':'target/modular-generated-0.0.1.jar';
 // Include the runnable build, but never .env, dependency caches or git history.
 assert.ok(existsSync(join(root,binary)));
 // The Nest Dockerfile copies src/migrations even on a fresh baseline.
 // File-only seals intentionally omit empty directories, so preserve this
 // required empty build directory explicitly in the delivery archive.
 if(metadata.target==='nestjs'&&!paths.some(p=>p.startsWith('src/migrations/'))){
  assert.deepEqual(readdirSync(join(root,'src/migrations')),[]);
  paths.push('src/migrations');
 }
 run('tar',['-czf',archive,'-C',root,'--',...paths,binary]);
 const archiveDigest=hash(archive);
 assert.match(archiveDigest,/^[a-f0-9]{64}$/);
 mkdirSync(delivery);
 run('tar',['-xzf',archive,'-C',delivery]);
 assert.equal(hash(archive),archiveDigest);
 assert.deepEqual(verifyApp(delivery),sealed);
 if(metadata.target==='nestjs')assert.ok(existsSync(join(delivery,'src/migrations')),'Required Docker COPY source absent');
 assert.ok(!existsSync(join(delivery,'.env'))&&!existsSync(join(delivery,'node_modules')));
 assert.equal(JSON.parse(run(process.execPath,['protocolia-contract-source-verify.mjs','verify','protocolia-contract-source','protocolia-contract-source.lock.json'],{cwd:delivery})).status,'SOURCE_BYTES_REHYDRATABLE_NOT_ATTESTED');
 assert.match(run(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:delivery}),/PASS_PORTABLE_INTEGRITY_ONLY/);
 // Recompile the packaged TypeSpec in a fresh workspace using the same
 // pinned compiler/toolchain; compare the two canonical contract surfaces.
 const rehydrated=mkdtempSync(resolve('examples/vnext/.credit-portable-'));
 try{
  cpSync(join(delivery,'protocolia-contract-source','contracts'),join(rehydrated,'contracts'),{recursive:true});
  cpSync(join(delivery,'protocolia-contract-source','tspconfig.yaml'),join(rehydrated,'tspconfig.yaml'));
  run(resolve('node_modules/.bin/tsp'),['compile',rehydrated]);
  for(const [emitted,packaged] of [['@protocolia/compiler/ir.json','protocolia-contract-ir.json'],['@typespec/openapi3/openapi.json','protocolia-contract-openapi.json']]){
   assert.deepEqual(JSON.parse(readFileSync(join(rehydrated,'tsp-output',emitted),'utf8')),JSON.parse(readFileSync(join(delivery,packaged),'utf8')),packaged);
  }
 }finally{rmSync(rehydrated,{recursive:true,force:true});}
 console.log('CREDIT_PORTABLE_CONTRACT_RECOMPILE_PASS');
 // Seal must reject changes to the extracted application. Restore exact bytes
 // after the negative control so the runtime uses the original delivery.
 const managed=join(delivery,'protocolia-contract-ir.json'),original=readFileSync(managed);
 writeFileSync(managed,Buffer.concat([original,Buffer.from('\n')]));
 assert.throws(()=>verifyApp(delivery),/Managed files modified/);
 writeFileSync(managed,original);verifyApp(delivery);
 const before=snapshot(root,sourceProject,sourceEnv);
 const src=process.env.COCOME_URL;
 assert.equal(new URL(src).hostname,'127.0.0.1');
 const replay=await retry(src);
 assert.equal(snapshot(root,sourceProject,sourceEnv),before);
 createCheckpoint([root,'--project',sourceProject,'--env-file',sourceEnv,'--out',dump]);
 const backup=verifyCheckpoint(dump);
 assert.equal(backup.target,metadata.target);assert.equal(backup.contractSha256,metadata.contractSha256);
 const port=await freePort(),env=readFileSync(sourceEnv,'utf8');
 assert.equal(env.split(/^PROTOCOLIA_HOST_PORT=.*$/m).length,2);
 writeFileSync(destEnv,env.replace(/^PROTOCOLIA_HOST_PORT=.*$/m,'PROTOCOLIA_HOST_PORT='+port),{mode:0o600});
 started=true;
 compose(delivery,destProject,destEnv,'up','--detach','--wait','db');
 const sourceDb=compose(root,sourceProject,sourceEnv,'ps','-q','db'),destDb=compose(delivery,destProject,destEnv,'ps','-q','db');
 assert.match(sourceDb,/^[a-f0-9]{12,64}$/);assert.match(destDb,/^[a-f0-9]{12,64}$/);assert.notEqual(sourceDb,destDb);
 assert.equal(query(delivery,destProject,destEnv,"SELECT count(*) FROM pg_tables WHERE schemaname='public';"),'0');
 const fd=openSync(dump,'r');
 try{run('docker',['compose','--project-name',destProject,'--env-file',destEnv,'exec','-T','db','pg_restore','--exit-on-error','--single-transaction','--no-owner','--no-acl','-U','protocolia','-d','protocolia'],{cwd:delivery,stdio:[fd,'pipe','pipe']});}
 finally{closeSync(fd);}
 assert.equal(snapshot(delivery,destProject,destEnv),before,'Restored financial rows differ before app startup');
 compose(delivery,destProject,destEnv,'up','--detach','--build','app');
 const url='http://127.0.0.1:'+port;
 let healthy=false;
 for(let i=0;i<120;i++){
  try{healthy=(await fetch(url+'/health',{signal:AbortSignal.timeout(2000)})).status===200;if(healthy)break;}catch{}
  await new Promise(r=>setTimeout(r,1000));
 }
 assert.ok(healthy,'Relocated application did not start');
 assert.deepEqual(await retry(url),replay);
 const denied=await fetch(url+'/api/repay-credit',{method:'POST',headers:{authorization:reader,'content-type':'application/json'},body:JSON.stringify(retryBody),signal:AbortSignal.timeout(15000)});
 assert.equal(denied.status,403);
 const old=await fetch(url+'/api/credit-cases/LOAD-0/schedule?limit=50&offset=0',{headers:{authorization:reader},signal:AbortSignal.timeout(15000)});
 assert.equal(old.status,200);assert.equal((await old.json()).items.length,50);
 assert.equal(snapshot(delivery,destProject,destEnv),before,'Restored application changed historical rows');
 assert.equal(snapshot(root,sourceProject,sourceEnv),before,'Original database changed during restore');
 const reconciled=run(process.execPath,[resolve('scripts/vnext/probe-credit-ledger.mjs'),delivery,destProject,destEnv],{env:{...process.env,COCOME_DISPOSABLE:'yes',CREDIT_LOAD:'full'}});
 assert.match(reconciled,/CREDIT_LEDGER_RECONCILIATION_PASS/);
 assert.match(reconciled,/CREDIT_PERIOD_RECONCILIATION_PASS/);
 process.stdout.write(reconciled+'\n');
 console.log('CREDIT_PORTABLE_ARCHIVE_RESTORE_PASS '+metadata.target+' sha256='+archiveDigest+' managed_files='+paths.length+' tables='+tables.length);
}finally{
 try{if(started)compose(delivery,destProject,destEnv,'down','--volumes','--remove-orphans');}
 finally{rmSync(scratch,{recursive:true,force:true});}
}
