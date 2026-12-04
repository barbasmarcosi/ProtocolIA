import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {compileExactTable} from '../../packages/adapters/exact-table.mjs';
import {atomicCommandComposition} from '../../packages/adapters/atomic-command.mjs';
const fixture='examples/vnext/credit-repayment-boundary';
const r=spawnSync('node_modules/.bin/tsp',['compile',fixture],{encoding:'utf8',timeout:60000});
assert.equal(r.status,0,(r.stdout??'')+(r.stderr??''));
const ir=JSON.parse(readFileSync(fixture+'/tsp-output/@protocolia/compiler/ir.json','utf8')),api=JSON.parse(readFileSync(fixture+'/tsp-output/@typespec/openapi3/openapi.json','utf8'));
const composition=atomicCommandComposition(ir,api);
assert.equal(composition.commands.length,2);
const spec=ir.operations.find(x=>x.name==='repayCredit').behavior.atomicCommand.spec,plan=spec.appends[0].projection;
assert.equal(plan.version,'exact-table/v2');
assert.match(compileExactTable(plan).sql,/UNBOUNDED PRECEDING AND 1 PRECEDING/);
for(const op of ['column','prior_sum']){
 const bad=structuredClone(plan);bad.columns[0].expression={op,name:'allocated'};assert.throws(()=>compileExactTable(bad),/forward/);
}
const bad=structuredClone(ir);bad.operations.find(x=>x.name==='repayCredit').behavior.atomicCommand.spec.appends[1].bindings.principal={op:'projection_sum',collection:'payment_posting',column:'signed_amount'};
assert.throws(()=>atomicCommandComposition(bad,api),/forward/);
const legacy=structuredClone(plan);legacy.version='exact-table/v1';assert.throws(()=>compileExactTable(legacy));
console.log('CREDIT_REPAYMENT_NATIVE_PASS: real compiler, exact checked prefix, forward and self-reference rejection');
