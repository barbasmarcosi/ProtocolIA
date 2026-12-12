import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/read-filters-s10';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={scope:'Public relational selection composed with projection; not RealWorld acceptance',results:[]};
const save=()=>writeFileSync(join(reports,'s10-read-filters.json'),JSON.stringify(report,null,2)+'\n');
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,checks:[],fullRealWorldApproval:false};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s10-filters-'+target+'-build.log'),log);assert.equal(build.status,0,log.slice(-3000));
 row.irSha256=hash(join(root,'protocolia-contract-ir.json'));
 const ui=JSON.parse(readFileSync(join(root,target==='nestjs'?'dist/static/protocolia-ui.json':'src/main/resources/static/protocolia-ui.json'),'utf8'));
 assert.deepEqual(ui.apiOnlyResources,['Author','CatalogEntry']);
 assert.deepEqual(ui.resources.map(r=>r.entity.name),['PrivateEntry']);
 const portable=exec(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root});
 assert.equal(portable.status,0,portable.stderr);
 const project='pia_public_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-public-')),envFile=join(scratch,'env');
 const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'catalog_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'catalog_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(await port())};
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 const docker=(...args)=>{const p=exec('docker',['compose','--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},timeout:600000});assert.equal(p.status,0,'Compose '+args[0]+' failed');return p.stdout.trim();};
 const basic=role=>'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64');
 const call=async(method,path,status,auth='',body)=>{const r=await fetch(base+path,{method,headers:{...(auth?{authorization:auth}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const raw=await r.text();assert.equal(r.status,status,method+' '+path+' '+raw.slice(0,200));return {data:r.ok&&raw?JSON.parse(raw):null,cache:r.headers.get('cache-control')};};
 const ready=async()=>{for(let i=0;i<120;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error('Health not ready');};
 const check=async(id,fn)=>{try{await fn();row.checks.push({id,status:'PASS'});}catch(e){row.checks.push({id,status:'FAIL',reason:String(e.message).slice(0,400)});throw e;}finally{save();}};
 let started=false;
 try{
  started=true;docker('up','--detach','--build');await ready();
  const manager=basic('MANAGER'),reader=basic('READER'),a={code:'A',title:'Published A',authorCode:'AU1'},b={code:'B',title:'Published B',authorCode:'AU2'},privateRecord={code:'A',title:'PRIVATE SENTINEL'};
  await check('public_empty_page_and_protected_creation',async()=>{
   assert.deepEqual((await call('GET','/api/catalog',200)).data,{entries:[],entryCount:0});
   await call('POST','/api/catalog',401,'',a);await call('POST','/api/catalog',403,reader,a);
   await call('POST','/api/authors',201,manager,{code:'AU1',displayName:'Ada',internalNote:'NOT PUBLIC A'});
   await call('POST','/api/authors',201,manager,{code:'AU2',displayName:'Grace',internalNote:'NOT PUBLIC B'});
   assert.deepEqual((await call('GET','/api/authors/AU1',200)).data,{author:{displayName:'Ada',entries:[]}});
   await call('POST','/api/catalog',201,manager,a);await call('POST','/api/catalog',201,manager,b);
   await call('POST','/api/vault',201,manager,privateRecord);
   assert.deepEqual((await call('GET','/api/authors/AU1',200)).data,{author:{displayName:'Ada',entries:[{title:'Published A'}]}});
   assert.deepEqual((await call('GET','/api/authors?limit=1&offset=1',200)).data,{authors:[{displayName:'Grace',entries:[{title:'Published B'}]}],authorCount:2});
  });
  await check('public_record_page_exact_shape_without_grant',async()=>{
   for(const auth of ['',reader,manager]){
    const r=await call('GET','/api/catalog/A',200,auth);assert.deepEqual(r.data,{entry:{title:a.title,author:{displayName:'Ada'}}});assert.match(r.cache,/no-store/);
    const p=await call('GET','/api/catalog?limit=1&offset=1',200,auth);assert.deepEqual(p.data,{entries:[{title:b.title,author:{displayName:'Grace'}}],entryCount:2});
   }
   const session=(await call('GET','/api/_protocolia/me',200,manager)).data;
   assert.ok(!session.capabilities.includes('public'));assert.ok(session.capabilities.includes('vault.read'));
   await call('GET','/api/catalog/A',401,'Basic '+Buffer.from('bad:bad').toString('base64'));
  });
  await check('private_reads_and_mutations_remain_protected',async()=>{
   await call('GET','/api/vault',401);await call('GET','/api/vault/A',401);
   assert.deepEqual((await call('GET','/api/vault/A',200,reader)).data,privateRecord);
   await call('DELETE','/api/catalog/A',401);await call('DELETE','/api/catalog/A',403,reader);
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:a.title,author:{displayName:'Ada'}}});
  });
  await check('bad_query_missing_and_restart',async()=>{
   for(const path of ['/api/catalog?limit=0','/api/catalog?limit=51','/api/catalog?offset=-1','/api/catalog?tag=x','/api/catalog/A?tag=x'])await call('GET',path,400);
   await call('GET','/api/catalog/unknown',404);
   await call('DELETE','/api/authors/AU1',401);
   await call('DELETE','/api/authors/AU1',409,manager);
   assert.deepEqual((await call('GET','/api/catalog?limit=1&offset=20',200)).data,{entries:[],entryCount:2});
   docker('restart','app');await ready();assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:a.title,author:{displayName:'Ada'}}});await call('GET','/api/vault/A',401);
  });
  await check('complete_collection_cardinality_and_scope',async()=>{
   const put=(code,title)=>call('POST','/api/catalog',201,manager,{code,title,authorCode:'AU1'});
   await put('C','Published C');
   const competing=await Promise.all(['D','F'].map(async code=>{
    const response=await fetch(base+'/api/catalog',{method:'POST',headers:{authorization:manager,'content-type':'application/json'},body:JSON.stringify({code,title:'Published '+code,authorCode:'AU1'}),signal:AbortSignal.timeout(10000)});
    await response.text();return {code,status:response.status};
   }));
   assert.deepEqual(competing.map(x=>x.status).sort(),[201,409]);
   const winner=competing.find(x=>x.status===201).code;
   if(winner!=='D'){await call('DELETE','/api/catalog/F',204,manager);await put('D','Published D');}
   await call('POST','/api/catalog',409,manager,{code:'E',title:'Rejected E',authorCode:'AU1'});
   assert.deepEqual((await call('GET','/api/authors/AU1',200)).data,{author:{displayName:'Ada',entries:[{title:'Published A'},{title:'Published C'},{title:'Published D'}]}});
   await call('DELETE','/api/catalog/C',204,manager);await put('E','Published E');
   assert.deepEqual((await call('GET','/api/authors/AU1',200)).data,{author:{displayName:'Ada',entries:[{title:'Published A'},{title:'Published D'},{title:'Published E'}]}});
   assert.deepEqual((await call('GET','/api/authors/AU2',200)).data,{author:{displayName:'Grace',entries:[{title:'Published B'}]}});
  });
  await check('relational_filter_page_count_and_complete_children',async()=>{
   const ada={title:'Published A',author:{displayName:'Ada'}};
   assert.deepEqual((await call('GET','/api/catalog?author=Ada&limit=1',200)).data,{entries:[ada],entryCount:3});
   assert.deepEqual((await call('GET','/api/catalog?author=Ada&offset=20',200)).data,{entries:[],entryCount:3});
   assert.deepEqual((await call('GET','/api/catalog?author=Ada&title=Published%20B',200)).data,{entries:[],entryCount:0});
   assert.deepEqual((await call('GET','/api/catalog?author=Ada&title=Published%20A',200)).data,{entries:[ada],entryCount:1});
   assert.deepEqual((await call('GET','/api/authors?entryTitle=Published%20D',200)).data,{authors:[{displayName:'Ada',entries:[{title:'Published A'},{title:'Published D'},{title:'Published E'}]}],authorCount:1});
   assert.deepEqual((await call('GET','/api/authors?entryTitle=missing',200)).data,{authors:[],authorCount:0});
   assert.deepEqual((await call('GET','/api/catalog?author='+encodeURIComponent("' OR 1=1 --"),200)).data,{entries:[],entryCount:0});
   for(const path of ['/api/catalog?author=','/api/catalog?author=Ada&author=Grace','/api/catalog?author='+'a'.repeat(81),'/api/catalog?internalNote=x','/api/authors?entryTitle='])await call('GET',path,400);
  });
  console.log('S10_READ_FILTERS_PASS '+JSON.stringify(row));save();
 }finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
}
assert.equal(report.results[0].irSha256,report.results[1].irSha256,'Backend IR drift');
