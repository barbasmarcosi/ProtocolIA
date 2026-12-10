import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {spawnSync} from 'node:child_process';
import {compileOrderedReplay,compileOrderedReplayTotals,compileOrderedReplayPair} from '../../packages/adapters/ordered-replay.mjs';
import {compileExperimentalTotals} from '../../research/replay-performance/totals-only.mjs';
const spec={version:'ordered-replay/v0',maxSlots:180,maxEvents:256,maxAmount:'1000000000000000'};
const plan=compileOrderedReplay(spec);
for(const bad of [{...spec,maxEvents:257},{...spec,maxAmount:'01'},{...spec,sql:'select 1'},{...spec,version:'raw'}])assert.throws(()=>compileOrderedReplay(bad));
const py=spawnSync('python',['-c',[
'import json,sys,random',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,Payment,Reversal,schedule,replay,journal_delta,PRIORITIES',
'rng=random.Random(923104)',
'def witness(t,history,closed=-1):',
' rows=schedule(t)',
' slots=[{"ordinal":str(i+1),"bucket":c,"amount":str(row[c])} for i,(row,c) in enumerate((row,c) for row in rows for c in t.priority)]',
' ords={(row["number"],c):i+1 for i,(row,c) in enumerate((row,c) for row in rows for c in t.priority)}',
' events=[{"id":e.id,"day":str(e.day),"sequence":str(e.seq),"kind":"pay","amount":str(e.amount)} if isinstance(e,Payment) else {"id":e.id,"day":str(e.day),"sequence":str(e.seq),"kind":"reverse","target":e.target} for e in history]',
' result=replay(t,history,1000,closed)',
' expected={"received":str(result["received"]),"allocations":[{"id":eid,"ordinal":ords[(num,c)],"amount":str(a)} for eid,lines in result["allocations"].items() for num,c,a in lines],"balances":[{"ordinal":ords[(row["number"],c)],"bucket":c,"paid":str(row[c]-rem[c]),"remaining":str(rem[c])} for row,rem in zip(rows,result["remaining"]) for c in t.priority],"totals":{c:{"paid":str(result["paid"][c]),"remaining":str(result["outstanding"][c])} for c in t.priority}}',
' return {"input":{"slots":slots,"events":events[::-1],"startDay":str(t.day),"businessDay":"1000","closedThrough":str(closed)},"expected":expected}',
'cases=[]',
'for i in range(100):',
' t=Terms(10001 if i<2 else rng.randint(1,10**12),3 if i<2 else rng.randint(1,60),30 if i<2 else rng.randint(1,90),100 if i<2 else rng.randint(0,1000),50 if i<2 else rng.randint(0,10**8),PRIORITIES[i%2],100)',
' history=[];active=[]',
' cases.append(witness(t,history))',
' for seq in range(1,13):',
'  state=replay(t,history,1000);left=sum(state["outstanding"].values())',
'  if active and (not left or rng.randrange(3)==0):',
'   p=active.pop(rng.randrange(len(active)));e=Reversal("R"+str(seq),1000,seq,p.id)',
'  else:',
'   e=Payment("P"+str(seq),rng.choice([110,120,140,900]),seq,rng.randint(1,left));active.append(e)',
'  history.append(e);cases.append(witness(t,history))',
'print(json.dumps(cases,separators=(",",":")))'
].join('\n')],{encoding:'utf8',timeout:120000,maxBuffer:64*1024*1024});
assert.equal(py.status,0,py.stderr);
const cases=JSON.parse(py.stdout);
const slot={ordinal:'1',bucket:'work',amount:'10'},pay={id:'a',day:'10',sequence:'1',kind:'pay',amount:'7'},reverse={id:'r',day:'20',sequence:'2',kind:'reverse',target:'a'};
const input={slots:[slot],events:[pay],startDay:'0',businessDay:'30',closedThrough:'-1'};
for(const bad of [{...input,slots:[slot,slot]},{...input,events:[pay,pay]},{...input,events:[{...pay,amount:'1;drop'}]},{...input,events:[{...pay,day:10}]},{...input,events:[{...pay,extra:true}]}])assert.throws(()=>plan.bind(bad));
const invalid=[
 {...input,events:[{...pay,amount:'11'}]},
 {...input,events:[{...pay,amount:'11'},reverse]},
 {...input,events:[{...reverse,target:'absent'}]},
 {...input,events:[pay,reverse,{...reverse,id:'r2',sequence:'3'}]},
 {...input,events:[pay,{...reverse,day:'9'}]},
 {...input,events:[pay,reverse],closedThrough:'10'},
 {...input,events:[pay,{...reverse,sequence:'0'}]},
 {...input,events:[{...pay,day:'31'}]}
];
assert.throws(()=>plan.bind(invalid[6]));invalid.splice(6,1);
for(const item of invalid)cases.push({input:item,expected:{error:'invalid_history'}});
cases.push({input,expected:{received:'7',allocations:[{id:'a',ordinal:1,amount:'7'}],balances:[{ordinal:1,bucket:'work',paid:'7',remaining:'3'}],totals:{work:{paid:'7',remaining:'3'}}}});
function literal(s){return "'"+s.replaceAll("'","''")+"'";}
const arg=s=>literal(s);
// Independent slow reference for arbitrary bound inputs. Unlike SQL interval
// intersection, this consumes the ordered slots one at a time. The existing
// Python credit oracle remains the primary expectation for the frozen vectors;
// cross-check it before using this reference to shrink a failing event trace.
function reference(input){
 const slots=[...input.slots].sort((a,b)=>Number(a.ordinal)-Number(b.ordinal));
 const events=[...input.events].sort((a,b)=>Number(a.sequence)-Number(b.sequence));
 const total=slots.reduce((n,s)=>n+BigInt(s.amount),0n),seen=new Map(),reversed=new Set();
 let received=0n;
 for(const e of events){
  const day=Number(e.day);
  if(day<Number(input.startDay)||day>Number(input.businessDay))return {error:'invalid_history'};
  if(e.kind==='pay'){received+=BigInt(e.amount);}
  else{
   const target=seen.get(e.target);
   if(!target||target.kind!=='pay'||reversed.has(e.target)||Number(target.day)>day||
      Number(target.day)<=Number(input.closedThrough)||day<=Number(input.closedThrough))return {error:'invalid_history'};
   reversed.add(e.target);received-=BigInt(target.amount);
  }
  if(received<0n||received>total)return {error:'invalid_history'};
  seen.set(e.id,e);
 }
 const remaining=slots.map(s=>BigInt(s.amount)),allocations=[];
 const active=events.filter(e=>e.kind==='pay'&&!reversed.has(e.id)).sort((a,b)=>Number(a.day)-Number(b.day)||Number(a.sequence)-Number(b.sequence));
 for(const e of active){
  let left=BigInt(e.amount);
  for(let i=0;i<slots.length&&left>0n;i++){
   const n=left<remaining[i]?left:remaining[i];
   if(n===0n)continue;
   remaining[i]-=n;left-=n;
   allocations.push({id:e.id,ordinal:Number(slots[i].ordinal),amount:String(n)});
  }
  assert.equal(left,0n);
 }
 const totals=Object.create(null);
 const balances=slots.map((s,i)=>{
  const paid=BigInt(s.amount)-remaining[i],bucket=totals[s.bucket]??={paid:0n,remaining:0n};
  bucket.paid+=paid;bucket.remaining+=remaining[i];
  return {ordinal:Number(s.ordinal),bucket:s.bucket,paid:String(paid),remaining:String(remaining[i])};
 });
 return {received:String(received),allocations,balances,totals:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,{paid:String(v.paid),remaining:String(v.remaining)}]))};
}
function evaluate(inputs,sqlPlan=plan.sql){
 const header='PREPARE ordered_replay(jsonb,jsonb,integer,integer,integer) AS '+sqlPlan+';\n';
 const sql=header+inputs.map(input=>'EXECUTE ordered_replay('+plan.bind(input).map(arg).join(',')+');').join('\n')+'\n';
 const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
 assert.equal(pg.status,0,pg.stderr);const lines=pg.stdout.trim().split('\n');assert.equal(lines.length,inputs.length);
 return lines.map(line=>JSON.parse(line));
}
function difference(actual,expected){
 if(isDeepStrictEqual(actual,expected))return null;
 return ['error','received','allocations','balances','totals'].find(k=>!isDeepStrictEqual(actual?.[k],expected[k]))??'shape';
}
// Delta debugging with bounded executions; keep the same valid/invalid oracle
// category and first differing result field. Never replace the original failure
// with a passing or differently invalid case. This is event-deletion
// 1-minimality only, not a claim of global minimality or smaller amounts.
function minimize(input,expected,actual,sqlPlan=plan.sql){
 const field=difference(actual,expected);assert.ok(field);
 const category=expected.error??'valid';
 let current=structuredClone(input),granularity=2,attempts=0,complete=true;
 const limit=96;
 function matches(candidate){
  if(attempts>=limit){complete=false;return false;}
  const want=reference(candidate);
  if((want.error??'valid')!==category)return false;
  attempts++;
  const [got]=evaluate([candidate],sqlPlan);
  return difference(got,want)===field;
 }
 while(current.events.length&&complete){
  const size=Math.ceil(current.events.length/granularity);
  let reduced=false;
  for(let i=0;i<current.events.length&&complete;i+=size){
   const candidate={...current,events:current.events.filter((_,j)=>j<i||j>=i+size)};
   if(matches(candidate)){current=candidate;granularity=Math.max(2,granularity-1);reduced=true;break;}
  }
  if(reduced)continue;
  if(granularity>=current.events.length)break;
  granularity=Math.min(current.events.length,granularity*2);
 }
 // Certify the claimed minimality by attempting every single deletion on the
 // final trace, within the same execution budget.
 let oneMinimal=complete;
 for(let i=0;i<current.events.length&&complete;i++){
  if(matches({...current,events:current.events.filter((_,j)=>j!==i)}))oneMinimal=false;
 }
 oneMinimal&&=complete;
 const want=reference(current),[got]=evaluate([current],sqlPlan);
 assert.equal(difference(got,want),field,'Minimized witness must still reproduce mismatch');
 return {field,category,attempts,oneMinimal,input:current,expected:want,actual:got};
}
// Batches cap stdout size; no executable user SQL. Inputs are validated and
// escaped by the test-only psql bridge; actual drivers must use positional binds.
for(let i=0;i<cases.length;i+=100){
 const batch=cases.slice(i,i+100);
 for(const item of batch)assert.deepEqual(reference(item.input),item.expected,'Independent shrinking reference disagrees with frozen oracle');
 const got=evaluate(batch.map(c=>c.input));
 for(let j=0;j<batch.length;j++){
  if(difference(got[j],batch[j].expected)){
   const report=minimize(batch[j].input,batch[j].expected,got[j]);
   console.error('ORDERED_REPLAY_MINIMIZED_FAILURE '+JSON.stringify({seed:923104,index:i+j,original:batch[j].input,...report}));
   assert.deepEqual(got[j],batch[j].expected,'replay case '+(i+j));
  }
 }
}
// Separate experimental projection: no change to runtime or the existing
// detailed oracle/minimizer. All original valid AND invalid vectors remain.
const aggregatePlan=compileOrderedReplayTotals(spec);
assert.equal(aggregatePlan.sql,compileExperimentalTotals(spec).sql,'Runtime projection must match validated experimental SQL byte-for-byte');
const aggregateExpected=x=>x.error?x:{received:x.received,totals:x.totals};
for(let i=0;i<cases.length;i+=100){
 const batch=cases.slice(i,i+100);
 const got=evaluate(batch.map(c=>c.input),aggregatePlan.sql);
 for(let j=0;j<batch.length;j++)assert.deepEqual(got[j],aggregateExpected(batch[j].expected),'aggregate case '+(i+j));
}
// Generic non-financial cases, zeros, sparse ordinals, repeated buckets,
// max-sized slots/events, and amounts above JS safe integers in aggregate.
const maxSpec={version:'ordered-replay/v0',maxSlots:256,maxEvents:256,maxAmount:'1000000000000000'};
const maxFull=compileOrderedReplay(maxSpec),maxTotals=compileOrderedReplayTotals(maxSpec);
const generic=[
 {slots:[{ordinal:'2',bucket:'a',amount:'0'},{ordinal:'5',bucket:'b',amount:'13'},{ordinal:'9',bucket:'a',amount:'7'}],events:[{id:'x',day:'10',sequence:'1',kind:'pay',amount:'13'}],startDay:'0',businessDay:'30',closedThrough:'-1'},
 {slots:[{ordinal:'1',bucket:'zero',amount:'0'}],events:[],startDay:'0',businessDay:'30',closedThrough:'-1'},
 {slots:Array.from({length:256},(_,i)=>({ordinal:String(256-i),bucket:'bucket'+i%4,amount:'1000000000000000'})),events:Array.from({length:256},(_,i)=>({id:'event'+i,day:String(i%31),sequence:String(i+1),kind:'pay',amount:'1000000000000000'})).reverse(),startDay:'0',businessDay:'30',closedThrough:'-1'},
 {slots:[{ordinal:'1',bucket:'a',amount:'10'}],events:[{id:'x',day:'10',sequence:'1',kind:'pay',amount:'11'},{id:'y',day:'20',sequence:'2',kind:'reverse',target:'x'}],startDay:'0',businessDay:'30',closedThrough:'-1'}
];
function genericEvaluate(plan,inputs){
 const sql='PREPARE projection(jsonb,jsonb,integer,integer,integer) AS '+plan.sql+';\n'+inputs.map(input=>'EXECUTE projection('+plan.bind(input).map(arg).join(',')+');').join('\n')+'\n';
 const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
 assert.equal(pg.status,0,pg.stderr);return pg.stdout.trim().split('\n').map(JSON.parse);
}
const fullGeneric=genericEvaluate(maxFull,generic),totalsGeneric=genericEvaluate(maxTotals,generic);
for(let i=0;i<generic.length;i++){
 const expected=reference(generic[i]);assert.deepEqual(fullGeneric[i],expected);assert.deepEqual(totalsGeneric[i],aggregateExpected(expected));
}
console.log('ORDERED_REPLAY_EXPERIMENTAL_TOTALS_EQUIVALENCE_PASS '+JSON.stringify({frozenCases:cases.length,genericCases:generic.length,scope:'same validity prefix, totals only; actual runtime planner'}));
// Paired results must equal independent single-history oracle values,
// even when the before history is invalid and the after one is valid.
function checkPairs(plan,inputs){
 const pairs=inputs.map(after=>{
  const sorted=[...after.events].sort((a,b)=>Number(a.sequence)-Number(b.sequence));
  return {before:{...after,events:sorted.slice(0,-1)},after};
 });
 // Include reverse direction (including invalid -> valid) and equal snapshots.
 const all=[...pairs,...pairs.map(p=>({before:p.after,after:p.before})),...pairs.map(p=>({before:p.after,after:p.after}))];
 for(let i=0;i<all.length;i+=100){
  const batch=all.slice(i,i+100);
  const sql='PREPARE paired(jsonb,jsonb,integer,integer,integer,jsonb) AS '+plan.sql+';\n'+batch.map(input=>'EXECUTE paired('+plan.bind(input).map(arg).join(',')+');').join('\n')+'\n';
  const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
  assert.equal(pg.status,0,pg.stderr);
  const rows=pg.stdout.trim().split('\n').map(JSON.parse);assert.equal(rows.length,batch.length);
  for(let j=0;j<batch.length;j++)assert.deepEqual(rows[j],{before:aggregateExpected(reference(batch[j].before)),after:aggregateExpected(reference(batch[j].after))},'paired case '+(i+j));
 }
 return all.length;
}
const pairPlan=compileOrderedReplayPair(spec),genericPair=compileOrderedReplayPair(maxSpec);
assert.throws(()=>pairPlan.bind({before:input,after:{...input,businessDay:'31'}}));
assert.throws(()=>pairPlan.bind({before:input,after:{...input,slots:[{...slot,amount:'9'}]}}));
const pairedCases=checkPairs(pairPlan,cases.map(c=>c.input))+checkPairs(genericPair,generic);
console.log('ORDERED_REPLAY_PAIR_EQUIVALENCE_PASS '+JSON.stringify({cases:pairedCases,scope:'independent before/after validity and totals, shared slot ranges'}));
// Positive control: inject a deliberate, test-only SQL defect in the reported
// received amount when one specific active event exists. Execute against actual
// disposable PostgreSQL, prove shrinking retains the defect and removes noise,
// and check the same minimized witness passes the unmodified plan.
const control={slots:[{ordinal:'1',bucket:'work',amount:'100'}],events:[
 {id:'noise-a',day:'10',sequence:'1',kind:'pay',amount:'7'},
 {id:'trigger',day:'20',sequence:'2',kind:'pay',amount:'11'},
 {id:'noise-b',day:'30',sequence:'3',kind:'pay',amount:'9'},
 {id:'noise-r',day:'30',sequence:'4',kind:'reverse',target:'noise-a'},
 {id:'noise-c',day:'15',sequence:'5',kind:'pay',amount:'3'}
],startDay:'0',businessDay:'30',closedThrough:'-1'};
const originalReceived="COALESCE((SELECT sum(amount) FROM active),0)::text";
assert.equal(plan.sql.split(originalReceived).length,2);
const mutated=plan.sql.replace(originalReceived,"(COALESCE((SELECT sum(amount) FROM active),0)+CASE WHEN EXISTS(SELECT 1 FROM active WHERE id='trigger') THEN 1 ELSE 0 END)::text");
const want=reference(control),[wrong]=evaluate([control],mutated);
assert.equal(difference(wrong,want),'received');
const minimized=minimize(control,want,wrong,mutated);
assert.equal(minimized.oneMinimal,true);
assert.deepEqual(minimized.input.events.map(e=>e.id),['trigger']);
assert.deepEqual(evaluate([minimized.input])[0],minimized.expected);
console.log('ORDERED_REPLAY_MINIMIZER_CONTROL_PASS '+JSON.stringify({before:control.events.length,after:minimized.input.events.length,attempts:minimized.attempts,field:minimized.field,oneMinimal:minimized.oneMinimal}));
console.log('ORDERED_REPLAY_DIFFERENTIAL_PASS '+JSON.stringify({cases:cases.length,seed:923104,scope:'read-only generic projection; no production event admission or persistence'}));
