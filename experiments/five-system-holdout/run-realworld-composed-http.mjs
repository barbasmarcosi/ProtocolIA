// Independent replay of the pinned RealWorld HTTP suite against an already
// generated candidate. No source/assertion changes, proxies or runtime patches.
// A product failure is recorded as FAIL; infrastructure errors fail the job.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:net';
const [srcArg,appArg,reportArg,target]=process.argv.slice(2);
assert.ok(srcArg&&appArg&&reportArg&&['nestjs','modular-spring'].includes(target));
const src=resolve(srcArg),app=resolve(appArg),reports=resolve(reportArg);
mkdirSync(reports,{recursive:true});
const revision='4248dbe042138a357578c15a655a38c12abba353';
const run=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:32*1024*1024,...opts});
const git=(cwd,...args)=>{const r=run('git',['-C',cwd,...args]);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
assert.equal(git(src,'rev-parse','HEAD'),revision);
assert.equal(git(src,'status','--porcelain','--untracked-files=no'),'');
const hurlFiles=readdirSync(join(src,'specs/api/hurl')).filter(n=>n.endsWith('.hurl')).sort().map(n=>'specs/api/hurl/'+n);
const browserFiles=readdirSync(join(src,'specs/e2e')).filter(n=>n.endsWith('.spec.ts')).sort().map(n=>'specs/e2e/'+n);
assert.equal(hurlFiles.length,13);assert.equal(browserFiles.length,12);
const sourceFiles=[...hurlFiles,...browserFiles,'specs/api/run-api-tests-hurl.sh','specs/api/openapi.yml','specs/e2e/SELECTORS.md','specs/e2e/playwright.base.ts'].map(path=>({path,sha256:hash(join(src,path))}));
const version=run('hurl',['--version']);assert.equal(version.status,0);assert.match(version.stdout,/^hurl 8\.1\.0\b/);
const irPath=join(app,'protocolia-contract-ir.json'),buildPath=join(app,'protocolia-build.json');
assert.ok(existsSync(irPath)&&existsSync(buildPath),'Generated build required');
const ir=JSON.parse(readFileSync(irPath,'utf8'));
assert.equal(ir.namespace,'RealWorldComposed');
assert.equal(ir.operations.filter(o=>o.path.startsWith('/api/')).length,19);
const report={campaign:'S26d-realworld-composed-original-http',target,engine:git(process.cwd(),'rev-parse','HEAD'),packageTree:git(process.cwd(),'rev-parse','HEAD:packages'),revision,sourceFiles,contractSha256:hash('examples/vnext/realworld-composed/contracts/main.tsp'),irSha256:hash(irPath),buildSha256:hash(buildPath),hurlVersion:version.stdout.trim(),originalHttpFiles:hurlFiles.length,originalBrowserFiles:browserFiles.length,runtime:'NOT_RUN',officialHttp:'NOT_RUN',browser:'NOT_RUN',fullSystem:'NOT_APPROVED'};
const save=()=>writeFileSync(join(reports,'original-http.json'),JSON.stringify(report,null,2)+'\n');
const port=await new Promise((ok,bad)=>{const server=createServer();server.once('error',bad);server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(e=>e?bad(e):ok(p));});});
const scratch=mkdtempSync(join(tmpdir(),'pia-realworld-composed-')),project='pia_rw_'+randomBytes(8).toString('hex');
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'rw_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'rw_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(port)};
const envFile=join(scratch,'env');writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const docker=(...args)=>run('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:app,env:{...process.env,...env},timeout:600000});
const base='http://127.0.0.1:'+port;
let started=false,infrastructure=false;
save();
try{
 started=true;
 const up=docker('up','--detach','--build');
 if(up.status!==0||up.error)throw Error('Compose startup failed');
 let ready=false;
 for(let i=0;i<120;i++){try{const x=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await x.text();if(x.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error('Generated health endpoint unavailable');
 report.runtime='DEPLOYED';save();
 // Original script, no arguments: all thirteen upstream files in upstream order,
 // with a single UID and no assertion selection or generated-code alteration.
 const suite=run('bash',[join(src,'specs/api/run-api-tests-hurl.sh')],{cwd:src,env:{...process.env,HOST:base,UID_VAL:'s26'+randomBytes(6).toString('hex')},timeout:180000});
 const log=(suite.stdout??'')+'\n'+(suite.stderr??'')+(suite.error?'\n'+String(suite.error):'');
 writeFileSync(join(reports,'original-hurl.log'),log);
 report.suiteExit=suite.status;
 // Nonzero ordinary assertion exit is evidence of product nonconformance.
 // Missing execution summary or process failure is not usable evidence.
 const summary=log.split('\n').filter(l=>/^(Success|Failure|Executed|Total|Succeeded|Failed)\b/i.test(l.trim()));
 report.suiteSummary=summary;
 const counts=Object.fromEntries(summary.map(l=>{const m=/^\s*(Executed|Succeeded|Failed)(?:\s+files)?\s*:?\s*(\d+)/i.exec(l);return m?[m[1].toLowerCase(),Number(m[2])]:['ignored',0];}));
 report.executed=counts.executed??null;report.succeeded=counts.succeeded??null;report.failed=counts.failed??null;
 infrastructure=!!suite.error||suite.signal!==null||suite.status===null||counts.executed!==hurlFiles.length||!Number.isInteger(counts.succeeded)||!Number.isInteger(counts.failed)||counts.succeeded+counts.failed!==counts.executed;
 report.toolchainDiagnostics=log.split('\n').filter(l=>/error: Invalid JSONPath|error: Invalid (?:regex|regular expression)|error: Parsing file/i.test(l)).length;
 report.officialHttp=infrastructure?'INFRA_ERROR':report.toolchainDiagnostics?'BLOCKED_TOOLCHAIN':suite.status===0&&counts.failed===0?'PASS':'FAIL';
 if(report.officialHttp==='BLOCKED_TOOLCHAIN')console.log('::warning::Original suite contains expressions rejected by the pinned toolchain; no acceptance claim.');
 if(report.officialHttp==='FAIL')console.log('::warning::Original RealWorld HTTP acceptance FAILED; inspect original-hurl.log. Full system remains NOT_APPROVED.');
}catch(e){report.runtimeError=String(e.message).slice(0,300);if(report.runtime!=='DEPLOYED')report.runtime='BLOCKED_RUNTIME';report.officialHttp='INFRA_ERROR';infrastructure=true;}
finally{
 if(started){
  if(report.runtime!=='DEPLOYED'){
   const diagnostic=docker('logs','--no-color','--tail','100');
   let log=(diagnostic.stdout??'')+'\n'+(diagnostic.stderr??'');
   for(const [k,v] of Object.entries(env))if(/PASSWORD|SECRET/.test(k))log=log.replaceAll(v,'[REDACTED]');
   writeFileSync(join(reports,'startup.log'),log);
  }
  const down=docker('down','--volumes','--remove-orphans');if(down.status!==0){infrastructure=true;report.cleanup='INFRA_ERROR';report.officialHttp='INFRA_ERROR';}else report.cleanup='PASS';}
 rmSync(scratch,{recursive:true,force:true});save();
}
for(const x of sourceFiles)assert.equal(hash(join(src,x.path)),x.sha256,'Upstream bytes changed: '+x.path);
assert.equal(git(src,'status','--porcelain','--untracked-files=no'),'');
assert.equal(hash(irPath),report.irSha256);assert.equal(hash(buildPath),report.buildSha256);
console.log('REALWORLD_COMPOSED_ORIGINAL_HTTP '+JSON.stringify(report));assert.equal(infrastructure,false,'Original HTTP evidence incomplete; retain reports');
