import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [out,reportDir]=process.argv.slice(2).map(p=>resolve(p));mkdirSync(reportDir,{recursive:true});
const report={system:'coffee',scope:'partial UC2 and UC7 only',fullSystem:'NOT_APPROVED',build:'not run',runtime:'not run',checks:[]};
const save=()=>writeFileSync(join(reportDir,'coffee-partial.json'),JSON.stringify(report,null,2)+'\n');
const run=spawnSync('npm',['run','app:build','--','examples/vnext/coffee-holdout-partial','--target','nestjs','--out',out,'--passport'],{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});
if(run.error)throw run.error;
writeFileSync(join(reportDir,'coffee-build.log'),run.stdout+run.stderr);
report.build=run.status===0?'pass':'blocked';report.compilerExit=run.status;report.diagnostics=run.status===0?[]:(run.stdout+run.stderr).replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported|invalid/i.test(x)).slice(-40);save();
if(run.status!==0){console.log('COFFEE_PARTIAL_BUILD_BLOCKED '+JSON.stringify(report));process.exit(0);}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,'CoffeePartial');
const project='pia_coffee_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-coffee-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'coffee_admin',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'coffee_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const envFile=join(scratch,'env');let started=false;
function docker(...args){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:out,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 const auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 async function call(path,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{authorization:auth,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,body:await r.json()};}
 function checked(name,condition){report.checks.push({name,pass:condition});save();assert.ok(condition,name);}
 checked('UC7 new ingredient',(await call('/api/ingredients',{name:'coffee',units:10})).status===201);
 checked('UC7 duplicate rejected',(await call('/api/ingredients',{name:'coffee',units:11})).status>=400);
 checked('UC7 invalid quantity rejected',(await call('/api/ingredients',{name:'milk',units:-1})).status>=400);
 checked('UC7 original stock unchanged',(await call('/api/ingredients/coffee')).body.units===10);
 const recipe=(code,price=5,lines=[{lineCode:code+'-line',ingredient:'coffee',units:2}])=>({code,price,lines});
 checked('UC2 valid recipe',(await call('/api/recipes',recipe('r1'))).status===201);
 checked('UC2 duplicate rejected',(await call('/api/recipes',recipe('r1'))).status>=400);
 checked('UC2 invalid price rejected',(await call('/api/recipes',recipe('bad',0))).status>=400);
 checked('UC2 empty recipe rejected',(await call('/api/recipes',recipe('empty',5,[]))).status>=400);
 checked('UC2 invalid units rejected',(await call('/api/recipes',recipe('badunits',5,[{lineCode:'badunits-line',ingredient:'coffee',units:0}]))).status>=400);
 checked('UC2 second and third recipes',(await call('/api/recipes',recipe('r2'))).status===201&&(await call('/api/recipes',recipe('r3'))).status===201);
 const fourth=await call('/api/recipes',recipe('r4'));
 report.fourthRecipeStatus=fourth.status;report.checks.push({name:'UC2 fourth recipe must be rejected',pass:fourth.status>=400});
 report.runtime='partial witness executed';save();console.log('COFFEE_PARTIAL_WITNESS '+JSON.stringify(report));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
