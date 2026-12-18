// F4.A R11 (case 28 of docs/vnext/s33r/ACCEPTANCE.md): regenerating from the
// same contract gives the same application. The given app (already built,
// sealed and untouched) is compared, managed file by managed file, with a
// fresh build of the same project for the same target, and both seals are
// verified, so no generated file was edited.
// Usage: node probe-regeneration-determinism.mjs PROJECT GENERATED_APP TARGET
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {verifyApp} from '../../packages/cli/ownership.mjs';

if(process.argv.length!==5||!['nestjs','modular-spring'].includes(process.argv[4]))throw Error('Usage: node probe-regeneration-determinism.mjs PROJECT GENERATED_APP TARGET');
const [project,app,target]=[resolve(process.argv[2]),resolve(process.argv[3]),process.argv[4]];
const scratch=mkdtempSync(join(tmpdir(),'pia-regen-')),again=join(scratch,'app');
try{
  verifyApp(app);
  const r=spawnSync(process.execPath,['packages/cli/protocolia.mjs','build',project,'--target',target,'--out',again,'--passport'],{encoding:'utf8',timeout:1800000,maxBuffer:32*1024*1024});
  assert.equal(r.status,0,((r.stdout??'')+(r.stderr??'')).slice(-3000));
  verifyApp(again);
  const seal=dir=>JSON.parse(readFileSync(join(dir,'protocolia-ownership.json'),'utf8')).files;
  const [a,b]=[seal(app),seal(again)];
  const differing=[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>a[k]!==b[k]);
  assert.deepEqual(differing,[],'regeneration changed managed files');
  console.log('REGENERATION_DETERMINISTIC '+target+' '+Object.keys(a).length+' managed files');
}finally{rmSync(scratch,{recursive:true,force:true});}
