import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-related-query-http.mjs GENERATED_APP TARGET');
const root = resolve(process.argv[2]);
const metadata = JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
// Restrict this runner to generated apps; never attach to an existing Compose project.
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.equal(ir.namespace,'RelatedLookup');
const event=ir.entities.some(e=>e.name==='Event');
const [field,key,sort]=event?['title','scheduleCode','startMinute']:['customer','orderCode','lineNumber'];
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
      headers:{Authorization:basic(role),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const text=await response.text();
    assert.equal(response.status,status,path+' '+text.slice(0,200));
    if(response.ok)return JSON.parse(text);
  }
  const create=(path,data)=>request('MANAGER',path,201,data);
  for(const code of ['a','b'])await create('parents',{code,[field]:'group'+code});
  for(const [code,parent,n] of [['z','a',3],['d','a',1],['c','a',1],['e','b',1]])
    await create('lines',{code,[key]:parent,[sort]:n});
  assert.equal((await request('SCOPED','lines?limit=5&offset=0',200)).total,4);
  for(const path of ['search','search?match=groupa','search?match=absent'])
    await request('SCOPED',path,403);
  for(const [offset,codes] of [[0,['c','d']],[2,['z']],[3,[]],[99,[]]]){
    const page=await request('READER','search?match=groupa&limit=2&offset='+offset,200);
    assert.deepEqual(page,{total:3,offset,limit:2,items:codes.map(code=>({code,[key]:'a',[sort]:code==='z'?3:1}))});
  }
  assert.deepEqual(await request('READER','search?match=absent',200),{total:0,offset:0,limit:25,items:[]});
  const reads=Array.from({length:10},()=>request('READER','search?limit=50',200));
  const pages=await Promise.all([...reads,create('lines',{code:'new', [key]:'b',[sort]:4})]);
  for(const page of pages.slice(0,-1)){
    assert.equal(page.items.length,page.total);
    assert.ok([4,5].includes(page.total));
  }
  console.log('PROTECTED_LOOKUP_PASS',metadata.target,sort);
}finally{
  try{if(started)docker('down','--volumes','--remove-orphans');}
  finally{rmSync(scratch,{recursive:true,force:true});}
}
