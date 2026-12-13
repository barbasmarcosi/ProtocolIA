import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-assigned-review-http.mjs GENERATED_APP TARGET');
const root = resolve(process.argv[2]);
const metadata = JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
// Restrict this runner to generated apps; never attach to an existing Compose project.
assert.equal(metadata.target,process.argv[3]);
const ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
assert.ok(['ITrustAppointment','Procurement'].includes(ir.namespace));
const medical=ir.namespace==='ITrustAppointment';
const resource=medical?'appointments':'purchases';
const owner=medical?'patient':'requester',assigned=medical?'provider':'approver';
const initial=medical?'pending':'queued',yes=medical?'approved':'accepted',no=medical?'declined':'rejected';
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
  PROTOCOLIA_SCOPED_CAPABILITIES: resource+'.read,'+resource+'.write'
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
  async function sql(statement){
    const r=spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});
    assert.equal(r.status,0,r.stderr);return r.stdout.trim();
  }
  const call=async(role,path='',body,method=body?'POST':'GET')=>{
    const r=await fetch(base+'/api/'+resource+path,{method,signal:AbortSignal.timeout(10000),
      headers:{...(role?{Authorization:basic(role)}:{}),...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    const text=await r.text();
    return {status:r.status,data:text?JSON.parse(text):null};
  };
  const item=(code,to=env.PROTOCOLIA_MANAGER_USERNAME)=>({code,[assigned]:to,status:initial,
    ...(medical?{requestedAt:'2027-02-01T10:00:00Z',comments:'synthetic'}:{amount:285,purpose:'synthetic'})});
  const decide=(role,code,action='approve')=>call(role,'/'+code+'/'+action,undefined,'POST');
  assert.equal((await call(null)).status,401);
  assert.equal((await call('SCOPED','',{...item('fake'),[owner]:'other'})).status,400);
  assert.equal((await call('SCOPED','',{...item('fake'),status:yes})).status,400);
  const created=await call('SCOPED','',item('first'));
  assert.equal(created.status,201,JSON.stringify(created));
  assert.equal(created.data[owner],env.PROTOCOLIA_SCOPED_USERNAME);
  assert.equal((await call('SCOPED','/first')).status,200);
  assert.equal((await call('READER','/first')).status,404);
  assert.equal((await decide('SCOPED','first')).status,403);
  assert.equal((await call('MANAGER','/first')).status,200);
  assert.equal((await call('SCOPED','',item('other',env.PROTOCOLIA_READER_USERNAME))).status,201);
  assert.equal((await call('MANAGER','/other')).status,404);
  assert.equal((await decide('MANAGER','other')).status,404);
  assert.equal((await call('READER','/other')).status,404);
  assert.equal((await decide('READER','other')).status,403);
  for(const [role,expected] of [['MANAGER',1],['READER',0],['SCOPED',2]]){
    const page=await call(role,'?limit=1&offset=0');
    assert.equal(page.data.total,expected);
    assert.equal(page.data.items.length,Math.min(1,expected));
    if(role==='MANAGER')assert.equal(page.data.items[0].code,'first');
  }
  assert.equal((await call('MANAGER','',item('self'))).status,201);
  assert.equal((await decide('MANAGER','self')).status,404);
  assert.equal((await call('MANAGER','/self')).data.status,initial);
  assert.equal((await call('MANAGER','/first/approve',{[assigned]:'other'})).status,400);
  const result=await decide('MANAGER','first');
  assert.equal(result.status,200);assert.equal(result.data.status,yes);
  assert.equal((await call('SCOPED','/first')).data.status,yes);
  assert.equal((await decide('MANAGER','first','decline')).status,409);
  assert.equal((await call('SCOPED','',item('race'))).status,201);
  const race=await Promise.all(['approve','decline'].map(action=>decide('MANAGER','race',action)));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  const winner=race[0].status===200?yes:no;
  assert.equal((await call('SCOPED','/race')).data.status,winner);
  const audit="SELECT count(*) FROM protocolia_audit_event WHERE operation_name IN ('approve','decline')";
  assert.equal(await sql(audit),'2');
  assert.equal(await sql(audit+" AND actor='review_manager' AND resource_id='race'"),'1');
  await sql("ALTER TABLE protocolia_audit_event ADD CONSTRAINT reject_decision CHECK (resource_id<>'rollback' OR before_value IS NULL)");
  assert.equal((await call('SCOPED','',item('rollback'))).status,201);
  const refused=await decide('MANAGER','rollback');
  assert.ok(refused.status>=400);
  assert.equal((await call('SCOPED','/rollback')).data.status,initial);
  await sql('ALTER TABLE protocolia_audit_event DROP CONSTRAINT reject_decision');
  assert.equal((await decide('MANAGER','rollback','decline')).data.status,no);
  docker('restart','app');await ready(base);
  assert.equal((await call('SCOPED','/race')).data.status,winner);
  assert.equal((await call('MANAGER','/other')).status,404);
  assert.equal(await sql(audit),'3');
  const verify=spawnSync(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root,encoding:'utf8'});
  assert.equal(verify.status,0,verify.stderr);assert.match(verify.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
  console.log('ASSIGNED_REVIEW_PASS',resource,metadata.target);
} finally {
  try { if(started)docker('down','--volumes','--remove-orphans'); }
  finally { rmSync(scratch,{recursive:true,force:true}); }
}
