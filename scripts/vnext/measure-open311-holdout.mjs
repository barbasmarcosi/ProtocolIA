import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {verifyApp} from '../../packages/cli/ownership.mjs';
const baseline='59e5d59c38cf003a87d3432fed6f2789e8cfd296';
const [appArg,outputArg,secondsArg]=process.argv.slice(2);
assert.ok(appArg&&outputArg&&Number.isInteger(Number(secondsArg))&&Number(secondsArg)>=0);
const root=resolve(appArg);
const diff=spawnSync('git',['diff','--exit-code',baseline,'HEAD','--','packages','package.json','package-lock.json'],{encoding:'utf8'});
assert.equal(diff.status,0,diff.stdout+'\n'+diff.stderr);
const changes=spawnSync('git',['diff','--name-only',baseline,'HEAD'],{encoding:'utf8'});
assert.equal(changes.status,0,changes.stderr);
const changedPaths=changes.stdout.trim().split('\n').filter(Boolean);
assert.ok(changedPaths.every(p=>p.startsWith('examples/vnext/open311-holdout/')||['scripts/vnext/probe-open311-holdout.mjs','scripts/vnext/run-open311-disposable.mjs','scripts/vnext/measure-open311-holdout.mjs','scripts/vnext/package-open311-handoff.mjs','.github/workflows/open311-holdout.yml'].includes(p)),JSON.stringify(changedPaths));
const seal=verifyApp(root),meta=JSON.parse(readFileSync(join(root,'protocolia-build.json'),'utf8')),ir=JSON.parse(readFileSync(join(root,'protocolia-contract-ir.json'),'utf8'));
const contract=readFileSync('examples/vnext/open311-holdout/contracts/main.tsp','utf8');
const lines=s=>s.split(/\r?\n/).filter(l=>l.trim()).length;
const groups={backend:{files:0,nonblankLines:0,bytes:0},frontend:{files:0,nonblankLines:0,bytes:0},other:{files:0,bytes:0}};
for(const file of Object.keys(seal.files)){
 const group=file.startsWith('web/src/')?'frontend':file.startsWith('src/')?'backend':'other';
 const b=readFileSync(join(root,file));groups[group].files++;groups[group].bytes+=b.length;
 if(group!=='other')groups[group].nonblankLines+=lines(b.toString('utf8'));
}
assert.equal(ir.entities.length,2);assert.equal(ir.operations.length,9);
const result={schema:'protocolia-open311-holdout-metrics/v1',baseline,target:meta.target,contractSha256:meta.contractSha256,irSha256:meta.irSha256,openapiSha256:meta.openapiSha256,entities:ir.entities.length,operations:ir.operations.length,contract:{bytes:Buffer.byteLength(contract),nonblankLines:lines(contract)},managedFiles:Object.keys(seal.files).length,generated:groups,buildElapsedSeconds:Number(secondsArg),coreChangedPaths:0,changedPaths,limitations:'Template and generated file counts are descriptive; wall time includes dependency/build work, not authoring effort. No manual control group, no savings percentage.'};
writeFileSync(outputArg,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log('G08_PASS '+JSON.stringify(result));
