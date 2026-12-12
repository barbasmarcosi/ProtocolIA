// Generated iTrust2 registry format witness; original Cucumber suite remains NOT_RUN.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'node:net';
const [rootArg,target]=process.argv.slice(2);
assert.ok(rootArg&&['nestjs','modular-spring'].includes(target));
const root=resolve(rootArg),project='pia_format_'+randomBytes(7).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-empty-')),envFile=join(scratch,'env');
const port=await new Promise((ok,bad)=>{const server=createServer();server.once('error',bad);server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(e=>e?bad(e):ok(p));});});
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'empty_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'empty_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(port)};
writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
const base='http://127.0.0.1:'+port,auth='Basic '+Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
const docker=(...args)=>spawnSync('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024});
const checked=(...args)=>{const r=docker(...args);assert.equal(r.status,0,'Compose '+args[0]+' failed');return r.stdout.trim();};
const sql=statement=>docker('exec','-T','db','psql','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1','-Atc',statement);
const request=async(method,path,body,status)=>{const r=await fetch(base+path,{method,headers:{authorization:auth,...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const text=await r.text();assert.equal(r.status,status,method+' '+path+' '+text.slice(0,200));return r.ok?JSON.parse(text):null;};
const ready=async()=>{for(let i=0;i<120;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error('Health not ready');};
let started=false;
try{
 started=true;checked('up','--detach','--build');await ready();
 const hospital={code:'h1',name:"O'Neil-West",address:'12 Main St.',state:'NC',zip:'12345-6789'};
 assert.deepEqual(await request('POST','/api/hospitals',hospital,201),hospital);
 assert.deepEqual(await request('GET','/api/hospitals/h1',undefined,200),hospital);
 assert.equal((await request('POST','/api/hospitals',{...hospital,code:'h2',zip:'12345'},201)).zip,'12345');
 const bad=[['name','Hospital123'],['name','École'],['name','a\n'],['name','   '],['address','a/b'],['state','ZZ'],['state','nc'],['zip','1234'],['zip','12345-678'],['zip','12345\n']];
 for(const [i,[key,value]] of bad.entries())await request('POST','/api/hospitals',{...hospital,code:'bad-'+i,[key]:value},400);
 const drug={code:'1234-5678-90',name:'Synthetic Drug',description:'Test only'};
 assert.deepEqual(await request('POST','/api/drugs',drug,201),drug);
 for(const code of ['1234-5678-9','1234-5678-AA','1234-5678-90\n'])await request('POST','/api/drugs',{...drug,code},400);
 for(const statement of [
  "UPDATE hospital SET name='Hospital123' WHERE code='h1'",
  "UPDATE hospital SET address='a/b' WHERE code='h1'",
  "UPDATE hospital SET state='ZZ' WHERE code='h1'",
  "UPDATE hospital SET zip='1234' WHERE code='h1'",
  "UPDATE hospital SET name=E'a\\n' WHERE code='h1'",
  "UPDATE drug SET code='1234-5678-AA' WHERE code='1234-5678-90'"
 ])assert.notEqual(sql(statement).status,0,statement);
 assert.equal(sql("UPDATE hospital SET name='O''Neil-West',zip='12345' WHERE code='h1'").status,0);
 checked('restart','app');await ready();
 assert.equal((await request('GET','/api/hospitals/h1',undefined,200)).zip,'12345');
 assert.deepEqual(await request('GET','/api/drugs/1234-5678-90',undefined,200),drug);
 console.log('PORTABLE_FORMATS_PASS '+JSON.stringify({target,formats:5,valid:true,negativeHttp:13,directSql:true,restart:true,fullITrustApproval:false}));
}finally{if(started)try{checked('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
