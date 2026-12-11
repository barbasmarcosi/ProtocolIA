import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);const kind='itrust-appointment',out=resolve(outArg),reportDir=resolve(reportArg),example='examples/vnext/itrust-appointment-witness';mkdirSync(reportDir,{recursive:true});
const report={system:kind,scope:'UC6 assigned-provider authorization witness',fullSystem:'NOT_APPROVED',build:'not run',runtime:'not run',checks:[]};
const save=()=>writeFileSync(join(reportDir,kind+'-registry.json'),JSON.stringify(report,null,2)+'\n');
const run=spawnSync('npm',['run','app:build','--',example,'--target','nestjs','--out',out,'--passport'],{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});
if(run.error)throw run.error;
writeFileSync(join(reportDir,kind+'-registry-build.log'),run.stdout+run.stderr);
report.build=run.status===0?'pass':'blocked';report.compilerExit=run.status;report.diagnostics=run.status===0?[]:(run.stdout+run.stderr).replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsafe|unsupported|invalid/i.test(x)).slice(-40);save();
if(run.status!==0){console.log('ITRUST_CONTEXT_BUILD_BLOCKED '+JSON.stringify(report));process.exit(0);}
assert.equal(JSON.parse(readFileSync(join(out,'protocolia-contract-ir.json'),'utf8')).namespace,'ITrustAppointment');
const project='pia_coffee_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-coffee-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'provider_one',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'unrelated_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_USERNAME:'patient_one',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_CAPABILITIES:'appointments.read,appointments.write'};
const envFile=join(scratch,'env');let started=false;
function docker(...args){const r=spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:out,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();}
try{
 env.PROTOCOLIA_HOST_PORT=String(await new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});}));
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});started=true;docker('up','--detach','--build');
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 let healthy=false;for(let i=0;i<120;i++){try{const r=await fetch(base+'/health',{signal:AbortSignal.timeout(2000)});await r.text();if(r.ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}assert.ok(healthy);
 const auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
 async function call(path,body,method=body?'POST':'GET',role='MANAGER'){const r=await fetch(base+path,{method,headers:{authorization:role==='MANAGER'?auth:role==='PATIENT'?'Basic '+Buffer.from(env.PROTOCOLIA_SCOPED_USERNAME+':'+env.PROTOCOLIA_SCOPED_PASSWORD).toString('base64'):'Basic '+Buffer.from(env.PROTOCOLIA_READER_USERNAME+':'+env.PROTOCOLIA_READER_PASSWORD).toString('base64'),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});return {status:r.status,body:r.status===204?null:await r.json()};}
 function checked(name,condition){report.checks.push({name,pass:condition});save();assert.ok(condition,name);}
 const path='/api/appointments',item={code:'appt1',provider:env.PROTOCOLIA_MANAGER_USERNAME,requestedAt:'2027-02-01T10:00:00Z',comments:'synthetic',status:'pending'};
 const check=(name,pass,status)=>{report.checks.push({name,pass,status});save();};
 let r=await call(path,item,'POST','PATIENT');checked('patient creates request',r.status===201&&r.body.patient===env.PROTOCOLIA_SCOPED_USERNAME);
 r=await call(path+'/appt1',undefined,'GET','PATIENT');check('patient reads own request',r.status===200,r.status);
 r=await call(path+'/appt1',undefined,'GET','READER');check('unrelated reader cannot access',r.status===404,r.status);
 r=await call(path+'/appt1/approve',undefined,'POST','PATIENT');check('patient cannot approve own request',r.status===403,r.status);
 r=await call(path+'/appt1',undefined,'GET','MANAGER');check('assigned provider reads request',r.status===200,r.status);
 r=await call(path+'/appt1/approve',undefined,'POST','MANAGER');check('assigned provider approves request',r.status===200&&r.body.status==='approved',r.status);
 r=await call(path+'/appt1',undefined,'GET','PATIENT');check('patient sees approved state',r.status===200&&r.body.status==='approved',r.status);
 report.runtime='partial witness executed';save();console.log('ITRUST_CONTEXT_WITNESS '+JSON.stringify(report));
}finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
