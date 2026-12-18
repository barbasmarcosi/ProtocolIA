import assert from 'node:assert/strict';
import {spawnSync,spawn} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {atomicCommandRuntime,atomicCommandComposition,compileAtomicCommand} from '../../packages/adapters/atomic-command.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
const fixture=resolve('examples/vnext/credit-append-boundary');
const source=readFileSync(join(fixture,'contracts/main.tsp'),'utf8'),cfg=readFileSync(join(fixture,'tspconfig.yaml'),'utf8');
function compile(src,diagnostic){
 const root=mkdtempSync(resolve('examples/vnext/.atomic-native-'));
 try{
  mkdirSync(join(root,'contracts'));writeFileSync(join(root,'contracts/main.tsp'),src);writeFileSync(join(root,'tspconfig.yaml'),cfg);
  const r=spawnSync(resolve('node_modules/.bin/tsp'),['compile',root],{encoding:'utf8',timeout:60000});
  if(r.error)throw r.error;const log=(r.stdout??'')+(r.stderr??'');
  if(diagnostic){assert.notEqual(r.status,0,log);assert.ok(log.includes(diagnostic),log);return;}
  assert.equal(r.status,0,log);
  const dir=join(root,'tsp-output');
  return {ir:JSON.parse(readFileSync(join(dir,'@protocolia/compiler/ir.json'),'utf8')),api:JSON.parse(readFileSync(join(dir,'@typespec/openapi3/openapi.json'),'utf8'))};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const initial=compile(source);
const original=initial.ir.operations.find(o=>o.name==='disburseCredit').behavior.atomicCommand.spec;
const second=structuredClone(original);
second.version='atomic-command/v1';second.name='review_credit';delete second.appends;
second.guards=[{op:'eq',a:{op:'field',row:'credit',field:'state'},b:{op:'text',value:'active'}}];
second.effects=[{row:'credit',field:'state',value:{op:'text',value:'reviewed'}}];
const addOp=(src,spec,model='ReviewResult')=>src.replace(' @route("/health")',
 ' model ReviewCreditEffects { @minLength(1) @maxLength(40) state:string; } model ReviewEffects { credit:ReviewCreditEffects; } model ReviewResult { @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) command:string; @pattern("^[A-Za-z0-9_-]{1,40}$") @minLength(1) @maxLength(40) actor:string; effects:ReviewEffects; }\n'+
 ' @route("/api/review-credit") @post @behavior("atomicCommand","CreditCase") @capability("review.command") @atomicCommand('+JSON.stringify(JSON.stringify(spec))+')\n'+
 ' op reviewCredit(@body input:AllocationInput):'+model+' | Invalid | Unauthenticated | Forbidden | Missing | Conflict;\n @route("/health")');
const expanded=source.replace('active:"active"','active:"active", reviewed:"reviewed"');
assert.notEqual(expanded,source);
const accumulated=readFileSync(resolve("examples/vnext/credit-composed-boundary/contracts/main.tsp"),"utf8");
const {ir,api}=compile(accumulated);
validateIr(ir);
const composition=atomicCommandComposition(ir,api);
assert.equal(composition.commands.length,2);
assert.deepEqual(composition.scopeColumns,{Branch:'id',CreditCase:'branch',CashPool:'branch'});
const byName=Object.fromEntries(composition.commands.map(c=>[c.name,c]));
assert.deepEqual(byName.disburseCredit.plan.lockOrder,byName.reviewCredit.plan.lockOrder);
assert.equal(composition.ddl.filter(s=>s.startsWith('CREATE TABLE public.pia_atomic_command_outcome')).length,1);
assert.equal(composition.ddl.filter(s=>s.startsWith('CREATE INDEX ')).length,0,'Non-replay composition must not gain a replay index');
assert.throws(()=>atomicCommandRuntime(ir,api),/exactly one command/);
const out=mkdtempSync(resolve('examples/vnext/.composition-denial-'));
try{for(const [name,generate] of [['nest',nest],['spring',spring]])generate(ir,api,join(out,name));}
finally{rmSync(out,{recursive:true,force:true});}
const duplicate=structuredClone(original);duplicate.name='review_credit';
// Both targets now refuse the shared append collection while compiling the contract,
// so the collision never reaches an IR from which code could be generated.
compile(addOp(expanded,duplicate,'AllocationResult'),'Shared append collection unsupported');
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
function sql(statement,expected){
 const r=spawnSync('psql',args,{input:statement+'\n',encoding:'utf8',timeout:30000});
 if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}
 assert.equal(r.status,0,r.stderr);return r.stdout.trim();
}
sql([
 'CREATE TABLE branch(id text PRIMARY KEY,name text NOT NULL);',
 'CREATE TABLE cash_pool(id text PRIMARY KEY,branch text NOT NULL REFERENCES branch,available numeric(30,0) NOT NULL);',
 'CREATE TABLE credit_case(id text PRIMARY KEY,branch text NOT NULL REFERENCES branch,pool text NOT NULL REFERENCES cash_pool,state text NOT NULL,amount numeric(30,0) NOT NULL,allocated numeric(30,0) NOT NULL,count integer NOT NULL,period integer NOT NULL,rate integer NOT NULL,fee integer NOT NULL,day integer NOT NULL);',
 ...composition.ddl,
 "INSERT INTO branch VALUES ('B1','One'),('B2','Two');",
 "INSERT INTO cash_pool VALUES ('P1','B1',100000);",
 "INSERT INTO credit_case VALUES ('C1','B1','P1','approved',10001,0,3,30,100,50,100);"
].join('\n'));
const snapshot=()=>sql("SELECT jsonb_build_object('credit',(SELECT jsonb_agg(t) FROM credit_case t),'cash',(SELECT jsonb_agg(t) FROM cash_pool t),'outcomes',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY command_key)t),'schedule',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_append_installment ORDER BY ordinal)t))::text;");
const run=(name,key,expected,scope='B1',actor='CLERK')=>sql("SELECT public."+byName[name].functionName+"('"+scope+"','"+actor+"','"+key+"','{\"case_id\":\"C1\",\"pool_id\":\"P1\"}'::jsonb);",expected);
const before=snapshot();
run('reviewCredit','EARLY','GUARD_FAILED');assert.equal(snapshot(),before);
const disbursed=run('disburseCredit','DISBURSE');
assert.equal(JSON.parse(disbursed).effects.pool.available,'89999');
const after=snapshot();
run('reviewCredit','DISBURSE','IDEMPOTENCY_CONFLICT');assert.equal(snapshot(),after);
run('reviewCredit','CROSS','ROW_NOT_FOUND','B2');assert.equal(snapshot(),after);
const reviewed=run('reviewCredit','REVIEW');
assert.deepEqual(JSON.parse(reviewed).effects,{credit:{state:'reviewed'}});
assert.equal(run('reviewCredit','REVIEW'),reviewed);
assert.equal(run('disburseCredit','DISBURSE'),disbursed);
const final=snapshot();
run('reviewCredit','REVIEW','IDEMPOTENCY_CONFLICT','B1','OTHER');
run('disburseCredit','REVIEW','IDEMPOTENCY_CONFLICT');
run('disburseCredit','AGAIN','GUARD_FAILED');
assert.equal(snapshot(),final);
assert.equal(sql("SELECT state FROM credit_case WHERE id='C1';"),'reviewed');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P1';"),'89999');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'2');
assert.equal(sql("SELECT count(*) FROM pia_append_installment;"),'3');
assert.equal(sql("SELECT sum(signed_amount) FROM pia_append_posting;"),'0');
// Compete across DIFFERENT operations with the same scope and command key.
// Review may observe the old state or the committed outcome, but it must never
// win this race or mutate the loan after a conflicting command identity.
sql("INSERT INTO credit_case VALUES ('C2','B1','P1','approved',1000,0,3,30,100,50,100);");
function concurrent(name){
 return new Promise((resolve,reject)=>{
  const child=spawn('psql',args,{stdio:['pipe','pipe','pipe']});
  let out='',err='';
  const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('concurrent command timeout'));},30000);
  child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);
  child.on('error',e=>{clearTimeout(timer);reject(e);});
  child.on('close',code=>{clearTimeout(timer);resolve({code,out:out.trim(),err});});
  child.stdin.end("SELECT public."+byName[name].functionName+"('B1','CLERK','RACE','{\"case_id\":\"C2\",\"pool_id\":\"P1\"}'::jsonb);\n");
 });
}
const [disburseRace,reviewRace]=await Promise.all([concurrent('disburseCredit'),concurrent('reviewCredit')]);
assert.equal(disburseRace.code,0,disburseRace.err);
assert.notEqual(reviewRace.code,0);assert.match(reviewRace.err,/GUARD_FAILED|IDEMPOTENCY_CONFLICT/);
assert.equal(sql("SELECT state FROM credit_case WHERE id='C2';"),'active');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P1';"),'88999');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='RACE';"),'1');
assert.equal(sql("SELECT count(*) FROM pia_append_installment WHERE command_key='RACE';"),'3');
console.log('ATOMIC_COMPOSITION_NATIVE_PASS (actual TypeSpec and PostgreSQL, two commands share scope, immutable outcome and stable lock order; concurrent cross-command ID collision, replay after state change, scope denial, duplicate collection rejection and both adapters emit the shared command graph)');

