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
const apps=resolve(outArg),reports=resolve(reportArg),candidate='examples/vnext/read-ordered-s13';
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const exec=(cmd,args,opts={})=>spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024,...opts});
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const report={scope:'Ordered public projections and contextual membership; not RealWorld acceptance',results:[]};
const save=()=>writeFileSync(join(reports,'s13-read-ordered.json'),JSON.stringify(report,null,2)+'\n');
const port=()=>new Promise((ok,bad)=>{const s=createServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?bad(e):ok(p));});});
for(const target of ['nestjs','modular-spring']){
 const root=join(apps,target),row={target,checks:[],fullRealWorldApproval:false};report.results.push(row);save();
 const build=exec('npm',['run','app:build','--',candidate,'--target',target,'--out',root,'--passport']);
 const log=(build.stdout??'')+'\n'+(build.stderr??'')+(build.error?'\n'+String(build.error):'');
 writeFileSync(join(reports,'s13-read-ordered-'+target+'-build.log'),log);assert.equal(build.status,0,log.slice(-3000));
 row.irSha256=hash(join(root,'protocolia-contract-ir.json'));
 const ui=JSON.parse(readFileSync(join(root,target==='nestjs'?'dist/static/protocolia-ui.json':'src/main/resources/static/protocolia-ui.json'),'utf8'));
 assert.deepEqual(ui.apiOnlyResources,['Article','Author','EntryTag','Favorite','Follow','Station','Tag']);
 assert.deepEqual(ui.resources.map(r=>r.entity.name),['Member']);
 const portable=exec(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root});
 assert.equal(portable.status,0,portable.stderr);
 const project='pia_public_'+randomBytes(8).toString('hex'),scratch=mkdtempSync(join(tmpdir(),'pia-public-')),envFile=join(scratch,'env');
 const issuer='https://issuer.protocolia.test',audience='protocolia-principal-read';
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const jwk={...publicKey.export({format:'jwk'}),kid:'disposable-s13',alg:'RS256',use:'sig'};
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
  const manager=basic('MANAGER');
  const post=async (resource,body,status=201)=>(await call('POST','/api/'+resource,status,manager,body)).data;
  const get=async (path,auth='')=>(await call('GET','/api/'+path,200,auth)).data;
  await check('numeric_order_ties_filtered_count_and_declared_default',async()=>{
   const rows=[['A','south',5],['C','south',20],['B','south',20],['D','north',80]]
    .map(([code,region,elevation])=>({code,region,elevation}));
   for(const row of rows)await post('stations',row);
   const [a,c,b,d]=rows;
   assert.deepEqual(await get('stations'),{stations:[d,b],total:4});
   assert.deepEqual(await get('stations?region=south'),{stations:[b,c],total:3});
   assert.deepEqual(await get('stations?region=south&offset=1&limit=1'),{stations:[c],total:3});
   assert.deepEqual(await get('stations?region=south&offset=2'),{stations:[a],total:3});
   assert.deepEqual(await get('stations?region=south&offset=3'),{stations:[],total:3});
   for(const suffix of ['?region=','?region=x&region=y','?sort=code','?elevation=5','/A?region=north'])
    await call('GET','/api/stations'+suffix,400);
  });
  const alice={username:'Alice',bio:null,image:'avatar'},bob={username:'Bob',bio:'Bio',image:null};
  const member=token('M1'),other=token('M2');
  const summaries=[];
  await check('newest_first_detail_summary_and_closed_author_shape',async()=>{
   for(const [code,person] of [['AU1',alice],['AU2',bob]])await post('authors',{code,...person,internalNote:'hidden'});
   for(const [slug,authorCode] of [['A','AU1'],['Z','AU2']]){
    await new Promise(r=>setTimeout(r,25));
    const input={slug,authorCode,title:'Title '+slug,description:'Intro '+slug,body:'Full '+slug};
    const {createdAt,updatedAt}=await post('articles',input);
    assert.equal(createdAt,updatedAt);assert.match(createdAt,/Z$/);
    const summary={slug,title:input.title,description:input.description,createdAt,updatedAt,
     author:{...(authorCode==='AU1'?alice:bob),following:false},tagList:[],favoritesCount:0,favorited:false};
    assert.deepEqual(await get('articles/'+slug),{article:{...summary,body:input.body}});
    summaries.unshift(summary);
   }
   assert.ok(summaries[0].createdAt>summaries[1].createdAt);
   assert.deepEqual(await get('articles'),{articles:summaries,articlesCount:2});
   assert.deepEqual(await get('articles?offset=1&limit=1'),{articles:[summaries[1]],articlesCount:2});
  });
  const [z,a]=summaries;
  await check('ordered_filters_counts_nullable_profile_and_verified_subject',async()=>{
   for(const [code,label] of [['T1','Red'],['T2','Blue']])await post('tags',{code,label,internalNote:'hidden'});
   assert.deepEqual(await get('tags'),{tags:[{label:'Blue'},{label:'Red'}],tagCount:2});
   assert.deepEqual(await get('tags?label=Red'),{tags:[{label:'Red'}],tagCount:1});
   for(const entryCode of ['A','Z'])await post('entry-tags',{code:'L'+entryCode,entryCode,tagCode:'T2'});
   for(const summary of summaries)summary.tagList=['Blue'];
   for(const code of ['M1','M2'])await post('members',{code,secret:'private'});
   await post('favorites',{code:'F',entryCode:'A',memberCode:'M1'});
   await post('follows',{code:'FL',authorCode:'AU2',memberCode:'M1'});
   a.favoritesCount=1;
   const following={...z.author,following:true};
   assert.deepEqual(await get('authors?name=Bob',member),{authors:[{...following,followersCount:1}],authorCount:1});
   assert.deepEqual(await get('articles?tag=Blue',member),{articles:[{...z,author:following},{...a,favorited:true}],articlesCount:2});
   assert.deepEqual(await get('articles?tag=Blue&author=Alice',member),{articles:[{...a,favorited:true}],articlesCount:1});
   assert.deepEqual(await get('articles?tag=Blue&offset=2',member),{articles:[],articlesCount:2});
   for(const auth of ['',other])assert.deepEqual(await get('articles',auth),{articles:summaries,articlesCount:2});
   for(const query of ['?body=x','?authorCode=AU1','?subject=M1','?order=asc','?following=true'])await call('GET','/api/articles'+query,400,member);
   await call('GET','/api/articles',401,token('M1',[],{iss:'https://other.example'}));
  });
  await check('complete_scalar_array_over_fifty_preserves_filter_and_total',async()=>{
   // An article filter selects rows, never a subset of the tags on each row.
   const codes=Array.from({length:52},(_,i)=>'X'+String(i).padStart(2,'0'));
   for(let start=0;start<codes.length;start+=4){
    await Promise.all(codes.slice(start,start+4).map(async code=>{
     await post('tags',{code,label:'Label'+code,internalNote:'hidden'});
     await post('entry-tags',{code:'L'+code,entryCode:'A',tagCode:code});
    }));
   }
   a.tagList.push(...codes.map(code=>'Label'+code));
   await post('entry-tags',{code:'DUP',entryCode:'A',tagCode:'X51'},409);
   await call('GET','/api/entry-tags',401);
   await call('DELETE','/api/tags/X51',409,manager);
   assert.deepEqual(await get('articles?tag=LabelX51',member),{articles:[{...a,favorited:true}],articlesCount:1});
   assert.deepEqual(await get('articles?tag=Blue&limit=1&offset=1'),{articles:[a],articlesCount:2});
   assert.deepEqual(await get('articles/A'),{article:{...a,body:'Full A'}});
   await call('DELETE','/api/entry-tags/LX51',204,manager);
   a.tagList.pop();
   assert.deepEqual(await get('articles?tag=LabelX51'),{articles:[],articlesCount:0});
  });
  await check('patch_preserves_links_creation_order_and_context_after_restart',async()=>{
   const path='/api/articles/A',edit={title:'Edited'};
   await call('PATCH',path,401,'',edit);await call('PATCH',path,403,member,edit);
   for(const key of ['createdAt','authorCode','tagList','favoritesCount'])await call('PATCH',path,400,manager,{...edit,[key]:'forged'});
   const changed=(await call('PATCH',path,200,manager,edit)).data;
   assert.equal(changed.createdAt,a.createdAt);assert.ok(changed.updatedAt>z.createdAt);
   Object.assign(a,{...edit,updatedAt:changed.updatedAt});
   await post('favorites',{code:'DUP',entryCode:'A',memberCode:'M1'},409);
   await call('DELETE',path,409,manager);
   docker('restart','app');await ready();
   assert.deepEqual(await get('articles'),{articles:summaries,articlesCount:2});
   assert.deepEqual(await get('articles/A',member),{article:{...a,body:'Full A',favorited:true}});
   assert.deepEqual(await get('articles?tag=Blue&limit=1',member),{articles:[{...z,author:{...z.author,following:true}}],articlesCount:2});
  });
  await check('frozen_slug_length_and_link_reference_boundary',async()=>{
   const slug='s'.repeat(120);
   const input={slug,title:'Boundary',description:'Intro',body:'Details',authorCode:'AU1'};
   await post('articles',{...input,slug:slug+'s'},400);
   await post('articles',input);
   await post('entry-tags',{code:'BOUND',entryCode:slug,tagCode:'T1'});
   await post('favorites',{code:'BOUND',entryCode:slug,memberCode:'M1'});
   const {article}=await get('articles/'+slug,member);
   assert.equal(article.slug,slug);assert.equal(article.favorited,true);
   assert.deepEqual(article.tagList,['Red']);
   assert.equal((await get('articles?tag=Red')).articlesCount,1);
  });
  console.log('S13_READ_ORDERED_PASS '+JSON.stringify(row));save();
 }finally{try{if(started)docker('down','--volumes','--remove-orphans');}finally{await new Promise(ok=>jwks.close(ok));rmSync(scratch,{recursive:true,force:true});}}
}
assert.equal(report.results[0].irSha256,report.results[1].irSha256,'Backend IR drift');
