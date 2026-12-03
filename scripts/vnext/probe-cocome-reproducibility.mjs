import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {verifyApp} from '../../packages/cli/ownership.mjs';
import {verifyContractSource} from '../../packages/cli/contract-source-snapshot.mjs';
import {verifyPassport} from '../research/project-passport.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const [firstArg,target,evidenceArg]=process.argv.slice(2);
assert.ok(firstArg&&['nestjs','modular-spring'].includes(target)&&evidenceArg);
const first=resolve(firstArg),evidence=resolve(evidenceArg);
const hash=x=>createHash('sha256').update(x).digest('hex');
const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file),'utf8'));
function verify(dir){
 const seal=verifyApp(dir),meta=read(dir,'protocolia-build.json');
 assert.equal(meta.target,target);
 assert.equal(hash(readFileSync(join(dir,'protocolia-contract-ir.json'))),meta.irSha256);
 assert.equal(hash(readFileSync(join(dir,'protocolia-contract-openapi.json'))),meta.openapiSha256);
 assert.equal(verifyContractSource(join(dir,'protocolia-contract-source'),join(dir,'protocolia-contract-source.lock.json')).contractSha256,meta.contractSha256);
 const passport=verifyPassport(join(dir,'protocolia-contract-ir.json'),join(dir,'passport'));
 assert.equal(passport.irSha256,meta.passport.irSha256);
 return {seal,meta};
}
const initial=verify(first);
// Source is copied from the generated handoff, not the original fixture. Keep
// it under the checkout only for pinned TypeSpec workspace module resolution.
const project=mkdtempSync(join(root,'examples/vnext/.cocome-rebuild-'));
const scratch=mkdtempSync(join(tmpdir(),'pia-cocome-rebuild-')),second=join(scratch,'app');
try{
 cpSync(join(first,'protocolia-contract-source'),project,{recursive:true});
 verifyContractSource(project,join(first,'protocolia-contract-source.lock.json'));
 const child=spawnSync(process.execPath,[join(root,'packages/cli/protocolia.mjs'),'build',project,'--target',target,'--out',second,'--passport'],{cwd:root,stdio:'inherit',timeout:900000});
 if(child.error)throw child.error;assert.equal(child.status,0,'Rebuild from frozen source failed');
 const rebuilt=verify(second);
 assert.deepEqual(rebuilt.meta,initial.meta,'Build metadata drift');
 assert.deepEqual(rebuilt.seal,initial.seal,'Managed source/contract/lock/Passport byte drift');
 assert.ok(Object.keys(initial.seal.files).length>20);
 const ir=read(second,'protocolia-contract-ir.json');
 assert.equal(ir.entities.length,11);
 // Fresh-source reproducibility is not a migration of an existing database.
 assert.throws(()=>diffContracts(ir,ir));
 // Verify tamper detection independently, even after a successful rebuild.
 const original=readFileSync(join(second,'protocolia-contract-ir.json'));
 writeFileSync(join(second,'protocolia-contract-ir.json'),Buffer.concat([original,Buffer.from('\n')]));
 assert.throws(()=>verifyApp(second));
 writeFileSync(join(second,'protocolia-contract-ir.json'),original);
 verify(second);
 const record={schema:'protocolia-cocome-reproducibility/v1',target,contractSha256:initial.meta.contractSha256,irSha256:initial.meta.irSha256,openapiSha256:initial.meta.openapiSha256,managedFiles:Object.keys(initial.seal.files).length,managedSealSha256:hash(JSON.stringify(initial.seal)),scope:'same pinned checkout/toolchain; fresh handoff source; byte-identical sealed files; not binary image or live DB evolution',tamperRejected:true,unsupportedEvolutionRejected:true};
 writeFileSync(evidence,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
 console.log('COCOME_COLD_REBUILD_PASS '+JSON.stringify(record));
}finally{rmSync(project,{recursive:true,force:true});rmSync(scratch,{recursive:true,force:true});}
