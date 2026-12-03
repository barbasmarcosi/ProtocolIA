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
 for(const [name,generate] of [['nest',nest],['spring',spring]])assert.throws(()=>generate(ir,api,join(out,name)),/Stream composition runtime not enabled/);
 assert.throws(()=>diffContracts(ir,ir));
}finally{rmSync(out,{recursive:true,force:true});}
console.log('UNIFIED_NATIVE_CONTRACT_PASS (real TypeSpec, IR, OpenAPI; 13 plan, 3 source, 5 IR and 4 wire rejections; distinct authority; both generators fail closed; no runtime enabled)');
