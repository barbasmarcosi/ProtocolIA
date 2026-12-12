import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';

if(process.argv.length!==4||!['nestjs','modular-spring'].includes(process.argv[3]))throw Error('Usage: node probe-measurement-effect-flow-http.mjs GENERATED_APP TARGET');
const root = resolve(process.argv[2]);
const metadata = JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
// Restrict this runner to generated apps; never attach to an existing Compose project.
assert.ok(metadata && typeof metadata === 'object');
const project = 'pia_cocome_' + randomBytes(8).toString('hex');
const scratch = mkdtempSync(join(tmpdir(),'pia-cocome-'));
const env = {
  PROTOCOLIA_DB_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH: 'true',
  PROTOCOLIA_MANAGER_USERNAME: 'cocome_manager',
  PROTOCOLIA_MANAGER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME: 'cocome_reader',
  PROTOCOLIA_READER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME: 'atomic_scoped',
  PROTOCOLIA_SCOPED_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES: 'sites.read,aggregates.read,meters.read,measurements.command',
  PROTOCOLIA_TEST_TENANT_MANAGER: 'b1',
  PROTOCOLIA_TEST_TENANT_READER: 'b1',
  PROTOCOLIA_TEST_TENANT_SCOPED: 'b2'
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
  throw new Error('Generated measurement app not healthy');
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
  function sql(statement){
    const r=spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),'exec','-T','db','psql','-X','-qAt','-U','protocolia','-d','protocolia','-v','ON_ERROR_STOP=1'],{cwd:root,input:statement+'\n',encoding:'utf8',timeout:30000});
    assert.equal(r.status,0,r.stderr);return r.stdout.trim();
  }
  async function request(method,path,body,status,credential=basic('MANAGER'),extra={}){
    const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(credential?{authorization:credential}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(15000)});
    const raw=await r.text();assert.equal(r.status,status,method+' '+path+' '+raw.slice(0,300));
    if(r.ok)return JSON.parse(raw);
  }
  const input=(command,delta,meter_id='M1',summary_id='A1',expected_source=3,expected_sink=0,revision_source=0,revision_sink=0)=>({command,delta:String(delta),meter_id,summary_id,expected_source:String(expected_source),expected_sink:String(expected_sink),revision_source:String(revision_source),revision_sink:String(revision_sink)});
  const execute=(body,status=200,credential=basic('MANAGER'),extra={})=>request('POST','/api/record-measurement',body,status,credential,extra);
  sql("ALTER TABLE aggregate ALTER COLUMN operator SET DEFAULT 'cocome_manager'; ALTER TABLE aggregate ALTER COLUMN access_enabled SET DEFAULT 1; ALTER TABLE meter ALTER COLUMN access_enabled SET DEFAULT 1; ALTER TABLE aggregate ALTER COLUMN delegate SET DEFAULT 'nobody'; ALTER TABLE aggregate ALTER COLUMN blocked SET DEFAULT 0; ALTER TABLE aggregate ALTER COLUMN access_level SET DEFAULT 2; ALTER TABLE meter ALTER COLUMN access_level SET DEFAULT 0;");
  sql("INSERT INTO site(id,name) VALUES ('b1','Alpha'),('b2','Beta'); INSERT INTO aggregate(id,site,units,revision) VALUES ('A1','b1',0,0),('A2','b1',0,0),('A3','b2',0,0); INSERT INTO meter(id,site,summary,units,revision) VALUES ('M1','b1','A1',3,0),('M2','b2','A3',3,0); UPDATE aggregate SET operator='atomic_scoped' WHERE id='A3';");
  const snap=()=>sql("SELECT jsonb_build_object('meters',(SELECT jsonb_agg(t ORDER BY id) FROM meter t),'aggregates',(SELECT jsonb_agg(t ORDER BY id) FROM aggregate t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY scope_key,command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t))::text;");
  sql("INSERT INTO aggregate(id,site,units,revision,operator) VALUES ('AUTH-P','b1',0,0,'other_operator'); INSERT INTO meter(id,site,summary,units,revision) VALUES ('AUTH-C','b1','AUTH-P',3,0);");
  sql("INSERT INTO aggregate(id,site,units,revision,access_enabled) VALUES ('STATE-P','b1',0,0,0),('STATE-A','b1',0,0,1); INSERT INTO meter(id,site,summary,units,revision,access_enabled) VALUES ('STATE-C','b1','STATE-P',3,0,1),('STATE-M','b1','STATE-A',3,0,0);");
  const before=snap();
  await execute(input('STATE-PARENT',5,'STATE-C','STATE-P'),404);
  await execute(input('STATE-CHILD',5,'STATE-M','STATE-A'),404);
  await execute({...input('STATE-FORGE',5,'STATE-C','STATE-P'),access_enabled:1},400);
  await execute(input('ACTOR-SPOOF-PARENT',5,'AUTH-C','A2'),404);
  await execute(input('ACTOR-PARENT',5,'AUTH-C','AUTH-P'),404);
  await execute({...input('ACTOR-FORGE',5,'AUTH-C','A2'),operator:'cocome_manager'},400);
  await execute(input('ANON',5),401,'');
  await execute(input('READER',5),403,basic('READER'));
  await execute(input('LINK',5,'M1','A2'),404);
  await execute(input('SCOPE',5,'M2','A3'),404);
  await execute(input('SCOPE',5,'M1','A1'),404,basic('SCOPED'));
  await execute(input('SCOPE',5,'M2','A3'),404,basic('MANAGER'),{'X-ProtocolIA-Tenant':'b2'});
  await execute({...input('FORGE',5),actor:'forged'},400);
  await execute({...input('TYPE',5),delta:5},400);
  await execute(input('LATE',20),409);
  await execute(input('POSTCONDITION',10),409);
  await execute(input('STALE-SOURCE',5,'M1','A1',2,0),409);
  await execute(input('STALE-SINK',5,'M1','A1',3,1),409);
  await execute({...input('BAD-EXPECTED',5),expected_source:'101'},400);
  assert.equal(snap(),before);
  const body=input('OK',5);
  const result={command:'OK',actor:env.PROTOCOLIA_MANAGER_USERNAME,effects:{producer:{units:'8',revision:'1'},consumer:{units:'11',revision:'1'}}};
  const accepted=await Promise.all(Array.from({length:4},()=>execute(body)));
  for(const r of accepted)assert.deepEqual(r,result);
  const after=snap();
  await execute(input('OK',6),409);
  await execute(input('STALE-NEW-COMMAND',1),409);
  assert.equal(snap(),after);
  assert.equal((await request('GET','/api/meters/M1',undefined,200)).units,8);
  assert.equal((await request('GET','/api/aggregates/A1',undefined,200)).units,11);
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='OK'"),'1');
  assert.deepEqual(await execute(Object.fromEntries(Object.entries(body).reverse())),result);
  // Same command key in a different verified scope is an independent operation.
  const other=await execute(input('OK',5,'M2','A3'),200,basic('SCOPED'));
  assert.equal(other.actor,env.PROTOCOLIA_SCOPED_USERNAME);
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='OK'"),'2');
  // Current authorization is checked even for a committed exact retry.
  // Privileged operator simulates revocation; no public owner mutator exists.
  sql("UPDATE aggregate SET operator='other_operator' WHERE id='A1';");
  const revoked=snap();
  await execute(body,404);
  assert.equal(snap(),revoked);
  sql("UPDATE aggregate SET operator='cocome_manager' WHERE id='A1'; UPDATE meter SET summary='A2' WHERE id='M1';");
  const relinked=snap();
  await execute(body,404);
  assert.equal(snap(),relinked);
  sql("UPDATE meter SET summary='A1' WHERE id='M1';");
  sql("UPDATE aggregate SET access_enabled=0 WHERE id='A1';");
  const stateRevoked=snap();await execute(body,404);assert.equal(snap(),stateRevoked);
  sql("UPDATE aggregate SET access_enabled=1 WHERE id='A1'; UPDATE meter SET access_enabled=0 WHERE id='M1';");
  const childStateRevoked=snap();await execute(body,404);assert.equal(snap(),childStateRevoked);
  sql("UPDATE meter SET access_enabled=1 WHERE id='M1';");
  const persisted=snap();
  docker('restart','app');await ready(base);
  assert.deepEqual(await execute(body),result);
  assert.equal(snap(),persisted);
  // Distinct command keys, same observed state: at most one may change
  // the rows. This races the actual generated HTTP and DB lock path.
  sql("INSERT INTO aggregate(id,site,units,revision) VALUES ('A4','b1',0,0); INSERT INTO meter(id,site,summary,units,revision) VALUES ('M3','b1','A4',3,0);");
  const race=await Promise.all(['RACE-A','RACE-B'].map(command=>fetch(base+'/api/record-measurement',{method:'POST',headers:{'content-type':'application/json',authorization:basic('MANAGER')},body:JSON.stringify(input(command,1,'M3','A4')),signal:AbortSignal.timeout(15000)})));
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
  await Promise.all(race.map(r=>r.text()));
  assert.equal(sql("SELECT units FROM meter WHERE id='M3'"),'4');
  assert.equal(sql("SELECT units FROM aggregate WHERE id='A4'"),'7');
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key IN ('RACE-A','RACE-B')"),'1');
  assert.equal(sql("SELECT revision FROM meter WHERE id='M3'"),'1');
  assert.equal(sql("SELECT revision FROM aggregate WHERE id='A4'"),'1');
  // Actual API ABA: both business values return to their original values,
  // but both versions have advanced. The original request must fail.
  sql("INSERT INTO aggregate(id,site,units,revision) VALUES ('A5','b1',7,0),('A6','b1',0,2147483647); INSERT INTO meter(id,site,summary,units,revision) VALUES ('M4','b1','A5',3,0),('M5','b1','A6',3,2147483647);");
  await execute(input('ABA-UP',1,'M4','A5',3,7,0,0));
  await execute(input('ABA-DOWN',-1,'M4','A5',4,7,1,1));
  assert.equal(sql("SELECT units||':'||revision FROM meter WHERE id='M4'"),'3:2');
  assert.equal(sql("SELECT units||':'||revision FROM aggregate WHERE id='A5'"),'7:2');
  const aba=snap();
  await execute(input('ABA-STALE',1,'M4','A5',3,7,0,0),409);
  await execute(input('REVISION-EXHAUSTED',1,'M5','A6',3,0,2147483647,2147483647),409);
  assert.equal(snap(),aba);
  assert.deepEqual(await execute(input('ABA-UP',1,'M4','A5',3,7,0,0)),{command:'ABA-UP',actor:env.PROTOCOLIA_MANAGER_USERNAME,effects:{producer:{units:'4',revision:'1'},consumer:{units:'7',revision:'1'}}});
  assert.equal(snap(),aba);
  // A failed command never reserves a durable key. Corrected input may
  // succeed with that key, then exact retry returns the committed result.
  sql("INSERT INTO aggregate(id,site,units,revision) VALUES ('A7','b1',0,0); INSERT INTO meter(id,site,summary,units,revision) VALUES ('M6','b1','A7',3,0);");
  const preFailure=snap();
  await execute(input('RELEASED',10,'M6','A7'),409);
  assert.equal(snap(),preFailure);
  const corrected=input('RELEASED',5,'M6','A7');
  const correctedResult=await execute(corrected);
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='RELEASED'"),'1');
  const sealed=snap();
  assert.deepEqual(await execute(Object.fromEntries(Object.entries(corrected).reverse())),correctedResult);
  await execute(input('RELEASED',6,'M6','A7'),409);
  assert.equal(snap(),sealed);
  // Individual row bounds and postconditions pass, but sibling sum fails.
  sql("INSERT INTO aggregate(id,site,units,revision) VALUES ('A8','b1',0,0),('A9','b1',0,0); INSERT INTO meter(id,site,summary,units,revision) VALUES ('M7','b1','A8',3,0),('M8','b1','A8',10,0); INSERT INTO meter(id,site,summary,units,revision) SELECT 'CAP'||i,'b1','A9',0,0 FROM generate_series(1,5)i;");
  const preSum=snap();
  await execute(input('SUM-OVER',3,'M7','A8'),409);
  await execute(input('ROW-CAP',1,'CAP1','A9',0,0),409);
  assert.equal(snap(),preSum);
  await execute(input('SUM-EXACT',2,'M7','A8'));
  assert.equal(sql("SELECT sum(units) FROM meter WHERE site='b1' AND summary='A8'"),'15');
  // Only the delegate matches; OR is satisfied through the child.
  sql("INSERT INTO aggregate(id,site,units,revision,operator,delegate,access_level) VALUES ('COMPOSE-P','b1',0,0,'other_operator','cocome_manager',0); INSERT INTO meter(id,site,summary,units,revision,access_level) VALUES ('COMPOSE-C','b1','COMPOSE-P',3,0,2);");
  const composed=input('COMPOSED',1,'COMPOSE-C','COMPOSE-P');
  const composedResult=await execute(composed);
  sql("UPDATE meter SET access_level=0 WHERE id='COMPOSE-C';");
  const deniedOr=snap();await execute(composed,404);assert.equal(snap(),deniedOr);
  sql("UPDATE aggregate SET access_level=2 WHERE id='COMPOSE-P';");
  assert.deepEqual(await execute(composed),composedResult);
  sql("UPDATE aggregate SET blocked=1 WHERE id='COMPOSE-P';");
  const deniedNot=snap();await execute(composed,404);assert.equal(snap(),deniedNot);
  sql("UPDATE aggregate SET blocked=0,delegate='nobody' WHERE id='COMPOSE-P';");
  const deniedActor=snap();await execute(composed,404);assert.equal(snap(),deniedActor);
  sql("UPDATE aggregate SET operator='cocome_manager' WHERE id='COMPOSE-P';");
  assert.deepEqual(await execute(composed),composedResult);
  assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='COMPOSED'"),'1');
  // Contextual visibility must apply to get, count and every page.
  sql("INSERT INTO aggregate(id,site,units,revision,operator) VALUES ('HIDDEN-P','b1',0,0,'other_operator'),('ORPHAN-P','b1',0,0,'cocome_manager'); INSERT INTO meter(id,site,summary,units,revision) VALUES ('HIDDEN-C','b1','HIDDEN-P',1,0);");
  await request('GET','/api/meters/HIDDEN-C',undefined,404);
  await request('GET','/api/aggregates/HIDDEN-P',undefined,404);
  await request('GET','/api/aggregates/ORPHAN-P',undefined,404);
  const allMeters=await request('GET','/api/meters?limit=50&offset=0',undefined,200);
  assert.equal(allMeters.total,allMeters.items.length);
  assert.ok(!allMeters.items.some(x=>['HIDDEN-C','M2','STATE-C','STATE-M'].includes(x.id)));
  const first=await request('GET','/api/meters?limit=1&offset=0',undefined,200);
  assert.equal(first.total,allMeters.total);assert.deepEqual(first.items,allMeters.items.slice(0,1));
  const empty=await request('GET','/api/meters?limit=1&offset=1000000',undefined,200);
  assert.equal(empty.total,allMeters.total);assert.deepEqual(empty.items,[]);
  const allParents=await request('GET','/api/aggregates?limit=50&offset=0',undefined,200);
  assert.equal(allParents.total,allParents.items.length);
  assert.ok(!allParents.items.some(x=>['HIDDEN-P','ORPHAN-P','A3'].includes(x.id)));
  const scopedMeters=await request('GET','/api/meters?limit=50&offset=0',undefined,200,basic('SCOPED'));
  assert.deepEqual(scopedMeters.items.map(x=>x.id),['M2']);assert.equal(scopedMeters.total,1);
  sql("UPDATE aggregate SET blocked=1 WHERE id='A1';");
  await request('GET','/api/meters/M1',undefined,404);
  await request('GET','/api/aggregates/A1',undefined,404);
  const revokedPage=await request('GET','/api/meters?limit=50&offset=0',undefined,200);
  assert.equal(revokedPage.total,allMeters.total-1);
  sql("UPDATE aggregate SET blocked=0 WHERE id='A1';");
  const verify=spawnSync(process.execPath,['protocolia-passport-verify.mjs','verify','--ir','protocolia-contract-ir.json','--out','passport'],{cwd:root,encoding:'utf8'});
  assert.equal(verify.status,0,verify.stderr);assert.match(verify.stdout,/PASS_PORTABLE_INTEGRITY_ONLY/);
  console.log('WRITTEN_EFFECT_GENERATED_HTTP_PASS '+JSON.stringify({target:process.argv[3],scope:true,link:true,lateRollback:true,postconditionRollback:true,compareStateRaceWinners:1,monotonicRevisionABA:true,revisionExhaustion:true,declaredIdempotency:true,contextualActor:true,relatedActor:true,stateAuthorization:true,composedAuthorization:true,contextualReads:true,replayReauthorization:true,collectionInvariant:true,failedKeyRelease:true,crossScopeIdentity:true,concurrentRetries:4,restart:true,passport:true}));
} finally {
  try { if(started)docker('down','--volumes','--remove-orphans'); }
  finally { rmSync(scratch,{recursive:true,force:true}); }
}
