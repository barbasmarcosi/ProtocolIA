import {test} from 'node:test';
import assert from 'node:assert/strict';
import {select,groups} from './select-suites.mjs';
const plan=(p,o)=>Object.entries(select(p,o)).filter(([,v])=>v!=='none');
test('docs-only no runtimes',()=>assert.deepEqual(plan(['docs/example.md','README.md']),[]));
test('atomic implementation selects only focused credit',()=>assert.deepEqual(plan(['packages/adapters/atomic-command.mjs']),[['credit','smoke']]));
test('direct fixture selects all its own tests',()=>assert.deepEqual(plan(['examples/vnext/credit-append-boundary/contracts/main.tsp']),[['credit','full']]));
test('known shared source selects one representative per family',()=>{for(const p of ['packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','package-lock.json'])assert.deepEqual(plan([p]),groups.map(g=>[g,'smoke']));});
test('unknown executable and explicit full fail closed',()=>{assert.deepEqual(plan(['unknown-source.ts']),groups.map(g=>[g,'full']));assert.deepEqual(plan([],{full:true}),groups.map(g=>[g,'full']));});
test('union upgrades but never downgrades a direct change',()=>assert.deepEqual(plan(['packages/compiler/src/index.ts','examples/vnext/workshop-itemized-guard/contracts/main.tsp']),groups.map(g=>[g,g==='workshop'?'full':'smoke'])));
test('security-sensitive changes require complete security',()=>assert.equal(select(['packages/adapters/tenant-rls-role-candidate.mjs']).security,'full'));
test('provider requires complete provider and security',()=>assert.deepEqual(plan(['packages/adapters/provider-envelope-inbox.mjs']),[['security','full'],['provider','full']]));
test('archived workflow moves do not falsely force all full or security full',()=>assert.deepEqual(plan(['.github/ci/archive-manifest.json','.github/workflows/p2-human-jwt-http.yml','.github/ci/archive/p2-human-jwt-http.yml']),groups.map(g=>[g,'smoke'])));

test('ordered replay engine stays in credit scope',()=>assert.deepEqual(plan(['packages/adapters/ordered-replay.mjs']),[['credit','smoke']]));

test('reviewed CI orchestration selects semantic integration',()=>assert.deepEqual(plan(['.github/workflows/integration.yml']),[['semantic','smoke']]));
