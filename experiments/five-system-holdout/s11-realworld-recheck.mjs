// S11 is an experiment on the verified S10.5 engine, not a replacement for S9.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const [outArg,reportArg]=process.argv.slice(2);
assert.ok(outArg&&reportArg);
const apps=resolve(outArg),reports=resolve(reportArg),engine='57e0f1e2c68eac961a23adcb1ea7a3db46c42fff';
assert.ok(!existsSync(apps),'Fresh outputs required');
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const run=(cmd,args,timeout=300000)=>spawnSync(cmd,args,{encoding:'utf8',timeout,maxBuffer:32*1024*1024});
const git=(...args)=>{const r=run('git',args);assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const paths=['packages','package.json','package-lock.json','examples/vnext','tests/vnext','experiments/five-system-holdout/sources.json','experiments/five-system-holdout/s9-realworld-acceptance.mjs'];
assert.equal(git('diff','--name-only',engine,'HEAD','--',...paths),'');
assert.equal(git('diff','--name-only','HEAD','--',...paths),'');
const java=run('java',['-version']);assert.equal(java.status,0);assert.match(java.stdout+java.stderr,/version "21(?:[."])/);
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const candidate='examples/vnext/realworld-holdout',contract=candidate+'/contracts/main.tsp';
const report={campaign:'S11-realworld-recheck',engine,actualHead:git('rev-parse','HEAD'),packageTree:git('rev-parse','HEAD:packages'),sourceManifestSha256:hash('experiments/five-system-holdout/sources.json'),candidate,contractSha256:hash(contract),partialContractSha256:hash('examples/vnext/realworld-bound-health/contracts/main.tsp'),originalAcceptanceSha256:hash('experiments/five-system-holdout/s9-realworld-acceptance.mjs'),results:[],fullSystem:'NOT_APPROVED'};
const save=()=>writeFileSync(join(reports,'s11-realworld-full.json'),JSON.stringify(report,null,2)+'\n');
for(const target of ['nestjs','modular-spring']){
 const out=join(apps,target),start=Date.now();
 const result=run('npm',['run','app:build','--',candidate,'--target',target,'--out',out,'--passport']);
 const log=(result.stdout??'')+'\n'+(result.stderr??'')+(result.error?'\n'+String(result.error):'');
 const filename='s11-realworld-full-'+target+'.log';writeFileSync(join(reports,filename),log);
 const infrastructure=!!result.error||/Java 21 is required|ENOSPC|EAI_AGAIN|ECONNRESET|Could not transfer artifact|Could not resolve dependencies|HTTP (?:429|503)|Too Many Requests/i.test(log);
 const generated=result.status===0&&existsSync(join(out,'protocolia-contract-ir.json'))&&existsSync(join(out,'protocolia-build.json'));
 const row={target,exit:result.status,elapsedMs:Date.now()-start,buildStatus:infrastructure?'INFRA_ERROR':generated?'GENERATED':result.status===0?'MISSING_OUTPUT':'BLOCKED_BUILD',diagnostics:log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsupported|invalid|required|missing|failed/i.test(x)).slice(-80),logFile:filename,externalHttp:'NOT_RUN',browser:'NOT_RUN',fullSystem:'NOT_APPROVED'};
 if(generated)row.irSha256=hash(join(out,'protocolia-contract-ir.json'));
 if(row.buildStatus==='BLOCKED_BUILD'){row.externalHttp='BLOCKED_BUILD';row.browser='BLOCKED_BUILD';}
 report.results.push(row);save();console.log('S11_REALWORLD_FULL '+JSON.stringify(row));
}
assert.equal(git('diff','--name-only','HEAD','--',...paths),'');
save();
assert.ok(report.results.every(r=>!['INFRA_ERROR','MISSING_OUTPUT'].includes(r.buildStatus)),'Incomplete infrastructure: no approval');
