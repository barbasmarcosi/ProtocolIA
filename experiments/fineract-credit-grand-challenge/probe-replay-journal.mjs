import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {compileReplayJournal} from './replay-journal-candidate.mjs';
const spec={version:'bounded-replay/v0',components:['principal','interest','fee'],priority:['fee','interest','principal'],maxRows:60,maxEvents:32};
const accounts={supply:'CASH',principal:'RECEIVABLE',interest:'INTEREST',fee:'FEES'};
assert.throws(()=>compileReplayJournal(spec,{...accounts,fee:'CASH'}));
assert.throws(()=>compileReplayJournal(spec,{...accounts,fee:"X';--"}));
assert.throws(()=>compileReplayJournal(spec,{...accounts,extra:'EXTRA'}));
const plan=compileReplayJournal(spec,accounts);
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
const q=s=>"'"+s.replaceAll("'","''")+"'";
function sql(statement,expected){
 const r=spawnSync('psql',args,{input:statement+'\n',encoding:'utf8',timeout:30000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
const seed=plan.bindSeed({startDay:100,businessDay:150,rows:[
 {id:1,day:130,amounts:{principal:'3334',interest:'100',fee:'50'}},
 {id:2,day:160,amounts:{principal:'3334',interest:'67',fee:'0'}},
 {id:3,day:190,amounts:{principal:'3333',interest:'33',fee:'0'}}
],events:[]});
sql(plan.ddl+"\nINSERT INTO pia_replay_clock VALUES ('B1',150,-1),('B2',150,-1),('RACE',150,-1),('FAIL',150,-1);\n"+
 ['B1','B2','RACE','FAIL'].flatMap(scope=>['S','T'].map(stream=>"INSERT INTO pia_replay_stream VALUES("+[scope,stream].map(q).join(',')+",100,150,-1,"+q(JSON.stringify(seed))+"::jsonb);")).join('\n'));
const supply=(day,amount)=>({kind:'supply',day,amount}),cancel=(day,target)=>({kind:'cancel',day,target});
const stmt=(id,payload,stream='S',scope='B1',actor='CLERK')=>"SELECT public.pia_replay_admit("+[scope,stream,actor,id,JSON.stringify(payload)].map(q).join(',')+"::jsonb)::text;";
const close=(id,day,scope='B1',actor='APPROVER')=>"SELECT public.pia_replay_close_day("+[scope,actor,id].map(q).join(',')+","+day+")::text;";
const run=(...args)=>JSON.parse(sql(stmt(...args)));
const snap=()=>sql("SELECT jsonb_build_object('clocks',(SELECT jsonb_agg(t) FROM (SELECT * FROM pia_replay_clock ORDER BY scope_key)t),'events',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_event ORDER BY scope_key,stream_key,seq)t),'postings',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_posting ORDER BY scope_key,stream_key,event_id,account)t),'closes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_replay_close ORDER BY scope_key,day)t))::text;");
const a=run('A',supply(140,'200'));assert.deepEqual(a.journal,{CASH:'200',RECEIVABLE:'-50',INTEREST:'-100',FEES:'-50'});
const b=run('B',supply(110,'100'));assert.deepEqual(b.journal,{CASH:'100',RECEIVABLE:'-100',INTEREST:'0',FEES:'0'});
const c=run('R',cancel(150,'A'));assert.deepEqual(c.journal,{CASH:'-200',RECEIVABLE:'150',INTEREST:'50',FEES:'0'});
run('T1',supply(150,'10'),'T');
assert.deepEqual(run('A',supply(140,'200')),a);
assert.equal(sql("SELECT count(*) FROM pia_replay_posting WHERE scope_key='B1' AND event_id='A';"),'4');
assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,stream_key,event_id FROM pia_replay_posting GROUP BY 1,2,3 HAVING sum(amount)<>0)t;"),'0');
const sealed=JSON.parse(sql(close('CLOSE',150)));
assert.equal(sealed.next_day,151);assert.equal(sealed.streams.S.received,'100');assert.equal(sealed.streams.S.past_due,'3384');assert.equal(sealed.streams.T.received,'10');
assert.deepEqual(sealed.journal_totals,{CASH:'110',RECEIVABLE:'0',INTEREST:'-50',FEES:'-60'});
assert.deepEqual(JSON.parse(sql(close('CLOSE',150))),sealed);
const before=snap();
sql(close('CLOSE',151),'IDEMPOTENCY_CONFLICT');
sql(close('OTHER',150),'STALE_CLOSE');
sql(stmt('OLD',supply(150,'1')),'CLOSED_OR_INVALID_DAY');
sql(stmt('OLD2',supply(150,'1'),'T'),'CLOSED_OR_INVALID_DAY');
sql(stmt('REV',cancel(151,'B')),'INVALID_CANCELLATION');
sql("INSERT INTO pia_replay_posting VALUES ('B1','S','A','CLERK',151,'OTHER',1);",'POSTING_CLOSED');
sql("UPDATE pia_replay_posting SET amount=1;",'IMMUTABLE_EVENT');
sql("DELETE FROM pia_replay_close;",'IMMUTABLE_EVENT');
assert.equal(snap(),before);
run('NEW',supply(151,'1'));assert.equal(run('B',supply(110,'100')).seq,2);
assert.equal(run('OTHER',supply(150,'1'),'S','B2').seq,1);
function concurrent(statement){return new Promise((resolve,reject)=>{
 const c=spawn('psql',args,{stdio:['pipe','pipe','pipe']});let out='',err='';const timeout=setTimeout(()=>{c.kill('SIGKILL');reject(Error('timeout'));},30000);
 c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>err+=x);c.on('error',e=>{clearTimeout(timeout);reject(e);});c.on('close',code=>{clearTimeout(timeout);resolve({code,out:out.trim(),err});});c.stdin.end(statement+'\n');
});}
const race=await Promise.all([concurrent(close('CLOSE',150,'RACE')),...Array.from({length:8},(_,i)=>concurrent(stmt('P'+i,supply(150,'1'),i%2?'S':'T','RACE')))]);
assert.equal(race[0].code,0,race[0].err);
for(const x of race.slice(1).filter(x=>x.code!==0))assert.match(x.err,/CLOSED_OR_INVALID_DAY/);
const closed=JSON.parse(race[0].out),accepted=race.slice(1).filter(x=>x.code===0).length;
assert.equal(Number(closed.streams.S.received)+Number(closed.streams.T.received),accepted);
assert.equal(sql("SELECT count(*) FROM pia_replay_event WHERE scope_key='RACE';"),String(accepted));
sql("CREATE FUNCTION inject_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.scope_key='FAIL' THEN RAISE EXCEPTION 'INJECTED_EVENT_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_event BEFORE INSERT ON pia_replay_event FOR EACH ROW EXECUTE FUNCTION inject_failure();");
const pre=snap();sql(stmt('FAIL',supply(140,'10'),'S','FAIL'),'INJECTED_EVENT_FAILURE');assert.equal(snap(),pre);
sql("DROP TRIGGER fail_event ON pia_replay_event;");
run('OK',supply(140,'10'),'S','FAIL');
sql("CREATE FUNCTION inject_close_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.scope_key='FAIL' THEN RAISE EXCEPTION 'INJECTED_CLOSE_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_close BEFORE INSERT ON pia_replay_close FOR EACH ROW EXECUTE FUNCTION inject_close_failure();");
const preClose=snap();sql(close('FAIL',150,'FAIL'),'INJECTED_CLOSE_FAILURE');assert.equal(snap(),preClose);
assert.equal(sql("SELECT count(*) FROM (SELECT scope_key,stream_key,event_id FROM pia_replay_posting GROUP BY 1,2,3 HAVING sum(amount)<>0)t;"),'0');
console.log('REPLAY_JOURNAL_CANDIDATE_PASS '+JSON.stringify({concurrentClosePaymentRequests:8,acceptedBeforeClose:accepted,balancedJournals:true,immutableHistoricalResults:true,scopeClock:true,rollback:true,scope:'operator-seeded SQL experiment; no disbursement/opening ledger or generated auth'}));
