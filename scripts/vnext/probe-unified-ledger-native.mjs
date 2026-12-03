import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {validateAtomicCommandBindings,compileAtomicCommandOperations,atomicCommandRuntime,atomicAppendStorage} from '../../packages/adapters/atomic-command.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {diffContracts} from '../../packages/cli/regeneration.mjs';
const fixture=resolve('examples/vnext/credit-unified-boundary');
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
const op=ir.operations.find(o=>o.name==='disburseCredit'),spec=op.behavior.atomicCommand.spec;
const b=compileAtomicCommandOperations(ir,api).get(op.name);
assert.equal(b.composition.profile,'stream-composition/v1');
assert.deepEqual([b.composition.scopeEntity,b.composition.anchor,b.composition.balanceEntity],['Branch','CreditCase','CashPool']);
assert.equal(ir.operations.filter(o=>o.behavior.kind.startsWith('stream')).length,3);
assert.deepEqual(b.composition.physical.scope,{table:'branch',key:'id'});
assert.deepEqual(b.composition.physical.stream,{table:'credit_case',key:'id',scope:'branch',parameter:'case_id',columns:{day:'day',state:'state',amount:'amount',allocated:'allocated',pool:'pool'},balanceReference:'pool'});
assert.equal(b.composition.physical.balance.table,'cash_pool');
assert.equal(b.composition.physical.demand.table,'pia_append_installment');
assert.equal(b.composition.physical.activationFunction,'pia_cmd_disburse_credit');
// Different application vocabulary and component labels. No domain-specific
// entity or component names can be required by this generic binding.
let alternative=source;
for(const [from,to] of Object.entries({Branch:'Depot',CashPool:'CapacityPool',CreditCase:'WorkCase',credit:'work',branch:'depot',pool:'bin',principal:'units',interest:'overhead',fee:'setup',installment:'quota',posting:'movement',CASH:'CAPACITY',RECEIVABLE:'ASSIGNED',INTEREST:'OVERHEAD',FEES:'SETUP',EQUITY:'RESERVE',disburseCredit:'allocateWork',recordPayment:'recordReturn',reversePayment:'reverseReturn'})){
 alternative=alternative.replace(new RegExp('\\b'+from+'\\b','g'),()=>to);
}
// The renamed component is a value of two fixed schema keys, not a
// rename of the composition vocabulary itself.
const altDecorator=alternative.match(/@atomicCommand\(("(?:[^"\\]|\\.)*")\)/);
const altSpec=JSON.parse(JSON.parse(altDecorator[1]));
for(const section of [altSpec.composition.stream,altSpec.composition.demand]){
 section.principal=section.units;delete section.units;
}
alternative=alternative.replace(altDecorator[0],()=> '@atomicCommand('+JSON.stringify(JSON.stringify(altSpec))+')');
const alt=compile(alternative);
const ab=compileAtomicCommandOperations(alt.ir,alt.api).get('allocateWork');
assert.equal(ab.composition.physical.scope.table,'depot');
assert.equal(ab.composition.physical.stream.table,'work_case');
assert.equal(ab.composition.physical.balance.table,'capacity_pool');
assert.equal(ab.composition.physical.demand.table,'pia_append_quota');
assert.deepEqual(ab.composition.physical.demand.priority,['setup','overhead','units']);
const decorator=source.match(/@atomicCommand\(("(?:[^"\\]|\\.)*")\)/)?.[0];assert.ok(decorator);
function mutate(fn){const x=structuredClone(spec);fn(x);compile(source.replace(decorator,()=> '@atomicCommand('+JSON.stringify(JSON.stringify(x))+')'),'protocolia-invalid-atomic-command');}
mutate(x=>x.composition.balance.resource='credit');
mutate(x=>x.composition.stream.day='count');
mutate(x=>x.composition.stream.settled='active');
mutate(x=>x.composition.demand.principal='absent');
mutate(x=>x.composition.demand.priority=['fee','fee','principal']);
mutate(x=>x.composition.demand.collection='posting');
mutate(x=>x.composition.journal.accounts.fee='CASH');
mutate(x=>x.composition.journal.creditCode='3');
mutate(x=>x.composition.limits.maxEvents=1025);
mutate(x=>x.composition.routes.close.capability=x.composition.routes.payment.capability);
mutate(x=>x.effects[2].value.op='add');
mutate(x=>x.appends[0].invariants[0].equals={op:'integer',value:'1'});
mutate(x=>x.appends[1].projection.columns[1].expression={op:'literal',value:'0'});
mutate(x=>x.appends[0].projection.columns[0].expression={op:'literal',value:'1'});
function sourceBad(from,to,diag){assert.ok(source.includes(from));compile(source.replace(from,()=>to),diag);}
sourceBad('@capability("branch.close.command")','@capability("credit.pay.command")','protocolia-invalid-atomic-composition');
sourceBad(' model PaymentInput {',' model PaymentInput { actor:string;','protocolia-invalid-stream-command');
sourceBad('@behavior("streamReversal","CreditCase")','@behavior("streamReversal","Branch")','protocolia-invalid-atomic-composition');
function badIR(fn){const x=structuredClone(ir);fn(x);assert.throws(()=>validateAtomicCommandBindings(x));}
badIR(x=>x.operations=x.operations.filter(o=>o.name!=='closeDay'));
badIR(x=>x.operations.find(o=>o.name==='recordPayment').capability='credit.command');
badIR(x=>x.operations.push({...x.operations.find(o=>o.name==='disburseCredit'),name:'alternate',path:'/api/alternate'}));
badIR(x=>x.operations.push({name:'unsafe',entity:'CashPool',method:'PATCH',path:'/api/unsafe',behavior:{kind:'patchFields'},capability:'pools.write',statuses:[200]}));
badIR(x=>x.operations.find(o=>o.name==='closeDay').behavior.kind='streamPayment');
function badWire(fn){const x=structuredClone(api);fn(x);assert.throws(()=>compileAtomicCommandOperations(ir,x));}
badWire(x=>x.components.schemas.PaymentInput.properties.amount.type='number');
badWire(x=>x.components.schemas.ReversalInput.properties.target.pattern='.*');
badWire(x=>x.components.schemas.CloseReceipt.properties.cash.maxLength=31);
badWire(x=>x.paths['/api/close-day'].post.responses['201']={description:'unsafe'});
const out=mkdtempSync(resolve('examples/vnext/.unified-denial-'));
try{
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
  const bad=structuredClone(api);bad.components.schemas.PaymentInput.properties.amount.type='number';assert.throws(()=>generate(ir,bad,join(out,name+'-invalid')));
  generate(ir,api,join(out,name));
 }
 assert.throws(()=>diffContracts(ir,ir));
}finally{rmSync(out,{recursive:true,force:true});}
console.log('UNIFIED_NATIVE_CONTRACT_PASS (real TypeSpec, IR, OpenAPI; 14 plan, 3 source, 5 IR and 4 wire rejections; renamed nonfinancial vocabulary; distinct authority; both generators emit checked runtime; HTTP separate)');
