import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/read-update-clock-s12';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={scope:'Transactional update clock; not RealWorld acceptance',results:[]};
const save=()=>writeFileSync(join(reports,'s12-read-update-clock.json'),JSON.stringify(report,null,2)+'\n');
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,checks:[],fullRealWorldApproval:false};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s12-update-clock-'+target+'-build.log'),log);assert.equal(build.status,0,log.slice(-3000));
 row.irSha256=hash(join(root,'protocolia-contract-ir.json'));
 const ui=JSON.parse(readFileSync(join(root,target==='nestjs'?'dist/static/protocolia-ui.json':'src/main/resources/static/protocolia-ui.json'),'utf8'));
 assert.deepEqual(ui.apiOnlyResources,['Author','CatalogEntry','Profile']);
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
  const manager=basic('MANAGER'),reader=basic('READER'),a={code:'A',title:'Published A',authorCode:'AU1',description:null},b={code:'B',title:'Published B',authorCode:'AU2',description:'Details B'},privateRecord={code:'A',title:'PRIVATE SENTINEL'};
  let clockA,clockB;const leap='2024-02-29T11:34:56.123Z';
  await check('public_empty_page_and_protected_creation',async()=>{
   assert.deepEqual((await call('GET','/api/catalog',200)).data,{entries:[],entryCount:0});
   await call('POST','/api/catalog',401,'',a);await call('POST','/api/catalog',403,reader,a);
   await call('POST','/api/authors',201,manager,{code:'AU1',displayName:'Ada',internalNote:'NOT PUBLIC A',bio:null,joinedAt:'2024-02-29T12:34:56.123+01:00'});
   await call('POST','/api/authors',201,manager,{code:'AU2',displayName:'Grace',internalNote:'NOT PUBLIC B',bio:'Public bio',joinedAt:leap});
   assert.deepEqual((await call('GET','/api/authors/AU1',200)).data,{author:{displayName:'Ada',bio:null,joinedAt:leap}});
   const create=async(input)=>{
    const start=Date.now(),response=(await call('POST','/api/catalog',201,manager,input)).data,end=Date.now();
    assert.match(response.createdAt,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    assert.equal(response.createdAt,response.updatedAt);
    assert.ok(Date.parse(response.createdAt)>=start-5000&&Date.parse(response.createdAt)<=end+5000);
    return response.createdAt;
   };
   clockA=await create(a);clockB=await create(b);
   assert.ok(clockB>=clockA);
   await call('POST','/api/vault',201,manager,privateRecord);
  });
  await check('public_record_page_exact_shape_without_grant',async()=>{
   for(const auth of ['',reader,manager]){
    const r=await call('GET','/api/catalog/A',200,auth);assert.deepEqual(r.data,{entry:{title:a.title,description:null,createdAt:clockA,updatedAt:clockA,author:{displayName:'Ada',bio:null,joinedAt:leap}}});assert.match(r.cache,/no-store/);
    const p=await call('GET','/api/catalog?limit=1&offset=1',200,auth);assert.deepEqual(p.data,{entries:[{title:b.title,description:'Details B',createdAt:clockB,updatedAt:clockB,author:{displayName:'Grace',bio:'Public bio',joinedAt:leap}}],entryCount:2});
   }
   const session=(await call('GET','/api/_protocolia/me',200,manager)).data;
   assert.ok(!session.capabilities.includes('public'));assert.ok(session.capabilities.includes('vault.read'));
   await call('GET','/api/catalog/A',401,'Basic '+Buffer.from('bad:bad').toString('base64'));
  });
  await check('private_reads_and_mutations_remain_protected',async()=>{
   await call('GET','/api/vault',401);await call('GET','/api/vault/A',401);
   assert.deepEqual((await call('GET','/api/vault/A',200,reader)).data,privateRecord);
   await call('DELETE','/api/catalog/A',401);await call('DELETE','/api/catalog/A',403,reader);
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:a.title,description:null,createdAt:clockA,updatedAt:clockA,author:{displayName:'Ada',bio:null,joinedAt:leap}}});
  });
  await check('bad_query_missing_and_restart',async()=>{
   for(const path of ['/api/catalog?limit=0','/api/catalog?limit=51','/api/catalog?offset=-1','/api/catalog?tag=x','/api/catalog/A?tag=x'])await call('GET',path,400);
   await call('GET','/api/catalog/unknown',404);
   await call('DELETE','/api/authors/AU1',401);
   await call('DELETE','/api/authors/AU1',409,manager);
   assert.deepEqual((await call('GET','/api/catalog?limit=1&offset=20',200)).data,{entries:[],entryCount:2});
   docker('restart','app');await ready();assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:a.title,description:null,createdAt:clockA,updatedAt:clockA,author:{displayName:'Ada',bio:null,joinedAt:leap}}});await call('GET','/api/vault/A',401);
  });
  await check('required_nullable_text_is_not_optional',async()=>{
   const missing={code:'AU3',displayName:'Missing bio',internalNote:'hidden',joinedAt:leap};
   await call('POST','/api/authors',400,manager,missing);
   await call('POST','/api/authors',400,manager,{...missing,bio:42});
   await call('POST','/api/catalog',400,manager,{code:'C',title:'Missing description',authorCode:'AU1'});
   await call('POST','/api/catalog',400,manager,{code:'C',title:'Bad description',authorCode:'AU1',description:false});
   await call('GET','/api/catalog?description=x',400);
   assert.deepEqual((await call('GET','/api/authors',200)).data,{authors:[{displayName:'Ada',bio:null,joinedAt:leap},{displayName:'Grace',bio:'Public bio',joinedAt:leap}],authorCount:2});
   assert.deepEqual((await call('GET','/api/catalog',200)).data,{entries:[{title:a.title,description:null,createdAt:clockA,updatedAt:clockA,author:{displayName:'Ada',bio:null,joinedAt:leap}},{title:b.title,description:'Details B',createdAt:clockB,updatedAt:clockB,author:{displayName:'Grace',bio:'Public bio',joinedAt:leap}}],entryCount:2});
   assert.equal((await call('GET','/api/catalog/A',200)).data.entry.description,null);
   assert.equal((await call('GET','/api/authors/AU3',404)).data,null);
  });
  await check('database_clock_is_server_only_and_stable',async()=>{
   const valid={code:'C',title:'Candidate',authorCode:'AU1',description:null};
   for(const field of ['createdAt','updatedAt'])for(const value of [null,'1999-01-01T00:00:00.000Z']){
    await call('POST','/api/catalog',400,manager,{...valid,[field]:value});
   }
   await call('GET','/api/catalog/C',404);
   const result=(await call('POST','/api/catalog',201,manager,valid)).data;
   assert.equal(result.createdAt,result.updatedAt);
   assert.ok(result.createdAt>=clockB);
   const projected=(await call('GET','/api/catalog/C',200)).data.entry;
   assert.equal(projected.createdAt,result.createdAt);assert.equal(projected.updatedAt,result.updatedAt);
   await call('GET','/api/catalog?createdAt=x',400);
   await call('DELETE','/api/catalog/C',204,manager);
   assert.equal((await call('GET','/api/catalog/A',200)).data.entry.updatedAt,clockA);
  });
  async function checkNullableProfile(path){
   const initial=(await call('POST','/api/profiles',201,manager,{code:'P',title:'Profile',description:'Original'})).data;
   const patch=async description=>(await call('PATCH',path,200,manager,{description})).data;
   await call('PATCH',path,401,'',{description:null});
   await call('PATCH',path,403,reader,{description:null});
   for(const body of [{},{description:42},{description:null,title:'Other'},{description:null,updatedAt:clockA}])
    await call('PATCH',path,400,manager,body);
   assert.deepEqual(await patch('Original'),initial);
   await new Promise(r=>setTimeout(r,25));
   const cleared=await patch(null);
   assert.ok(cleared.updatedAt>initial.updatedAt);
   assert.deepEqual(cleared,{...initial,description:null,updatedAt:cleared.updatedAt});
   assert.deepEqual(await patch(null),cleared);
   const values=['First','Second','Third','Fourth'];
   const written=await Promise.all(values.map(patch));
   written.forEach((v,i)=>{
    assert.deepEqual(v,{...initial,description:values[i],updatedAt:v.updatedAt});
    assert.ok(v.updatedAt>=cleared.updatedAt);
   });
   const latest=(await call('GET',path,200)).data.entry;
   assert.ok(written.some(v=>v.description===latest.description&&v.updatedAt===latest.updatedAt));
   assert.ok(written.every(v=>v.updatedAt<=latest.updatedAt));
   const final=await patch(null);
   assert.ok(final.updatedAt>=latest.updatedAt);
   const expected={description:null,title:initial.title,createdAt:initial.createdAt,updatedAt:final.updatedAt};
   assert.deepEqual((await call('GET','/api/profiles',200)).data,{entries:[expected],entryCount:1});
   return expected;
  }
  await check('protected_patch_clock_atomic_noop_and_restart',async()=>{
   const path='/api/catalog/A';
   await call('PATCH',path,401,'',{title:'Changed'});
   await call('PATCH',path,403,reader,{title:'Changed'});
   for(const body of [{title:'Changed',updatedAt:'1999-01-01T00:00:00.000Z'},{createdAt:clockA},{title:''},{title:null},{title:'x'.repeat(81)},{}])await call('PATCH',path,400,manager,body);
   await call('PATCH','/api/catalog/missing',404,manager,{title:'Changed'});
   const old=(await call('GET',path,200)).data.entry;
   assert.equal(old.createdAt,clockA);assert.equal(old.updatedAt,clockA);assert.equal(old.title,a.title);
   const unchanged=(await call('PATCH',path,200,manager,{title:a.title})).data;
   assert.equal(unchanged.updatedAt,clockA);
   await new Promise(r=>setTimeout(r,25));
   const changed=(await call('PATCH',path,200,manager,{title:'Changed'})).data;
   assert.equal(changed.createdAt,clockA);assert.ok(changed.updatedAt>clockA);assert.equal(changed.title,'Changed');
   const current=(await call('GET',path,200)).data.entry;
   assert.deepEqual(current,{...old,title:'Changed',updatedAt:changed.updatedAt});
   assert.deepEqual((await call('GET','/api/catalog?limit=1',200)).data,{entries:[current],entryCount:2});
   assert.equal((await call('PATCH',path,200,manager,{title:'Changed'})).data.updatedAt,changed.updatedAt);
   const other=(await call('GET','/api/catalog/B',200)).data.entry;
   assert.equal(other.updatedAt,clockB);
   await call('PATCH',path,400,manager,{title:'',updatedAt:clockA});
   const profile='/api/profiles/P';
   const persisted=await checkNullableProfile(profile);
   docker('restart','app');await ready();
   assert.deepEqual((await call('GET',path,200)).data.entry,current);
   assert.deepEqual((await call('GET',profile,200)).data.entry,persisted);
  });
  console.log('S12_UPDATE_CLOCK_PASS '+JSON.stringify(row));save();
 }finally{if(started)try{docker('down','--volumes','--remove-orphans');}finally{rmSync(scratch,{recursive:true,force:true});}else rmSync(scratch,{recursive:true,force:true});}
}
assert.equal(report.results[0].irSha256,report.results[1].irSha256,'Backend IR drift');