// Composable predicates, separately derived candidate. Historical assertions
// above remain unchanged. The reference relation guard must stay outside OR.
const predicate=structuredClone(second);
predicate.name='review_predicates';
const F=field=>({op:'field',row:'credit',field});
const I=value=>({op:'integer',value:String(value)});
const T=value=>({op:'text',value});
const eq=(a,b)=>({op:'eq',a,b});
predicate.guards=[{op:'and',args:[
 eq(F('state'),T('active')),
 {op:'or',args:[
  eq(F('amount'),I(1000)),
  {op:'and',args:[eq(F('amount'),I(2000)),{op:'not',arg:eq(F('allocated'),I(0))}]}
 ]}
]}];
const candidate=compile(addOp(expanded,predicate));
validateIr(candidate.ir);
const candidatePlan=atomicCommandComposition(candidate.ir,candidate.api);
const nested=candidatePlan.commands.find(c=>c.name==='reviewCredit');
assert.ok(nested);
const dir=mkdtempSync(resolve('examples/vnext/.predicate-generated-'));
try{
 for(const [name,generate] of [['nest',nest],['spring',spring]])generate(candidate.ir,candidate.api,join(dir,name));
}finally{rmSync(dir,{recursive:true,force:true});}
function denyPredicate(fn){
 const bad=structuredClone(predicate);fn(bad);
 compile(addOp(expanded,bad),'protocolia-invalid-atomic-command');
 const direct=structuredClone(candidate.ir);
 direct.operations.find(o=>o.name==='reviewCredit').behavior.atomicCommand.spec=bad;
 assert.throws(()=>atomicCommandComposition(direct,candidate.api));
}
denyPredicate(x=>x.guards=[{op:'or',args:[]}]);
denyPredicate(x=>x.guards=[{op:'not',arg:eq(F('unknown'),I(1))}]);
denyPredicate(x=>x.guards=[{op:'and',args:[eq(F('amount'),I(1)),eq(F('state'),I(1))]}]);
denyPredicate(x=>x.guards=[{op:'or',args:[eq(F('amount'),I(1)),{op:'raw',sql:'true'}]}]);
denyPredicate(x=>x.guards=[{op:'not',arg:eq(F('amount'),I(1)),extra:true}]);
denyPredicate(x=>{let g=eq(F('amount'),I(1));for(let i=0;i<9;i++)g={op:'not',arg:g};x.guards=[g];});
denyPredicate(x=>x.guards=[{op:'or',args:Array.from({length:9},()=>eq(F('amount'),I(1)))}]);
denyPredicate(x=>{const leaf=eq(F('amount'),I(1));const group={op:'or',args:Array.from({length:8},()=>leaf)};x.guards=[{op:'and',args:Array.from({length:8},()=>group)},{op:'and',args:Array.from({length:8},()=>group)}];});
// The older append profile cannot opt into the new predicate syntax.
const oldProfile=structuredClone(original);oldProfile.name='review_credit';oldProfile.guards=predicate.guards;
compile(addOp(expanded,oldProfile,'AllocationResult'),'protocolia-invalid-atomic-command');
sql(nested.plan.ddl);
sql("INSERT INTO cash_pool VALUES ('P2','B1',100000); INSERT INTO credit_case VALUES ('G1','B1','P1','active',1000,0,3,30,100,50,100),('G2','B1','P1','active',2000,2000,3,30,100,50,100),('G3','B1','P1','active',2000,0,3,30,100,50,100),('G4','B1','P1','approved',1000,0,3,30,100,50,100),('G5','B1','P1','active',3000,3000,3,30,100,50,100);");
const guarded=(id,key,pool='P1',scope='B1',error)=>sql("SELECT public."+nested.functionName+"('"+scope+"','CLERK','"+key+"','"+JSON.stringify({case_id:id,pool_id:pool})+"'::jsonb);",error);
const unchanged=snapshot();
for(const id of ['G3','G4','G5'])guarded(id,id+'-DENY','P1','B1','GUARD_FAILED');
guarded('G1','WRONG-LINK','P2','B1','GUARD_FAILED');
guarded('G1','WRONG-SCOPE','P1','B2','ROW_NOT_FOUND');
assert.equal(snapshot(),unchanged);
for(const id of ['G1','G2']){
 const result=guarded(id,id+'-PASS');
 assert.deepEqual(JSON.parse(result).effects,{credit:{state:'reviewed'}});
 assert.equal(guarded(id,id+'-PASS'),result);
}
const accepted=snapshot();
guarded('G1','AFTER','P1','B1','GUARD_FAILED');
assert.equal(snapshot(),accepted);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='review_predicates';"),'2');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P2';"),'100000');
console.log('BOUNDED_BOOLEAN_PREDICATES_PASS (real TypeSpec, both adapters emit, PostgreSQL nested AND/OR/NOT, fail-closed shape and profile, link/scope denial, no rejected mutation, replay)');

