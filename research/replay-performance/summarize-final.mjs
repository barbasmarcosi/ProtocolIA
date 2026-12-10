import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2],names=['conventional','original','optimized'],blocks=[];
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const orders=[['conventional','original','optimized'],['original','optimized','conventional'],['optimized','conventional','original']];
for(const block of [1,2,3]){
 const reports=Object.fromEntries(names.map(name=>[name,JSON.parse(readFileSync(join(dir,block+'-'+name+'.json'),'utf8'))]));
 const a=reports.original;
 for(const x of Object.values(reports)){
  assert.equal(x.mode,'full');assert.equal(x.status,'reconciled_after_restart');assert.equal(x.recoveryVerified,true);
  assert.equal(x.failures,0);assert.equal(x.dbAfter.deadlocks,0);assert.equal(x.peakInFlight,100);assert.equal(x.retries,1000);
  assert.deepEqual(x.workload,{loans:1000,clients:100,rounds:10,pools:10});
  assert.deepEqual(x.persisted,a.persisted);assert.equal(x.persisted.countedRows,118052);assert.equal(x.seed,a.seed);
  assert.deepEqual(x.hardware,a.hardware);
  assert.deepEqual(x.phases.map(p=>p.name),a.phases.map(p=>p.name));
  assert.ok(x.phases.every(p=>p.failures===0&&p.attempts===p.success));
 }
 const times=Object.fromEntries(names.map(n=>[n,reports[n].durationMs]));
 const ratios={optimizedOriginal:times.optimized/times.original,optimizedConventional:times.optimized/times.conventional,originalConventional:times.original/times.conventional};
 blocks.push({block,order:orders[block-1],times,ratios,databaseBytes:Object.fromEntries(names.map(n=>[n,reports[n].dbAfter.database_bytes])),hardware:a.hardware,persisted:a.persisted,phases:Object.fromEntries(names.map(n=>[n,reports[n].phases.map(p=>({name:p.name,durationMs:p.durationMs,p95Ms:p.p95Ms,p99Ms:p.p99Ms}))]))});
}
const ratioMean=Object.fromEntries(Object.keys(blocks[0].ratios).map(k=>[k,mean(blocks.map(b=>b.ratios[k]))]));
const report={blocks,meanTimes:Object.fromEntries(names.map(n=>[n,mean(blocks.map(b=>b.times[n]))])),ratioMean,scope:'nine full fresh sequential runs, one runner, same contract and workload, not initial-build effort'};
writeFileSync(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n');
console.log('CREDIT_OPTIMIZED_DIRECT_COMPARISON_PASS '+JSON.stringify({blocks:blocks.map(({block,order,times,ratios,persisted})=>({block,order,times,ratios,persisted})),meanTimes:report.meanTimes,ratioMean}));
