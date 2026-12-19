import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {compileCompletedOrderDuration} from '../../packages/adapters/completed-order-duration.mjs';
import {validateIr} from '../research/project-passport.mjs';

const fixture=resolve('examples/vnext/cocome-duration-native');
const src=readFileSync(join(fixture,'contracts/main.tsp'),'utf8');
const config=readFileSync(join(fixture,'tspconfig.yaml'),'utf8');
// Since F1 the compiler runs both targets' generators before emitting, so a
// contract a target refuses fails to compile. analysisOnly keeps the IR and
// OpenAPI of such a contract (as warnings) to check the adapter on its own.
const analysisConfig=config.replace('options:\n','options:\n  "@protocolia/compiler":\n    "analysis-only": true\n');
assert.notEqual(analysisConfig,config);
function compile(source,expectSuccess,analysisOnly=false){
 const dir=mkdtempSync(resolve('examples/vnext/.duration-preflight-'));
 try{
  mkdirSync(join(dir,'contracts'));
  writeFileSync(join(dir,'contracts/main.tsp'),source);
  writeFileSync(join(dir,'tspconfig.yaml'),analysisOnly?analysisConfig:config);
  const result=spawnSync(resolve('node_modules/.bin/tsp'),['compile',dir],{encoding:'utf8',timeout:60000});
  const log=(result.stdout??'')+(result.stderr??'');
  if(!expectSuccess){
   assert.notEqual(result.status,0,log);
   assert.match(log,/protocolia-(invalid-completed-order-duration|public-write)/);
   return;
  }
  assert.equal(result.status,0,log);
  const out=join(dir,'tsp-output');
  return {
   ir:JSON.parse(readFileSync(join(out,'@protocolia/compiler/ir.json'),'utf8')),
   api:JSON.parse(readFileSync(join(out,'@typespec/openapi3/openapi.json'),'utf8')),
   jhipster:JSON.parse(readFileSync(join(out,'@protocolia/compiler/jhipster-capability-report.json'),'utf8'))
  };
 }finally{rmSync(dir,{recursive:true,force:true});}
}
function spawnCompileLog(source){
 const dir=mkdtempSync(resolve('examples/vnext/.duration-preflight-'));
 try{
  mkdirSync(join(dir,'contracts'));
  writeFileSync(join(dir,'contracts/main.tsp'),source);
  writeFileSync(join(dir,'tspconfig.yaml'),config);
  const result=spawnSync(resolve('node_modules/.bin/tsp'),['compile',dir],{encoding:'utf8',timeout:60000});
  const log=(result.stdout??'')+(result.stderr??'');
  assert.notEqual(result.status,0,log);
  return log;
 }finally{rmSync(dir,{recursive:true,force:true});}
}
const {ir,api,jhipster}=compile(src,true);
validateIr(ir);
const op=ir.operations.find(o=>o.name==='completedDuration');
assert.deepEqual(op.behavior,{kind:'completedOrderDurationPage',durationReport:{profile:'local-completed-order-duration-v0',placement:'placeOrders',receipt:'receiveGoods'}});
const plan=compileCompletedOrderDuration(ir,api).get(op.name);
assert.deepEqual(plan.requiredRead,['enterprises.read','stores.read','suppliers.read','placements.read','receipts.read']);
assert.equal(plan.capability,'reports.read');
assert.equal(plan.invalidChronologyStatus,409);
assert.equal(jhipster.fullContractSupported,false);
assert.ok(jhipster.blockers.some(x=>x.operation===op.name&&x.code==='BEHAVIOR_UNVERIFIED'));
// All names and references are declared in TypeSpec, not patched into emitted IR.
const renamed=compile(src.replaceAll('placeOrders','submitGroupedOrders').replaceAll('receiveGoods','confirmGoods').replaceAll('completedDuration','elapsedBySupplier').replaceAll('completed-order-duration','elapsed-by-supplier'),true);
assert.equal(compileCompletedOrderDuration(renamed.ir,renamed.api).get('elapsedBySupplier').sqlNest,plan.sqlNest);
for(const [from,to] of [
 ['@completedOrderDuration("placeOrders","receiveGoods")','@completedOrderDuration("getPlacedOrder","receiveGoods")'],
 ['@completedOrderDuration("placeOrders","receiveGoods")','@completedOrderDuration("placeOrders","getReceipt")'],
 ['@completedOrderDuration("placeOrders","receiveGoods")',''],
 ['@capability("reports.read")','@capability("public")'],
 ['@capability("reports.read")','@capability("reports.tenant")'],
 ['elapsedMicroseconds:string','elapsedMicroseconds:int32'],
 ['DurationPage | BadRequest | Unauthorized | Forbidden | NotFound | Conflict','DurationPage | BadRequest | Unauthorized | Forbidden | NotFound'],
 ['@maxValue(50) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DurationPage','@maxValue(51) limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DurationPage']
]){
 const mutation=src.replace(from,to);assert.notEqual(mutation,src,from);compile(mutation,false);
}
// Default values are independently validated by the adapter; reject even if
// TypeSpec emits structurally valid IR with an incompatible OpenAPI default.
const wrongDefaultSource=src.replace('limit?:int32=25,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DurationPage','limit?:int32=20,@query @minValue(0) @maxValue(1000000) offset?:int32=0):DurationPage');
assert.notEqual(wrongDefaultSource,src);
// The build compile refuses it on both targets...
const refused=spawnCompileLog(wrongDefaultSource);
for(const target of ['nestjs','modular-spring'])assert.match(refused,new RegExp('protocolia-target-capability.*Target '+target+' refuses this contract.*UNSAFE_DELIVERY_REPORT'),refused);
// ...and the adapter refuses the analysis IR on its own.
const wrongDefault=compile(wrongDefaultSource,true,true);
assert.throws(()=>compileCompletedOrderDuration(wrongDefault.ir,wrongDefault.api),/UNSAFE_DELIVERY_REPORT/);
console.log('COMPLETED_ORDER_DURATION_TYPESPEC_PASS (real TypeSpec/IR/OpenAPI, renamed source and report operations, eight compiler rejections, incompatible default refused at compile on both targets and by the adapter)');