// Native-only, domain-neutral post-write dataflow. Reverse the table sort
// order to prove that lock order is independent from dependency write order.
const flowSpec={version:'atomic-effect-flow/v1',name:'written_flow',
 parameters:[{name:'source_id',type:'id'},{name:'sink_id',type:'id'},{name:'delta',type:'int',min:'1',max:'20'}],
 resources:[
  {alias:'producer',table:'z_flow_source',key:'id',scope:'scope',parameter:'source_id',fields:[{name:'units',type:'int',min:'0',max:'100'}]},
  {alias:'consumer',table:'a_flow_sink',key:'id',scope:'scope',parameter:'sink_id',fields:[{name:'units',type:'int',min:'0',max:'20'}]}
 ],
 guards:[{op:'gte',a:{op:'param',name:'delta'},b:I(1)}],
 effects:[
  {row:'producer',field:'units',value:{op:'add',a:{op:'field',row:'producer',field:'units'},b:{op:'param',name:'delta'}}},
  {row:'consumer',field:'units',value:{op:'add',a:{op:'effect_result',row:'producer',field:'units'},b:{op:'field',row:'producer',field:'units'}}}
 ]};
flowSpec.postconditions=[{"op":"lte","a":{"op":"final_field","row":"consumer","field":"units"},"b":{"op":"integer","value":"15"}},{"op":"eq","a":{"op":"final_field","row":"producer","field":"units"},"b":{"op":"add","a":{"op":"field","row":"producer","field":"units"},"b":{"op":"param","name":"delta"}}}];
flowSpec.concurrency={"mode":"compare-state","expectations":[{"row":"producer","field":"units","parameter":"expected_source"},{"row":"consumer","field":"units","parameter":"expected_sink"}]};
flowSpec.parameters.push(...[{"name":"expected_source","type":"int","min":"0","max":"100"},{"name":"expected_sink","type":"int","min":"0","max":"20"}]);
const flow=compileAtomicCommand(flowSpec);
assert.deepEqual(flow.lockOrder,['a_flow_sink','z_flow_source']);
assert.deepEqual(flow.writeOrder,['producer','consumer']);
sql("CREATE TABLE z_flow_source(id text PRIMARY KEY,scope text NOT NULL,units numeric NOT NULL); CREATE TABLE a_flow_sink(id text PRIMARY KEY,scope text NOT NULL,units numeric NOT NULL CHECK(units<>18)); INSERT INTO z_flow_source VALUES ('S','B1',3); INSERT INTO a_flow_sink VALUES ('T','B1',0);"+flow.ddl);
const invoke=(key,delta,error,scope='B1')=>sql("SELECT public.pia_cmd_written_flow('"+scope+"','CLERK','"+key+"','"+JSON.stringify({source_id:'S',sink_id:'T',delta:String(delta),expected_source:'3',expected_sink:'0'})+"'::jsonb);",error);
const snapFlow=()=>sql("SELECT jsonb_build_object('source',(SELECT units FROM z_flow_source WHERE id='S'),'sink',(SELECT units FROM a_flow_sink WHERE id='T'),'outcomes',(SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='written_flow'))::text;");
const initialFlow=snapFlow();
invoke('FLOW-BOUND',20,'EFFECT_BOUND');assert.equal(snapFlow(),initialFlow);
invoke('FLOW-DB',12,'check constraint');assert.equal(snapFlow(),initialFlow);
invoke('FLOW-POST',10,'POSTCONDITION_FAILED');assert.equal(snapFlow(),initialFlow);
sql("CREATE FUNCTION flow_drift() RETURNS trigger LANGUAGE plpgsql AS $drift$ BEGIN UPDATE z_flow_source SET units=units+1 WHERE id='S'; RETURN NEW; END; $drift$; CREATE TRIGGER flow_drift AFTER UPDATE ON a_flow_sink FOR EACH ROW EXECUTE FUNCTION flow_drift();");
invoke('FLOW-DRIFT',5,'POSTCONDITION_FAILED');assert.equal(snapFlow(),initialFlow);
sql("DROP TRIGGER flow_drift ON a_flow_sink; DROP FUNCTION flow_drift();");
invoke('FLOW-SCOPE',5,'ROW_NOT_FOUND','B2');assert.equal(snapFlow(),initialFlow);
const successFlow=invoke('FLOW-OK',5);
assert.deepEqual(JSON.parse(successFlow).effects,{producer:{units:'8'},consumer:{units:'11'}});
assert.equal(invoke('FLOW-OK',5),successFlow);
assert.deepEqual(JSON.parse(snapFlow()),{source:8,sink:11,outcomes:1});
invoke('FLOW-OK',6,'IDEMPOTENCY_CONFLICT');
invoke('FLOW-STALE',1,'STALE_STATE');
assert.deepEqual(JSON.parse(snapFlow()),{source:8,sink:11,outcomes:1});
console.log('WRITTEN_EFFECT_FLOW_NATIVE_PASS: checked RETURNING value, original snapshot, independent lock order, late bounds/DB failure rollback and replay');

