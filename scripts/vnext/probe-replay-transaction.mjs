import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {compileReplayTransaction} from '../../packages/adapters/replay-transaction.mjs';
const plan=compileReplayTransaction({version:'ordered-replay/v0',maxSlots:180,maxEvents:256,maxAmount:'1000000000000000'});
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
function sql(s,expected){const p=spawnSync('psql',args,{input:s+'\n',encoding:'utf8',timeout:60000,maxBuffer:16*1024*1024});if(expected){assert.notEqual(p.status,0);assert.match(p.stderr,expected);return;}assert.equal(p.status,0,p.stderr);return p.stdout.trim();}
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
const pay=(book,pool,day,amount)=>({kind:'pay',book,pool,day:String(day),amount:String(amount)});
const reverse=(book,pool,day,target)=>({kind:'reverse',book,pool,day:String(day),target});
function stmt(id,p,scope='a',actor='operator'){return 'SELECT public.pia_replay_apply('+[scope,actor,id,JSON.stringify(p)].map(quote).join(',')+'::jsonb)::text;';}
const apply=(id,p,scope,actor)=>JSON.parse(sql(stmt(id,p,scope,actor)));
const snapshot=()=>sql("SELECT jsonb_build_array((SELECT jsonb_agg(t ORDER BY scope,id) FROM pia_replay_pool t),(SELECT jsonb_agg(t ORDER BY scope,id) FROM pia_replay_event t),(SELECT jsonb_agg(t ORDER BY scope,event,bucket) FROM pia_replay_posting t),(SELECT jsonb_agg(t ORDER BY scope,id) FROM pia_replay_outcome t))::text;");
function reject(id,p,pattern,scope,actor){const before=snapshot();sql(stmt(id,p,scope,actor),pattern);assert.equal(snapshot(),before);}
sql(plan.ddl);
sql("INSERT INTO pia_replay_pool VALUES ('a','pool',10000,1000,-1),('b','pool',10000,1000,-1); INSERT INTO pia_replay_book VALUES ('a','loan','pool',100),('a','race','pool',100),('a','other','pool',100),('b','loan','pool',100); INSERT INTO pia_replay_slot VALUES ('a','race',1,'work',1000),('a','other',1,'work',1000),('b','loan',1,'work',1000);");
const oracle=spawnSync('python',['-c',[
'import json,sys',
'sys.path.insert(0,"experiments/fineract-credit-grand-challenge")',
'from credit_oracle import Terms,Payment,Reversal,schedule,replay,journal_delta,PRIORITIES',
't=Terms(10001,3,30,100,50,PRIORITIES[0],100)',
'rows=schedule(t);slots=[(i+1,c,row[c]) for i,(row,c) in enumerate((row,c) for row in rows for c in t.priority)]',
'history=[];before=replay(t,history,1000);vectors=[]',
'for e in [Payment("A",140,1,200),Payment("B",110,2,100),Reversal("R",150,3,"A"),Payment("F",160,4,10151),Reversal("RF",180,5,"F"),Payment("T",110,6,200)]:',
' history.append(e);after=replay(t,history,1000);d=journal_delta(before,after)',
' vectors.append({"id":e.id,"day":e.day,"amount":e.amount if isinstance(e,Payment) else None,"target":e.target if isinstance(e,Reversal) else None,"received":str(after["received"]),"status":after["status"],"postings":{k:str(d[v]) for k,v in [("cash","CASH"),("principal","RECEIVABLE"),("interest","INTEREST"),("fee","FEES")]},"totals":{c:{"paid":str(after["paid"][c]),"remaining":str(after["outstanding"][c])} for c in t.priority}});before=after',
'print(json.dumps({"slots":slots,"vectors":vectors}))'
].join('\n')],{encoding:'utf8'});assert.equal(oracle.status,0,oracle.stderr);
const {slots,vectors}=JSON.parse(oracle.stdout);
sql('INSERT INTO pia_replay_slot VALUES '+slots.map(([i,c,a])=>"('a','loan',"+i+','+quote(c)+','+a+')').join(',')+';');
let cash=10000n;
for(const v of vectors){const p=v.target?reverse('loan','pool',v.day,v.target):pay('loan','pool',v.day,v.amount),actual=apply(v.id,p);cash+=BigInt(v.postings.cash);assert.equal(actual.available,String(cash));assert.equal(actual.status,v.status);assert.deepEqual(actual.postings,v.postings);assert.equal(actual.state.received,v.received);assert.deepEqual(actual.state.totals,v.totals);const before=snapshot();assert.deepEqual(apply(v.id,p),actual);assert.equal(snapshot(),before);}
reject('A',pay('loan','pool',140,201),/idempotency/);
reject('A',pay('loan','pool',140,200),/idempotency/,'a','wrong');
reject('bad',reverse('loan','pool',200,'A'),/invalid history/);
reject('wrong',reverse('other','pool',200,'B'),/target unavailable/);
reject('missing',pay('missing','pool',200,1),/book unavailable/);
reject('future',pay('loan','pool',1001,1),/effective day/);
reject('over',pay('loan','pool',200,999999),/invalid history/);
reject('cross',pay('loan','pool',200,1),/pool unavailable/,'c');
sql("UPDATE pia_replay_pool SET closed_through=140 WHERE scope='a' AND id='pool';");
reject('sealed',reverse('loan','pool',200,'B'),/target unavailable/);
reject('sealed-pay',pay('loan','pool',140,1),/effective day/);
const later=apply('open',pay('loan','pool',200,1));assert.equal(later.state.received,'301');
const beforeImmutable=snapshot();sql("UPDATE pia_replay_event SET amount=999 WHERE scope='a' AND id='A';",/immutable history/);sql("DELETE FROM pia_replay_posting WHERE scope='a' AND event='A';",/immutable history/);assert.equal(snapshot(),beforeImmutable);
sql("CREATE FUNCTION test_replay_fail() RETURNS trigger LANGUAGE plpgsql AS $fault$ BEGIN IF NEW.event='fault' THEN RAISE EXCEPTION 'injected posting failure'; END IF; RETURN NEW; END; $fault$; CREATE TRIGGER test_replay_fail BEFORE INSERT ON pia_replay_posting FOR EACH ROW EXECUTE FUNCTION test_replay_fail();");
reject('fault',pay('loan','pool',200,1),/injected posting failure/);
sql("DROP TRIGGER test_replay_fail ON pia_replay_posting; DROP FUNCTION test_replay_fail();");
function concurrent(s){return new Promise((resolve,reject)=>{const p=spawn('psql',args);let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',code=>resolve({code,out,err}));p.stdin.end(s+'\n');});}
const races=await Promise.all(['race1','race2'].map(id=>concurrent(stmt(id,pay('race','pool',200,600)))));assert.deepEqual(races.map(x=>x.code).sort(),[0,3]);assert.match(races.find(x=>x.code!==0).err,/invalid history/);
assert.equal(sql("SELECT count(*) FROM pia_replay_event WHERE scope='a' AND book='race';"),'1');
assert.equal(sql("SELECT count(*) FROM (SELECT scope,event FROM pia_replay_posting GROUP BY scope,event HAVING sum(delta)<>0)t;"),'0');
assert.equal(sql("SELECT count(*) FROM pia_replay_event e LEFT JOIN pia_replay_outcome o ON e.scope=o.scope AND e.id=o.id WHERE o.id IS NULL;"),'0');
console.log('REPLAY_TRANSACTION_NATIVE_PASS: backdated payment, compensating postings, payoff/reopen, scoped idempotency, sealed-period denial, rollback, concurrency; native candidate only');
