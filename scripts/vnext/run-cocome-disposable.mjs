import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

if (process.argv.length < 3 || process.argv.length > 4 || (process.argv[3] && !['priced','cash','procurement','integrated','receipt','enterprise-report','enterprise-native','enterprise-integrated','replenishment','grouped-placement','placed-receipt','delivery-report','duration-native','normalized-composition'].includes(process.argv[3]))) throw new Error('Usage: node run-disposable.mjs GENERATED_APP [priced]');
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
  PROTOCOLIA_READER_PASSWORD: randomBytes(18).toString('hex')
};
if(['receipt','enterprise-integrated'].includes(process.argv[3])){
  env.PROTOCOLIA_SCOPED_USERNAME='cocome_receipt_only';
  env.PROTOCOLIA_SCOPED_PASSWORD=randomBytes(18).toString('hex');
  env.PROTOCOLIA_SCOPED_CAPABILITIES='receipts.write,receipts.read,orders.read,lines.read,stock.read,stores.read';
}
if(process.argv[3]==='enterprise-native'){
  env.PROTOCOLIA_SCOPED_USERNAME='cocome_report_only';
  env.PROTOCOLIA_SCOPED_PASSWORD=randomBytes(18).toString('hex');
  env.PROTOCOLIA_SCOPED_CAPABILITIES='enterprises.read,stores.read';
}
if(['grouped-placement','placed-receipt','delivery-report','duration-native','normalized-composition'].includes(process.argv[3])){
  env.PROTOCOLIA_SCOPED_USERNAME='cocome_placement_only';
  env.PROTOCOLIA_SCOPED_PASSWORD=randomBytes(18).toString('hex');
  env.PROTOCOLIA_SCOPED_CAPABILITIES='placements.write,placements.read,placement-lines.read'+(['placed-receipt','delivery-report','duration-native','normalized-composition'].includes(process.argv[3])?',receipts.write,receipts.read':'');
}
if(['duration-native','normalized-composition'].includes(process.argv[3]))env.PROTOCOLIA_SCOPED_CAPABILITIES+=',reports.read,enterprises.read';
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
  if(['grouped-placement','placed-receipt','delivery-report','duration-native','normalized-composition'].includes(process.argv[3])){
    const placement=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-grouped-placement.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
    if(placement.error)throw placement.error;assert.equal(placement.status,0,'CoCoME grouped placement failed');
    if(['placed-receipt','delivery-report','duration-native','normalized-composition'].includes(process.argv[3])){
      const receipt=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-placed-receipt.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
      if(receipt.error)throw receipt.error;assert.equal(receipt.status,0,'Placed receipt failed');
      const browser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-placed-receipt-browser.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
      if(browser.error)throw browser.error;assert.equal(browser.status,0,'Placed receipt browser failed');
      if(['delivery-report','duration-native','normalized-composition'].includes(process.argv[3])){
        const report=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-delivery-report.mjs',import.meta.url)),root,project,join(scratch,'env'),fileURLToPath(new URL('../../examples/vnext/cocome-placed-receipt/tsp-output',import.meta.url))],{env:{...process.env,COCOME_DISPOSABLE:'yes',...(['duration-native','normalized-composition'].includes(process.argv[3])?{COCOME_DURATION_HTTP:'yes',COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED')}: {})},stdio:'inherit',timeout:180000});
        if(report.error)throw report.error;assert.equal(report.status,0,'Delivery report candidate failed');
        if(['duration-native','normalized-composition'].includes(process.argv[3])){
          const durationBrowser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-duration-browser.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
          if(durationBrowser.error)throw durationBrowser.error;assert.equal(durationBrowser.status,0,'Completed order duration browser failed');
          if(process.argv[3]==='normalized-composition'){
            const cross=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-normalized-http.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
            if(cross.error)throw cross.error;assert.equal(cross.status,0,'Normalized composition HTTP failed');
            const fullBrowser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-normalized-browser.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
            if(fullBrowser.error)throw fullBrowser.error;assert.equal(fullBrowser.status,0,'Normalized full browser failed');
          }
        }
      }
    }
  }else if(process.argv[3]==='replenishment'){
    const replenishment=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-replenishment.mjs',import.meta.url)),root,project,join(scratch,'env')],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
    if(replenishment.error)throw replenishment.error;assert.equal(replenishment.status,0,'CoCoME replenishment candidate failed');
  }else if(process.argv[3]==='enterprise-native'){
    const report=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-enterprise-native.mjs',import.meta.url)),root,project,join(scratch,'env')],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000
    });
    if(report.error)throw report.error;assert.equal(report.status,0,'CoCoME generated report failed');
    const browser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-grouped-stock-browser.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes'},stdio:'inherit',timeout:180000});
    if(browser.error)throw browser.error;assert.equal(browser.status,0,'CoCoME enterprise report browser failed');
  }else if(process.argv[3]==='enterprise-report'){
    const report=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-enterprise-report.mjs',import.meta.url)),root,project,join(scratch,'env')],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000
    });
    if(report.error)throw report.error;
    assert.equal(report.status,0,'CoCoME enterprise report candidate failed');
  }else{
  const child=spawnSync(process.execPath,[fileURLToPath(new URL(['procurement','integrated','receipt','enterprise-integrated'].includes(process.argv[3])?'./probe-cocome-procurement.mjs':process.argv[3]==='cash'?'./probe-cocome-cash.mjs':process.argv[3]==='priced'?'./probe-priced-http.mjs':'./probe-cocome.mjs',import.meta.url))],{
    env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},
    stdio:'inherit',timeout:180000
  });
  if(child.error)throw child.error;
  assert.equal(child.status,0,'CoCoME HTTP acceptance failed');
  if(['procurement','integrated'].includes(process.argv[3])){
    const candidate=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-receipt-candidate.mjs',import.meta.url)),root,project,join(scratch,'env')],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000
    });
    if(candidate.error)throw candidate.error;
    assert.equal(candidate.status,0,'CoCoME experimental receipt candidate failed');
  }
  if(['receipt','enterprise-integrated'].includes(process.argv[3])){
    const native=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-native-receipt.mjs',import.meta.url)),root,project,join(scratch,'env')],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000
    });
    if(native.error)throw native.error;
    assert.equal(native.status,0,'CoCoME generated receipt failed');
    const receiptBrowser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-receipt-browser.mjs',import.meta.url))],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000
    });
    if(receiptBrowser.error)throw receiptBrowser.error;
    assert.equal(receiptBrowser.status,0,'CoCoME receipt browser acceptance failed');
  }
  if(process.argv[3]==='enterprise-integrated'){
    const composed=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-enterprise-composed.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},stdio:'inherit',timeout:180000});
    if(composed.error)throw composed.error;assert.equal(composed.status,0,'Enterprise composition failed');
    const reportBrowser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-grouped-stock-browser.mjs',import.meta.url))],{env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_SCOPED_AUTH:basic('SCOPED'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:'yes'},stdio:'inherit',timeout:180000});
    if(reportBrowser.error)throw reportBrowser.error;assert.equal(reportBrowser.status,0,'Enterprise composed report browser failed');
  }
  if(['cash','integrated','receipt','enterprise-integrated'].includes(process.argv[3])){
    const browser=spawnSync(process.execPath,[fileURLToPath(new URL('./probe-cocome-cash-browser.mjs',import.meta.url))],{
      env:{...process.env,COCOME_URL:base,COCOME_AUTH:basic('MANAGER'),COCOME_READER_AUTH:basic('READER'),COCOME_DISPOSABLE:'yes',COCOME_ENTERPRISE_INTEGRATED:process.argv[3]==='enterprise-integrated'?'yes':'no'},
      stdio:'inherit',timeout:180000
    });
    if(browser.error)throw browser.error;
    assert.equal(browser.status,0,'CoCoME browser acceptance failed');
  }
  }
} finally {
  try { if(started)docker('down','--volumes','--remove-orphans'); }
  finally { rmSync(scratch,{recursive:true,force:true}); }
}