// Contract admission independent of the financial fixture; real compiler,
// independent IR validation, both generator paths, and native profile denial.
// Run the revision policy on actual PostgreSQL as well as the generated HTTP path.
const revSpec=structuredClone(flowSpec);revSpec.name='revision_flow';
revSpec.parameters.find(p=>p.name==='delta').min='-20';
revSpec.guards=[{op:'ne',a:{op:'param',name:'delta'},b:I(0)}];
revSpec.concurrency.mode='compare-state-and-revision';
revSpec.idempotency={"identity":"scope-command","equivalence":"actor-operation-payload","onRepeat":"replay","onFailure":"release"};
revSpec.concurrency.revisions=[{row:'producer',field:'revision',parameter:'revision_source'},{row:'consumer',field:'revision',parameter:'revision_sink'}];
for(const x of revSpec.concurrency.revisions)revSpec.parameters.push({name:x.parameter,type:'int',min:'0',max:'2147483647'});
for(const r of revSpec.resources)r.fields.push({name:'revision',type:'int',min:'0',max:'2147483647'});
sql("ALTER TABLE z_flow_source ADD COLUMN revision integer NOT NULL DEFAULT 0; ALTER TABLE a_flow_sink ADD COLUMN revision integer NOT NULL DEFAULT 0; INSERT INTO z_flow_source VALUES ('SABA','B1',3,0),('SMAX','B1',3,2147483647); INSERT INTO a_flow_sink VALUES ('TABA','B1',7,0),('TMAX','B1',0,2147483647);"+compileAtomicCommand(revSpec).ddl);
const revisionCall=(key,delta,source,sink,revision,error,sourceId='SABA',sinkId='TABA')=>sql("SELECT public.pia_cmd_revision_flow('B1','CLERK','"+key+"','"+JSON.stringify({source_id:sourceId,sink_id:sinkId,delta:String(delta),expected_source:String(source),expected_sink:String(sink),revision_source:String(revision),revision_sink:String(revision)})+"'::jsonb);",error);
const up=revisionCall('NATIVE-ABA-UP',1,3,7,0);
assert.deepEqual(JSON.parse(up).effects,{producer:{units:'4',revision:'1'},consumer:{units:'7',revision:'1'}});
revisionCall('NATIVE-ABA-DOWN',-1,4,7,1);
const revSnapshot=()=>sql("SELECT jsonb_build_object('source',(SELECT jsonb_agg(t ORDER BY id) FROM z_flow_source t),'sink',(SELECT jsonb_agg(t ORDER BY id) FROM a_flow_sink t),'outcomes',(SELECT jsonb_agg(t ORDER BY command_key) FROM pia_atomic_command_outcome t WHERE operation='revision_flow'))::text;");
assert.equal(sql("SELECT units||':'||revision FROM z_flow_source WHERE id='SABA'"),'3:2');
assert.equal(sql("SELECT units||':'||revision FROM a_flow_sink WHERE id='TABA'"),'7:2');
const revFinal=revSnapshot();
revisionCall('NATIVE-ABA-STALE',1,3,7,0,'STALE_STATE');
revisionCall('NATIVE-REV-MAX',1,3,0,2147483647,'REVISION_EXHAUSTED','SMAX','TMAX');
assert.equal(revisionCall('NATIVE-ABA-UP',1,3,7,0),up);
assert.equal(revSnapshot(),revFinal);
// Same validated JSON object in another member order, not byte equality.
const reordered=JSON.stringify({revision_sink:'0',revision_source:'0',expected_sink:'7',expected_source:'3',delta:'1',sink_id:'TABA',source_id:'SABA'});
assert.equal(sql("SELECT public.pia_cmd_revision_flow('B1','CLERK','NATIVE-ABA-UP','"+reordered+"'::jsonb);"),up);
sql("SELECT public.pia_cmd_revision_flow('B1','OTHER','NATIVE-ABA-UP','"+reordered+"'::jsonb);",'IDEMPOTENCY_CONFLICT');
// Test a competing operation with the same scope/command identity.
const strict=structuredClone(revSpec);strict.name='revision_strict';strict.idempotency.onRepeat='conflict';
sql(compileAtomicCommand(strict).ddl);
sql("SELECT public.pia_cmd_revision_strict('B1','CLERK','NATIVE-ABA-UP','"+reordered+"'::jsonb);",'IDEMPOTENCY_CONFLICT');
assert.equal(revSnapshot(),revFinal);
// Corrupt the outcome during its insertion; the complete mutation must roll back.
sql("CREATE FUNCTION corrupt_flow_outcome() RETURNS trigger LANGUAGE plpgsql AS $tamper$ BEGIN IF NEW.command_key='TAMPER' THEN NEW.result='{}'::jsonb; END IF; RETURN NEW; END; $tamper$; CREATE TRIGGER corrupt_flow_outcome BEFORE INSERT ON pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION corrupt_flow_outcome();");
revisionCall('TAMPER',1,3,7,2,'OUTCOME_MISMATCH');
assert.equal(revSnapshot(),revFinal);
sql("DROP TRIGGER corrupt_flow_outcome ON pia_atomic_command_outcome; DROP FUNCTION corrupt_flow_outcome();");
sql("CREATE FUNCTION outcome_drift() RETURNS trigger LANGUAGE plpgsql AS $drift$ BEGIN IF NEW.command_key='SEAL-DRIFT' THEN UPDATE z_flow_source SET units=units+1 WHERE id='SABA'; END IF; RETURN NEW; END; $drift$; CREATE TRIGGER outcome_drift AFTER INSERT ON pia_atomic_command_outcome FOR EACH ROW EXECUTE FUNCTION outcome_drift();");
revisionCall('SEAL-DRIFT',1,3,7,2,'POSTCONDITION_FAILED');
assert.equal(revSnapshot(),revFinal);
sql("DROP TRIGGER outcome_drift ON pia_atomic_command_outcome; DROP FUNCTION outcome_drift();");
// The failed key was released; corrected retry can commit under it.
const recovered=revisionCall('TAMPER',1,3,7,2);
assert.equal(revisionCall('TAMPER',1,3,7,2),recovered);
const strictPayload=JSON.stringify({source_id:'SABA',sink_id:'TABA',delta:'-1',expected_source:'4',expected_sink:'7',revision_source:'3',revision_sink:'3'});
const strictCall=error=>sql("SELECT public.pia_cmd_revision_strict('B1','CLERK','STRICT','"+strictPayload+"'::jsonb);",error);
strictCall();
const strictFinal=revSnapshot();
strictCall('ALREADY_COMMITTED');assert.equal(revSnapshot(),strictFinal);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE command_key='STRICT'"),'1');
console.log('DECLARED_IDEMPOTENCY_NATIVE_PASS: key collision, JSON equivalence, failed key release, seal verification, replay and conflict modes');
console.log('MONOTONIC_REVISION_NATIVE_PASS: real ABA, stale rejection, no wrap, immutable retry');
// Domain-neutral concurrent sibling writes without compare-state or revision
// policy, so aggregate rejection is attributable to the invariant itself.
const aggregateSpec={version:'atomic-effect-flow/v1',name:'sibling_sum',
 parameters:[{name:'child_id',type:'id'},{name:'parent_id',type:'id'}],
 resources:[
  {alias:'child',table:'z_sum_child',key:'id',scope:'scope',parameter:'child_id',fields:[{name:'parent_id',type:'id'},{name:'units',type:'int',min:'0',max:'100'}]},
  {alias:'parent',table:'a_sum_parent',key:'id',scope:'scope',parameter:'parent_id',fields:[{name:'units',type:'int',min:'0',max:'100'}]}
 ],
 guards:[{op:'eq',a:I(1),b:I(1)}],
 effects:[{row:'child',field:'units',value:{op:'add',a:{op:'field',row:'child',field:'units'},b:I(3)}},{row:'parent',field:'units',value:{op:'sub',a:{op:'effect_result',row:'child',field:'units'},b:{op:'effect_result',row:'child',field:'units'}}}],
 idempotency:{identity:'scope-command',equivalence:'actor-operation-payload',onRepeat:'replay',onFailure:'release'},
 collectionInvariants:[{kind:'sum',child:'child',parent:'parent',reference:'parent_id',field:'units',maxRows:4,min:'0',max:'15'}]};
