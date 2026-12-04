import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {compileOrderedReplay} from '../../packages/adapters/ordered-replay.mjs';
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
const header='PREPARE ordered_replay(jsonb,jsonb,integer,integer,integer) AS '+plan.sql+';\n';
// Batches cap stdout size; no executable user SQL. Inputs are validated and
// escaped by the test-only psql bridge; actual drivers must use positional binds.
for(let i=0;i<cases.length;i+=100){
 const batch=cases.slice(i,i+100);
 const sql=header+batch.map(c=>'EXECUTE ordered_replay('+plan.bind(c.input).map(arg).join(',')+');').join('\n')+'\n';
 const pg=spawnSync('psql',['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',timeout:120000,maxBuffer:32*1024*1024});
 assert.equal(pg.status,0,pg.stderr);const lines=pg.stdout.trim().split('\n');assert.equal(lines.length,batch.length);
 for(let j=0;j<batch.length;j++)assert.deepEqual(JSON.parse(lines[j]),batch[j].expected,'replay case '+(i+j));
}
console.log('ORDERED_REPLAY_DIFFERENTIAL_PASS '+JSON.stringify({cases:cases.length,seed:923104,scope:'read-only generic projection; no production event admission or persistence'}));
