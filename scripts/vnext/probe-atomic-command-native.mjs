import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {validateAtomicCommandBindings,compileAtomicCommandOperations,atomicCommandRuntime} from '../../packages/adapters/atomic-command.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';
const fixture=resolve('examples/vnext/credit-atomic-boundary');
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
const {ir,api}=compile(source);
validateIr(ir);
const op=ir.operations.find(o=>o.name==='allocateCredit'),spec=op.behavior.atomicCommand.spec;
const b=compileAtomicCommandOperations(ir,api).get(op.name),plan=b.plan;
assert.deepEqual(plan.lockOrder,['cash_pool','credit_case']);
assert.deepEqual(b.resultRows,{credit:['state','allocated'],pool:['available']});
const ep=api.paths[op.path].post;
assert.deepEqual(Object.keys(ep.responses).sort(),['200','400','401','403','404','409']);
const dto=api.components.schemas.AllocationInput;
assert.deepEqual(Object.keys(dto.properties).sort(),['case_id','command','pool_id']);
assert.ok(Object.values(dto.properties).every(x=>x.type==='string'&&x.pattern==='^[A-Za-z0-9_-]{1,40}$'));
const decorator=source.match(/@atomicCommand\(("(?:[^"\\]|\\.)*")\)/)?.[0];assert.ok(decorator);
function mutate(fn,diagnostic='protocolia-invalid-atomic-command'){
 const copy=structuredClone(spec);fn(copy);
 const mutant=source.replace(decorator,'@atomicCommand('+JSON.stringify(JSON.stringify(copy))+')');
 assert.notEqual(mutant,source);compile(mutant,diagnostic);
}
mutate(x=>x.links=[]);
mutate(x=>x.links[0].field='branch');
mutate(x=>x.resources[1].scope='available');
mutate(x=>x.resources[1].fields=['absent']);
mutate(x=>x.effects[0].field='pool');
mutate(x=>x.parameters[0].name='actor');
mutate(x=>x.effects[0].value={op:'raw',sql:'select 1'});
mutate(x=>x.resources[1].entity='Branch');
mutate(x=>x.scopeEntity='CashPool');
function sourceMutation(from,to,diag){assert.ok(source.includes(from));compile(source.replace(from,to),diag);}
sourceMutation('@capability("credit.command")','@capability("cases.read")','protocolia-invalid-atomic-command');
sourceMutation(' model AllocationInput {',' model AllocationInput { actor:string;','protocolia-invalid-atomic-command');
sourceMutation(' @route("/health")', ' model BranchInput { @minLength(1) @maxLength(40) id:string; @minLength(1) @maxLength(120) name:string; }\n @route("/api/branches") @post @behavior("create","Branch") @capability("branches.write") op unsafeCreate(@body input:BranchInput):{@statusCode _:201;@body item:Branch;} | Invalid | Conflict | Unauthenticated | Forbidden;\n @route("/health")','protocolia-invalid-atomic-composition');
function badIR(fn){const copy=structuredClone(ir);fn(copy,copy.operations.find(x=>x.name===op.name));assert.throws(()=>validateAtomicCommandBindings(copy));}
badIR((_,o)=>o.behavior.atomicCommand.spec.links=[]);
badIR((_,o)=>o.capability='cases.read');
badIR((_,o)=>o.behavior.atomicCommand.spec.resources[0].scope='pool');
badIR((x)=>x.operations.push({name:'unsafe',entity:'CashPool',method:'PATCH',path:'/api/unsafe',behavior:{kind:'patchFields'},capability:'pools.write',statuses:[200]}));
badIR((x)=>x.entities.find(e=>e.name==='CashPool').fields.find(f=>f.name==='available').computedSum=['id']);
function badAPI(fn){const copy=structuredClone(api);fn(copy);assert.throws(()=>compileAtomicCommandOperations(ir,copy));}
badAPI(x=>x.components.schemas.AllocationInput.properties.command.maxLength=41);
badAPI(x=>x.components.schemas.AllocationInput.properties.case_id.type='number');
badAPI(x=>x.components.schemas.AllocationInput.required=x.components.schemas.AllocationInput.required.filter(n=>n!=='pool_id'));
badAPI(x=>x.components.schemas.AllocationResult.properties.actor.pattern='.*');
badAPI(x=>x.components.schemas.PoolEffects.properties.available.type='integer');
badAPI(x=>x.paths[op.path].post.responses['201']={description:'invalid'});
const out=mkdtempSync(resolve('examples/vnext/.atomic-no-runtime-'));
try{
 const runtime=atomicCommandRuntime(ir,api);
 assert.deepEqual(runtime.scopeColumns,{Branch:'id',CreditCase:'branch',CashPool:'branch'});
 assert.deepEqual(runtime.requiredRead,['branches.read','cases.read','pools.read']);
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
  const invalid=structuredClone(api);invalid.components.schemas.AllocationInput.properties.command.maxLength=41;
  assert.throws(()=>generate(ir,invalid,join(out,name+'-invalid')));
  generate(ir,api,join(out,name));
 }
 assert.throws(()=>diffContracts(ir,ir));
}finally{rmSync(out,{recursive:true,force:true});}
const args=['-X','-qAt','-h','127.0.0.1','-U','postgres','-d','boundary','-v','ON_ERROR_STOP=1'];
function sql(statement,expected){const r=spawnSync('psql',args,{input:statement+'\n',encoding:'utf8',timeout:30000});if(expected){assert.notEqual(r.status,0,r.stdout);assert.match(r.stderr,new RegExp(expected));return;}assert.equal(r.status,0,r.stderr);return r.stdout.trim();}
// Explicit test fixture only; production schema and privileges not generated.
sql([
 'CREATE TABLE branch(id text PRIMARY KEY,name text NOT NULL);',
 'CREATE TABLE cash_pool(id text PRIMARY KEY,branch text NOT NULL REFERENCES branch,available numeric(16,0) NOT NULL CHECK(available>=0));',
 "CREATE TABLE credit_case(id text PRIMARY KEY,branch text NOT NULL REFERENCES branch,pool text NOT NULL REFERENCES cash_pool,state text NOT NULL CHECK(state IN ('approved','active')),amount numeric(13,0) NOT NULL,allocated numeric(13,0) NOT NULL);",
 'CREATE TABLE pia_atomic_command_outcome(scope_key text NOT NULL,command_key text NOT NULL,actor_key text NOT NULL,operation text NOT NULL,payload jsonb NOT NULL,result jsonb NOT NULL,PRIMARY KEY(scope_key,command_key));',
 plan.ddl,
 "INSERT INTO branch VALUES ('B1','One'),('B2','Two'); INSERT INTO cash_pool VALUES ('P1','B1',100000),('P2','B1',100000),('P3','B2',100000); INSERT INTO credit_case VALUES ('C1','B1','P1','approved',12345,0);"
].join('\n'));
const snapshot=()=>sql("SELECT jsonb_build_object('pools',(SELECT jsonb_agg(t) FROM (SELECT * FROM cash_pool ORDER BY id)t),'cases',(SELECT jsonb_agg(t) FROM (SELECT * FROM credit_case ORDER BY id)t),'commands',(SELECT COALESCE(jsonb_agg(t),'[]'::jsonb) FROM (SELECT * FROM pia_atomic_command_outcome ORDER BY command_key)t))::text;");
const run=(id,pool,scope='B1',actor='CLERK',expected)=>sql("SELECT public."+plan.functionName+"('"+scope+"','"+actor+"','"+id+"','"+JSON.stringify({case_id:'C1',pool_id:pool})+"'::jsonb);",expected);
const before=snapshot();
run('X','P2','B1','CLERK','GUARD_FAILED');
run('X','P3','B1','CLERK','ROW_NOT_FOUND');
run('X','P1','B2','CLERK','ROW_NOT_FOUND');
assert.equal(snapshot(),before);
const result=run('OK','P1');
assert.deepEqual(JSON.parse(result),{command:'OK',actor:'CLERK',effects:{credit:{allocated:'12345',state:'active'},pool:{available:'87655'}}});
assert.equal(run('OK','P1'),result);
assert.equal(sql("SELECT count(*) FROM pia_atomic_command_outcome;"),'1');
run('OK','P2','B1','CLERK','IDEMPOTENCY_CONFLICT');
run('OK','P1','B1','OTHER','IDEMPOTENCY_CONFLICT');
assert.equal(sql("SELECT available FROM cash_pool WHERE id='P2';"),'100000');
console.log('ATOMIC_NATIVE_BOUNDARY_PASS (real TypeSpec/IR, 12 compiler rejects, 5 IR rejects, 6 OpenAPI rejects, mandatory FK binding, wrong same-scope pool denied, idempotent command, both generators emitted; unsupported evolution rejected; HTTP separate)');