sql("CREATE TABLE a_sum_parent(id text PRIMARY KEY,scope text NOT NULL,units numeric NOT NULL); CREATE TABLE z_sum_child(id text PRIMARY KEY,scope text NOT NULL,parent_id text NOT NULL REFERENCES a_sum_parent(id),units numeric NOT NULL); INSERT INTO a_sum_parent VALUES ('P','B1',0),('Q','B1',0); INSERT INTO z_sum_child VALUES ('C1','B1','P',5),('C2','B1','P',5),('C3','B2','P',99); INSERT INTO z_sum_child SELECT 'CAP'||i,'B1','Q',0 FROM generate_series(1,5)i;"+compileAtomicCommand(aggregateSpec).ddl);
const aggregateCall=(key,child,parent)=>"SELECT public.pia_cmd_sibling_sum('B1','CLERK','"+key+"','"+JSON.stringify({child_id:child,parent_id:parent})+"'::jsonb);";
const aggSnap=()=>sql("SELECT jsonb_build_object('children',(SELECT jsonb_agg(t ORDER BY id) FROM z_sum_child t),'parents',(SELECT jsonb_agg(t ORDER BY id) FROM a_sum_parent t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t WHERE operation='sibling_sum'))::text;");
const aggBefore=aggSnap();
sql(aggregateCall('BAD-LINK','C1','Q'),'GUARD_FAILED');
sql(aggregateCall('OVER-ROWS','CAP1','Q'),'COLLECTION_INVARIANT_FAILED');
sql("BEGIN ISOLATION LEVEL REPEATABLE READ; "+aggregateCall('BAD-ISO','C1','P'),'UNSUPPORTED_ISOLATION');
assert.equal(aggSnap(),aggBefore);
function aggregateRace(key,child){
 return new Promise((resolve,reject)=>{
  const p=spawn('psql',args,{stdio:['pipe','pipe','pipe']});
  let out='',err='';const timer=setTimeout(()=>{p.kill('SIGKILL');reject(Error('aggregate race timeout'));},30000);
  p.stdout.on('data',s=>out+=s);p.stderr.on('data',s=>err+=s);
  p.on('error',e=>{clearTimeout(timer);reject(e);});
  p.on('close',code=>{clearTimeout(timer);resolve({code,out,err});});
  p.stdin.end(aggregateCall(key,child,'P')+'\n');
 });
}
const aggRace=await Promise.all([aggregateRace('SUM-1','C1'),aggregateRace('SUM-2','C2')]);
assert.equal(aggRace.filter(x=>x.code===0).length,1);
assert.match(aggRace.find(x=>x.code!==0).err,/COLLECTION_INVARIANT_FAILED/);
assert.equal(sql("SELECT sum(units) FROM z_sum_child WHERE scope='B1' AND parent_id='P'"),'13');
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='sibling_sum'"),'1');
console.log('SCOPED_COLLECTION_INVARIANT_NATIVE_PASS: concurrent distinct children, aggregate rollback, bounded rows, relationship and isolation denial');
// Actor policy is independently exercised on PostgreSQL. The source graph
// is a closed command boundary, not caller-provided actor metadata.
const authSpec=structuredClone(aggregateSpec);authSpec.name='actor_sibling';
for(const r of authSpec.resources)r.fields.push({name:'operator',type:'id'});
authSpec.authorization={mode:'actor-match',bindings:[{row:'child',field:'operator'},{row:'parent',field:'operator'}],links:[{from:'child',field:'parent_id',to:'parent'}]};
sql("ALTER TABLE a_sum_parent ADD COLUMN operator text NOT NULL DEFAULT 'CLERK'; ALTER TABLE z_sum_child ADD COLUMN operator text NOT NULL DEFAULT 'CLERK'; INSERT INTO a_sum_parent VALUES ('AUTH','B1',0,'CLERK'),('WRONG','B1',0,'OTHER'); INSERT INTO z_sum_child VALUES ('AUTH-C','B1','AUTH',3,'CLERK'),('WRONG-C','B1','AUTH',0,'OTHER'),('WRONG-P','B1','WRONG',0,'CLERK');"+compileAtomicCommand(authSpec).ddl);
const actorCall=(key,actor='CLERK',child='AUTH-C',parent='AUTH',error)=>sql("SELECT public.pia_cmd_actor_sibling('B1','"+actor+"','"+key+"','"+JSON.stringify({child_id:child,parent_id:parent})+"'::jsonb);",error);
const authSnap=()=>sql("SELECT jsonb_build_object('children',(SELECT jsonb_agg(t ORDER BY id) FROM z_sum_child t),'parents',(SELECT jsonb_agg(t ORDER BY id) FROM a_sum_parent t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t WHERE operation='actor_sibling'))::text;");
const authBefore=authSnap();
actorCall('DENY-CHILD','CLERK','WRONG-C','AUTH','ROW_NOT_FOUND');
actorCall('DENY-PARENT','CLERK','WRONG-P','WRONG','ROW_NOT_FOUND');
actorCall('DENY-ACTOR','OTHER','AUTH-C','AUTH','ROW_NOT_FOUND');
assert.equal(authSnap(),authBefore);
const authResult=actorCall('AUTHORIZED');
assert.equal(actorCall('AUTHORIZED'),authResult);
sql("UPDATE z_sum_child SET operator='OTHER' WHERE id='AUTH-C';");
const revoked=authSnap();
actorCall('AUTHORIZED','CLERK','AUTH-C','AUTH','ROW_NOT_FOUND');
actorCall('AUTHORIZED','OTHER','AUTH-C','AUTH','ROW_NOT_FOUND');
assert.equal(authSnap(),revoked);
sql("UPDATE z_sum_child SET operator='CLERK' WHERE id='AUTH-C';");
assert.equal(actorCall('AUTHORIZED'),authResult);
sql("UPDATE a_sum_parent SET operator='OTHER' WHERE id='AUTH';");
const parentRevoked=authSnap();
actorCall('AUTHORIZED','CLERK','AUTH-C','AUTH','ROW_NOT_FOUND');
assert.equal(authSnap(),parentRevoked);
sql("UPDATE a_sum_parent SET operator='CLERK' WHERE id='AUTH'; UPDATE z_sum_child SET parent_id='P' WHERE id='AUTH-C';");
const linkRevoked=authSnap();
actorCall('AUTHORIZED','CLERK','AUTH-C','AUTH','GUARD_FAILED');
assert.equal(authSnap(),linkRevoked);
sql("UPDATE z_sum_child SET parent_id='AUTH' WHERE id='AUTH-C';");
assert.equal(actorCall('AUTHORIZED'),authResult);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='actor_sibling'"),'1');
console.log('CONTEXTUAL_ACTOR_NATIVE_PASS: same-scope denials, locked owner binding, revocation before replay');
// Inherited authority uses only the parent actor field, not the child.
const relatedSpec=structuredClone(authSpec);relatedSpec.name='related_sibling';
relatedSpec.resources.find(r=>r.alias==='child').fields=relatedSpec.resources.find(r=>r.alias==='child').fields.filter(f=>f.name!=='operator');
relatedSpec.authorization.mode='related-actor';relatedSpec.authorization.bindings=[{row:'parent',field:'operator'}];
sql("INSERT INTO a_sum_parent VALUES ('REL','B1',0,'CLERK'),('REL-WRONG','B1',0,'OTHER'),('REL-SPOOF','B1',0,'CLERK'); INSERT INTO z_sum_child VALUES ('REL-C','B1','REL',1,'OTHER'),('REL-DENY','B1','REL-WRONG',1,'CLERK');"+compileAtomicCommand(relatedSpec).ddl);
const relatedCall=(key,child='REL-C',parent='REL',actor='CLERK',error)=>sql("SELECT public.pia_cmd_related_sibling('B1','"+actor+"','"+key+"','"+JSON.stringify({child_id:child,parent_id:parent})+"'::jsonb);",error);
const relatedSnap=()=>sql("SELECT jsonb_build_object('children',(SELECT jsonb_agg(t ORDER BY id) FROM z_sum_child t),'parents',(SELECT jsonb_agg(t ORDER BY id) FROM a_sum_parent t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t WHERE operation='related_sibling'))::text;");
const relatedBefore=relatedSnap();
relatedCall('REL-DENIED','REL-DENY','REL-WRONG','CLERK','ROW_NOT_FOUND');
relatedCall('REL-SPOOF','REL-DENY','REL-SPOOF','CLERK','ROW_NOT_FOUND');
assert.equal(relatedSnap(),relatedBefore);
const inheritedResult=relatedCall('REL-OK');
assert.deepEqual(JSON.parse(inheritedResult).effects,{child:{units:'4'},parent:{units:'0'}});
assert.equal(relatedCall('REL-OK'),inheritedResult);
sql("UPDATE a_sum_parent SET operator='OTHER' WHERE id='REL';");
const relRevoked=relatedSnap();
relatedCall('REL-OK','REL-C','REL','CLERK','ROW_NOT_FOUND');
assert.equal(relatedSnap(),relRevoked);
sql("UPDATE a_sum_parent SET operator='CLERK' WHERE id='REL'; UPDATE z_sum_child SET parent_id='REL-SPOOF' WHERE id='REL-C';");
const relMoved=relatedSnap();
relatedCall('REL-OK','REL-C','REL','CLERK','ROW_NOT_FOUND');
assert.equal(relatedSnap(),relMoved);
sql("UPDATE z_sum_child SET parent_id='REL' WHERE id='REL-C';");
assert.equal(relatedCall('REL-OK'),inheritedResult);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='related_sibling'"),'1');
console.log('RELATED_ACTOR_NATIVE_PASS: inherited authority, spoof denial, current parent revocation and relinking');
// State authorization is separate from business preconditions and applies
// to the exact historical replay path. Exercise both enum and integer forms.
const stateSpec=structuredClone(relatedSpec);stateSpec.name='state_sibling';
stateSpec.resources.find(r=>r.alias==='parent').fields.push({name:'access_state',type:'enum',values:['active','suspended']});
stateSpec.resources.find(r=>r.alias==='child').fields.push({name:'access_enabled',type:'int',min:'0',max:'1'});
stateSpec.authorization.stateConditions=[{row:'parent',field:'access_state',op:'eq',value:'active'},{row:'child',field:'access_enabled',op:'eq',value:'1'}];
sql("ALTER TABLE a_sum_parent ADD COLUMN access_state text NOT NULL DEFAULT 'active'; ALTER TABLE z_sum_child ADD COLUMN access_enabled integer NOT NULL DEFAULT 1; INSERT INTO a_sum_parent(id,scope,units,operator) VALUES ('STATE','B1',0,'CLERK'); INSERT INTO z_sum_child(id,scope,parent_id,units,operator) VALUES ('STATE-C','B1','STATE',1,'OTHER');"+compileAtomicCommand(stateSpec).ddl);
const stateCall=(key,error)=>sql("SELECT public.pia_cmd_state_sibling('B1','CLERK','"+key+"','"+JSON.stringify({child_id:'STATE-C',parent_id:'STATE'})+"'::jsonb);",error);
const stateSnap=()=>sql("SELECT jsonb_build_object('children',(SELECT jsonb_agg(t ORDER BY id) FROM z_sum_child t),'parents',(SELECT jsonb_agg(t ORDER BY id) FROM a_sum_parent t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t WHERE operation='state_sibling'))::text;");
sql("UPDATE a_sum_parent SET access_state='suspended' WHERE id='STATE';");
const deniedState=stateSnap();stateCall('STATE-DENY','ROW_NOT_FOUND');assert.equal(stateSnap(),deniedState);
sql("UPDATE a_sum_parent SET access_state='active' WHERE id='STATE'; UPDATE z_sum_child SET access_enabled=0 WHERE id='STATE-C';");
const deniedChild=stateSnap();stateCall('STATE-DENY','ROW_NOT_FOUND');assert.equal(stateSnap(),deniedChild);
sql("UPDATE z_sum_child SET access_enabled=1 WHERE id='STATE-C';");
const stateResult=stateCall('STATE-DENY');
assert.equal(stateCall('STATE-DENY'),stateResult);
sql("UPDATE a_sum_parent SET access_state='suspended' WHERE id='STATE';");
const suspended=stateSnap();stateCall('STATE-DENY','ROW_NOT_FOUND');assert.equal(stateSnap(),suspended);
sql("UPDATE a_sum_parent SET access_state='invalid' WHERE id='STATE';");
const invalid=stateSnap();stateCall('STATE-INVALID','ROW_NOT_FOUND');assert.equal(stateSnap(),invalid);
sql("UPDATE a_sum_parent SET access_state='active' WHERE id='STATE';");
assert.equal(stateCall('STATE-DENY'),stateResult);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='state_sibling'"),'1');
console.log('STATE_AUTHORIZATION_NATIVE_PASS: typed stable predicates, current state replay denial, failed key release');
// Composed authority: actor alternatives are per resource, while
// state expressions cannot negate actor, scope, relation or validity.
const composedSpec=structuredClone(stateSpec);composedSpec.name='composed_sibling';
composedSpec.resources.find(r=>r.alias==='parent').fields.push({name:'delegate',type:'id'},{name:'blocked',type:'int',min:'0',max:'1'},{name:'access_level',type:'int',min:'0',max:'3'});
composedSpec.resources.find(r=>r.alias==='child').fields.push({name:'access_level',type:'int',min:'0',max:'3'});
composedSpec.authorization.bindings[0].alternatives=['delegate'];
composedSpec.authorization.statePolicy={op:'and',args:[{op:'or',args:[{row:'parent',field:'access_level',op:'gte',value:'2'},{row:'child',field:'access_level',op:'gte',value:'2'}]},{op:'not',arg:{row:'parent',field:'blocked',op:'eq',value:'1'}}]};
sql("ALTER TABLE a_sum_parent ADD COLUMN delegate text NOT NULL DEFAULT 'NOBODY', ADD COLUMN blocked integer NOT NULL DEFAULT 0, ADD COLUMN access_level integer NOT NULL DEFAULT 0; ALTER TABLE z_sum_child ADD COLUMN access_level integer NOT NULL DEFAULT 0; INSERT INTO a_sum_parent(id,scope,units,operator,delegate,access_level) VALUES ('COMPOSE','B1',0,'OTHER','CLERK',2); INSERT INTO z_sum_child(id,scope,parent_id,units,operator) VALUES ('COMPOSE-C','B1','COMPOSE',1,'OTHER');"+compileAtomicCommand(composedSpec).ddl);
const composedCall=(key,error,actor='CLERK')=>sql("SELECT public.pia_cmd_composed_sibling('B1','"+actor+"','"+key+"','"+JSON.stringify({child_id:'COMPOSE-C',parent_id:'COMPOSE'})+"'::jsonb);",error);
const composedSnap=()=>sql("SELECT jsonb_build_object('children',(SELECT jsonb_agg(t ORDER BY id) FROM z_sum_child t),'parents',(SELECT jsonb_agg(t ORDER BY id) FROM a_sum_parent t),'outcomes',(SELECT COALESCE(jsonb_agg(t ORDER BY command_key),'[]'::jsonb) FROM pia_atomic_command_outcome t WHERE operation='composed_sibling'))::text;");
const composedBefore=composedSnap();composedCall('NO-ACTOR','ROW_NOT_FOUND','STRANGER');assert.equal(composedSnap(),composedBefore);
const composedResult=composedCall('COMPOSE-OK');assert.equal(composedCall('COMPOSE-OK'),composedResult);
sql("UPDATE a_sum_parent SET access_level=0 WHERE id='COMPOSE';");
const neither=composedSnap();composedCall('COMPOSE-OK','ROW_NOT_FOUND');assert.equal(composedSnap(),neither);
sql("UPDATE z_sum_child SET access_level=2 WHERE id='COMPOSE-C';");
assert.equal(composedCall('COMPOSE-OK'),composedResult);
sql("UPDATE a_sum_parent SET blocked=1 WHERE id='COMPOSE';");
const blocked=composedSnap();composedCall('COMPOSE-OK','ROW_NOT_FOUND');assert.equal(composedSnap(),blocked);
sql("UPDATE a_sum_parent SET blocked=2 WHERE id='COMPOSE';");
const badNot=composedSnap();composedCall('COMPOSE-OK','ROW_NOT_FOUND');assert.equal(composedSnap(),badNot);
sql("UPDATE a_sum_parent SET blocked=0, access_level=4 WHERE id='COMPOSE';");
const badOr=composedSnap();composedCall('COMPOSE-OK','ROW_NOT_FOUND');assert.equal(composedSnap(),badOr);
sql("UPDATE a_sum_parent SET access_level=0, delegate='NOBODY' WHERE id='COMPOSE';");
const noDelegate=composedSnap();composedCall('COMPOSE-OK','ROW_NOT_FOUND');assert.equal(composedSnap(),noDelegate);
sql("UPDATE a_sum_parent SET operator='CLERK' WHERE id='COMPOSE';");
assert.equal(composedCall('COMPOSE-OK'),composedResult);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome WHERE operation='composed_sibling'"),'1');
console.log('COMPOSED_AUTHORIZATION_NATIVE_PASS: owner/delegate alternatives, OR branches, NOT denial, invalid state fail closed and replay');
const readSpec=structuredClone(composedSpec);readSpec.name='read_sibling';readSpec.authorization.reads='authorized-graph';
const readPlan=compileAtomicCommand(readSpec);
for(const r of readPlan.readPlans)sql(r.ddl);
const childRead=readPlan.readPlans.find(r=>r.alias==='child').functionName,parentRead=readPlan.readPlans.find(r=>r.alias==='parent').functionName;
const visible=(fn,scope,actor,key)=>sql("SELECT public."+fn+"('"+scope+"','"+actor+"','"+key+"');");
assert.equal(visible(childRead,'B1','CLERK','COMPOSE-C'),'t');
assert.equal(visible(parentRead,'B1','CLERK','COMPOSE'),'t');
assert.equal(visible(childRead,'B2','CLERK','COMPOSE-C'),'f');
assert.equal(visible(childRead,'B1','STRANGER','COMPOSE-C'),'f');
sql("UPDATE a_sum_parent SET blocked=1 WHERE id='COMPOSE';");
assert.equal(visible(childRead,'B1','CLERK','COMPOSE-C'),'f');
assert.equal(visible(parentRead,'B1','CLERK','COMPOSE'),'f');
sql("UPDATE a_sum_parent SET blocked=0 WHERE id='COMPOSE'; INSERT INTO a_sum_parent(id,scope,units,operator,access_level) VALUES ('READ-ORPHAN','B1',0,'CLERK',2);");
assert.equal(visible(parentRead,'B1','CLERK','READ-ORPHAN'),'f');
console.log('CONTEXTUAL_READ_NATIVE_PASS: complete graph visibility and denial');
const measurementSource=readFileSync(resolve('examples/vnext/measurement-effect-flow/contracts/main.tsp'),'utf8');
const measurement=compile(measurementSource);
validateIr(measurement.ir);
const measurementPlan=atomicCommandComposition(measurement.ir,measurement.api);
assert.deepEqual(measurementPlan.commands[0].plan.lockOrder,['aggregate','meter']);
assert.deepEqual(measurementPlan.commands[0].plan.writeOrder,['producer','consumer']);
const logical=measurement.ir.operations.find(o=>o.name==='recordMeasurement').behavior.atomicCommand.spec;
function rejectFlow(mutator){
 const bad=structuredClone(logical);mutator(bad);
 const changed=measurementSource.replace(JSON.stringify(JSON.stringify(logical)),JSON.stringify(JSON.stringify(bad)));
 assert.notEqual(changed,measurementSource);
 compile(changed,'protocolia-invalid-atomic-command');
 const tampered=structuredClone(measurement.ir);
 tampered.operations.find(o=>o.name==='recordMeasurement').behavior.atomicCommand.spec=bad;
 assert.throws(()=>validateIr(tampered));
 assert.throws(()=>atomicCommandComposition(tampered,measurement.api));
}
rejectFlow(x=>x.effects.reverse());
rejectFlow(x=>x.links=[]);
rejectFlow(x=>x.version='atomic-command/v1');
rejectFlow(x=>x.effects[1].value.a.field='summary');
rejectFlow(x=>x.guards[0].a=x.effects[1].value.a);
rejectFlow(x=>x.postconditions=[]);
rejectFlow(x=>x.postconditions[0].a.field='unknown');
rejectFlow(x=>x.postconditions[0].a={op:'field',row:'consumer',field:'units'});
rejectFlow(x=>x.postconditions[0].a={op:'final_field',row:'producer',field:'summary'});
rejectFlow(x=>x.guards[0].a=x.postconditions[0].a);
rejectFlow(x=>x.effects[1].value=x.postconditions[0].a);
rejectFlow(x=>x.concurrency.mode='last-writer-wins');
rejectFlow(x=>x.concurrency.expectations.pop());
rejectFlow(x=>x.concurrency.expectations[0].parameter='delta');
rejectFlow(x=>x.concurrency.expectations[1].parameter='expected_source');
rejectFlow(x=>x.concurrency.expectations[0].field='summary');
rejectFlow(x=>x.concurrency.expectations[1]=x.concurrency.expectations[0]);
rejectFlow(x=>x.concurrency.revisions.pop());
rejectFlow(x=>x.concurrency.revisions[0].field='units');
rejectFlow(x=>x.concurrency.revisions[1].parameter='revision_source');
rejectFlow(x=>x.concurrency.revisions[0].parameter='expected_source');
rejectFlow(x=>x.effects.push({row:'producer',field:'revision',value:I(0)}));
rejectFlow(x=>x.idempotency.identity='global');
rejectFlow(x=>x.idempotency.equivalence='payload-only');
rejectFlow(x=>x.idempotency.onRepeat='execute');
rejectFlow(x=>x.idempotency.onFailure='reserve');
rejectFlow(x=>x.idempotency.ttl=60);
rejectFlow(x=>delete x.idempotency);
rejectFlow(x=>x.collectionInvariants[0].reference='site');
rejectFlow(x=>x.collectionInvariants[0].child='consumer');
rejectFlow(x=>x.collectionInvariants[0].field='summary');
rejectFlow(x=>x.collectionInvariants[0].maxRows=101);
rejectFlow(x=>x.collectionInvariants[0].min='16');
rejectFlow(x=>x.collectionInvariants.push(x.collectionInvariants[0]));
rejectFlow(x=>x.authorization.mode='allow');
rejectFlow(x=>x.authorization.bindings.pop());
rejectFlow(x=>x.authorization.bindings[0].row='producer');
rejectFlow(x=>x.authorization.bindings[0].field='summary');
rejectFlow(x=>x.authorization.bindings[0].field='units');
rejectFlow(x=>x.authorization.bindings.push(x.authorization.bindings[0]));
rejectFlow(x=>x.authorization.mode='actor-match');
rejectFlow(x=>x.authorization.actor='CLERK');
rejectFlow(x=>x.authorization.stateConditions=[]);
rejectFlow(x=>x.authorization.stateConditions[0].field='units');
rejectFlow(x=>x.authorization.stateConditions[0].field='revision');
rejectFlow(x=>x.authorization.stateConditions[0].field='operator');
rejectFlow(x=>x.authorization.stateConditions[0].value='2');
rejectFlow(x=>x.authorization.stateConditions[0].value={op:'param',name:'delta'});
rejectFlow(x=>x.authorization.stateConditions[0].op='gt');
rejectFlow(x=>x.authorization.stateConditions.push(x.authorization.stateConditions[0]));
rejectFlow(x=>x.authorization.bindings[0].alternatives=['operator']);
rejectFlow(x=>x.authorization.bindings[0].alternatives=['units']);
rejectFlow(x=>x.authorization.bindings[0].alternatives=[]);
rejectFlow(x=>x.authorization.reads='unrestricted');
rejectFlow(x=>x.authorization.statePolicy={op:'or',args:[]});
rejectFlow(x=>x.authorization.statePolicy={op:'not',arg:{row:'consumer',field:'operator',op:'eq',value:'CLERK'}});
rejectFlow(x=>x.authorization.statePolicy={op:'not',arg:{row:'consumer',field:'revision',op:'eq',value:'1'}});
rejectFlow(x=>x.authorization.statePolicy={op:'eq',row:'consumer',field:'blocked',value:{op:'param',name:'delta'}});
rejectFlow(x=>x.effects.push({row:'producer',field:'operator',value:{op:'text',value:'CLERK'}}));
const strictLogical=structuredClone(logical);strictLogical.idempotency.onRepeat='conflict';
const strictContract=compile(measurementSource.replace(JSON.stringify(JSON.stringify(logical)),JSON.stringify(JSON.stringify(strictLogical))));
validateIr(strictContract.ir);
assert.equal(atomicCommandComposition(strictContract.ir,strictContract.api).commands[0].plan.idempotency.onRepeat,'conflict');
const measurementOut=mkdtempSync(resolve('examples/vnext/.measurement-generated-'));
try{for(const [name,generate] of [['nest',nest],['spring',spring]]){generate(measurement.ir,measurement.api,join(measurementOut,name));generate(strictContract.ir,strictContract.api,join(measurementOut,name+'-strict'));}}
finally{rmSync(measurementOut,{recursive:true,force:true});}
console.log('WRITTEN_EFFECT_CONTRACT_PASS: nonfinancial TypeSpec, independent IR, both generators and negative bindings');
