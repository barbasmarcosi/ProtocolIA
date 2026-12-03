import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {compileReplayAdmission} from './replay-admission-candidate.mjs';
const plan=compileReplayAdmission({version:'bounded-replay/v0',components:['principal','interest','fee'],priority:['fee','interest','principal'],maxRows:60,maxEvents:32});
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
const quote=s=>"'"+s.replaceAll("'","''")+"'";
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
const small=plan.bindSeed({startDay:100,businessDay:150,rows:[{id:1,day:130,amounts:{principal:'100',interest:'0',fee:'0'}}],events:[]});
sql(plan.ddl+'\n'+[
 ['B1','S',seed],['B2','S',seed],['B1','RACE',small],['B1','RETRY',small],['B1','FAIL',small]
].map(([scope,key,demand])=>"INSERT INTO pia_replay_stream VALUES("+[scope,key].map(quote).join(',')+",100,150,-1,"+quote(JSON.stringify(demand))+"::jsonb);").join('\n'));
const supply=(day,amount)=>({kind:'supply',day,amount}),cancel=(day,target)=>({kind:'cancel',day,target});
const statement=(id,payload,stream='S',scope='B1',actor='CLERK')=>"SELECT public.pia_replay_admit("+[scope,stream,actor,id,JSON.stringify(payload)].map(quote).join(',')+"::jsonb)::text;";
function run(id,payload,stream='S',scope='B1',actor='CLERK'){return JSON.parse(sql(statement(id,payload,stream,scope,actor)));}
const snapshot=()=>sql("SELECT COALESCE(jsonb_agg(t),'[]'::jsonb)::text FROM (SELECT * FROM pia_replay_event ORDER BY scope_key,stream_key,seq)t;");
const zero=snapshot();
sql(statement('BAD',supply(151,'1')),'CLOSED_OR_INVALID_DAY');
sql(statement('BAD',supply(99,'1')),'CLOSED_OR_INVALID_DAY');
sql(statement('BAD',supply(120,'10252')),'OVER_SUPPLY');
sql(statement('BAD',{...supply(120,'1'),seq:1}),'INVALID_AMOUNT');
sql(statement('BAD',cancel(150,'MISSING')),'INVALID_CANCELLATION');
sql(statement('BAD',supply(120,'1'),'S','UNKNOWN'),'NOT_FOUND');
assert.equal(snapshot(),zero);
const a=run('A',supply(140,'200'));assert.equal(a.seq,1);assert.deepEqual(a.component_delta,{principal:'50',interest:'100',fee:'50'});
const b=run('B',supply(110,'100'));assert.equal(b.seq,2);assert.deepEqual(b.component_delta,{principal:'100',interest:'0',fee:'0'});
assert.deepEqual(b.state.allocations,[{event_id:'B',row_id:1,component:'fee',amount:'50'},{event_id:'B',row_id:1,component:'interest',amount:'50'},{event_id:'A',row_id:1,component:'interest',amount:'50'},{event_id:'A',row_id:1,component:'principal',amount:'150'}]);
const rev=run('R',cancel(150,'A'));assert.equal(rev.seq,3);assert.deepEqual(rev.component_delta,{principal:'-150',interest:'-50',fee:'0'});assert.equal(rev.supply_delta,'-200');
const before=snapshot();
sql(statement('R2',cancel(150,'A')),'INVALID_CANCELLATION');
sql(statement('A',supply(140,'201')),'IDEMPOTENCY_CONFLICT');
sql(statement('A',supply(140,'200'),'S','B1','OTHER'),'IDEMPOTENCY_CONFLICT');
assert.equal(snapshot(),before);
assert.deepEqual(run('A',supply(140,'200')),a);
assert.equal(run('A',supply(120,'1'),'S','B2').seq,1);
// Test-only operator establishes the closed boundary. No close command yet.
sql("UPDATE pia_replay_stream SET closed_through=120 WHERE scope_key='B1' AND stream_key='S';");
const sealed=snapshot();
sql(statement('SEALED',supply(120,'1')),'CLOSED_OR_INVALID_DAY');
sql(statement('SEALED',cancel(150,'B')),'INVALID_CANCELLATION');
assert.equal(snapshot(),sealed);
assert.deepEqual(run('B',supply(110,'100')),b);
const full=run('FULL',supply(150,'10151'));assert.equal(full.state.status,'settled');
const reopened=run('REOPEN',cancel(150,'FULL'));assert.equal(reopened.state.status,'open');
function concurrent(statement){return new Promise((resolve,reject)=>{
 const c=spawn('psql',args,{stdio:['pipe','pipe','pipe']});let out='',err='';const timeout=setTimeout(()=>{c.kill('SIGKILL');reject(Error('timeout'));},30000);
 c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>err+=x);c.on('error',e=>{clearTimeout(timeout);reject(e);});c.on('close',code=>{clearTimeout(timeout);resolve({code,out:out.trim(),err});});c.stdin.end(statement+'\n');
});}
const race=await Promise.all(Array.from({length:8},(_,i)=>concurrent(statement('P'+i,supply(140,'60'),'RACE'))));
assert.equal(race.filter(x=>x.code===0).length,1);for(const x of race.filter(x=>x.code!==0))assert.match(x.err,/OVER_SUPPLY/);
const retries=await Promise.all(Array.from({length:8},()=>concurrent(statement('SAME',supply(140,'50'),'RETRY'))));
assert.ok(retries.every(x=>x.code===0&&x.out===retries[0].out));
assert.equal(sql("SELECT count(*) FROM pia_replay_event WHERE stream_key='RETRY';"),'1');
sql("CREATE FUNCTION fail_event() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.stream_key='FAIL' THEN RAISE EXCEPTION 'INJECTED_FAILURE'; END IF; RETURN NEW; END$$; CREATE TRIGGER fail_event BEFORE INSERT ON pia_replay_event FOR EACH ROW EXECUTE FUNCTION fail_event();");
const preFailure=snapshot();sql(statement('F',supply(140,'50'),'FAIL'),'INJECTED_FAILURE');assert.equal(snapshot(),preFailure);
sql("DROP TRIGGER fail_event ON pia_replay_event;");
assert.equal(run('F',supply(140,'50'),'FAIL').seq,1);
const final=snapshot();
sql("UPDATE pia_replay_event SET actor_key='FORGED';",'IMMUTABLE_EVENT');
sql("DELETE FROM pia_replay_event;",'IMMUTABLE_EVENT');
sql("TRUNCATE pia_replay_event;",'IMMUTABLE_EVENT');assert.equal(snapshot(),final);
console.log('REPLAY_ADMISSION_CANDIDATE_PASS (trusted date boundary, server sequence, same-stream race, eight retry requests one persisted event, sealed-period admission and cancellation denial, close/reopen balance state, exact deltas, immutable event and rollback; no generated HTTP or actual period close)');
