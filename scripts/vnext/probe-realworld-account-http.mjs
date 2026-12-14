// S26 acceptance probe: local accounts (sign-up, sign-in, current account,
// token sessions, revocation) and owner-private rows bound to the account.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-realworld-account-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const contextual=ir.namespace==='LocalAccountRelatedRead';
assert.ok(contextual||ir.namespace==='RealWorldAccount');
const project='pia_account_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-account-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'acct_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'acct_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const sql=q=>docker('exec','-T','db','psql','-At','-U','protocolia','-d','protocolia','-c',q).trim();
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  for(let i=0;;i++){const a=new AbortController(),t=setTimeout(()=>a.abort(),2000);try{if((await fetch(base+'/health',{signal:a.signal})).ok)break;}catch{}finally{clearTimeout(t);}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  async function call(method,path,status,body,token,scheme='Token'){
    const r=await fetch(base+path,{method,headers:{...(token?{Authorization:scheme+' '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},
      ...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    assert.equal(r.status,status,method+' '+path+' '+text.slice(0,200));
    return text?JSON.parse(text):null;
  }
  const register=(u,status=201)=>call('POST','/api/users',status,{user:u});
  const invalid=body=>{assert.deepEqual(Object.keys(body),['errors']);assert.ok(Object.keys(body.errors).length);for(const v of Object.values(body.errors))assert.ok(Array.isArray(v)&&v.length&&v.every(x=>typeof x==='string'));};
  const user=(await register({username:'ana',email:'ana@example.test',password:'correct horse 1'})).user;
  function assertUser(u,name,email){assert.deepEqual(Object.keys(u).sort(),['bio','email','image','token','username']);assert.deepEqual([u.username,u.email,u.bio,u.image],[name,email,null,null]);assert.match(u.token,/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);}
  assertUser(user,'ana','ana@example.test');
  invalid(await register({username:'ana',email:'another@example.test',password:'correct horse 2'},409));
  invalid(await register({username:'bob',email:'ana@example.test',password:'correct horse 2'},409));
  invalid(await register({username:'bob',email:'bob@example.test',password:'short'},422));
  invalid(await register({username:'bob',email:'bob@example.test',password:'correct horse 2',bio:'not in DTO'},422));
  invalid(await call('POST','/api/users',422,{username:'bob',email:'bob@example.test',password:'correct horse 2'}));
  assert.equal(sql("SELECT count(*) FROM member"),'1');
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential"),'1');
  invalid(await call('POST','/api/users/login',422,{user:{email:'ana@example.test'}}));
  await call('POST','/api/users/login',401,{user:{email:'ana@example.test',password:'wrong password'}});
  const signed=(await call('POST','/api/users/login',200,{user:{email:'ana@example.test',password:'correct horse 1'}})).user;
  assertUser(signed,'ana','ana@example.test');
  assertUser((await call('GET','/api/user',200,undefined,signed.token)).user,'ana','ana@example.test');
  invalid(await call('GET','/api/user?extra=1',422,undefined,signed.token));
  await call('GET','/api/user',401);await call('GET','/api/user',401,undefined,signed.token,'Bearer');
  const parts=signed.token.split('.');
  const forged=JSON.parse(Buffer.from(parts[1],'base64url').toString());forged.sub='acct_manager';
  await call('GET','/api/user',401,undefined,parts[0]+'.'+Buffer.from(JSON.stringify(forged)).toString('base64url')+'.'+parts[2]);
  // Same username as a configured administrative identity must not mint a local token.
  const manager=(await register({username:env.PROTOCOLIA_MANAGER_USERNAME,email:'manager@example.test',password:'a distinct local password'})).user;
  assertUser(manager,env.PROTOCOLIA_MANAGER_USERNAME,'manager@example.test');
  const basic=Buffer.from(env.PROTOCOLIA_MANAGER_USERNAME+':'+env.PROTOCOLIA_MANAGER_PASSWORD).toString('base64');
  await call('GET','/api/user',401,undefined,basic,'Basic');
  for(const path of ['/api/members','/api/members/ana','/api/users','/api/users/ana'])await call('GET',path,404,undefined,basic,'Basic');
  const before=sql("SELECT id FROM member WHERE username='ana'");
  assert.match(before,/^[0-9a-f-]{36}$/);
  const update=(u,status=200,token=signed.token)=>call('PUT','/api/user',status,{user:u},token);
  invalid(await update({id:before},422));
  invalid(await update({email:'manager@example.test',password:'replacement pass 123'},409));
  await call('POST','/api/users/login',200,{user:{email:'ana@example.test',password:'correct horse 1'}});
  const changed=(await update({username:'ana-new',email:'ana-new@example.test',bio:'updated',image:'https://example.test/a.png',password:'replacement pass 123'})).user;
  assert.deepEqual(Object.keys(changed).sort(),['bio','email','image','token','username']);
  assert.deepEqual([changed.username,changed.email,changed.bio,changed.image],['ana-new','ana-new@example.test','updated','https://example.test/a.png']);
  assert.equal(sql("SELECT id FROM member WHERE username='ana-new'"),before);
  assert.equal((await call('GET','/api/user',200,undefined,signed.token)).user.username,'ana-new');
  assert.equal((await update({bio:null})).user.bio,null);
  await call('POST','/api/users/login',401,{user:{email:'ana@example.test',password:'correct horse 1'}});
  await call('POST','/api/users/login',401,{user:{email:'ana-new@example.test',password:'correct horse 1'}});
  assert.equal((await call('POST','/api/users/login',200,{user:{email:'ana-new@example.test',password:'replacement pass 123'}})).user.username,'ana-new');
  await call('PUT','/api/user',401,{user:{username:'stolen'}},basic,'Basic');
  assert.equal((await call('GET','/api/user',200,undefined,manager.token)).user.username,env.PROTOCOLIA_MANAGER_USERNAME);
  const profile=async(name,token)=>{const r=await call('GET','/api/profiles/'+name,200,undefined,token);assert.deepEqual(Object.keys(r),['profile']);assert.deepEqual(Object.keys(r.profile).sort(),['bio','following','image','username']);return r.profile;};
  const followPath='/api/profiles/'+env.PROTOCOLIA_MANAGER_USERNAME+'/follow';
  assert.equal((await profile(env.PROTOCOLIA_MANAGER_USERNAME)).following,false);
  assert.equal((await profile(env.PROTOCOLIA_MANAGER_USERNAME,signed.token)).following,false);
  await call('POST',followPath,401);await call('POST',followPath,401,undefined,basic,'Basic');
  await call('GET','/api/profiles/missing',404);
  await call('GET','/api/profiles/'+env.PROTOCOLIA_MANAGER_USERNAME,401,undefined,basic,'Basic');
  await call('GET','/api/profiles/'+env.PROTOCOLIA_MANAGER_USERNAME,401,undefined,'invalid.token.value');
  invalid(await call('GET','/api/profiles/'+env.PROTOCOLIA_MANAGER_USERNAME+'?subject=ana',422));
  await call('POST','/api/profiles/missing/follow',404,undefined,signed.token);
  for(let i=0;i<2;i++)assert.equal((await call('POST',followPath,200,undefined,signed.token)).profile.following,true);
  assert.equal(sql("SELECT count(*) FROM protocolia_account_relation_follow"),'1');
  assert.equal((await profile(env.PROTOCOLIA_MANAGER_USERNAME,signed.token)).following,true);
  assert.equal((await profile(env.PROTOCOLIA_MANAGER_USERNAME)).following,false);
  assert.equal((await profile('ana-new',manager.token)).following,false);
  if(contextual){
    const authorKey=sql("SELECT id FROM member WHERE username='acct_manager'");
    assert.match(authorKey,/^[0-9a-f-]{36}$/);
    const description='Initial description';
    const create=(title,token=manager.token,extra={},status=201,desc=description)=>call('POST','/api/catalog',status,{entry:{title,description:desc,...extra}},token);
    const edit=(slug,entry,token=manager.token,status=200)=>call('PUT','/api/catalog/'+slug,status,{entry},token);
    const author=following=>({username:env.PROTOCOLIA_MANAGER_USERNAME,bio:null,image:null,following});
    let createdAt,updatedAt;const tagList=['zeta','alpha'];
    const expected=(slug,title,desc,following,favorited=false,favoritesCount=0)=>({entry:{slug,title,description:desc,createdAt,updatedAt,tagList,favorited,favoritesCount,author:author(following)}});
    const clock=value=>{assert.match(value,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);assert.ok(Number.isFinite(Date.parse(value)));};
    await call('POST','/api/catalog',401,{entry:{title:'A public entry',description}},basic,'Basic');
    await create('A public entry',signed.token,{authorKey},400);
    await create('A public entry',signed.token,{code:authorKey},400);
    await create('A public entry',signed.token,{slug:'spoof'},400);
    await create('!!!',manager.token,{},400);
    await call('POST','/api/catalog',400,{title:'Unwrapped',description},manager.token);
    await call('POST','/api/catalog',400,{entry:{title:'Missing description'}},manager.token);
    await create('A public entry',manager.token,{createdAt:'2020-01-01T00:00:00Z'},400);
    for(const invalid of [null,'tag',[''],['  '],['\t\n'],['x','x'],['x'.repeat(41)],Array.from({length:11},(_,i)=>String(i))])await create('Invalid tags',manager.token,{tagList:invalid},400);
    assert.equal(sql('SELECT count(*) FROM pia_tags_catalog_entry'),'0');
    assert.deepEqual(await call('GET','/api/catalog-tags',200),{labels:[]});
    await call('GET','/api/catalog-tags?unexpected=1',400);
    const made=await create('A public entry',manager.token,{tagList});({createdAt,updatedAt}=made.entry);clock(createdAt);assert.equal(createdAt,updatedAt);
    assert.deepEqual(made,expected('a-public-entry','A public entry',description,false));
    const code=sql("SELECT code FROM catalog_entry WHERE slug='a-public-entry'");assert.match(code,/^[0-9a-f-]{36}$/);
    assert.equal(sql("SELECT author_key FROM catalog_entry WHERE slug='a-public-entry'"),authorKey);
    assert.equal(sql("SELECT string_agg(tag,',' ORDER BY position) FROM pia_tag_link_catalog_entry WHERE resource_id='"+code+"'"),'zeta,alpha');
    assert.throws(()=>sql("INSERT INTO pia_tag_link_catalog_entry(resource_id,tag,position) VALUES ('"+code+"','alpha',10)"),/constraint/i);
    assert.throws(()=>sql("UPDATE catalog_entry SET slug='mismatch' WHERE slug='a-public-entry'"),/check constraint/i);
    await call('GET','/api/catalog/'+code,404);
    const note=(slug,token,body,status=201)=>call('POST','/api/catalog/'+slug+'/notes',status,{note:body},token);
    const notes=(slug,token,status=200)=>call('GET','/api/catalog/'+slug+'/notes',status,undefined,token);
    const removeNote=(slug,id,token,status=204)=>call('DELETE','/api/catalog/'+slug+'/notes/'+id,status,undefined,token);
    assert.deepEqual(await notes('a-public-entry'),{notes:[]});await notes('missing',undefined,404);
    await note('a-public-entry',undefined,{body:'Anonymous'},401);
    await note('missing',signed.token,{body:'Missing'},404);
    for(const body of [{},{body:''},{body:'x'.repeat(501)},{body:'forged',authorKey},{body:'forged',id:1},{body:null}])await note('a-public-entry',signed.token,body,400);
    const authored=(await note('a-public-entry',manager.token,{body:'First note'})).note;
    const ownNote=(await note('a-public-entry',signed.token,{body:'Second note'})).note;
    for(const n of [authored,ownNote]){assert.ok(Number.isInteger(n.id)&&n.id>0);clock(n.createdAt);assert.equal(n.createdAt,n.updatedAt);}
    assert.notEqual(authored.id,ownNote.id);
    assert.deepEqual(authored.author,author(false));
    assert.deepEqual((await notes('a-public-entry',signed.token)).notes[0],{...authored,author:author(true)});
    assert.deepEqual((await notes('a-public-entry')).notes.map(x=>x.id),[authored.id,ownNote.id]);
    await removeNote('a-public-entry',authored.id,undefined,401);
    await removeNote('a-public-entry',authored.id,signed.token,404);
    assert.deepEqual(await call('GET','/api/catalog/a-public-entry',200),expected('a-public-entry','A public entry',description,false));
    await removeNote('a-public-entry',ownNote.id,manager.token,404);
    await removeNote('a-public-entry','invalid',signed.token,400);
    await removeNote('a-public-entry',0,signed.token,400);
    await removeNote('missing',ownNote.id,signed.token,404);
    await removeNote('a-public-entry',ownNote.id,signed.token);
    await removeNote('a-public-entry',ownNote.id,signed.token,404);
    const retained=(await note('a-public-entry',signed.token,{body:'Keep until account deletion'})).note;
    assert.deepEqual((await notes('a-public-entry')).notes.map(x=>x.id),[authored.id,retained.id]);
    const favorite=(method,slug,token,status=200,body)=>call(method,'/api/catalog/'+slug+'/favorite',status,body,token);
    await favorite('POST','a-public-entry',undefined,401);
    await favorite('POST','missing',signed.token,404);
    await favorite('POST','a-public-entry',signed.token,400,{sourceId:authorKey});
    for(const result of await Promise.all(Array.from({length:4},()=>favorite('POST','a-public-entry',signed.token))))assert.deepEqual(result,expected('a-public-entry','A public entry',description,true,true,1));
    assert.equal(sql('SELECT count(*) FROM pia_membership_catalog_entry_favorite'),'1');
    assert.deepEqual(await call('GET','/api/catalog/a-public-entry',200),expected('a-public-entry','A public entry',description,false,false,1));
    assert.deepEqual(await favorite('POST','a-public-entry',manager.token),expected('a-public-entry','A public entry',description,false,true,2));
    assert.deepEqual(await favorite('DELETE','a-public-entry',signed.token),expected('a-public-entry','A public entry',description,true,false,1));
    assert.deepEqual(await favorite('DELETE','a-public-entry',signed.token),expected('a-public-entry','A public entry',description,true,false,1));
    assert.deepEqual(await favorite('DELETE','a-public-entry',manager.token),expected('a-public-entry','A public entry',description,false,false,0));
    assert.equal(sql('SELECT count(*) FROM pia_membership_catalog_entry_favorite'),'0');
    await create('A PUBLIC entry',signed.token,{tagList:['must-not-exist']},409);
    assert.equal(sql("SELECT count(*) FROM pia_tags_catalog_entry WHERE tag='must-not-exist'"),'0');
    await edit('a-public-entry',{title:'Not yours',description:'Not yours'},signed.token,404);
    await call('DELETE','/api/catalog/a-public-entry',404,undefined,signed.token);
    await edit('a-public-entry',{},manager.token,400);
    await edit('a-public-entry',{description:null},manager.token,400);
    await edit('a-public-entry',{authorKey},manager.token,400);
    await edit('a-public-entry',{slug:'forged'},manager.token,400);
    await edit('a-public-entry',{tagList:['spoof']},manager.token,400);
    await edit('a-public-entry',{updatedAt:'2020-01-01T00:00:00Z'},manager.token,400);
    await edit('a-public-entry',{title:'New title',description:'x'.repeat(401)},manager.token,400);
    assert.deepEqual(await call('GET','/api/catalog/a-public-entry',200),expected('a-public-entry','A public entry',description,false));
    assert.deepEqual(await call('GET','/api/catalog/a-public-entry',200,undefined,signed.token),expected('a-public-entry','A public entry',description,true));
    assert.deepEqual(await call('GET','/api/catalog?limit=1&offset=0',200,undefined,signed.token),{entries:[expected('a-public-entry','A public entry',description,true).entry],entryCount:1});
    await call('GET','/api/catalog/a-public-entry',401,undefined,basic,'Basic');
    await call('GET','/api/catalog/a-public-entry',401,undefined,'invalid.token.value');
    await new Promise(r=>setTimeout(r,25));
    const other=await create('Reserved slug',signed.token,{tagList:['alpha','beta']});
    assert.deepEqual(other.entry.tagList,['alpha','beta']);
    const stream=(token,status=200,query='')=>call('GET','/api/catalog/stream'+query,status,undefined,token);
    await stream(undefined,401);await call('GET','/api/catalog/stream',401,undefined,basic,'Basic');
    assert.deepEqual(await stream(manager.token),{entries:[],entryCount:0});
    const followed=await stream(signed.token);assert.deepEqual(followed.entries.map(x=>x.slug),['a-public-entry']);assert.equal(followed.entryCount,1);
    assert.equal((await stream(signed.token)).entries[0].author.following,true);
    assert.deepEqual(await stream(signed.token,200,'?limit=1&offset=1'),{entries:[],entryCount:1});
    await stream(signed.token,400,'?author=ana-new');
    await create('Stream',manager.token,{},400);
    assert.deepEqual(await call('GET','/api/catalog-tags',200),{labels:['alpha','beta','zeta']});
    await removeNote('reserved-slug',retained.id,signed.token,404);
    assert.deepEqual(await notes('reserved-slug'),{notes:[]});
    await favorite('POST','a-public-entry',signed.token);
    const list=(query,token)=>call('GET','/api/catalog?'+query,200,undefined,token);
    const slugs=p=>p.entries.map(x=>x.slug);
    const page=await list('tag=alpha&limit=1');
    assert.deepEqual(slugs(page),['reserved-slug']);assert.equal(page.entryCount,2);
    const second=await list('tag=alpha&limit=1&offset=1');
    assert.deepEqual(slugs(second),['a-public-entry']);assert.equal(second.entryCount,2);
    const absent=await list('tag=missing');assert.deepEqual(absent,{entries:[],entryCount:0});
    assert.deepEqual(slugs(await list('tag=zeta')),['a-public-entry']);
    assert.deepEqual(slugs(await list('author=ana-new')),['reserved-slug']);
    assert.deepEqual(slugs(await list('favorited=ana-new')),['a-public-entry']);
    assert.deepEqual(slugs(await list('tag=alpha&author='+encodeURIComponent(env.PROTOCOLIA_MANAGER_USERNAME)+'&favorited=ana-new')),['a-public-entry']);
    assert.deepEqual(await list('tag=beta&favorited=ana-new'),{entries:[],entryCount:0});
    assert.equal((await list('favorited=ana-new')).entries[0].favorited,false);
    assert.equal((await list('favorited=ana-new',signed.token)).entries[0].favorited,true);
    for(const query of ['tag=','tag='+('x'.repeat(41)),'tag=alpha&tag=beta','unknown=1'])
      await call('GET','/api/catalog?'+query,400);
    assert.deepEqual(await list('tag='+encodeURIComponent("x' OR 1=1 --")),{entries:[],entryCount:0});
    await favorite('DELETE','a-public-entry',signed.token);
    assert.equal(sql("SELECT count(*) FROM pia_tags_catalog_entry WHERE tag='alpha'"),'1');
    assert.equal((await create('No tags',signed.token)).entry.tagList.length,0);
    await call('DELETE','/api/catalog/no-tags',204,undefined,signed.token);
    await edit('a-public-entry',{title:'Reserved slug',description:'Must roll back'},manager.token,409);
    assert.equal(sql("SELECT code FROM catalog_entry WHERE slug='a-public-entry'"),code);
    assert.equal(sql("SELECT description FROM catalog_entry WHERE slug='a-public-entry'"),description);
    await call('DELETE','/api/catalog/reserved-slug',204,undefined,signed.token);
    assert.deepEqual(await call('GET','/api/catalog-tags',200),{labels:['alpha','zeta']});
    assert.deepEqual(await edit('a-public-entry',{description}),expected('a-public-entry','A public entry',description,false));
    // An effective change advances the DB clock; no-op and failed writes preserve it.
    await new Promise(r=>setTimeout(r,25));
    const changed=await edit('a-public-entry',{description:'Only description changed'});clock(changed.entry.updatedAt);assert.ok(changed.entry.updatedAt>updatedAt);updatedAt=changed.entry.updatedAt;
    assert.deepEqual(changed,expected('a-public-entry','A public entry','Only description changed',false));
    await new Promise(r=>setTimeout(r,25));
    const both=await edit('a-public-entry',{title:'Renamed entry',description:'Both changed'});assert.ok(both.entry.updatedAt>updatedAt);updatedAt=both.entry.updatedAt;
    assert.deepEqual(both,expected('renamed-entry','Renamed entry','Both changed',false));
    sql("UPDATE catalog_entry SET created_at='2000-01-01',updated_at='2000-01-01' WHERE slug='renamed-entry'");
    assert.deepEqual(await call('GET','/api/catalog/renamed-entry',200),expected('renamed-entry','Renamed entry','Both changed',false));
    await call('GET','/api/catalog/a-public-entry',404);
    assert.equal(sql("SELECT code FROM catalog_entry WHERE slug='renamed-entry'"),code);
    assert.deepEqual(await call('GET','/api/catalog/renamed-entry',200),expected('renamed-entry','Renamed entry','Both changed',false));
    await notes('a-public-entry',undefined,404);
    assert.deepEqual((await notes('renamed-entry')).notes.map(x=>x.id),[authored.id,retained.id]);
    const favoriteResponse=await favorite('POST','renamed-entry',signed.token);
    assert.deepEqual(favoriteResponse,expected('renamed-entry','Renamed entry','Both changed',true,true,1));
    assert.equal(sql("SELECT target_id FROM pia_membership_catalog_entry_favorite"),code);
  }
  const renamed=(await update({username:'renamed-target'},200,manager.token)).user;
  assert.equal(renamed.username,'renamed-target');
  await call('GET','/api/profiles/'+env.PROTOCOLIA_MANAGER_USERNAME,404);
  assert.equal((await profile('renamed-target',signed.token)).following,true);
  if(contextual){const result=await call('GET','/api/catalog/renamed-entry',200,undefined,signed.token);assert.deepEqual(result.entry.author,{username:'renamed-target',bio:null,image:null,following:true});}
  for(let i=0;i<2;i++)assert.equal((await call('DELETE','/api/profiles/renamed-target/follow',200,undefined,signed.token)).profile.following,false);
  assert.equal(sql("SELECT count(*) FROM protocolia_account_relation_follow"),'0');
  await call('POST','/api/profiles/renamed-target/follow',200,undefined,signed.token);
  sql("DELETE FROM member WHERE username='ana-new'");
  assert.equal(sql("SELECT count(*) FROM protocolia_account_relation_follow"),'0');
  if(contextual){
    assert.equal(sql('SELECT count(*) FROM pia_membership_catalog_entry_favorite'),'0');
    assert.equal(sql('SELECT count(*) FROM pia_child_catalog_entry_note'),'1');
    const result=await call('GET','/api/catalog/renamed-entry',200);assert.equal(result.entry.favoritesCount,0);assert.equal(result.entry.favorited,false);
    await call('POST','/api/catalog/renamed-entry/favorite',200,undefined,manager.token);
    assert.equal(sql('SELECT count(*) FROM pia_membership_catalog_entry_favorite'),'1');
  }
  await call('GET','/api/user',401,undefined,signed.token);
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential"),'1');
  if(contextual){
    assert.equal(sql("SELECT count(*) FROM catalog_entry WHERE slug='renamed-entry'"),'1');
    await call('DELETE','/api/catalog/renamed-entry',204,undefined,manager.token);
    assert.equal(sql('SELECT count(*) FROM pia_tag_link_catalog_entry'),'0');
    assert.deepEqual(await call('GET','/api/catalog-tags',200),{labels:[]});
    assert.equal(sql('SELECT count(*) FROM pia_tags_catalog_entry'),'3');
    assert.equal(sql('SELECT count(*) FROM pia_child_catalog_entry_note'),'0');
    assert.equal(sql('SELECT count(*) FROM pia_membership_catalog_entry_favorite'),'0');
    await call('GET','/api/catalog/renamed-entry',404);
  }
  console.log((contextual?'LOCAL_ACCOUNT_RELATED_READ_PASS ':'REALWORLD_ACCOUNT_EDGE_PASS ')+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
