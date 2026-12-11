import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdtempSync,rmSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,createHash} from 'node:crypto';
import {createServer} from 'node:net';
const [sourceArg,outArg,reportArg]=process.argv.slice(2);
const source=resolve(sourceArg),out=resolve(outArg),reports=resolve(reportArg);
mkdirSync(reports,{recursive:true});
function cmd(command,args,opts={}){const r=spawnSync(command,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});if(r.error)throw r.error;return r;}
const revision='4248dbe042138a357578c15a655a38c12abba353';
assert.equal(cmd('git',['-C',source,'rev-parse','HEAD']).stdout.trim(),revision);
assert.equal(cmd('git',['-C',source,'status','--porcelain','--untracked-files=no']).stdout.trim(),'');
const digest=p=>createHash('sha256').update(readFileSync(join(source,p))).digest('hex');
const hurl=readdirSync(join(source,'specs/api/hurl')).filter(x=>x.endsWith('.hurl')).sort().map(x=>'specs/api/hurl/'+x);
const e2e=readdirSync(join(source,'specs/e2e')).filter(x=>x.endsWith('.spec.ts')).sort().map(x=>'specs/e2e/'+x);
assert.equal(hurl.length,13);assert.equal(e2e.length,12);
const files=[...hurl,...e2e,'specs/api/run-api-tests-hurl.sh','specs/api/openapi.yml','specs/e2e/SELECTORS.md','specs/e2e/playwright.base.ts'];
const report={system:'realworld',revision,sourceFiles:files.map(path=>({path,sha256:digest(path)})),candidates:[],fullSystem:'NOT_APPROVED'};
const save=()=>writeFileSync(join(reports,'realworld-external-acceptance.json'),JSON.stringify(report,null,2)+'\n');
function summarize(r){return {exit:r.status,diagnostics:(r.stdout+r.stderr).replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(l=>/error|unsupported|invalid|unsafe|failed|required/i.test(l)).slice(-35)};}
async function runtime(root,entry,full){
 const project='pia_realworld_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-realworld-'));
 const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'rw_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'rw_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
 const envFile=join(scratch,'env');let started=false;
 function docker(...args){const r=cmd('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},timeout:600000});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
 try{
  env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
  writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  let ready=false;
  for(let i=0;i<120;i++){try{const r=await fetch(base+'/api/articles',{signal:AbortSignal.timeout(2000)});await r.text();if(r.status<500){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
  assert.ok(ready,'generated API did not become ready');
  entry.runtime='DEPLOYED';
  const res=await fetch(base+'/api/articles',{signal:AbortSignal.timeout(10000)});const text=await res.text();let json=null;try{json=JSON.parse(text);}catch{}
  entry.publicList={status:res.status,keys:json&&typeof json==='object'?Object.keys(json).sort():[],matchesEmptyResponse:res.status===200&&Array.isArray(json?.articles)&&json.articles.length===0&&json.articlesCount===0&&Object.keys(json).length===2};
  const available=spawnSync('hurl',['--version'],{encoding:'utf8',timeout:10000});
  if(available.error||available.status!==0){entry.hurlStatus='TOOL_UNAVAILABLE';for(const t of entry.hurl)t.status='BLOCKED_TOOL';return;}
  entry.hurlVersion=available.stdout.trim();
  // Official runner executes original files, unmodified host is base URL without /api.
  // One invocation per file permits an honest file-level result without altering assertions.
  for(const test of entry.hurl){
   const r=cmd('bash',[join(source,'specs/api/run-api-tests-hurl.sh'),join(source,test.path)],{cwd:source,env:{...process.env,HOST:base,UID_VAL:'r'+randomBytes(6).toString('hex')},timeout:120000});
   const log=(r.stdout+r.stderr);writeFileSync(join(reports,entry.name+'-'+test.path.split('/').at(-1)+'.log'),log);
   test.status=r.status===0?'PASS':'FAIL';test.exit=r.status;save();
  }
  entry.hurlStatus=entry.hurl.every(t=>t.status==='PASS')?'PASS':'FAIL';
  // Browser E2E remains blocked until actual full candidate and runner config are verified.
  if(full)for(const test of entry.e2e)test.status='NOT_RUN';
 }catch(e){entry.runtimeError=String(e.message).slice(0,500);if(entry.runtime!=='DEPLOYED')entry.runtime='BLOCKED_RUNTIME';}
 finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
}
for(const [name,namespace,full] of [['realworld-holdout','Conduit',true],['realworld-bound-attempt','ConduitBoundAttempt',false],['realworld-bound-health','ConduitBoundHealth',false]]){
 const output=join(out,name);
 const entry={name,scope:full?'complete API attempt':'four source routes, optional infrastructure health; diagnostic only',runtime:'NOT_RUN',hurl:hurl.map(path=>({path,status:'NOT_RUN'})),e2e:e2e.map(path=>({path,status:'NOT_RUN'}))};
 report.candidates.push(entry);
 const build=cmd('npm',['run','app:build','--','examples/vnext/'+name,'--target','nestjs','--out',output,'--passport']);
 writeFileSync(join(reports,name+'-actual-build.log'),build.stdout+build.stderr);
 entry.build=summarize(build);
 if(build.status!==0){entry.runtime='BLOCKED_BUILD';for(const test of [...entry.hurl,...entry.e2e])test.status='BLOCKED_BUILD';}
 else{assert.equal(JSON.parse(readFileSync(join(output,'protocolia-contract-ir.json'),'utf8')).namespace,namespace);await runtime(output,entry,full);}
 save();
 console.log('REALWORLD_EXTERNAL_GATE '+JSON.stringify({name,build:entry.build,runtime:entry.runtime,runtimeError:entry.runtimeError,publicList:entry.publicList,hurlStatus:entry.hurlStatus,hurl:entry.hurl.map(x=>({path:x.path,status:x.status})),e2e:entry.e2e.map(x=>({path:x.path,status:x.status})),fullSystem:report.fullSystem}));
}
for(const item of report.sourceFiles)assert.equal(digest(item.path),item.sha256,'upstream source changed '+item.path);
assert.equal(cmd('git',['-C',source,'status','--porcelain','--untracked-files=no']).stdout.trim(),'');
