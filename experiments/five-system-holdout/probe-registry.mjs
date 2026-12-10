import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [kind,outArg,reportArg]=process.argv.slice(2);assert.ok(['itrust','coffee'].includes(kind));const out=resolve(outArg),reportDir=resolve(reportArg),example='examples/vnext/'+(kind==='itrust'?'itrust-holdout-partial':'coffee-ingredient-witness');mkdirSync(reportDir,{recursive:true});
const report={system:kind,scope:kind==='itrust'?'partial UC5 hospital and UC9 drug registry':'partial UC7 ingredient registry',fullSystem:'NOT_APPROVED',build:'not run',runtime:'not run',checks:[]};
const save=()=>writeFileSync(join(reportDir,kind+'-registry.json'),JSON.stringify(report,null,2)+'\n');
const run=spawnSync('npm',['run','app:build','--',example,'--target','nestjs','--out',out,'--passport'],{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});
if(run.error)throw run.error;
writeFileSync(join(reportDir,kind+'-registry-build.log'),run.stdout+run.stderr);
report.build=run.status===0?'pass':'blocked';report.compilerExit=run.status;report.diagnostics=run.status===0?[]:(run.stdout+run.stderr).replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported|invalid/i.test(x)).slice(-40);save();
if(run.status!==0){console.log('REGISTRY_BUILD_BLOCKED '+JSON.stringify(report));process.exit(0);}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,kind==='itrust'?'ITrustPartial':'CoffeeIngredient');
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
 async function call(path,body,method=body?'POST':'GET',role='MANAGER'){const r=await fetch(base+path,{method,headers:{authorization:role==='MANAGER'?auth:'Basic '+Buffer.from(env.PROTOCOLIA_READER_USERNAME+':'+env.PROTOCOLIA_READER_PASSWORD).toString('base64'),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,body:r.status===204?null:await r.json()};}
 function checked(name,condition){report.checks.push({name,pass:condition});save();assert.ok(condition,name);}
 if(kind==='coffee'){
 checked('UC7 valid ingredient',(await call('/api/ingredients',{name:'coffee',units:10})).status===201);
 checked('UC7 duplicate rejected',(await call('/api/ingredients',{name:'coffee',units:11})).status>=400);
 checked('UC7 invalid quantity rejected',(await call('/api/ingredients',{name:'milk',units:-1})).status>=400);
 checked('UC7 stock unchanged',(await call('/api/ingredients/coffee')).body.units===10);
 }else{
 const hospital={code:'h1',name:'Central Hospital',address:'1 Main St',state:'NC',zip:'12345'};
 checked('UC5 valid hospital',(await call('/api/hospitals',hospital)).status===201);
 checked('UC5 read hospital',(await call('/api/hospitals/h1')).body.zip==='12345');
 checked('UC5 unauthorized mutation',(await call('/api/hospitals',{...hospital,code:'h2'},'POST','READER')).status===403);
 for(const [key,value] of [['state','ZZ'],['zip','abc'],['name','Hospital123'],['address','a/b']]){
  const r=await call('/api/hospitals',{...hospital,code:'bad-'+key,[key]:value});report.checks.push({name:'UC5 rejects invalid '+key,pass:r.status>=400,status:r.status});save();
 }
 checked('UC9 valid drug registry',(await call('/api/drugs',{code:'1234-5678-90',name:'Synthetic Drug',description:'Test only'})).status===201);
 const bad=await call('/api/drugs',{code:'invalid',name:'Synthetic Drug',description:'Test only'});report.checks.push({name:'UC9 invalid NDC rejected',pass:bad.status>=400,status:bad.status});save();
 checked('UC5 delete hospital',(await call('/api/hospitals/h1',undefined,'DELETE')).status===204);
 checked('UC5 deleted not found',(await call('/api/hospitals/h1')).status===404);
 }
 report.runtime='partial witness executed';save();console.log('REGISTRY_WITNESS '+JSON.stringify(report));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
