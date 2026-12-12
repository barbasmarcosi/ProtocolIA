import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const frozen='4d06e5fe4c00dcd2e3bd4667a39af29fd804fb08';
const [appArg,reportArg]=process.argv.slice(2);
assert.ok(appArg&&reportArg);
const apps=resolve(appArg),reports=resolve(reportArg);
assert.ok(!existsSync(apps),'Use a fresh generated output directory');
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const run=(cmd,args,timeout=180000)=>spawnSync(cmd,args,{encoding:'utf8',timeout,maxBuffer:32*1024*1024});
function git(args){const r=run('git',args);assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
const freezePaths=['packages','package.json','package-lock.json','examples/vnext','tests/vnext','experiments/five-system-holdout',':(exclude)experiments/five-system-holdout/s9-baseline.mjs',':(exclude)experiments/five-system-holdout/S9.md',':(exclude)experiments/five-system-holdout/s9-coffee-browser.mjs',':(exclude)experiments/five-system-holdout/s9-wolf-acceptance.mjs',':(exclude)experiments/five-system-holdout/s9-realworld-acceptance.mjs'];
assert.equal(git(['diff','--name-only',frozen,'HEAD','--',...freezePaths]),'');
assert.equal(git(['diff','--name-only','HEAD','--',...freezePaths]),'');
const java=run('java',['-version']);
assert.equal(java.status,0,'Java toolchain unavailable');
assert.match((java.stdout??'')+(java.stderr??''),/version "21(?:[."])/,'Java 21 required: infrastructure failure, no candidate scored');
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const cases=[
 {system:'coffee',candidate:'coffee-round1',scope:'full-api-candidate',completeTranslation:false,remaining:'7 frozen browser groups and source UI/stack deviations'},
 {system:'wolf',candidate:'wolf-holdout-full-interval',scope:'full-signature-attempt',completeTranslation:false,remaining:'unbound file import/reset/final/export, overlap and source time semantics'},
 {system:'realworld',candidate:'realworld-holdout',scope:'full-wire-attempt',completeTranslation:false,remaining:'unbound behavior and original upstream Hurl/E2E'},
 {system:'itrust',candidate:'itrust-holdout-partial',scope:'partial-registry',completeTranslation:false,remaining:'no full translated UC1–14/global-requirement contract'},
 {system:'itrust',candidate:'itrust-appointment-witness',scope:'partial-contextual-appointment',completeTranslation:false,remaining:'no full translated contract; partial witness is not external scenario conformance'},
 {system:'tpcc',candidate:'tpcc-holdout',scope:'full-signature-attempt',completeTranslation:false,remaining:'unbound transactions, incomplete schema, ACID/workload/terminal gates'}
];
const report={schema:1,campaign:'S9-frozen-baseline',frozenGenerator:frozen,actualHead:git(['rev-parse','HEAD']),packageTree:git(['rev-parse','HEAD:packages']),sourceManifestSha256:hash('experiments/five-system-holdout/sources.json'),
 acceptanceLocks:Object.fromEntries(['coffee-acceptance.json','wolf-acceptance.json','probe-coffee-complete.mjs','probe-coffee-round1.mjs','probe-wolf-complete.mjs','probe-realworld-acceptance.mjs','probe-itrust-source.mjs','probe-tpcc-full.mjs'].map(p=>[p,hash('experiments/five-system-holdout/'+p)])),
 priorCoffeeEvidence:{head:'73cee188870e60d692ed967679456489431c3bb9',integration:48913728997,jobs:{nestjs:150435412390,'modular-spring':150435412420},countsPerTarget:{PASS:23,FAIL:0,NOT_RUN:7,BLOCKED_BUILD:0},fullSystem:'NOT_APPROVED',note:'prior verified HTTP results, not executed by this build matrix'},
 candidates:[],systems:[]};
const save=()=>writeFileSync(join(reports,'s9-baseline.json'),JSON.stringify(report,null,2)+'\n');
for(const c of cases)for(const target of ['nestjs','modular-spring']){
 const root='examples/vnext/'+c.candidate,out=join(apps,c.candidate+'-'+target),started=Date.now();
 const r=run('npm',['run','app:build','--',root,'--target',target,'--out',out,'--passport']);
 const log=(r.stdout??'')+'\n'+(r.stderr??'')+(r.error?'\n'+String(r.error):'');
 const logFile=c.candidate+'-'+target+'.log';writeFileSync(join(reports,logFile),log);
 const diagnostics=log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsupported|unsafe|invalid|required|missing|failed/i.test(x)).slice(-80);
 const generated=r.status===0&&existsSync(join(out,'protocolia-contract-ir.json'))&&existsSync(join(out,'protocolia-build.json'));
 const infrastructure=!!r.error||/Java 21 is required|ENOSPC|EAI_AGAIN|ECONNRESET|Could not transfer artifact|Could not resolve dependencies|HTTP (?:429|503)/i.test(log);
 const row={...c,target,contractSha256:hash(root+'/contracts/main.tsp'),exit:r.status,elapsedMs:Date.now()-started,
 buildStatus:infrastructure?'INFRA_ERROR':generated?'GENERATED':r.status===0?'MISSING_OUTPUT':'BLOCKED_BUILD',
 diagnostics,logFile,externalAcceptance:'NOT_RUN',fullSystem:'NOT_APPROVED'};
 if(generated)row.irSha256=hash(join(out,'protocolia-contract-ir.json'));
 report.candidates.push(row);save();console.log('S9_BUILD '+JSON.stringify(row));
}
for(const system of ['coffee','wolf','realworld','itrust','tpcc']){
 const rows=report.candidates.filter(c=>c.system===system);
 report.systems.push({system,fullSystem:'NOT_APPROVED',completeTranslation:false,generatedCandidates:rows.filter(c=>c.buildStatus==='GENERATED').length,attempts:rows.length,
 acceptance:system==='coffee'?'PRIOR_23_OF_30_PER_TARGET':'NOT_RUN',note:system==='itrust'?'No full contract exists; partial builds cannot prove system feasibility.':'No full-system approval from a build result.'});
}
assert.equal(git(['diff','--name-only','HEAD','--',...freezePaths]),'');
report.summary={systems:5,approved:0,attempts:report.candidates.length,generated:report.candidates.filter(c=>c.buildStatus==='GENERATED').length,blockedBuild:report.candidates.filter(c=>c.buildStatus==='BLOCKED_BUILD').length,infrastructureErrors:report.candidates.filter(c=>['INFRA_ERROR','MISSING_OUTPUT'].includes(c.buildStatus)).length};
save();console.log('S9_BASELINE '+JSON.stringify(report.summary));
// Build refusals are data, not successful acceptance. Infrastructure failures
// must remain visible even if the other systems completed.
assert.equal(report.summary.infrastructureErrors,0,'Incomplete infrastructure execution; inspect the per-attempt logs');
