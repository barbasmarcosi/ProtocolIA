import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

if(process.argv.length!==3)throw Error('Usage: node run-credit-replay-disposable.mjs GENERATED_APP');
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
  PROTOCOLIA_SCOPED_CAPABILITIES: 'branches.read,cases.read,pools.read,customers.read,products.read,credit.command,opening.command',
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
  started=true;
  docker('up','--detach','--build');
  const base='http://127.0.0.1:'+env.PROTOCOLIA_HOST_PORT;
  await ready(base);
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-replay-http.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(child.error)throw child.error;assert.equal(child.status,0,'Credit replay HTTP acceptance failed');
  const browser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-replay-browser.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(browser.error)throw browser.error;assert.equal(browser.status,0,'Credit replay browser acceptance failed');
  // Reuse the generated app and existing disposable database. Move the
  // second test identity to b1 with submit-only authority; no rebuild.
  env.PROTOCOLIA_TEST_TENANT_SCOPED='b1';
  env.PROTOCOLIA_SCOPED_CAPABILITIES='branches.read,cases.read,pools.read,customers.read,products.read,submit.command';
  writeFileSync(join(scratch,'env'),Object.entries(env).map(([k,v])=>k+'='+v).join('\n'),{mode:0o600});
  docker('up','--detach','--no-build');
  await ready(base);
  const decisions=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-decision-http.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
  if(decisions.error)throw decisions.error;assert.equal(decisions.status,0,'Credit decision HTTP acceptance failed');
  const ledger=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-credit-ledger.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:120000});
  if(ledger.error)throw ledger.error;assert.equal(ledger.status,0,'Generated ledger reconciliation failed');

} finally {
  try { if(started)docker('down','--volumes','--remove-orphans'); }
  finally { rmSync(scratch,{recursive:true,force:true}); }
}
