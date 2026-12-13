import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-protected-collection-http.mjs GENERATED_APP TARGET');
const root = resolve(process.argv[2]);
const metadata = JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
// Restrict this runner to generated apps; never attach to an existing Compose project.
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'RelatedLookup');
assert.equal(ir.operations.filter(o=>o.responseMapping?.collection?.requiredRead==='lines.read'&&o.capability==='parents.read').length,1);
const event=ir.entities.some(e=>e.name==='Event');
const [field,key,sort,envelope,collection,parentTable,childTable]=event?['title','scheduleCode','startMinute','schedule','events','schedule','event']:['customer','orderCode','lineNumber','order','lines','order_record','order_line'];
const project = 'pia_review_' + randomBytes(8).toString('hex');
const scratch = mkdtempSync(join(tmpdir(),'pia-review-'));
const env = {
  PROTOCOLIA_DB_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH: 'true',
  PROTOCOLIA_MANAGER_USERNAME: 'review_manager',
  PROTOCOLIA_MANAGER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME: 'review_reader',
  PROTOCOLIA_READER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME: 'request_origin',
  PROTOCOLIA_SCOPED_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES: 'lines.read'
};
function docker(...args) {
  const result = spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),...args],{
    cwd:root, env:{...process.env,...env}, encoding:'utf8', timeout:600000,maxBuffer:4*1024*1024
  });
  if (result.error || result.status !== 0) throw new Error('Compose '+args.join(' ')+' failed: '+(result.stderr||result.error?.message||'').slice(-1800).replaceAll(env.PROTOCOLIA_DB_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_MANAGER_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_READER_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_SCOPED_PASSWORD??'__unused_receipt_secret__','[redacted]'));
}
function freePort() {
  return new Promise((resolve,reject)=>{
    const server=createServer();
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(e=>e?reject(e):resolve(port));});
  });
}
async function ready(base) {
  for(let i=0;i<120;i++){
    try { if((await fetch(base+'/health',{signal:AbortSignal.timeout(2000)})).status===200)return; } catch {}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw new Error('Generated review app not healthy');
}
function basic(role) {
  const prefix='PROTOCOLIA_'+role+'_';
  return 'Basic '+Buffer.from(env[prefix+'USERNAME']+':'+env[prefix+'PASSWORD']).toString('base64');
}
let started=false;
try {
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  started=true;
  docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  await ready(base);
  async function request(role,path,status,body){
    const response=await fetch(base+'/api/'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(10000),
      headers:{...(role?{Authorization:basic(role)}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const text=await response.text();
    assert.equal(response.status,status,path+' '+text.slice(0,200));
    if(response.ok)return JSON.parse(text);
  }
  const create=(path,data)=>request('MANAGER',path,201,data);
  const get=(role,code,status=200)=>request(role,'parents/'+code,status);
  const expected=(code,value,items)=>({[envelope]:{code,[field]:value,[collection]:items.map(([code,n])=>({code,[sort]:n}))}});
  for(const code of ['a','b','empty','cap','race'])await create('parents',{code,[field]:'before'});
  assert.deepEqual(await get('READER','empty'),expected('empty','before',[]));
  await get(null,'a',401);await get('SCOPED','a',403);await get('READER','absent',404);
  for(const [code,parent,n] of [['z','a',1],['b2','a',2],['a2','a',2],['other','b',0],['r','race',1]])
    await create('lines',{code,[key]:parent,[sort]:n});
  assert.deepEqual(await get('READER','a'),expected('a','before',[['z',1],['a2',2],['b2',2]]));
  assert.deepEqual(await get('READER','b'),expected('b','before',[['other',0]]));
  await request('READER','parents/a?unknown=1',400);
  for(let i=0;i<50;i++)await create('lines',{code:'cap'+i,[key]:'cap',[sort]:i});
  await request('MANAGER','lines',409,{code:'overflow',[key]:'cap',[sort]:50});
  assert.equal((await get('READER','cap'))[envelope][collection].length,50);
  // Direct SQL only against the disposable generated app database. Root and
  // child change within one transaction; each HTTP result must be coherent.
  function sql(statement){
    const result=spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),'exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','protocolia','-d','protocolia','-c',statement],{cwd:root,env:{...process.env,...env},encoding:'utf8',timeout:30000});
    assert.equal(result.status,0,'disposable SQL failed');
  }
  const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
  const reads=Array.from({length:12},()=>get('READER','race'));
  sql("BEGIN; UPDATE "+parentTable+" SET "+field+"='after' WHERE code='race'; UPDATE "+childTable+" SET "+snake(sort)+"=2 WHERE code='r'; COMMIT;");
  for(const result of await Promise.all(reads)){
    const root=result[envelope];assert.ok(root[field]==='before'&&root[collection][0][sort]===1||root[field]==='after'&&root[collection][0][sort]===2);
  }
  assert.deepEqual(await get('READER','race'),expected('race','after',[['r',2]]));
  // Recreate only the app with parent-only authority; keep the same DB.
  env.PROTOCOLIA_SCOPED_CAPABILITIES='parents.read';
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  docker('up','--detach','--force-recreate','app');await ready(base);
  await get('SCOPED','a',403);await get('SCOPED','absent',403);
  assert.deepEqual(await get('READER','a'),expected('a','before',[['z',1],['a2',2],['b2',2]]));
  console.log('PROTECTED_COLLECTION_PASS',metadata.target,sort);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
