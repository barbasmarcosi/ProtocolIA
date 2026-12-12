// Run the pinned upstream suite as a single original invocation, not
// isolated files with different UIDs. Keep both source and generated code intact.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
const [srcArg,appsArg,reportsArg]=process.argv.slice(2);
assert.ok(srcArg&&appsArg&&reportsArg);
const src=resolve(srcArg),apps=resolve(appsArg),reports=resolve(reportsArg);
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const revision='4248dbe042138a357578c15a655a38c12abba353';
const command=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:32*1024*1024,...opts});
const git=(...args)=>{const x=command('git',['-C',src,...args]);assert.equal(x.status,0,x.stderr);return x.stdout.trim();};
assert.equal(git('rev-parse','HEAD'),revision);
assert.equal(git('status','--porcelain','--untracked-files=no'),'');
const digest=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const hurl=readdirSync(join(src,'specs/api/hurl')).filter(x=>x.endsWith('.hurl')).sort().map(x=>'specs/api/hurl/'+x);
const e2e=readdirSync(join(src,'specs/e2e')).filter(x=>x.endsWith('.spec.ts')).sort().map(x=>'specs/e2e/'+x);
assert.equal(hurl.length,13);assert.equal(e2e.length,12);
const sourceFiles=[...hurl,...e2e,'specs/api/run-api-tests-hurl.sh','specs/api/openapi.yml','specs/e2e/SELECTORS.md','specs/e2e/playwright.base.ts'].map(path=>({path,sha256:digest(join(src,path))}));
const version=command('hurl',['--version']);assert.equal(version.status,0,'Pinned Hurl unavailable');assert.match(version.stdout,/7\.1\.0/);
const candidate='realworld-bound-health';
const contract='examples/vnext/'+candidate+'/contracts/main.tsp';
const report={system:'realworld',revision,sourceFiles,candidate,contractSha256:digest(contract),scope:'Partial four-source-route candidate with infrastructure health; full 19-route contract blocked in unchanged S9 matrix',hurlVersion:version.stdout.trim(),fullSystem:'NOT_APPROVED',results:[]};
const save=()=>writeFileSync(join(reports,'s9-realworld-acceptance.json'),JSON.stringify(report,null,2)+'\n');
const freePort=()=>new Promise((ok,bad)=>{const server=createServer();server.once('error',bad);server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(e=>e?bad(e):ok(p));});});
let infrastructure=false;
for(const target of ['nestjs','modular-spring']){
 const output=join(apps,target);
 const row={target,buildStatus:'NOT_RUN',runtime:'NOT_RUN',officialHttpSuite:'NOT_RUN',officialHttpFileCount:hurl.length,browserFileCount:e2e.length,browserAcceptance:'NOT_RUN',fullSystem:'NOT_APPROVED'};
 report.results.push(row);save();
 const build=command('npm',['run','app:build','--','examples/vnext/'+candidate,'--target',target,'--out',output,'--passport']);
 const buildLog=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s9-realworld-'+target+'-build.log'),buildLog);
 row.buildExit=build.status;
 row.diagnostics=buildLog.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsupported|unsafe|invalid|required|failed/i.test(x)).slice(-50);
 if(build.error||/Java 21 is required|EAI_AGAIN|ENOSPC|ECONNRESET|Could not transfer artifact|Could not resolve dependencies/i.test(buildLog)){row.buildStatus='INFRA_ERROR';infrastructure=true;}
 else if(build.status!==0){row.buildStatus='BLOCKED_BUILD';row.officialHttpSuite='BLOCKED_BUILD';row.browserAcceptance='BLOCKED_BUILD';}
 else if(!existsSync(join(output,'protocolia-contract-ir.json'))){row.buildStatus='MISSING_OUTPUT';infrastructure=true;}
 else{
  row.buildStatus='GENERATED';row.irSha256=digest(join(output,'protocolia-contract-ir.json'));
  assert.equal(JSON.parse(readFileSync(join(output,'protocolia-contract-ir.json'),'utf8')).namespace,'ConduitBoundHealth');
  const scratch=mkdtempSync(join(tmpdir(),'pia-s9-realworld-')),project='pia_s9_rw_'+randomBytes(8).toString('hex');
  const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'rw_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'rw_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(await freePort())};
  const envFile=join(scratch,'env');writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  let started=false;
  const docker=(...args)=>command('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:output,env:{...process.env,...env},timeout:600000});
  try{
   started=true;const up=docker('up','--detach','--build');if(up.status!==0)throw Error('Compose startup failed (see local runtime status)');
   let ready=false;
   for(let i=0;i<120;i++){try{const x=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await x.text();if(x.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
   if(!ready)throw Error('Generated health endpoint unavailable');
   row.runtime='DEPLOYED';
   const response=await fetch(base+'/api/articles',{signal:AbortSignal.timeout(10000)});
   const raw=await response.text();let body;try{body=JSON.parse(raw);}catch{}
   row.publicEmptyList={status:response.status,keys:body&&typeof body==='object'?Object.keys(body).sort():[],pass:response.status===200&&Array.isArray(body?.articles)&&body.articles.length===0&&body.articlesCount===0&&Object.keys(body).length===2};
   // No arguments: upstream runner selects its original suite/order.
   // No proxy, test edits, handwritten product behavior, or response mapping.
   const suite=command('bash',[join(src,'specs/api/run-api-tests-hurl.sh')],{cwd:src,env:{...process.env,HOST:base,UID_VAL:'s9'+randomBytes(6).toString('hex')},timeout:180000});
   const log=(suite.stdout??'')+'\n'+(suite.stderr??'')+(suite.error?'\n'+String(suite.error):'');
   writeFileSync(join(reports,'s9-realworld-'+target+'-official-hurl.log'),log);
   row.suiteExit=suite.status;row.officialHttpSuite=suite.error?'INFRA_ERROR':suite.status===0?'PASS':'FAIL';
   if(suite.error)infrastructure=true;
   row.suiteSummary=log.split('\n').filter(x=>/^(Success|Failure|Executed|Total|Succeeded|Failed)|^error:/i.test(x.trim())).slice(-35);
  }catch(e){row.runtimeError=String(e.message).slice(0,300);if(row.runtime!=='DEPLOYED')row.runtime='BLOCKED_RUNTIME';infrastructure=true;}
  finally{if(started){const down=docker('down','--volumes','--remove-orphans');if(down.status!==0)infrastructure=true;}rmSync(scratch,{recursive:true,force:true});}
 }
 save();console.log('S9_REALWORLD '+JSON.stringify(row));
}
for(const x of sourceFiles)assert.equal(digest(join(src,x.path)),x.sha256,'Upstream bytes changed: '+x.path);
assert.equal(git('status','--porcelain','--untracked-files=no'),'');
save();assert.equal(infrastructure,false,'RealWorld execution infrastructure incomplete; retain reports');
