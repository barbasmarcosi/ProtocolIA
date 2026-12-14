// S27c acceptance probe: an external contract that publishes its own refusal
// body. An invalid request must answer the declared status and the exact
// {"errors":{"<field>":["<code>"]}} shape; operations without a declared body
// keep the engine's own refusal. Runs only against a generated app in a random
// disposable Compose project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-error-format-http.mjs GENERATED_APP TARGET');
const root=resolve(process.argv[2]),target=process.argv[3];
assert.equal(JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')).target,target);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'ExternalErrorFormat');
// The declaration reaches the IR: one operation publishes a 422 body.
assert.deepEqual(ir.operations.find(o=>o.name==='createArticle').errorBodies,[{status:422,envelope:'errors'}]);
assert.equal(ir.operations.find(o=>o.name==='listArticles').errorBodies,undefined);
const project='pia_errfmt_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-errfmt-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'fmt_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'fmt_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex')};
const compose=(...args)=>['compose','--project-name',project,'--env-file',join(scratch,'env'),...args];
const run=(...args)=>spawnSync('docker',compose(...args),{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:600000,maxBuffer:4*1024*1024});
function docker(...args){const r=run(...args);if(r.error||r.status!==0)throw Error('Compose '+args.join(' ')+' failed: '+(r.stderr??'').slice(-1500));return r.stdout;}
const freePort=()=>new Promise((ok,ko)=>{const s=createServer();s.once('error',ko);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(e=>e?ko(e):ok(p));});});
let started=false;
try{
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  for(let i=0;;i++){const a=new AbortController(),t=setTimeout(()=>a.abort(),2000);try{if((await fetch(base+'/health',{signal:a.signal})).ok)break;}catch{}finally{clearTimeout(t);}
    if(i>180)throw Error('not healthy');await new Promise(r=>setTimeout(r,1000));}
  async function call(method,path,status,body,role='MANAGER'){
    const auth=role?{Authorization:'Basic '+Buffer.from(env['PROTOCOLIA_'+role+'_USERNAME']+':'+env['PROTOCOLIA_'+role+'_PASSWORD']).toString('base64')}:{};
    const r=await fetch(base+path,{method,headers:{...auth,...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    assert.equal(r.status,status,method+' '+path+' '+text.slice(0,200));
    return {text,json:()=>JSON.parse(text)};
  }
  const envelope=body=>{
    // The declared shape is the whole body: no statusCode, message or issues.
    assert.deepEqual(Object.keys(body),['errors']);
    assert.equal(typeof body.errors,'object');
    for(const [field,list] of Object.entries(body.errors)){
      assert.match(field,/^[a-z][A-Za-z0-9_]*$/);
      assert.ok(Array.isArray(list)&&list.length>=1&&list.every(x=>typeof x==='string'&&x.length>0));
    }
    return body.errors;
  };
  // An invalid create answers 422 with the declared body naming the field.
  const short=await call('POST','/api/articles',422,{article:{slug:'hello',title:'',body:'texto'}});
  assert.deepEqual(Object.keys(envelope(short.json())).sort(),['title']);
  const long=await call('POST','/api/articles',422,{article:{slug:'hello',title:'x'.repeat(121),body:'texto'}});
  assert.deepEqual(Object.keys(envelope(long.json())).sort(),['title']);
  // The same envelope applies to a missing required field of the model.
  const missing=await call('POST','/api/articles',422,{article:{slug:'hello',title:'Hola'}});
  assert.deepEqual(Object.keys(envelope(missing.json())).sort(),['body']);
  // A valid create keeps the external success envelope.
  const created=await call('POST','/api/articles',201,{article:{slug:'hello',title:'Hola',body:'primer texto'}});
  assert.deepEqual(created.json(),{article:{slug:'hello',title:'Hola',body:'primer texto'}});
  assert.deepEqual((await call('GET','/api/articles/hello',200)).json(),
    {slug:'hello',title:'Hola',body:'primer texto'});
  // These non-validation failures use the pre-S27c native exception path.
  // Nest publishes statusCode; Spring's ResponseStatusException goes through
  // Boot's default error response (status). InvalidInputField's separate
  // statusCode handler is not involved in pagination, missing rows or grants.
  // Keep the legacy target-specific body rather than changing the runtime to
  // satisfy an assertion that originally assumed Nest's format.
  const assertNativeError=(body,status)=>{
    assert.equal(body[target==='nestjs'?'statusCode':'status'],status);
    assert.equal(body.errors,undefined);
  };
  assertNativeError(await call('GET','/api/articles?limit=999',400).then(r=>r.json()),400);
  // Missing rows and authority refusals are unchanged (documented limit).
  assertNativeError(await call('GET','/api/articles/nope',404).then(r=>r.json()),404);
  assertNativeError(await call('DELETE','/api/articles/hello',403,undefined,'READER').then(r=>r.json()),403);
  await call('DELETE','/api/articles/hello',401,undefined,null);
  await call('DELETE','/api/articles/hello',204);
  console.log('ERROR_FORMAT_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
