import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const [root,project,envFile]=process.argv.slice(2),base=process.env.COCOME_URL,auth=process.env.COCOME_AUTH;
assert.ok(root&&/^pia_cocome_[a-f0-9]{16}$/.test(project)&&envFile&&auth&&process.env.COCOME_DISPOSABLE==='yes'&&new URL(base).hostname==='127.0.0.1');
const variant=mkdtempSync(resolve('examples/vnext/.credit-evolution-')),scratch=mkdtempSync(join(tmpdir(),'pia-credit-evolution-')),cli=resolve('packages/cli/protocolia.mjs');
const source=resolve('examples/vnext/credit-replay-boundary'),archive=join(scratch,'credit.dump'),report=join(scratch,'report.json');
const metadata=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
const run=(bin,args,opts={})=>{const p=spawnSync(bin,args,{encoding:'utf8',timeout:600000,maxBuffer:16*1024*1024,...opts});assert.equal(p.status,0,(p.stderr??'').slice(-3000));return p.stdout.trim();};
const call=(...args)=>run(process.execPath,[cli,...args]);
const docker=(...args)=>run('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root});
const sql=s=>run('docker',['compose','--project-name',project,'--env-file',envFile,'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:s+'\n'});
const snapshot=()=>sql("SELECT jsonb_build_array((SELECT jsonb_agg(t ORDER BY id) FROM cash_pool t),(SELECT jsonb_agg(t ORDER BY id) FROM credit_case t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key) FROM pia_atomic_command_outcome t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_append_installment t),(SELECT jsonb_agg(t ORDER BY scope_key,command_key,ordinal) FROM pia_journal t))::text;");
try{
 mkdirSync(join(variant,'contracts'));
 copyFileSync(join(source,'tspconfig.yaml'),join(variant,'tspconfig.yaml'));
 const original=readFileSync(join(source,'contracts/main.tsp'),'utf8'),anchor='  @minLength(1) @maxLength(120) name:string;';
 assert.equal(original.split(anchor).length,2);
 const evolved=original.replace(anchor,()=>anchor+'\n  @maxLength(120) memo?:string | null;');
 const contract=join(variant,'contracts/main.tsp');writeFileSync(contract,evolved);
 const before=snapshot();
 const baseline=metadata.target==='nestjs'?'src/schema.sql':'src/main/resources/db/migration/V1__contract_baseline.sql';
 const oldBaseline=readFileSync(join(root,baseline));
 assert.match(call('db:checkpoint',root,'--project',project,'--env-file',envFile,'--out',archive),/PROTOCOLIA_DB_CHECKPOINT_CREATED/);
 assert.match(call('db:verify',archive),/PROTOCOLIA_DB_CHECKPOINT_VERIFY_PASS/);
 assert.match(call('db:preflight',variant,root,'--checkpoint',archive,'--report',report),/PROTOCOLIA_DB_PREFLIGHT_PASS/);
 // Refuse unsafe policy changes, even if the new contract compiles.
 const dangerous=evolved.replace('"1000000000000000") available:decimal','"999999999999999") available:decimal');
 assert.notEqual(dangerous,evolved);writeFileSync(contract,dangerous);
 const bad=spawnSync(process.execPath,[cli,'evolve:verified',variant,root,'--checkpoint',archive,'--report',report],{encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024});
 assert.notEqual(bad.status,0,'Monetary contract change must fail closed');assert.equal(snapshot(),before);
 writeFileSync(contract,evolved);
 assert.match(call('evolve:verified',variant,root,'--checkpoint',archive,'--report',report),/PROTOCOLIA_EVOLUTION_APPLIED/);
 assert.deepEqual(readFileSync(join(root,baseline)),oldBaseline);
 docker('up','--detach','--build','--force-recreate','app');
 let row;
 for(let i=0;i<120;i++){
  try{const res=await fetch(base+'/api/branches/b1',{headers:{authorization:auth},signal:AbortSignal.timeout(3000)});if(res.ok){row=await res.json();break;}}catch{}
  await new Promise(r=>setTimeout(r,1000));
 }
 assert.ok(row,'Evolved app did not serve scoped data');assert.equal(row.id,'b1');assert.equal(row.memo,null);
 assert.equal(snapshot(),before,'Financial row snapshot must remain identical');
 assert.equal(sql("SELECT count(*) FROM branch WHERE memo IS NOT NULL;"),'0');
 const retry=await fetch(base+'/api/repay-credit',{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'})});
 assert.equal(retry.status,200);const result=await retry.json();assert.equal(result.command,'L-E-0-0');assert.equal(snapshot(),before);
 assert.match(run(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root}),/PASS_PORTABLE_INTEGRITY_ONLY/);
 console.log('CREDIT_VERIFIED_SCOPE_METADATA_EVOLUTION_PASS '+metadata.target);
}finally{rmSync(variant,{recursive:true,force:true});rmSync(scratch,{recursive:true,force:true});}
