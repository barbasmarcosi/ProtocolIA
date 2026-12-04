import {test} from 'node:test';
import assert from 'node:assert/strict';
import {select,groups} from './select-suites.mjs';
const enabled=(p,o)=>Object.entries(select(p,o)).filter(([,v])=>v).map(([k])=>k);
test('docs-only changes do not launch disposable runtimes',()=>assert.deepEqual(enabled(['docs/example.md','README.md']),[]));
test('credit-specific compiler and fixture changes select the financial suite',()=>assert.deepEqual(enabled(['packages/adapters/atomic-command.mjs','examples/vnext/credit-repayment-boundary/contracts/main.tsp']),['credit']));
test('shared generators and unknown changes fail closed to all',()=>{for(const p of ['packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','package-lock.json','.github/workflows/integration.yml','some-new-source.ts'])assert.deepEqual(enabled([p]),groups);});
test('union and full selection',()=>{assert.deepEqual(enabled(['examples/vnext/cocome-pilot/contracts/main.tsp','examples/vnext/workshop-itemized-guard/contracts/main.tsp']),['workshop','cocome']);assert.deepEqual(enabled([],{full:true}),groups);});
test('provider code selects provider and authorization proof',()=>assert.deepEqual(enabled(['packages/adapters/provider-envelope-inbox.mjs']),['security','provider']));
