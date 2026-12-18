// F3 witness of controlled extensibility (examples/vnext/product-labels):
// a declared pure calculation (ean13-check 1.0) computed by the owner's
// implementation registered for the target, checked against the generated
// OpenAPI 3.1 document and PostgreSQL. The expected check digits are computed
// here, independently of the implementation. The declared input is refused
// before the call (400), the implementation's own refusal answers 422, an
// answer outside the declaration is never returned (500), the capability is
// enforced (401/403), and no failure touches the database; restart.
// Runs only against a generated app in a random disposable Compose project.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createServer} from 'node:net';
import {request as httpRequest} from 'node:http';
import {openApiConformance} from './openapi-conformance.mjs';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-product-labels-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'ProductLabels');
assert.deepEqual(ir.operations.find(o=>o.name==='checkDigit').behavior.extension.name,'ean13-check');
const build=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
assert.deepEqual(build.extensions.map(x=>[x.name,x.version,x.implementation,x.origin]),
  [['ean13-check','1.0',target==='nestjs'?'extensions/nestjs/ean13-check.mjs':'extensions/modular-spring/Ean13Check.java','owner-provided, not generated']]);
// The Passport names the extended operation apart from the generated ones.
assert.match(readFileSync(join(root,'passport','docs','domain','operations.md'),'utf8'),/### checkDigit — EXTENDED, not native/);
const spec=openApiConformance(JSON.parse(readFileSync(join(root,'protocolia-contract-openapi.json'),'utf8')));
const project='pia_label_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-label-'));
const env={PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_MANAGER_USERNAME:'label_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'label_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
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
  const send=(method,path,body,headers={})=>new Promise((ok,ko)=>{
    const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
    const r=httpRequest({host:'127.0.0.1',port,path,method,agent:false,headers:{Connection:'close',...headers,...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
      let text='';res.setEncoding('utf8');res.on('data',c=>text+=c);res.on('end',()=>ok({status:res.statusCode,headers:res.headers,text}));});
    r.on('error',ko);if(payload!==undefined)r.write(payload);r.end();});
  const healthy=async()=>{for(let i=0;;i++){try{if((await send('GET','/health')).status===200)return;}catch{}
    if(i>240)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}};
  await healthy();
  const conformant={n:0};
  async function call(method,template,status,{values={},query,body,token}={}){
    const path=template.replace(/\{(\w+)\}/g,(_,k)=>encodeURIComponent(values[k]))+(query?'?'+new URLSearchParams(query):'');
    spec.request(method,template,{query,body});
    const r=await send(method,path,body,token?{Authorization:'Bearer '+token}:{});
    assert.equal(r.status,status,method+' '+path+' '+JSON.stringify(body)+' -> '+r.text.slice(0,400));
    spec.response(method,template,status,r.text);conformant.n++;
    return r.text?JSON.parse(r.text):null;
  }
  const raw=(method,path,body,token)=>send(method,path,body,token?{Authorization:'Bearer '+token}:{});

  const tokens={};
  for(const name of ['cleo','vic']){
    const email=name+'@labels.test',password='pass-'+name+'-1234';
    assert.deepEqual(await call('POST','/api/clerks',201,{body:{email,displayName:name,password}}),{joined:true});
  }
  sql("UPDATE clerk SET role='clerk' WHERE email='cleo@labels.test'");
  for(const name of ['cleo','vic'])
    tokens[name]=(await call('POST','/api/clerks/session',200,{body:{email:name+'@labels.test',password:'pass-'+name+'-1234'}})).token;
  const {cleo,vic}=tokens;
  const ean=d=>{let s=0;for(let i=0;i<12;i++)s+=Number(d[i])*(i%2===0?1:3);return (10-s%10)%10;};
  const label=await call('POST','/api/labels',201,{body:{name:'Rye bread',code:'4006381333931'},token:cleo});
  const state=()=>sql('SELECT id,name,code FROM label ORDER BY id')+'|'+sql('SELECT count(*) FROM clerk');
  let snapshot=state();
  const same=()=>assert.equal(state(),snapshot);
  // The owner's implementation answers the declared output.
  for(const digits of ['400638133393','590123412345','012345678905'.slice(0,12),'123456789012']){
    const r=await call('POST','/api/labels/check-digit',200,{body:{digits},token:cleo});
    assert.deepEqual(r,{code:digits+ean(digits),checkDigit:ean(digits)},digits);
  }
  same();
  // The declared input is checked before the call.
  for(const body of [{digits:'12345'},{digits:'abcdefghijkl'},{digits:'1234567890123'},{},{digits:12345678901},{digits:'400638133393',extra:1},{digits:null},'[]']){
    const r=await raw('POST','/api/labels/check-digit',body,cleo);
    assert.equal(r.status,400,JSON.stringify(body)+' -> '+r.status+' '+r.text.slice(0,200));
  }
  same();
  // The implementation's own refusal, with nothing written.
  const refused=await call('POST','/api/labels/check-digit',422,{body:{digits:'000000000000'},token:cleo});
  assert.match(refused.message??JSON.stringify(refused),/reserved/);
  same();
  // An answer outside the declaration is never returned.
  const outside=await raw('POST','/api/labels/check-digit',{digits:'999000000000'},cleo);
  assert.equal(outside.status,500,outside.text.slice(0,200));
  assert.ok(!outside.text.includes('9990000000000'),outside.text.slice(0,200));
  same();
  // The capability is the server's: a viewer and an anonymous caller are refused.
  await call('POST','/api/labels/check-digit',403,{body:{digits:'400638133393'},token:vic});
  assert.equal((await raw('POST','/api/labels/check-digit',{digits:'400638133393'})).status,401);
  assert.equal((await call('GET','/api/labels/{id}',200,{values:{id:label.id},token:vic})).code,'4006381333931');
  same();
  // A computed code stored natively, then the same answers after a restart.
  const made=await call('POST','/api/labels/check-digit',200,{body:{digits:'590123412345'},token:cleo});
  await call('POST','/api/labels',201,{body:{name:'Oat milk',code:made.code},token:cleo});
  await call('POST','/api/labels',409,{body:{name:'Oat milk again',code:made.code},token:cleo});
  snapshot=state();
  docker('restart','app');await healthy();
  same();
  const cleo2=(await call('POST','/api/clerks/session',200,{body:{email:'cleo@labels.test',password:'pass-cleo-1234'}})).token;
  assert.deepEqual(await call('POST','/api/labels/check-digit',200,{body:{digits:'590123412345'},token:cleo2}),made);
  assert.equal((await raw('POST','/api/labels/check-digit',{digits:'000000000000'},cleo2)).status,422);
  same();
  console.log('PRODUCT_LABELS_OPENAPI_CHECKED '+conformant.n);
  console.log('PRODUCT_LABELS_EXTENSION_PASS '+target);
}catch(error){
  if(started)console.error((run('logs','--no-color','--tail','80','app').stdout??'').slice(-6000));
  throw error;
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
