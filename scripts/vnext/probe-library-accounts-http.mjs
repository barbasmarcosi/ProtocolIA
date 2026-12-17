// GEN-1 library patrons witness: sign-up acknowledgment without a token or
// account data, current-patron projection without a token, sign-in by card or
// e-mail, owner-private loans, declared key availability, declared roles
// (operator bootstrap, administration that never targets oneself and keeps an
// administrator under concurrent demotion, immediate effect on live tokens),
// account removal refused while records are owned, and the sign-up screen.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-library-accounts-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'LibraryAccounts');
const project='pia_library_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-library-'));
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
  const healthy=async()=>{for(let i=0;;i++){try{if((await send('GET','/health')).status===200)break;}catch{}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}};
  await healthy();
  async function call(method,path,status,body,token,scheme='Bearer'){
    const r=await send(method,path,body,token?{Authorization:scheme+' '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+r.text.slice(0,300));
    return {body:r.text?JSON.parse(r.text):null,headers:r.headers};
  }
  const ack={registered:true,message:'Patron registered'};
  const apply=async(m,status=201)=>{
    const r=await call('POST','/api/patrons',status,m);
    if(status===201){assert.deepEqual(r.body,ack);assert.match(String(r.headers['cache-control']),/no-store/);}
    return r;
  };
  // Sign-up answers only the declared acknowledgment: no token, identity or profile.
  await apply({cardNumber:'100001',email:'ana@library.test',fullName:'Ana Reader',password:'correct horse 1'});
  await apply({cardNumber:'100002',email:'bo@library.test',fullName:'Bo Reader',phone:null,password:'correct horse 2'});
  assert.equal(sql('SELECT count(*) FROM patron'),'2');
  // Duplicates on either login field, cross-field collisions and forged keys write nothing.
  await apply({cardNumber:'100001',email:'other@library.test',fullName:'X',password:'correct horse 3'},409);
  await apply({cardNumber:'100003',email:'ana@library.test',fullName:'X',password:'correct horse 3'},409);
  await apply({cardNumber:'100003',email:'100001',fullName:'X',password:'correct horse 3'},409);
  for(const extra of [{id:'00000000-0000-0000-0000-000000000000'},{token:'x'},{registered:true},{role:'librarian'},{role:'patron'}])
    await apply({cardNumber:'100004',email:'cy@library.test',fullName:'Cy',password:'correct horse 4',...extra},400);
  await apply({cardNumber:'12ab',email:'cy@library.test',fullName:'Cy',password:'correct horse 4'},400);
  await apply({cardNumber:'100004',email:'cy@library.test',fullName:'Cy'},400);
  // The contract declares its own password bounds (10 to 40 characters).
  for(const password of ['short pw1','x'.repeat(41),'',12345678901])await apply({cardNumber:'100004',email:'cy@library.test',fullName:'Cy',password},400);
  assert.equal(sql('SELECT count(*) FROM patron'),'2');
  assert.equal(sql('SELECT count(*) FROM protocolia_account_credential'),'2');
  // Sign-in by card number or e-mail returns only the token.
  const signIn=async(usernameOrCard,password)=>{
    const r=await call('POST','/api/patrons/session',200,{usernameOrCard,password});
    assert.deepEqual(Object.keys(r.body),['token']);return r.body.token;
  };
  const anaByCard=await signIn('100001','correct horse 1'),anaByMail=await signIn('ana@library.test','correct horse 1');
  const bo=await signIn('100002','correct horse 2');
  await call('POST','/api/patrons/session',401,{usernameOrCard:'100001',password:'correct horse 2'});
  // The current-patron read publishes exactly the declared summary, with no
  // token reissued and no identity, e-mail or phone.
  for(const token of [anaByCard,anaByMail]){
    const r=await call('GET','/api/patrons/me',200,undefined,token);
    assert.deepEqual(r.body,{cardNumber:'100001',fullName:'Ana Reader',role:'patron'});
  }
  assert.deepEqual((await call('GET','/api/patrons/me',200,undefined,bo)).body,{cardNumber:'100002',fullName:'Bo Reader',role:'patron'});
  await call('GET','/api/patrons/me',401);
  await call('GET','/api/patrons/me',401,undefined,'not-a-token');
  // Availability is a declared answer about one unique key. The public card
  // check also counts e-mail values (both sign a patron in); the address check
  // needs the declared grant and its own parameter name; nothing else leaks.
  const card=async(q,status=200)=>{const r=await call('GET','/api/patrons/card-available'+q,status);
    if(status===200)assert.match(String(r.headers['cache-control']),/no-store/);return r.body;};
  assert.deepEqual(await card('?cardNumber=100001'),{available:false});
  assert.deepEqual(await card('?cardNumber=100009'),{available:true});
  await apply({cardNumber:'100006',email:'123456',fullName:'Numeric Mail',password:'correct horse 6'});
  assert.deepEqual(await card('?cardNumber=123456'),{available:false});
  await apply({cardNumber:'123456',email:'eve@library.test',fullName:'X',password:'correct horse 7'},409);
  for(const q of ['','?cardNumber=','?cardNumber=1234567890123','?cardNumber=100001&cardNumber=100002','?cardNumber=100001&extra=1','?number=100001'])await card(q,400);
  const address=(q,status,token)=>call('GET','/api/patrons/address-available'+q,status,undefined,token);
  assert.deepEqual((await address('?address=bo%40library.test',200,anaByCard)).body,{free:false});
  assert.deepEqual((await address('?address=100002',200,anaByCard)).body,{free:false});
  assert.deepEqual((await address('?address=new%40library.test',200,anaByMail)).body,{free:true});
  await address('?address=new%40library.test',401);
  await address('?address=new%40library.test',401,'not-a-token');
  await address('?email=new%40library.test',400,anaByCard);
  await address('?address=a',400,anaByCard);
  // Roles: the database gives every new patron the initial role; nobody holds
  // the administrative grant until the operator names a librarian at startup.
  const role=(card,body,status,token)=>call('PUT','/api/patrons/'+card+'/role',status,body,token);
  const promote=(card,status,token)=>call('PUT','/api/patrons/'+card+'/librarian',status,undefined,token);
  const remove=(card,status,token)=>call('DELETE','/api/patrons/'+card,status,undefined,token);
  const me=async token=>(await call('GET','/api/patrons/me',200,undefined,token)).body.role;
  assert.equal(sql("SELECT string_agg(DISTINCT role,',') FROM patron"),'patron');
  await role('100002',{role:'librarian'},403,anaByCard);await promote('100002',403,anaByCard);await remove('100002',403,anaByCard);
  await role('100002',{role:'librarian'},401);await promote('100002',401,'not-a-token');await remove('100002',401);
  env.PROTOCOLIA_ACCOUNT_BOOTSTRAP='ana@library.test';
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  docker('up','--detach','--no-build','app');await healthy();
  assert.match(docker('logs','app'),/PROTOCOLIA_ACCOUNT_BOOTSTRAP_APPLIED 1\b/);
  // Tokens issued before the change keep working, with the new role at once.
  assert.equal(await me(anaByCard),'librarian');assert.equal(await me(bo),'patron');
  await role('100002',{role:'librarian'},204,anaByMail);
  assert.equal(await me(bo),'librarian');
  await role('100002',{role:'patron'},204,anaByCard);
  assert.equal(await me(bo),'patron');await role('100001',{role:'patron'},403,bo);
  for(const body of [{role:'root'},{},{role:'patron',extra:1},{grant:'patron'},'"patron"'])await role('100002',body,400,anaByCard);
  await role('999999',{role:'patron'},404,anaByCard);await promote('999999',404,anaByCard);await remove('999999',404,anaByCard);
  // An account never administers itself, so the last librarian cannot step down.
  await role('100001',{role:'patron'},403,anaByCard);await remove('100001',403,anaByCard);
  assert.deepEqual((await promote('100006',200,anaByCard)).body,{promoted:true});
  const numeric=await signIn('100006','correct horse 6');
  assert.equal(await me(numeric),'librarian');
  assert.equal(sql("SELECT count(*) FROM patron WHERE role='librarian'"),'2');
  // Loans are private to the patron, whichever login was used.
  await call('POST','/api/loans',201,{code:'loan-1',title:'Dune'},anaByMail);
  await call('POST','/api/loans',400,{code:'loan-2',title:'Emma',patron:'100002'},anaByCard);
  await call('GET','/api/loans/loan-1',200,undefined,anaByCard);
  await call('GET','/api/loans/loan-1',404,undefined,bo);
  assert.equal((await call('GET','/api/loans',200,undefined,bo)).body.total,0);
  assert.equal((await call('GET','/api/loans',200,undefined,anaByCard)).body.total,1);
  await call('POST','/api/loans',201,{code:'loan-3',title:'Ulysses'},numeric);
  // Two librarians demoting each other at once: exactly one wins, one remains.
  const [byAna,byNumeric]=await Promise.all([send('PUT','/api/patrons/100006/role',{role:'patron'},{Authorization:'Bearer '+anaByCard}),send('PUT','/api/patrons/100001/role',{role:'patron'},{Authorization:'Bearer '+numeric})]);
  assert.deepEqual([byAna.status,byNumeric.status].sort(),[204,403],byAna.text+' '+byNumeric.text);
  assert.equal(sql("SELECT count(*) FROM patron WHERE role='librarian'"),'1');
  const [admin,loserCard]=byAna.status===204?[anaByCard,'100006']:[numeric,'100001'];
  // Removal is refused while the account still owns records, and is final otherwise.
  await remove(loserCard,409,admin);
  const boId=sql("SELECT id FROM patron WHERE card_number='100002'");
  await remove('100002',204,admin);
  assert.equal(sql("SELECT count(*) FROM patron WHERE card_number='100002'"),'0');
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential WHERE account_id='"+boId+"'"),'0');
  await call('GET','/api/patrons/me',401,undefined,bo);
  await call('POST','/api/patrons/session',401,{usernameOrCard:'100002',password:'correct horse 2'});
  await call('POST','/api/loans',401,{code:'loan-9',title:'Late'},bo);
  assert.notEqual(psql("INSERT INTO loan(code,patron,title) VALUES ('loan-9','"+boId+"','Late')").status,0);
  assert.deepEqual(await card('?cardNumber=100002'),{available:true});
  await remove('100002',404,admin);
  // Secrets are stored only as salted hashes, outside the profile table.
  assert.equal(sql("SELECT count(*) FROM protocolia_account_credential WHERE password_hash NOT LIKE 'pbkdf2-sha256$%' OR password_hash LIKE '%correct horse%'"),'0');
  if(process.env.PROTOCOLIA_BROWSER_VERIFY==='true'){
    const {chromium}=await import('playwright');
    const browser=await chromium.launch();
    try{
      const page=await browser.newPage(),errors=[],answers=[];
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('response',r=>{if(r.url().endsWith('/api/patrons')&&r.request().method()==='POST')answers.push(r.status());});
      await page.goto('http://127.0.0.1:'+port+'/');
      await page.getByTestId('account-login').waitFor();
      // The generated sign-up screen accepts an acknowledgment-only answer and
      // then signs the new patron in through the declared login input.
      await page.getByTestId('account-signup-open').click();
      const form=page.getByTestId('account-signup');await form.waitFor();
      for(const [name,value] of [['cardNumber','100005'],['email','dee@library.test'],['fullName','Dee Reader']])
        await form.getByTestId('signup-'+name).fill(value);
      // The screen states and checks the declared bounds before sending anything.
      await form.getByText('Entre 10 y 40 caracteres.').waitFor();
      await form.getByTestId('signup-password').fill('short');
      await form.getByTestId('signup-submit').click();
      await form.getByText('Usá entre 10 y 40 caracteres.').waitFor();
      assert.deepEqual(answers,[]);
      assert.equal(await form.getByTestId('signup-role').count(),0);
      await form.getByTestId('signup-password').fill('correct horse 5');
      await form.getByTestId('signup-submit').click();
      await page.getByRole('button',{name:'Cerrar sesión'}).waitFor();
      assert.deepEqual(answers,[201]);assert.deepEqual(errors,[]);
      console.log('LIBRARY_ACCOUNTS_BROWSER_PASS '+target);
    }finally{await browser.close();}
  }
  console.log('LIBRARY_ACCOUNTS_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
