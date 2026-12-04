import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2],pairs=[];
for(const pair of [1,2]){
 const load=target=>JSON.parse(readFileSync(join(dir,pair+'-'+target+'.json'),'utf8'));
 const a=load('conventional'),b=load('generated');
 assert.deepEqual(a.workload,b.workload);assert.deepEqual(a.persisted,b.persisted);assert.equal(a.seed,b.seed);
 for(const x of [a,b]){assert.equal(x.failures,0);assert.equal(x.status,'reconciled_after_restart');assert.equal(x.recoveryVerified,true);}
 assert.deepEqual(a.phases.map(p=>p.name),b.phases.map(p=>p.name));
 pairs.push({pair,mode:a.mode,workload:a.workload,persisted:a.persisted,conventionalMs:a.durationMs,generatedMs:b.durationMs,ratio:b.durationMs/a.durationMs,phases:a.phases.map((p,i)=>({phase:p.name,conventionalP95:p.p95Ms,generatedP95:b.phases[i].p95Ms}))});
}
const summary={pairs,scope:'same workload and independent reconciliation/restart; not complete C15 parity or human effort',meanRatio:pairs.reduce((n,p)=>n+p.ratio,0)/pairs.length};
writeFileSync(join(dir,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log('CREDIT_COMPARISON_PAIRED_PASS '+JSON.stringify(summary));
