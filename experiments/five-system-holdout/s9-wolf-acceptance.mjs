// Re-execute the original 28-criterion acceptance harness against the
// already-existing shared-interval contract on both targets. No assertions
// changed; only candidate, target, namespace and valid request wire mapping.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const [appArg,reportArg]=process.argv.slice(2);
assert.ok(appArg&&reportArg);
const apps=resolve(appArg),reports=resolve(reportArg);
mkdirSync(apps,{recursive:true});mkdirSync(reports,{recursive:true});
const original=readFileSync('experiments/five-system-holdout/probe-wolf-complete.mjs','utf8');
const manifest=JSON.parse(readFileSync('experiments/five-system-holdout/wolf-acceptance.json','utf8'));
assert.equal(manifest.criteria.length,28);
const contract='examples/vnext/wolf-shared-interval/contracts/main.tsp';
const digest=s=>createHash('sha256').update(s).digest('hex');
const start=" await record('UC1.import'",end=' report.fullSystem=rows.every';
const frozenScenarios=original.slice(original.indexOf(start),original.indexOf(end));
assert.ok(frozenScenarios.includes("UC8.reset")&&frozenScenarios.includes("UC6.conflict"));
const results=[];
for(const target of ['nestjs','modular-spring']){
 let harness=original;
 function replace(a,b){assert.equal(harness.split(a).length,2,a);harness=harness.replace(a,()=>b);}
 replace("root='examples/vnext/wolf-holdout-full-interval'","root='examples/vnext/wolf-shared-interval'");
 replace("'--target','nestjs'","'--target','"+target+"'");
 replace(".namespace,'WolfFullIntervalAttempt'",".namespace,'WolfInterval'");
 // Canonical courseName is server-derived in this contract. Valid inputs
 // omit it; original forged-name scenario still sends it explicitly.
 replace("courseCode:c.code,courseName:c.courseName","courseCode:c.code");
 replace("headers:{authorization:auth,","headers:{connection:'close',authorization:auth,");
 assert.equal(harness.slice(harness.indexOf(start),harness.indexOf(end)),frozenScenarios,'Original scenarios changed');
 const out=join(apps,target),reportDir=join(reports,'wolf-shared-'+target);
 mkdirSync(reportDir,{recursive:true});
 const proc=spawnSync(process.execPath,['--input-type=module','-',out,reportDir],{input:harness,encoding:'utf8',timeout:900000,maxBuffer:32*1024*1024});
 const log=(proc.stdout??'')+'\n'+(proc.stderr??'')+(proc.error?'\n'+String(proc.error):'');
 writeFileSync(join(reportDir,'runner.log'),log);
 process.stdout.write(log);
 const file=join(reportDir,'wolf-complete.json');
 const raw=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 const criteria=raw?.criteria??manifest.criteria.map(c=>({...c,status:'NOT_RUN'}));
 assert.deepEqual(criteria.map(c=>c.id),manifest.criteria.map(c=>c.id));
 const counts=Object.fromEntries(['PASS','FAIL','NOT_RUN','BLOCKED_BUILD'].map(s=>[s,criteria.filter(c=>c.status===s).length]));
 const result={target,candidate:'wolf-shared-interval',scope:'partial candidate; four mandatory operations absent; arranged courses and source HHMM/file semantics unresolved',contractSha256:digest(readFileSync(contract)),originalScenarioSha256:digest(frozenScenarios),unchangedScenarios:true,runnerExit:proc.status,infrastructureError:!!proc.error||proc.status!==0,build:raw?.build??null,counts,criteria,fullSystem:'NOT_APPROVED',note:'Sequential fixture dependencies can cascade; missing operations are missing functionality of this candidate, not proven generator limitations. Derived input mapping only; all original business assertions retained.'};
 results.push(result);
 writeFileSync(join(reports,'s9-wolf-acceptance.json'),JSON.stringify({results},null,2)+'\n');
 console.log('S9_WOLF_ACCEPTANCE '+JSON.stringify({target,counts,runnerExit:proc.status,build:raw?.build,fullSystem:result.fullSystem,failures:criteria.filter(c=>c.status==='FAIL').map(c=>({id:c.id,reason:c.reason}))}));
}
assert.ok(results.every(r=>!r.infrastructureError),'Wolf runtime harness incomplete; inspect logs');
