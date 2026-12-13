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

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-account-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'AccountNotes');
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
  const ana=await register({username:'ana',email:'ana@example.test',password:'correct horse 1',bio:'hi'});
  assert.deepEqual(Object.keys(ana),['user']);
  assert.deepEqual(Object.keys(ana.user).sort(),['bio','email','token','username']);       // never the password
  assert.match(ana.user.token,/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const bob=(await register({username:'bob',email:'bob@example.test',password:'another pass 2'})).user;
  // Stored: a salted PBKDF2 hash per account, never the password.
  const hashes=sql("SELECT password_hash FROM protocolia_account_credential ORDER BY account_id").split('\n');
  assert.equal(hashes.length,2);
  for(const h of hashes)assert.match(h,/^pbkdf2-sha256\$600000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.notEqual(hashes[0].split('$')[2],hashes[1].split('$')[2]);
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential WHERE password_hash LIKE '%correct horse%'"),'0');
  // Refusals before anything is stored.
  await register({username:'ana',email:'ana2@example.test',password:'whatever 123'},409);
  await register({username:'ana3',email:'ana@example.test',password:'whatever 123'},409);
  await register({username:'cy',email:'cy@example.test',password:'short'},400);
  await register({username:'cy',email:'cy@example.test'},400);
  await call('POST','/api/users',400,{username:'cy',email:'cy@example.test',password:'whatever 123'});      // no envelope
  await register({username:'cy',email:'cy@example.test',password:'whatever 123',admin:true},400);
  assert.equal(sql("SELECT count(*) FROM member WHERE username IN ('ana3','cy')"),'0');
  // Sign-in.
  const login=(email,password,status=200)=>call('POST','/api/users/login',status,{user:{email,password}});
  await login('ana@example.test','wrong password',401);
  await login('nobody@example.test','correct horse 1',401);
  await call('POST','/api/users/login',400,{user:{email:'ana@example.test'}});
  const signed=(await login('ana@example.test','correct horse 1')).user;
  assert.deepEqual([signed.username,signed.email,signed.bio],['ana','ana@example.test','hi']);
  // Current account with the declared scheme; any other credential is refused.
  const me=(await call('GET','/api/user',200,undefined,signed.token)).user;
  assert.equal(me.username,'ana');assert.match(me.token,/\./);
  await call('GET','/api/user',401);
  await call('GET','/api/user',401,undefined,signed.token,'Bearer');
  const [h,p,s]=signed.token.split('.');
  const forged=JSON.parse(Buffer.from(p,'base64url').toString());forged.sub='bob';
  await call('GET','/api/user',401,undefined,h+'.'+Buffer.from(JSON.stringify(forged)).toString('base64url')+'.'+s);
  await call('GET','/api/user',401,undefined,h+'.'+p+'.'+s.slice(0,-2)+(s.endsWith('AA')?'BB':'AA'));
  // Owner-private notes bound to the signed-in account.
  const note=await call('POST','/api/notes',201,{code:'n1',text:'ana only'},signed.token);
  assert.equal(note.owner,'ana');
  await call('POST','/api/notes',400,{code:'n2',text:'forged',owner:'bob'},signed.token);
  await call('GET','/api/notes/n1',404,undefined,bob.token);
  assert.equal((await call('GET','/api/notes',200,undefined,bob.token)).total,0);
  assert.equal((await call('GET','/api/notes',200,undefined,signed.token)).total,1);
  // Articles: the author is the signed-in account; reads are public; only
  // the author may retitle or delete.
  const article=await call('POST','/api/articles',201,{slug:'a1',title:'Hello'},signed.token);
  assert.equal(article.author,'ana');
  await call('POST','/api/articles',400,{slug:'a2',title:'Forged',author:'bob'},bob.token);
  assert.equal((await call('GET','/api/articles/a1',200)).author,'ana');
  assert.equal((await call('GET','/api/articles',200)).total,1);
  await call('PATCH','/api/articles/a1/title',404,{title:'Hijacked'},bob.token);
  assert.equal((await call('GET','/api/articles/a1',200)).title,'Hello');
  assert.equal((await call('PATCH','/api/articles/a1/title',200,{title:'Hello again'},signed.token)).title,'Hello again');
  // Favorites: idempotent relate/unrelate answering with the article.
  assert.equal((await call('POST','/api/articles/a1/favorite',200,undefined,signed.token)).slug,'a1');
  assert.equal((await call('POST','/api/articles/a1/favorite',200,undefined,signed.token)).slug,'a1');
  assert.equal((await call('GET','/api/favorites',200,undefined,signed.token)).total,1);
  assert.equal((await call('GET','/api/favorites',200,undefined,bob.token)).total,0);
  await call('POST','/api/articles/missing/favorite',404,undefined,signed.token);
  await call('POST','/api/articles/a1/favorite',401);
  await call('DELETE','/api/articles/a1',409,undefined,signed.token);          // still favorited: restrict
  assert.equal((await call('DELETE','/api/articles/a1/favorite',200,undefined,signed.token)).slug,'a1');
  await call('DELETE','/api/articles/a1/favorite',200,undefined,signed.token);
  assert.equal((await call('GET','/api/favorites',200,undefined,signed.token)).total,0);
  await call('DELETE','/api/articles/a1',404,undefined,bob.token);
  await call('DELETE','/api/articles/a1',204,undefined,signed.token);
  await call('GET','/api/articles/a1',404);
  // A removed account's token stops working at once.
  sql("DELETE FROM member WHERE username='bob'");
  await call('GET','/api/user',401,undefined,bob.token);
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential WHERE account_id='bob'"),'0');
  console.log('ACCOUNT_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
