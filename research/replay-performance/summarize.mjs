import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2],load=(pair,mode,type)=>JSON.parse(readFileSync(join(dir,pair+'-'+mode+'-'+type+'.json'),'utf8')),pairs=[];
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const pair of [1,2]){
 const a=load(pair,'baseline','load'),b=load(pair,'index','load'),pa=load(pair,'baseline','plan'),pb=load(pair,'index','plan');
 for(const x of [a,b]){assert.equal(x.mode,'full');assert.equal(x.status,'reconciled_after_restart');assert.equal(x.recoveryVerified,true);assert.equal(x.failures,0);assert.equal(x.dbAfter.deadlocks,0);assert.equal(x.peakInFlight,100);}
 assert.deepEqual(a.workload,b.workload);assert.deepEqual(a.persisted,b.persisted);assert.equal(a.seed,b.seed);
 assert.equal(pa.mode,'baseline');assert.equal(pb.mode,'index');assert.equal(pa.samples.length,15);assert.equal(pb.samples.length,15);
 const phase=(x,name)=>x.phases.find(p=>p.name===name);
 const events=x=>x.phases.filter(p=>p.name.startsWith('event_round_')).reduce((n,p)=>n+p.durationMs,0);
 pairs.push({pair,baselineMs:a.durationMs,indexMs:b.durationMs,ratio:b.durationMs/a.durationMs,baselineEventMs:events(a),indexEventMs:events(b),baselineLookupMedianMs:median(pa.samples.map(s=>s.ms)),indexLookupMedianMs:median(pb.samples.map(s=>s.ms)),baselineLookupMedianHits:median(pa.samples.map(s=>s.hit)),indexLookupMedianHits:median(pb.samples.map(s=>s.hit)),indexBytes:pb.indexes.find(i=>i.name==='pia_experiment_replay_identity')?.bytes,indexPlanUsed:pb.samples.some(s=>s.nodes.some(n=>n.index==='pia_experiment_replay_identity')),firstEventP95:[phase(a,'event_round_0').p95Ms,phase(b,'event_round_0').p95Ms],lastEventP95:[phase(a,'event_round_9').p95Ms,phase(b,'event_round_9').p95Ms]});
}
const report={pairs,meanRatio:pairs.reduce((n,p)=>n+p.ratio,0)/2,scope:'same generated app; disposable index only; post-load query plans outside timing; no production promotion'};
writeFileSync(join(dir,'summary.json'),JSON.stringify(report,null,2)+'\n');console.log('REPLAY_INDEX_PROFILE_PASS '+JSON.stringify(report));
