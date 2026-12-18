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
// GEN-7: shaped refusal bodies reach the IR keyed by cause, two of them on 403.
assert.deepEqual(ir.operations.find(o=>o.name==='renameBookmark').errorBodies.map(b=>[b.status,b.cause,b.fields.length]),
  [[400,'validation',4],[401,'unauthenticated',5],[403,'forbidden',5],[403,'owner',5],[404,'missing',0]]);
const project='pia_errfmt_'+randomBytes(8).toString('hex');
const scratch=mkdtempSync(join(tmpdir(),'pia-errfmt-'));
const env={PROTOCOLIA_DB_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_ACCOUNT_SECRET:randomBytes(24).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH:'true',PROTOCOLIA_MANAGER_USERNAME:'fmt_manager',PROTOCOLIA_MANAGER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME:'fmt_reader',PROTOCOLIA_READER_PASSWORD:randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME:'fmt_writer',PROTOCOLIA_SCOPED_PASSWORD:randomBytes(18).toString('hex'),PROTOCOLIA_SCOPED_CAPABILITIES:'bookmarks.read,bookmarks.write'};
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
  // A field map keeps naming the first field issue only (GEN-7 collects the
  // rest only for a declared issue list).
  const two=await call('POST','/api/articles',422,{article:{slug:'',title:'x'.repeat(121),body:'texto'}});
  assert.deepEqual(Object.keys(envelope(two.json())).sort(),['slug']);
  // A valid create keeps the external success envelope.
  const created=await call('POST','/api/articles',201,{article:{slug:'hello',title:'Hola',body:'primer texto'}});
  assert.deepEqual(created.json(),{article:{slug:'hello',title:'Hola',body:'primer texto'}});
  assert.deepEqual((await call('GET','/api/articles/hello',200)).json(),
    {slug:'hello',title:'Hola',body:'primer texto'});
  // These non-validation failures keep the native exception path, not the
  // declared 422 envelope. Since GEN-3 both targets answer it with the same
  // {statusCode,message} body (Spring no longer leaks Boot's default
  // {timestamp,status,error,path}). InvalidInputField's separate handler is
  // not involved in pagination, missing rows or grants.
  const assertNativeError=(body,status)=>{
    assert.equal(body.statusCode,status);
    assert.equal(typeof body.message,'string');
    assert.equal(body.errors,undefined);
    assert.equal(body.timestamp,undefined);
  };
  assertNativeError(await call('GET','/api/articles?limit=999',400).then(r=>r.json()),400);
  // Missing rows and authority refusals are unchanged (documented limit).
  assertNativeError(await call('GET','/api/articles/nope',404).then(r=>r.json()),404);
  assertNativeError(await call('DELETE','/api/articles/hello',403,undefined,'READER').then(r=>r.json()),403);
  await call('DELETE','/api/articles/hello',401,undefined,null);
  await call('DELETE','/api/articles/hello',204);
  // GEN-7: RFC 7807 problem details chosen by refusal cause. A missing grant
  // and a bookmark of someone else both answer 403, each with its own body.
  const problem=(body,status,path,type='about:blank')=>{
    assert.deepEqual(Object.keys(body),['type','title','status','detail','instance']);
    assert.equal(body.type,type);assert.equal(body.status,status);
    assert.equal(body.title,{401:'Unauthorized',403:'Forbidden'}[status]);
    assert.ok(typeof body.detail==='string'&&body.detail.length>0);
    assert.equal(body.instance,path);
    return body;
  };
  const saved=(await call('POST','/api/bookmarks',201,{url:'https://example.org/a',label:'Primero'})).json();
  assert.deepEqual(Object.keys(saved).sort(),['id','label','owner','url']);
  const at='/api/bookmarks/'+saved.id;
  problem((await call('POST','/api/bookmarks',401,{url:'https://example.org/b',label:'Otro'},null)).json(),401,'/api/bookmarks');
  env.PROTOCOLIA_WRONG_USERNAME='fmt_writer';env.PROTOCOLIA_WRONG_PASSWORD='not-the-password';
  problem((await call('PUT',at,401,{label:'Otro'},'WRONG')).json(),401,at);
  problem((await call('PUT',at,403,{label:'Otro'},'READER')).json(),403,at);
  const notOwner=problem((await call('PUT',at,403,{label:'Otro'},'SCOPED')).json(),403,at,'https://problems.example/not-owner');
  assert.equal(notOwner.detail,'Only who saved this bookmark may rename it');
  problem((await call('DELETE',at,403,undefined,'SCOPED')).json(),403,at,'https://problems.example/not-owner');
  assert.equal((await call('GET','/api/bookmarks/9999',404,undefined,'READER')).text,'');
  assert.equal((await call('DELETE','/api/bookmarks/9999',404)).text,'');
  assert.deepEqual((await call('POST','/api/bookmarks',400,{url:'https://example.org/c',label:'x'.repeat(81)})).json(),
    {type:'about:blank',title:'Bad Request',status:400,errors:['label must have 1 to 80 characters']});
  // A declared issue list names every independent field issue of the input,
  // a missing required field included, in input order.
  assert.deepEqual((await call('POST','/api/bookmarks',400,{url:'x',label:''})).json(),
    {type:'about:blank',title:'Bad Request',status:400,errors:['url - invalid_format','label must have 1 to 80 characters']});
  assert.deepEqual((await call('POST','/api/bookmarks',400,{label:'x'.repeat(81)})).json().errors,
    ['url - required','label must have 1 to 80 characters']);
  const page=(await call('GET','/api/bookmarks?limit=999',400,undefined,'READER')).json();
  assert.deepEqual(Object.keys(page),['type','title','status','errors']);assert.equal(page.errors.length,1);
  // No refusal changed the row; its owner still renames and removes it.
  assert.deepEqual((await call('GET',at,200,undefined,'SCOPED')).json(),saved);
  assert.equal((await call('PUT',at,200,{label:'Renombrado'})).json().label,'Renombrado');
  await call('DELETE',at,204);
  assert.equal((await call('GET',at,404,undefined,'READER')).text,'');
  console.log('ERROR_FORMAT_PASS '+target);
}finally{
  if(started)run('down','--volumes','--remove-orphans');
  rmSync(scratch,{recursive:true,force:true});
}
