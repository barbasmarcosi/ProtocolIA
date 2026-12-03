import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compileBoundedReplay} from './bounded-replay-candidate.mjs';
const spec={version:'bounded-replay/v0',components:['principal','interest','fee'],priority:['fee','interest','principal'],maxRows:60,maxEvents:1024};
const plan=compileBoundedReplay(spec);
const mutate=fn=>{const x=structuredClone(spec);fn(x);assert.throws(()=>compileBoundedReplay(x));};
mutate(x=>x.priority=['fee','fee','principal']);
mutate(x=>x.components[0]='__proto__');
mutate(x=>x.components.push('raw;sql'));
mutate(x=>x.maxEvents=1025);
mutate(x=>x.maxRows=257);
mutate(x=>x.extra='SQL');
const initial={startDay:100,businessDay:150,rows:[{id:1,day:130,amounts:{principal:'100',interest:'5',fee:'0'}}],events:[{id:'P1',kind:'supply',day:120,seq:1,amount:'10'}]};
const bad=fn=>{const x=structuredClone(initial);fn(x);assert.throws(()=>plan.bind(x));};
bad(x=>x.events[0].amount='0');
bad(x=>x.events[0].amount='01');
bad(x=>x.events[0].amount=10);
bad(x=>x.events[0].day=151);
bad(x=>x.events[0].day=99);
bad(x=>x.events[0].id='A\n');
bad(x=>x.events.push({...x.events[0],id:'P2'}));
bad(x=>x.events.push({...x.events[0],seq:2}));
bad(x=>x.events.push({id:'R1',kind:'cancel',seq:2,day:150,target:'absent'}));
bad(x=>x.events.push({id:'R1',kind:'cancel',seq:2,day:119,target:'P1'}));
bad(x=>x.events.push({id:'R1',kind:'cancel',seq:2,day:150,target:'P1'},{id:'R2',kind:'cancel',seq:3,day:150,target:'P1'}));
bad(x=>x.rows[0].id=2);
bad(x=>x.rows[0].amounts.fee='-1');
bad(x=>x.events[0].scope='forged');
const py=spawnSync('python',['experiments/fineract-credit-grand-challenge/replay_vectors.py'],{encoding:'utf8',timeout:120000,maxBuffer:128*1024*1024});
assert.equal(py.status,0,py.stderr);
const vectors=py.stdout.trim().split('\n').map(JSON.parse);
const plans=new Map();
for(const c of vectors){
 const key=c.priority.join(',');
 if(!plans.has(key))plans.set(key,compileBoundedReplay({...spec,priority:c.priority}));
}
const quote=s=>"'"+s.replaceAll("'","''")+"'";
function psql(input){
 const r=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8',timeout:180000,maxBuffer:128*1024*1024});
 assert.equal(r.status,0,r.stderr);return r.stdout.trim().split('\n').map(JSON.parse);
}
const delta=(a,b)=>({CASH:String(BigInt(b.received)-BigInt(a.received)),RECEIVABLE:String(BigInt(a.paid.principal)-BigInt(b.paid.principal)),INTEREST:String(BigInt(a.paid.interest)-BigInt(b.paid.interest)),FEES:String(BigInt(a.paid.fee)-BigInt(b.paid.fee))});
let previous,comparisons=0,rows=0,allocations=0;
for(let offset=0;offset<vectors.length;offset+=100){
 const batch=vectors.slice(offset,offset+100);
 const actual=psql('PREPARE replay(jsonb) AS '+plan.sql+';\n'+batch.map(c=>'EXECUTE replay('+quote(plans.get(c.priority.join(',')).bind(c.input))+'::jsonb);').join('\n')+'\n');
 assert.equal(actual.length,batch.length);
 for(let i=0;i<batch.length;i++){
  const c=batch[i],value=actual[i];
  assert.deepEqual(value,c.expected,'vector '+(offset+i));
  if(c.delta){
   assert.deepEqual(delta(previous,value),c.delta);
   assert.equal(Object.values(delta(previous,value)).reduce((a,b)=>a+BigInt(b),0n),0n);comparisons++;
  }
  previous=value;rows+=value.remaining.length;allocations+=value.allocations.length;
 }
}
const over=structuredClone(initial);over.events[0].amount='106';
assert.deepEqual(psql('PREPARE replay(jsonb) AS '+plan.sql+';\nEXECUTE replay('+quote(plan.bind(over))+'::jsonb);\n'),[{error:'OVER_SUPPLY'}]);
// Non-financial witness: assign scarce capacity to priority-ordered jobs.
const work=compileBoundedReplay({version:'bounded-replay/v0',components:['urgent','routine'],priority:['urgent','routine'],maxRows:4,maxEvents:8});
const input={startDay:0,businessDay:2,rows:[{id:1,day:1,amounts:{urgent:'3',routine:'4'}},{id:2,day:3,amounts:{urgent:'2',routine:'5'}}],events:[{id:'LATE',kind:'supply',day:2,seq:1,amount:'5'},{id:'EARLY',kind:'supply',day:1,seq:2,amount:'3'}]};
const [result]=psql('PREPARE replay(jsonb) AS '+work.sql+';\nEXECUTE replay('+quote(work.bind(input))+'::jsonb);\n');
assert.deepEqual(result.allocations,[{event_id:'EARLY',row_id:1,component:'urgent',amount:'3'},{event_id:'LATE',row_id:1,component:'routine',amount:'4'},{event_id:'LATE',row_id:2,component:'urgent',amount:'1'}]);
assert.deepEqual(result.outstanding,{urgent:'1',routine:'5'});assert.equal(result.past_due,'0');
console.log('BOUNDED_REPLAY_CANDIDATE_PASS '+JSON.stringify({vectors:vectors.length,journalDeltas:comparisons,remainingRows:rows,allocationLines:allocations,invalidPlans:6,invalidHistories:14,overSupplyRejected:true,nonfinancialWitness:true,seed:311208,scope:'pure SQL replay; no persisted command admission or closed-period policy'}));
