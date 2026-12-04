import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {atomicCommandComposition,bindAtomicCommand} from '../../packages/adapters/atomic-command.mjs';
const fixture='examples/vnext/credit-replay-boundary';
const r=spawnSync('node_modules/.bin/tsp',['compile',fixture],{encoding:'utf8',timeout:60000});
assert.equal(r.status,0,(r.stdout??'')+(r.stderr??''));
const ir=JSON.parse(readFileSync(fixture+'/tsp-output/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(fixture+'/tsp-output/@typespec/openapi3/openapi.json','utf8'));
const c=atomicCommandComposition(ir,api);assert.equal(c.commands.length,10);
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
console.log('CREDIT_REPLAY_DECLARATIVE_BINDING_PASS');
