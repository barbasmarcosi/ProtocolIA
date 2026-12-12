import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
import {createServer as httpServer} from 'node:http';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/read-related-principal-s11';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={scope:'Composed root and related JWT membership; not RealWorld acceptance',results:[]};
const save=()=>writeFileSync(join(reports,'s11-related-principal.json'),JSON.stringify(report,null,2)+'\n');
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,checks:[],fullRealWorldApproval:false};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s11-related-principal-'+target+'-build.log'),log);assert.equal(build.status,0,log.slice(-3000));
 row.irSha256=hash(join(root,'protocolia-contract-ir.json'));
 const ui=JSON.parse(readFileSync(join(root,target==='nestjs'?'dist/static/protocolia-ui.json':'src/main/resources/static/protocolia-ui.json'),'utf8'));
 assert.deepEqual(ui.apiOnlyResources,['Author','CatalogEntry','EntryTag','Favorite','Follow','Tag']);
 assert.deepEqual(ui.resources.map(r=>r.entity.name),['Member','PrivateEntry']);
 const portable=exec(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root});
 assert.equal(portable.status,0,portable.stderr);
 const project='pia_public_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-public-')),envFile=join(scratch,'env');
 const issuer='https://issuer.protocolia.test',audience='protocolia-principal-read';
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...publicKey.export({format:'jwk'}),kid:'disposable-s11',alg:'RS256',use:'sig'};
 const jwks=httpServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({keys:[jwk]}));});
 const jwkPort=await port();await new Promise((ok,bad)=>jwks.once('error',bad).listen(jwkPort,'0.0.0.0',ok));
 const extra=join(scratch,'compose-extra.yaml');writeFileSync(extra,'services:\n  app:\n    extra_hosts:\n      - "host.docker.internal:host-gateway"\n');
 const env={PROTOCOLIA_AUTH_MODE:'jwt',PROTOCOLIA_JWT_ISSUER:issuer,PROTOCOLIA_JWT_AUDIENCE:audience,PROTOCOLIA_JWT_JWKS_URI:'http://host.docker.internal:'+jwkPort+'/jwks',PROTOCOLIA_JWT_ALLOW_TEST_HTTP:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ALLOW_DEMO_AUTH:'false',PROTOCOLIA_MANAGER_USERNAME:'catalog_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_READER_USERNAME:'catalog_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_HOST_PORT:String(await port())};
 writeFileSync(envFile,Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
 const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
 const docker=(...args)=>{const p=exec('docker',['compose','-f','compose.yaml','-f',extra,'--project-name',project,'--env-file',envFile,...args],{cwd:root,env:{...process.env,...env},timeout:600000});assert.equal(p.status,0,'Compose '+args[0]+' failed');return p.stdout.trim();};
 const contract=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
 const grants=[...new Set(contract.operations.map(o=>o.capability).filter(c=>c!=='public'))];
 const token=(sub,caps=[],overrides={})=>{const now=Math.floor(Date.now()/1000),enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
  const wire=enc({alg:'RS256',typ:'JWT',kid:jwk.kid})+'.'+enc({iss:issuer,aud:audience,sub,iat:now,exp:now+3600,protocolia_capabilities:caps,...overrides});
  return 'Bearer '+wire+'.'+sign('RSA-SHA256',Buffer.from(wire),privateKey).toString('base64url');};
 const basic=role=>role==='MANAGER'?token('ADMIN',grants):token('READER',grants.filter(c=>c.endsWith('.read')));
 const call=async(method,path,status,auth='',body)=>{const r=await fetch(base+path,{method,headers:{...(auth?{authorization:auth}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const raw=await r.text();assert.equal(r.status,status,method+' '+path+' '+raw.slice(0,200));return {data:r.ok&&raw?JSON.parse(raw):null,cache:r.headers.get('cache-control')};};
 const ready=async()=>{for(let i=0;i<120;i++){try{if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).ok)return;}catch{}await new Promise(r=>setTimeout(r,1000));}throw Error('Health not ready');};
 const check=async(id,fn)=>{try{await fn();row.checks.push({id,status:'PASS'});}catch(e){row.checks.push({id,status:'FAIL',reason:String(e.message).slice(0,400)});throw e;}finally{save();}};
 let started=false;
 try{
  started=true;docker('up','--detach','--build');await ready();
  const manager=basic('MANAGER'),reader=basic('READER');
  const link=(code,entryCode,tagCode)=>({code,entryCode,tagCode});
  const createLink=(code,entryCode,tagCode,status=201)=>call('POST','/api/entry-tags',status,manager,link(code,entryCode,tagCode));
  const a={title:'Published A',author:{displayName:'Alice',following:false},favoritesCount:0,favorited:false,tagList:['Blue','Green']},b={title:'Published B',author:{displayName:'Bob',following:false},favoritesCount:0,favorited:false,tagList:['Blue']};
  await check('membership_projection_and_protected_writes',async()=>{
   assert.deepEqual((await call('GET','/api/catalog',200)).data,{entries:[],entryCount:0});
   for(const [code,displayName] of [['AU1','Alice'],['AU2','Bob']])await call('POST','/api/authors',201,manager,{code,displayName,internalNote:'PRIVATE AUTHOR '+code});
   for(const [code,authorCode] of [['A','AU1'],['B','AU2']])await call('POST','/api/catalog',201,manager,{code,title:'Published '+code,authorCode});
   for(const [code,label] of [['T1','Blue'],['T2','Green'],['T3','Red'],['T4','Yellow']])await call('POST','/api/tags',201,manager,{code,label,internalNote:'PRIVATE '+code});
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:'Published A',author:{displayName:'Alice',following:false},favoritesCount:0,favorited:false,tagList:[]}});
   await call('POST','/api/entry-tags',401,'',link('L0','A','T1'));
   await call('POST','/api/entry-tags',403,reader,link('L0','A','T1'));
   await createLink('L2','A','T2');await createLink('L1','A','T1');await createLink('L3','B','T1');
   await call('GET','/api/entry-tags',401);await call('GET','/api/entry-tags/L1',401);
   assert.deepEqual((await call('GET','/api/entry-tags/L1',200,reader)).data,link('L1','A','T1'));
   assert.deepEqual((await call('GET','/api/tags/T1',200)).data,{tag:{label:'Blue'}});
   for(const auth of ['',reader,manager]){
    assert.deepEqual((await call('GET','/api/catalog/A',200,auth)).data,{entry:a});
    assert.deepEqual((await call('GET','/api/catalog?limit=1&offset=1',200,auth)).data,{entries:[b],entryCount:2});
   }
  });
  await check('junction_filter_and_full_membership',async()=>{
   assert.deepEqual((await call('GET','/api/catalog?author=Alice',200)).data,{entries:[a],entryCount:1});
   assert.deepEqual((await call('GET','/api/catalog?author=Alice&tag=Blue',200)).data,{entries:[a],entryCount:1});
   assert.deepEqual((await call('GET','/api/catalog?author=Bob&tag=Green',200)).data,{entries:[],entryCount:0});
   assert.deepEqual((await call('GET','/api/catalog?author=Alice&tag=Blue&offset=100',200)).data,{entries:[],entryCount:1});
   await call('GET','/api/catalog?author=Alice&author=Bob',400);
   await call('DELETE','/api/authors/AU1',409,manager);
   assert.deepEqual((await call('GET','/api/catalog?tag=Blue',200)).data,{entries:[a,b],entryCount:2});
   assert.deepEqual((await call('GET','/api/catalog?tag=Green',200)).data,{entries:[a],entryCount:1});
   assert.deepEqual((await call('GET','/api/catalog?tag=Blue&offset=100',200)).data,{entries:[],entryCount:2});
   assert.deepEqual((await call('GET','/api/catalog?tag=missing',200)).data,{entries:[],entryCount:0});
   assert.deepEqual((await call('GET','/api/catalog?tag='+encodeURIComponent("' OR 1=1 --"),200)).data,{entries:[],entryCount:0});
   for(const path of ['/api/catalog?tag=','/api/catalog?tag=Blue&tag=Green','/api/catalog?internalNote=x','/api/catalog/A?tag=Blue'])await call('GET',path,400);
  });
  await check('unique_pair_cardinality_and_restrict_delete',async()=>{
   await createLink('DUP','A','T1',409);await createLink('BAD','A','missing',400);
   await createLink('L4','A','T3');await createLink('L5','A','T4',409);
   await call('DELETE','/api/tags/T1',409,manager);await call('DELETE','/api/catalog/A',409,manager);
   await call('DELETE','/api/entry-tags/L4',204,manager);await createLink('L5','A','T4');
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{title:'Published A',author:{displayName:'Alice',following:false},favoritesCount:0,favorited:false,tagList:['Blue','Green','Yellow']}});
   assert.deepEqual((await call('GET','/api/catalog/B',200)).data,{entry:b});
   docker('restart','app');await ready();
   assert.deepEqual((await call('GET','/api/catalog?tag=Blue&limit=1&offset=1',200)).data,{entries:[b],entryCount:2});
   await call('GET','/api/entry-tags/L1',401);
  });
  await check('count_is_exact_private_scoped_and_transactional',async()=>{
   for(const code of ['M1','M2','M3','M4'])await call('POST','/api/members',201,manager,{code,secret:'PRIVATE '+code});
   const favorite=(code,entryCode,memberCode,status=201,auth=manager)=>call('POST','/api/favorites',status,auth,{code,entryCode,memberCode});
   await favorite('X','A','M1',401,'');await favorite('X','A','M1',403,reader);
   const aFull={...a,tagList:['Blue','Green','Yellow']};
   await favorite('F1','A','M1');await favorite('F2','A','M2');await favorite('F3','B','M1');
   await call('GET','/api/favorites',401);await call('GET','/api/members/M1',401);
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{...aFull,favoritesCount:2}});
   assert.deepEqual((await call('GET','/api/catalog?tag=Blue&author=Alice',200)).data,{entries:[{...aFull,favoritesCount:2}],entryCount:1});
   assert.deepEqual((await call('GET','/api/catalog?tag=Blue&limit=1&offset=1',200)).data,{entries:[{...b,favoritesCount:1}],entryCount:2});
   await favorite('DUP','A','M1',409);await favorite('BAD','A','absent',400);
   const raced=await Promise.all([['F4','M3'],['F5','M4']].map(async([code,memberCode])=>{const res=await fetch(base+'/api/favorites',{method:'POST',headers:{authorization:manager,'content-type':'application/json'},body:JSON.stringify({code,entryCode:'A',memberCode})});await res.text();return res.status;}));
   assert.deepEqual(raced.sort((a,b)=>a-b),[201,409]);
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{...aFull,favoritesCount:3}});
   await call('DELETE','/api/favorites/F1',204,manager);
   await call('DELETE','/api/members/M1',409,manager);
   for(const auth of ['',reader,manager])assert.deepEqual((await call('GET','/api/catalog/A',200,auth)).data,{entry:{...aFull,favoritesCount:2}});
   docker('restart','app');await ready();
   assert.deepEqual((await call('GET','/api/catalog/A',200)).data,{entry:{...aFull,favoritesCount:2}});
  });
  await check('verified_principal_membership',async()=>{
   // F3 survives on B, F2 survives on A; M1 no longer has A after F1 deletion.
   const A={...a,tagList:['Blue','Green','Yellow'],favoritesCount:2},B={...b,favoritesCount:1};
   const member1=token('M1'),member2=token('M2'),unknown=token('UNKNOWN');
   for(const [auth,expectedA,expectedB] of [['',false,false],[member1,false,true],[member2,true,false],[unknown,false,false]]){
    const result=await call('GET','/api/catalog/A',200,auth);
    assert.deepEqual(result.data,{entry:{...A,favorited:expectedA}});assert.equal(result.cache,'no-store');
    assert.deepEqual((await call('GET','/api/catalog?tag=Blue&author=Alice',200,auth)).data,{entries:[{...A,favorited:expectedA}],entryCount:1});
    assert.deepEqual((await call('GET','/api/catalog?tag=Blue&limit=1&offset=1',200,auth)).data,{entries:[{...B,favorited:expectedB}],entryCount:2});
   }
   await call('GET','/api/catalog/A',401,token('M2',[],{iss:'https://wrong.example'}));
   await call('GET','/api/catalog/A',401,token('M2',[],{exp:Math.floor(Date.now()/1000)-600}));
   await call('GET','/api/catalog/A',401,'Bearer invalid');
   await call('GET','/api/catalog/A',401,'Basic '+Buffer.from('M2:bad').toString('base64'));
   await call('GET','/api/catalog?subject=M2',400,member1);
   const forged=await fetch(base+'/api/catalog/A',{headers:{authorization:member1,'x-subject':'M2','x-user':'M2'}});
   assert.equal(forged.status,200);assert.deepEqual(await forged.json(),{entry:{...A,favorited:false}});
   await call('GET','/api/favorites',403,member2);
   await call('DELETE','/api/favorites/F2',204,manager);
   docker('restart','app');await ready();
   assert.deepEqual((await call('GET','/api/catalog/A',200,member2)).data,{entry:{...A,favoritesCount:1,favorited:false}});
  });
  await check('independent_root_and_related_principal_projections',async()=>{
   const A={...a,tagList:['Blue','Green','Yellow'],favoritesCount:1},B={...b,favoritesCount:1};
   const follow=(code,authorCode,memberCode,status=201)=>call('POST','/api/follows',status,manager,{code,authorCode,memberCode});
   // Restore M2 favorite on A and remove the surviving extra favorite first.
   const current=(await call('GET','/api/favorites',200,manager)).data.items;
   const extra=current.find(x=>x.entryCode==='A');assert.ok(extra);
   await call('DELETE','/api/favorites/'+extra.code,204,manager);
   await call('POST','/api/favorites',201,manager,{code:'RESTORED',entryCode:'A',memberCode:'M2'});
   await follow('FL1','AU1','M1');await follow('FL2','AU2','M2');await follow('DUP','AU1','M1',409);
   const M1=token('M1'),M2=token('M2');
   const expected=(entry,favorited,following)=>({...entry,favorited,author:{...entry.author,following}});
   for(const [auth,af,al,bf,bl] of [['',false,false,false,false],[M1,false,true,true,false],[M2,true,false,false,true],[token('UNKNOWN'),false,false,false,false]]){
    const one=await call('GET','/api/catalog/A',200,auth);assert.equal(one.cache,'no-store');
    assert.deepEqual(one.data,{entry:expected(A,af,al)});
    assert.deepEqual((await call('GET','/api/catalog?tag=Blue',200,auth)).data,{entries:[expected(A,af,al),expected(B,bf,bl)],entryCount:2});
    assert.deepEqual((await call('GET','/api/authors/AU1',200,auth)).data,{author:{displayName:'Alice',following:al,followersCount:1}});
   }
   await call('GET','/api/follows',401);await call('GET','/api/follows',403,M1);
   await call('GET','/api/catalog?following=true',400,M1);
   await call('DELETE','/api/follows/FL1',204,manager);
   docker('restart','app');await ready();
   assert.deepEqual((await call('GET','/api/catalog/A',200,M1)).data,{entry:expected(A,false,false)});
   assert.deepEqual((await call('GET','/api/catalog/A',200,M2)).data,{entry:expected(A,true,false)});
   assert.deepEqual((await call('GET','/api/authors/AU1',200,M1)).data,{author:{displayName:'Alice',following:false,followersCount:0}});
  });
  console.log('S11_RELATED_PRINCIPAL_PASS '+JSON.stringify(row));save();
 }finally{try{if(started)docker('down','--volumes','--remove-orphans');}finally{await new Promise(ok=>jwks.close(ok));rmSync(scratch,{recursive:true,force:true});}}
}
assert.equal(report.results[0].irSha256,report.results[1].irSha256,'Backend IR drift');
