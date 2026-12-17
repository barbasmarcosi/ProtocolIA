// GEN account lifecycle witness (independent coworking domain): alternate
// unique login fields, token-only session response, cross-field login key
// guard, fail-closed ambiguity, and no profile or secret disclosure.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-account-lifecycle-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'CoworkAccount');
const project='pia_lifecycle_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-lifecycle-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'acct_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'acct_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const psql=q=>run('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-At','-U','protocolia','-d','protocolia','-c',q);
const sql=q=>{const r=psql(q);if(r.status!==0)throw Error('psql failed: '+r.stderr);return r.stdout.trim();};
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const port=Number(env.PROTOCOLIA_HOST_PORT);
  // One connection per request: spawnSync blocks the event loop longer than
  // the server's keep-alive, so a reused socket could be closed under us.
  const send=(method,path,body,headers={})=>new Promise((ok,ko)=>{
    const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...headers,...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
      let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,text}));});
    r.on('error',ko);if(payload!==undefined)r.write(payload);r.end();});
  for(let i=0;;i++){try{if((await send('GET','/health')).status===200)break;}catch{}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  async function call(method,path,status,body,token,scheme='Bearer'){
    const r=await send(method,path,body,token?{Authorization:scheme+' '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+r.text.slice(0,300));
    return {body:r.text?JSON.parse(r.text):null,headers:r.headers};
  }
  const view=(v,handle,email,displayName=null)=>{
    assert.deepEqual(Object.keys(v).sort(),['accessToken','displayName','email','handle']);
    assert.deepEqual([v.handle,v.email,v.displayName],[handle,email,displayName]);
    assert.match(v.accessToken,/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  };
  const enrol=(m,status=201)=>call('POST','/api/members',status,m);
  // Enrolment keeps the established profile+token shape.
  const ana=(await enrol({handle:'ana_1',email:'ana@cowork.test',displayName:'Ana',secret:'correct horse 1'})).body;
  view(ana,'ana_1','ana@cowork.test','Ana');
  // Same-field duplicates and a cross-field collision (Bob's e-mail equals
  // Ana's handle) are refused; nothing is written.
  await enrol({handle:'ana_1',email:'other@cowork.test',secret:'correct horse 2'},409);
  await enrol({handle:'bob_1',email:'ana@cowork.test',secret:'correct horse 2'},409);
  await enrol({handle:'bob_1',email:'ana_1',secret:'correct horse 2'},409);
  await enrol({handle:'Bob!',email:'bob@cowork.test',secret:'correct horse 2'},400);
  await enrol({handle:'bob_1',email:'bob@cowork.test',secret:'correct horse 2',id:'00000000-0000-0000-0000-000000000000'},400);
  assert.equal(sql('SELECT count(*) FROM member'),'1');
  assert.equal(sql('SELECT count(*) FROM protocolia_account_credential'),'1');
  const bob=(await enrol({handle:'bob_1',email:'bob@cowork.test',secret:'correct horse 2'})).body;
  view(bob,'bob_1','bob@cowork.test');
  // Sign in through either declared field; the answer is only the token and
  // its scheme, never a profile, identity or secret.
  const session=async(identifier,secret)=>{
    const r=await call('POST','/api/sessions',200,{identifier,secret});
    assert.deepEqual(Object.keys(r.body).sort(),['accessToken','tokenType']);
    assert.equal(r.body.tokenType,'Bearer');
    assert.match(String(r.headers['cache-control']),/no-store/);
    return r.body.accessToken;
  };
  const byHandle=await session('ana_1','correct horse 1'),byEmail=await session('ana@cowork.test','correct horse 1');
  for(const token of [byHandle,byEmail]){
    const me=(await call('GET','/api/me',200,undefined,token)).body;view(me,'ana_1','ana@cowork.test','Ana');
  }
  view((await call('GET','/api/me',200,undefined,await session('bob@cowork.test','correct horse 2'))).body,'bob_1','bob@cowork.test');
  // A token-only session carries the account into owner-scoped resources: each
  // member's desk bookings are private to that member, whatever login was used.
  const bobToken=await session('bob_1','correct horse 2');
  const booking=(await call('POST','/api/bookings',201,{code:'desk-a1-mon',desk:'A1'},byEmail)).body;
  assert.equal(booking.code,'desk-a1-mon');assert.equal(booking.desk,'A1');
  await call('POST','/api/bookings',400,{code:'desk-a2-mon',desk:'A2',holder:'bob_1'},byHandle);
  await call('POST','/api/bookings',401,{code:'desk-a3-mon',desk:'A3'});
  await call('GET','/api/bookings/desk-a1-mon',200,undefined,byHandle);
  await call('GET','/api/bookings/desk-a1-mon',404,undefined,bobToken);
  assert.equal((await call('GET','/api/bookings',200,undefined,bobToken)).body.total,0);
  assert.equal((await call('GET','/api/bookings',200,undefined,byHandle)).body.total,1);
  assert.equal(sql("SELECT count(*) FROM booking b JOIN member m ON b.holder=m.id::text WHERE m.handle='ana_1'"),'1');
  await call('GET','/api/me',401,undefined,byHandle,'Token');
  await call('GET','/api/me',401);
  // Wrong secret, unknown login, another account's secret: 401 without detail.
  for(const [identifier,secret] of [['ana_1','wrong secret'],['ana@cowork.test','correct horse 2'],['nobody','correct horse 1'],['ANA_1','correct horse 1']]){
    const r=await call('POST','/api/sessions',401,{identifier,secret});
    assert.ok(!JSON.stringify(r.body??{}).includes('ana'),'no account detail in refusal');
  }
  // The wire is closed: legacy field names, extra keys, missing secret,
  // non-string values and query parameters are rejected before lookup.
  for(const body of [{email:'ana@cowork.test',secret:'correct horse 1'},{identifier:'ana_1',secret:'correct horse 1',handle:'ana_1'},
    {identifier:'ana_1'},{identifier:['ana_1'],secret:'correct horse 1'},{identifier:'ana_1',secret:7},{identifier:'',secret:'correct horse 1'},
    {identifier:'x'.repeat(256),secret:'correct horse 1'}])await call('POST','/api/sessions',400,body);
  await call('POST','/api/sessions?identifier=ana_1',400,{identifier:'ana_1',secret:'correct horse 1'});
  // The guard holds in PostgreSQL itself, not only in the HTTP layer.
  const blocked=psql("UPDATE member SET email='bob_1' WHERE handle='ana_1'");
  assert.notEqual(blocked.status,0);assert.match(blocked.stderr,/login value already identifies another account/);
  assert.equal(sql("SELECT email FROM member WHERE handle='ana_1'"),'ana@cowork.test');
  // Concurrent cross-field enrolments: at most one wins each contested value.
  const contested=await Promise.all(Array.from({length:12},(_,i)=>send('POST','/api/members',
    i%2?{handle:'race_'+i,email:'race_value',secret:'correct horse 3'}:{handle:'race_value',email:'race'+i+'@cowork.test',secret:'correct horse 3'})));
  assert.ok(contested.every(r=>[201,409].includes(r.status)),contested.map(r=>r.status).join(','));
  assert.equal(contested.filter(r=>r.status===201).length,1,contested.map(r=>r.status).join(','));
  assert.equal(sql('SELECT count(*) FROM member a JOIN member b ON a.id<>b.id AND (a.email=b.handle)'),'0');
  // Legacy rows that already collide (simulated with the guard disabled) make
  // the shared value ambiguous: sign-in refuses it even with a right secret.
  sql('ALTER TABLE member DISABLE TRIGGER pia_login_keys_member');
  sql("UPDATE member SET email='ana_1' WHERE handle='bob_1'");
  sql('ALTER TABLE member ENABLE TRIGGER pia_login_keys_member');
  await call('POST','/api/sessions',401,{identifier:'ana_1',secret:'correct horse 1'});
  await call('POST','/api/sessions',401,{identifier:'ana_1',secret:'correct horse 2'});
  await session('ana@cowork.test','correct horse 1');
  await session('bob_1','correct horse 2');
  // Secrets are stored only as salted hashes, outside the profile table.
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential WHERE password_hash NOT LIKE 'pbkdf2-sha256$%' OR password_hash LIKE '%correct horse%'"),'0');
  assert.equal(sql("SELECT count(*) FROM information_schema.columns WHERE table_name='member' AND column_name IN ('secret','password','password_hash')"),'0');
  // Generated account screen: the sign-in form submits the declared login
  // input (not the profile field) and accepts the token-only answer.
  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage(),bodies=[],errors=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('request',r=>{if(r.url().endsWith('/api/sessions'))bodies.push(JSON.parse(r.postData()??'{}'));});
      const signIn=async(identifier,secret)=>{
        await page.goto('http://127.0.0.1:'+port+'/');
        const form=page.getByTestId('account-login');await form.waitFor();
        await page.getByTestId('username').fill(identifier);await page.getByTestId('password').fill(secret);
        await page.getByTestId('login-submit').click();
      };
      await signIn('bob_1','wrong secret');
      await page.getByRole('alert').first().waitFor();
      assert.equal(await page.getByRole('button',{name:'Cerrar sesión'}).count(),0);
      for(const [identifier,secret] of [['bob_1','correct horse 2'],['ana@cowork.test','correct horse 1']]){
        await signIn(identifier,secret);
        const out=page.getByRole('button',{name:'Cerrar sesión'});await out.waitFor();
        await out.click();await page.getByTestId('account-login').waitFor();
      }
      assert.ok(bodies.length>=3&&bodies.every(b=>Object.keys(b).sort().join()==='identifier,secret'),JSON.stringify(bodies.map(Object.keys)));
      assert.deepEqual(errors,[]);
      console.log('ACCOUNT_LIFECYCLE_BROWSER_PASS '+target);
    }finally{await browser.close();}
  }
  console.log('ACCOUNT_LIFECYCLE_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
