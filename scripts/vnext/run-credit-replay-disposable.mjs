import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import {loadProfile,installBranches,verifyInstalledScopes} from './credit-installation-profile.mjs';

const loadOnly=process.argv[3]==='--load',evolutionOnly=process.argv[3]==='--evolution';
const comparisonSmoke=process.argv[3]==='--comparison-smoke';
const workloadOnly=loadOnly||evolutionOnly||comparisonSmoke;
if(process.argv.length!==(workloadOnly?4:3))throw Error('Usage: node run-credit-replay-disposable.mjs GENERATED_APP [--load|--evolution|--comparison-smoke]');
const root = resolve(process.argv[2]);
const metadata = JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8'));
// Restrict this runner to generated apps; never attach to an existing Compose project.
assert.ok(metadata && typeof metadata === 'object');
const project = 'pia_cocome_' + randomBytes(8).toString('hex');
const scratch = mkdtempSync(join(tmpdir(),'pia-cocome-'));
const profile=loadProfile(root);
const actors=profile.actors;
const env = {
  PROTOCOLIA_DB_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_ALLOW_DEMO_AUTH: 'true',
  PROTOCOLIA_MANAGER_USERNAME: actors.manager.username,
  PROTOCOLIA_MANAGER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_READER_USERNAME: actors.reader.username,
  PROTOCOLIA_READER_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_USERNAME: actors.scoped.username,
  PROTOCOLIA_SCOPED_PASSWORD: randomBytes(18).toString('hex'),
  PROTOCOLIA_SCOPED_CAPABILITIES: actors.scoped.capabilities.join(','),
  PROTOCOLIA_TEST_TENANT_MANAGER: actors.manager.branch,
  PROTOCOLIA_TEST_TENANT_READER: actors.reader.branch,
  PROTOCOLIA_TEST_TENANT_SCOPED: actors.scoped.branch
};
function docker(...args) {
  const result = spawnSync('docker',['compose','--project-name',project,'--env-file',join(scratch,'env'),...args],{
    cwd:root, env:{...process.env,...env}, encoding:'utf8', timeout:600000,maxBuffer:4*1024*1024
  });
  if (result.error || result.status !== 0) throw new Error('Compose '+args.join(' ')+' failed: '+(result.stderr||result.error?.message||'').slice(-1800).replaceAll(env.PROTOCOLIA_DB_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_MANAGER_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_READER_PASSWORD,'[redacted]').replaceAll(env.PROTOCOLIA_SCOPED_PASSWORD??'__unused_receipt_secret__','[redacted]'));
  return result.stdout.trim();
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
  throw new Error('Generated app not healthy');
}
function basic(role) {
  const prefix='PROTOCOLIA_'+role+'_';
  return 'Basic '+Buffer.from(env[prefix+'USERNAME']+':'+env[prefix+'PASSWORD']).toString('base64');
}
let started=false;
try {
  env.PROTOCOLIA_HOST_PORT=String(await freePort());
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  if(process.env.CREDIT_CHANGE_PROBE==='yes'){
   env.PROTOCOLIA_SCOPED_CAPABILITIES+=',submit.command';
   writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  }
  started=true;
  docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  await ready(base);
  installBranches(root,project,join(scratch,'env'),profile);
  await verifyInstalledScopes(base,profile,basic);
  if(process.env.CREDIT_CHANGE_PROBE==='yes'){
   const x=spawnSync(process.execPath,[resolve('research/credit-conventional/change/foreign.mjs'),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,CREDIT_FOREIGN_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:120000});
   if(x.error)throw x.error;assert.equal(x.status,0,'Foreign scope change fixture failed');
  }
  if(!workloadOnly){
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-replay-http.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(child.error)throw child.error;assert.equal(child.status,0,'Credit replay HTTP acceptance failed');
  const browser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-replay-browser.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(browser.error)throw browser.error;assert.equal(browser.status,0,'Credit replay browser acceptance failed');
  }
  // Reuse the generated app and existing disposable database. Move the
  // second test identity to b1 with submit-only authority; no rebuild.
  env.PROTOCOLIA_TEST_TENANT_SCOPED=actors.maker.branch;
  env.PROTOCOLIA_SCOPED_CAPABILITIES=actors.maker.capabilities.join(',');
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  docker('up','--detach','--no-build');
  await ready(base);
  if(!workloadOnly){
  const decisions=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-decision-http.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(decisions.error)throw decisions.error;assert.equal(decisions.status,0,'Credit decision HTTP acceptance failed');
  const lifecycle=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-lifecycle-browser.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(lifecycle.error)throw lifecycle.error;assert.equal(lifecycle.status,0,'Credit browser lifecycle failed');
  }
  const profileMode=process.env.CREDIT_REPLAY_PROFILE;
  if(profileMode){
   assert.ok(loadOnly&&['baseline','index'].includes(profileMode),'Replay profile requires isolated full workload');
   const p=spawnSync(process.execPath,[resolve('research/replay-performance/profile.mjs'),root,project,join(scratch,'env'),'prepare'],{env:{...process.env,COCOME_URL:base,COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
   if(p.error)throw p.error;assert.equal(p.status,0,'Replay profile preparation failed');
  }
  const load=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-load.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,CREDIT_LOAD:loadOnly?'full':'smoke',COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:loadOnly?3300000:180000});
  if(load.error)throw load.error;assert.equal(load.status,0,'Credit load workload failed');
  if(profileMode){
   const p=spawnSync(process.execPath,[resolve('research/replay-performance/profile.mjs'),root,project,join(scratch,'env'),'measure'],{env:{...process.env,COCOME_URL:base,COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
   if(p.error)throw p.error;assert.equal(p.status,0,'Replay profile measurement failed');
  }
  if(process.env.CREDIT_COMPARISON_SHARED==='yes'){
   const shared=spawnSync(process.execPath,[resolve('research/credit-conventional/probe-shared.mjs'),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
   if(shared.error)throw shared.error;assert.equal(shared.status,0,'Shared comparison acceptance failed');
  }
  if(process.env.CREDIT_CHANGE_PROBE==='yes'){
   const x=spawnSync(process.execPath,[resolve('research/credit-conventional/change/probe.mjs'),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
   if(x.error)throw x.error;assert.equal(x.status,0,'Prospective repayment evidence failed');
  }
  function reconcile(){
   const ledger=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-ledger.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_DISPOSABLE:'yes',CREDIT_LOAD:workloadOnly?'full':'smoke'},stdio:'inherit',timeout:300000});
   if(ledger.error)throw ledger.error;assert.equal(ledger.status,0,'Generated ledger reconciliation failed');
  }
  reconcile();
  // A database restart is not a new deployment: retain the volume, then
  // retry the exact original committed command and compare against its result.
  const retryBody={command:'L-E-0-0',case_id:'LOAD-0',pool_id:'LP0',payment:String(100+923104%401),effective_day:'100'};
  async function retry(){
   const res=await fetch(base+'/api/repay-credit',{method:'POST',headers:{connection:'close',authorization:basic('MANAGER'),'content-type':'application/json'},body:JSON.stringify(retryBody),signal:AbortSignal.timeout(60000)});
   assert.equal(res.status,200);return await res.json();
  }
  const beforeRestart=await retry();
  function appIdentity(){
   const id=docker('ps','-q','app');
   assert.match(id,/^[a-f0-9]{12,64}$/);
   const status=spawnSync('docker',['inspect','--format','{{.State.StartedAt}} {{.RestartCount}} {{.State.Running}}',id],{encoding:'utf8',timeout:15000});
   assert.equal(status.status,0,'Cannot inspect isolated app identity');
   assert.match(status.stdout.trim(),/ true$/);
   return id+' '+status.stdout.trim();
  }
  const appBefore=appIdentity();
  docker('restart','db');
  try{await ready(base);}catch(error){
   // No environment or raw connection string in logs.
   console.error('CREDIT_RESTART_SERVICE_STATE',docker('ps','--all','--format','{{.Service}} {{.State}} {{.Status}}'));
   throw error;
  }
  // /health may be process-only. Require the actual persisted replay result.
  let recovered;
  for(let i=0;i<30;i++){try{recovered=await retry();break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,1000));}}
  assert.deepEqual(recovered,beforeRestart);
  assert.equal(appIdentity(),appBefore,'Application process restarted during database recovery');
  reconcile();
  console.log('CREDIT_DATABASE_RESTART_REPLAY_PASS');
  if(!workloadOnly){
   const portable=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-portable-restore.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:900000});
   if(portable.error)throw portable.error;assert.equal(portable.status,0,'Credit portable archive restore failed');
  }
  if(evolutionOnly){
   const evolution=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-evolution.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:2400000});
   if(evolution.error)throw evolution.error;assert.equal(evolution.status,0,'Verified atomic evolution failed');
   reconcile();
  }
  if(process.env.CREDIT_LOAD_REPORT){
   const report=JSON.parse(readFileSync(process.env.CREDIT_LOAD_REPORT,'utf8'));
   report.status='reconciled_after_restart';report.recoveryVerified=true;
   writeFileSync(process.env.CREDIT_LOAD_REPORT,JSON.stringify(report,null,2)+'\n');
  }

} finally {
  try { if(started)docker('down','--volumes','--remove-orphans'); }
  finally { rmSync(scratch,{recursive:true,force:true}); }
}
