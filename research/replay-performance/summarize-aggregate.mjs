import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2],pairs=[];
for(const pair of [1,2]){
 const read=mode=>JSON.parse(readFileSync(join(dir,pair+'-'+mode+'.json'),'utf8'));
 const a=read('baseline'),b=read('candidate');
 for(const x of [a,b]){
  assert.equal(x.mode,'full');assert.equal(x.status,'reconciled_after_restart');assert.equal(x.recoveryVerified,true);assert.equal(x.failures,0);assert.equal(x.dbAfter.deadlocks,0);assert.equal(x.peakInFlight,100);
 }
 assert.deepEqual(a.workload,b.workload);assert.deepEqual(a.persisted,b.persisted);assert.equal(a.seed,b.seed);
 const events=x=>x.phases.filter(p=>p.name.startsWith('event_round_')).reduce((n,p)=>n+p.durationMs,0);
 pairs.push({pair,baselineMs:a.durationMs,candidateMs:b.durationMs,ratio:b.durationMs/a.durationMs,baselineEventMs:events(a),candidateEventMs:events(b),baselineDbBytes:a.dbAfter.database_bytes,candidateDbBytes:b.dbAfter.database_bytes});
}
const report={pairs,meanRatio:pairs.reduce((n,p)=>n+p.ratio,0)/2,scope:'aggregate projection only; indexed generated baseline and new generated build, same workload; fresh installs, not in-place migration'};
writeFileSync(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n');console.log('GENERATED_REPLAY_AGGREGATE_PAIRED_PASS '+JSON.stringify(report));
