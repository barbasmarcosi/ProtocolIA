import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {diffContracts,validateOpenApiEvolution,additiveSql} from '../../packages/cli/regeneration.mjs';
import {validateIr} from '../research/project-passport.mjs';
import {spawnSync} from 'node:child_process';
import {atomicCommandComposition,bindAtomicCommand} from '../../packages/adapters/atomic-command.mjs';
const fixture='examples/vnext/credit-replay-boundary';
const r=spawnSync('node_modules/.bin/tsp',['compile',fixture],{encoding:'utf8',timeout:60000});
assert.equal(r.status,0,(r.stdout??'')+(r.stderr??''));
const ir=JSON.parse(readFileSync(fixture+'/tsp-output/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(fixture+'/tsp-output/@typespec/openapi3/openapi.json','utf8'));
const c=atomicCommandComposition(ir,api);assert.equal(c.commands.length,12);assert.equal(c.histories.length,3);
assert.equal(validateIr(ir),ir);
const replayIndex=c.ddl.filter(s=>s.startsWith('CREATE INDEX '));
assert.equal(replayIndex.length,1,'Deduplicate payment/reversal binding');
assert.match(replayIndex[0],/^CREATE INDEX "pia_rh_case_id" ON public\.pia_atomic_command_outcome \(scope_key, \(payload->>'case_id'\), operation\);$/);
assert.deepEqual(atomicCommandComposition(ir,api).ddl.filter(s=>s.startsWith('CREATE INDEX ')),replayIndex);
assert.ok(c.ddl.indexOf(replayIndex[0])>c.ddl.findIndex(s=>s.startsWith('CREATE TABLE public.pia_atomic_command_outcome')));
console.log('CREDIT_REPLAY_HISTORY_INDEX_BINDING_PASS');
for(const cmd of c.commands.filter(x=>['repayCredit','reverseCredit'].includes(x.name))){
 assert.match(cmd.plan.ddl,/received AS \(/);
 assert.match(cmd.plan.ddl,/PARTITION BY phase ORDER BY sequence/);
 assert.match(cmd.plan.ddl,/p.phase=e.phase/);
 assert.match(cmd.plan.ddl,/r.phase=e.phase/);
 assert.equal((cmd.plan.ddl.match(/EXECUTE \$replay\$/g)??[]).length,1);
 assert.match(cmd.plan.ddl,/replay_before:=replay_pair->'before'; replay_after:=replay_pair->'after';/);
 assert.doesNotMatch(cmd.plan.ddl,/event_ranges AS \(|intersections AS \(|'allocations',COALESCE/);
 assert.match(cmd.plan.ddl,/cumulative<0 OR cumulative>\(SELECT total FROM limits\)/);
 assert.match(cmd.plan.ddl,/replay_before IS NOT NULL AND replay_after IS NOT NULL/);
}
console.log('CREDIT_ATOMIC_AGGREGATE_PROJECTION_BINDING_PASS');
const passportDenied=structuredClone(ir);passportDenied.operations.find(o=>o.name==='creditSchedule').behavior.field='missing_command';assert.throws(()=>validateIr(passportDenied),/Invalid atomic history source/);
const invalidHistory=structuredClone(ir);invalidHistory.operations.find(o=>o.name==='creditSchedule').behavior.input='reversal_posting';assert.throws(()=>atomicCommandComposition(invalidHistory,api),/Unbound immutable history/);
const badHistoryWire=structuredClone(api);badHistoryWire.paths['/api/cash-pools/{id}/journal'].get.parameters.find(p=>p.name==='limit').schema.maximum=51;assert.throws(()=>atomicCommandComposition(ir,badHistoryWire),/History page bound/);
const pay=ir.operations.find(x=>x.name==='repayCredit'),rev=ir.operations.find(x=>x.name==='reverseCredit');
assert.equal(pay.behavior.atomicCommand.spec.version,'atomic-command/v4');assert.match(c.commands.find(x=>x.name==='reverseCredit').plan.ddl,/replay_before/);
for(const modify of [s=>s.replay.bounds.maxEvents=257,s=>s.replay.orders[1]=['fee','fee','principal'],s=>s.replay.anchor='pool',s=>s.replay.schedule.bindings.principal='received',s=>s.effects.find(e=>e.field==='event_seq').value={op:'integer',value:'0'}]){
 const s=structuredClone(pay.behavior.atomicCommand.spec);modify(s);assert.throws(()=>bindAtomicCommand(ir.entities,s,pay.entity));
}
const inconsistent=structuredClone(ir);inconsistent.operations.find(x=>x.name===rev.name).behavior.atomicCommand.spec.replay.orders.reverse();assert.throws(()=>atomicCommandComposition(inconsistent,api),/inconsistent/);
const missing=structuredClone(ir);missing.operations=missing.operations.filter(x=>x.name!==rev.name);assert.throws(()=>atomicCommandComposition(missing,api),/Incomplete/);
const period=ir.operations.find(x=>x.name==='closePeriod');
const broken=structuredClone(period.behavior.atomicCommand.spec);broken.effects[1].value={op:'integer',value:'0'};assert.throws(()=>bindAtomicCommand(ir.entities,broken,period.entity),/seal current day/);
const decision=ir.operations.find(x=>x.name==='approveCredit');
const fake=structuredClone(decision.behavior.atomicCommand.spec);fake.effects[0].value.value='draft';assert.throws(()=>bindAtomicCommand(ir.entities,fake,decision.entity),/fixed transition/);
const incomplete=structuredClone(ir);incomplete.operations=incomplete.operations.filter(x=>x.name!=='rejectCredit');assert.throws(()=>atomicCommandComposition(incomplete,api),/Incomplete decision/);
const sameCap=structuredClone(ir);sameCap.operations.find(x=>x.name==='approveCredit').capability='submit.command';assert.throws(()=>atomicCommandComposition(sameCap,api),/separate submit/);
const app=ir.operations.find(x=>x.name==='createApplication'),spec=app.behavior.atomicCommand.spec;
const noRef=structuredClone(spec);noRef.effects.find(e=>e.field==='customer').value={op:'text',value:'spoof'};assert.throws(()=>bindAtomicCommand(ir.entities,noRef,app.entity),/Creation reference/);
const incompleteCreate=structuredClone(spec);incompleteCreate.effects=incompleteCreate.effects.filter(e=>e.field!=='rate');assert.throws(()=>bindAtomicCommand(ir.entities,incompleteCreate,app.entity),/Incomplete creation/);
const forged=structuredClone(ir);forged.operations.find(x=>x.name==='createApplication').behavior.atomicCommand.spec.effects.find(e=>e.field==='state').value.value='approved';assert.throws(()=>atomicCommandComposition(forged,api),/initialize draft/);
assert.ok(c.ddl.some(s=>s.startsWith('CREATE VIEW public.pia_journal AS')));
const badLedger=structuredClone(ir);badLedger.operations.find(x=>x.name==='openCash').behavior.atomicCommand.spec.opening.sources[1].collection='installment';assert.throws(()=>atomicCommandComposition(badLedger,api),/Ledger posting shape/);
const poolCreator=ir.operations.find(x=>x.name==='createCashPool');
for(const [field,value] of [['available',{op:'integer',value:'1'}],['closed_through',{op:'integer',value:'0'}],['business_day',{op:'integer',value:'100'}],['arrears',{op:'integer',value:'1'}]]){
 const bad=structuredClone(ir);bad.operations.find(x=>x.name===poolCreator.name).behavior.atomicCommand.spec.effects.find(e=>e.field===field).value=value;
 assert.throws(()=>atomicCommandComposition(bad,api),/Pool must initialize/);
}
const shared=structuredClone(ir);shared.operations.find(x=>x.name===poolCreator.name).capability=shared.operations.find(x=>x.name==='openCash').capability;
assert.throws(()=>atomicCommandComposition(shared,api),/Unsafe mutable pool initialization/);
const badOpen=structuredClone(ir.operations.find(x=>x.name==='openCash').behavior.atomicCommand.spec);badOpen.effects[0].value={op:'integer',value:'1'};assert.throws(()=>bindAtomicCommand(ir.entities,badOpen,'CashPool'),/Opening requires/);
assert.match(c.commands.find(x=>x.name==='closePeriod').plan.ddl,/period_report/);
const report=structuredClone(ir);report.operations.find(x=>x.name==='closePeriod').behavior.atomicCommand.spec.period.report.columns=['principal'];assert.throws(()=>atomicCommandComposition(report,api),/Period report must bind/);
const variant=mkdtempSync('examples/vnext/.credit-metadata-binding-');
let evolved,evolvedApi;
try{
 mkdirSync(variant+'/contracts');copyFileSync(fixture+'/tspconfig.yaml',variant+'/tspconfig.yaml');
 const source=readFileSync(fixture+'/contracts/main.tsp','utf8'),anchor='  @minLength(1) @maxLength(120) name:string;';
 assert.equal(source.split(anchor).length,2);
 writeFileSync(variant+'/contracts/main.tsp',source.replace(anchor,()=>anchor+'\n  @maxLength(120) memo?:string | null;'));
 const compiled=spawnSync('node_modules/.bin/tsp',['compile',variant],{encoding:'utf8',timeout:60000});
 assert.equal(compiled.status,0,(compiled.stdout??'')+(compiled.stderr??''));
 evolved=JSON.parse(readFileSync(variant+'/tsp-output/@protocolia/compiler/ir.json','utf8'));
 evolvedApi=JSON.parse(readFileSync(variant+'/tsp-output/@typespec/openapi3/openapi.json','utf8'));
}finally{rmSync(variant,{recursive:true,force:true});}
const evolution=diffContracts(ir,evolved);assert.equal(evolution.compatible,true,JSON.stringify(evolution));
assert.deepEqual(validateOpenApiEvolution(api,evolvedApi,ir,evolved,evolution),[]);
assert.equal(additiveSql(evolution,evolved),'ALTER TABLE branch ADD COLUMN memo VARCHAR(120);');
assert.deepEqual(atomicCommandComposition(evolved,evolvedApi),c);
for(const mutate of [x=>x.operations.find(o=>o.name==='repayCredit').behavior.atomicCommand.spec.replay.orders.reverse(),x=>x.entities.find(e=>e.name==='CreditCase').fields.find(f=>f.name==='amount').decimal.max='2000000000000',x=>x.entities.find(e=>e.name==='Branch').fields.find(f=>f.name==='memo').required=true,x=>x.entities.find(e=>e.name==='CashPool').fields.push({name:'note',type:'string',required:false,nullable:true,unique:false,maxLength:40})]){
 const x=structuredClone(evolved);mutate(x);assert.equal(diffContracts(ir,x).compatible,false);
}
console.log('CREDIT_ATOMIC_METADATA_EVOLUTION_PLAN_PASS');
console.log('CREDIT_REPLAY_DECLARATIVE_BINDING_PASS');
