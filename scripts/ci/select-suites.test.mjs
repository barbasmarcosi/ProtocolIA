import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {select,selectExecution,selectLegacyQuality,groups,mergeComparisonBase,changedPathsForMerge,assertExecutablePrScope} from './select-suites.mjs';
const plan=(p,o)=>Object.entries(select(p,o)).filter(([,v])=>v!=='none');
test('docs-only no runtimes',()=>assert.deepEqual(plan(['docs/example.md','README.md']),[]));
test('atomic implementation selects native composition only',()=>assert.deepEqual(plan(['packages/adapters/atomic-command.mjs']),[['atomic','smoke']]));
test('direct fixture selects all its own tests',()=>assert.deepEqual(plan(['examples/vnext/credit-append-boundary/contracts/main.tsp']),[['credit','full']]));
test('known shared source selects technical witnesses',()=>{for(const p of ['packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java'])assert.deepEqual(plan([p]),[['semantic','smoke'],['atomic','smoke']]);});
test('unknown executable, dependency changes and explicit full fail closed',()=>{for(const p of ['unknown-source.ts','package-lock.json'])assert.deepEqual(plan([p]),groups.map(g=>[g,'full']));assert.deepEqual(plan([],{full:true}),groups.map(g=>[g,'full']));});
test('union upgrades but never downgrades a direct change',()=>assert.deepEqual(plan(['packages/compiler/src/index.ts','examples/vnext/workshop-itemized-guard/contracts/main.tsp']),[['workshop','full'],['semantic','smoke'],['atomic','smoke']]));
test('security-sensitive changes require complete security',()=>assert.equal(select(['packages/adapters/tenant-rls-role-candidate.mjs']).security,'full'));
test('provider requires complete provider and security',()=>assert.deepEqual(plan(['packages/adapters/provider-envelope-inbox.mjs']),[['security','full'],['provider','full']]));
test('archived workflow moves do not falsely force all full or security full',()=>assert.deepEqual(plan(['.github/ci/archive-manifest.json','.github/workflows/p2-human-jwt-http.yml','.github/ci/archive/p2-human-jwt-http.yml']),groups.map(g=>[g,'smoke'])));
test('ordered replay selects native replay and command composition',()=>assert.deepEqual(plan(['packages/adapters/ordered-replay.mjs']),[['atomic','smoke'],['replay','smoke']]));
test('exact arithmetic selects its SQL oracle and composition',()=>assert.deepEqual(plan(['packages/adapters/exact-table.mjs']),[['atomic','smoke'],['exact','smoke']]));
test('reviewed CI orchestration selects semantic integration',()=>assert.deepEqual(plan(['.github/workflows/integration.yml']),[['semantic','smoke']]));
test('actual merge parent excludes unrelated base advancement, invalid merge metadata fails closed',()=>{
 const root=mkdtempSync(join(tmpdir(),'pia-ci-scope-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 try{
  git('init','-b','main');git('config','user.email','test@example.invalid');git('config','user.name','Scope test');
  writeFileSync(join(root,'README.md'),'initial');git('add','.');git('commit','-m','initial');
  const stale=git('rev-parse','HEAD');git('checkout','-b','feature');
  writeFileSync(join(root,'feature.mjs'),'feature');git('add','.');git('commit','-m','feature');
  const head=git('rev-parse','HEAD');git('checkout','main');
  writeFileSync(join(root,'unrelated.mjs'),'unrelated');git('add','.');git('commit','-m','base advance');
  const actual=git('rev-parse','HEAD');assert.notEqual(actual,stale);
  git('merge','--no-ff','feature','-m','synthetic merge');
  assert.deepEqual(changedPathsForMerge(head,root),{base:actual,paths:['feature.mjs']});
  assert.deepEqual(changedPathsForMerge(stale,root),{base:null,paths:[]});
  assert.equal(mergeComparisonBase([actual],head),null);
  assert.equal(mergeComparisonBase([actual,head,stale],head),null);
  assert.equal(mergeComparisonBase([actual,head],undefined),null);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('standalone S9 research orchestration does not trigger product integrations',()=>{
 const paths=['.github/workflows/research.yml','experiments/five-system-holdout/s9-baseline.mjs','experiments/five-system-holdout/s9-coffee-browser.mjs','experiments/five-system-holdout/s9-wolf-acceptance.mjs','experiments/five-system-holdout/s9-realworld-acceptance.mjs','experiments/five-system-holdout/S9.md'];
 assert.deepEqual(plan(paths),[]);
 assert.deepEqual(plan([...paths,'examples/vnext/credit-append-boundary/contracts/main.tsp']),[['credit','full']]);
 assert.deepEqual(plan([...paths,'unknown.mjs']),groups.map(g=>[g,'full']));
 assert.deepEqual(plan(paths,{full:true}),groups.map(g=>[g,'full']));
});

test('reviewed TPC-C experiment stays in explicit research; unknown contracts and engine changes still route',()=>{
 const p=['.github/workflows/research.yml','experiments/five-system-holdout/s9-tpcc-payment.mjs','examples/vnext/tpcc-local-payment-s9/contracts/main.tsp','examples/vnext/tpcc-local-payment-s9/tspconfig.yaml'];
 assert.deepEqual(plan(p),[]);
 assert.deepEqual(plan([...p,'packages/adapters/atomic-command.mjs']),[['atomic','smoke']]);
 assert.deepEqual(plan([...p,'examples/vnext/unknown/contracts/main.tsp']),groups.map(g=>[g,'full']));
});

test('protected keyed collections run the two-target probe with security coverage',()=>{
  for(const path of ['packages/adapters/protected-collection.mjs','examples/vnext/protected-collection-order-lines/contracts/main.tsp',
    'scripts/vnext/probe-protected-collection-http.mjs','tests/vnext/protected-collection-source.test.mjs',
    'experiments/five-system-holdout/s21-candidates/schedule-events/contracts/main.tsp']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('selected reads run the two-target probe with security coverage',()=>{
  for(const path of ['packages/adapters/selected-read.mjs','examples/vnext/selected-machine-work/contracts/main.tsp',
    'scripts/vnext/probe-selected-read-http.mjs','tests/vnext/selected-read.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('nested aggregates run the two-target probe with security coverage',()=>{
  for(const path of ['examples/vnext/aggregate-course-plan/contracts/main.tsp','scripts/vnext/probe-aggregate-read-http.mjs','tests/vnext/aggregate-read.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('versioned documents run the two-target probe with security coverage',()=>{
  for(const path of ['packages/adapters/versioning.mjs','examples/vnext/versioned-schedule/contracts/main.tsp','scripts/vnext/probe-versioned-write-http.mjs','tests/vnext/versioned-write.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('protected views run the two-target probe with security coverage',()=>{
  for(const path of ['examples/vnext/wolf-final-view/contracts/main.tsp','scripts/vnext/probe-view-http.mjs','tests/vnext/view-read.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('protocol-shaped selections run the two-target probe with security coverage',()=>{
  for(const path of ['examples/vnext/tpcc-order-status/contracts/main.tsp','examples/vnext/selected-ticket-status/contracts/main.tsp',
    'scripts/vnext/probe-protocol-selection-http.mjs','tests/vnext/protocol-selection.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('local accounts run the two-target probe with security coverage',()=>{
  for(const path of ['examples/vnext/account-notes/contracts/main.tsp','scripts/vnext/probe-account-http.mjs','packages/adapters/modular/templates/AccountTokens.java']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('the declared external error body runs the two-target probe with security coverage',()=>{
  for(const path of ['examples/vnext/external-error-format/contracts/main.tsp','scripts/vnext/probe-error-format-http.mjs','tests/vnext/error-format.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('document resets run the two-target probes with security coverage',()=>{
  for(const path of ['packages/adapters/document-reset.mjs','tests/vnext/document-reset.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});

test('task menus run the two-target browser probe with security coverage',()=>{
  for(const path of ['examples/vnext/coffee-task-menu/contracts/main.tsp','examples/vnext/wolf-task-menu/contracts/main.tsp',
    'scripts/vnext/probe-task-menu-browser.mjs','tests/vnext/ui-task.test.mjs','packages/adapters/modular/templates/web/src/TaskRunner.jsx']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});
test('account entry screens and runner tasks run the two-target browser probe with security coverage',()=>{
  for(const path of ['scripts/vnext/probe-account-ui-browser.mjs','tests/vnext/account-ui.test.mjs',
    'packages/adapters/account-ui.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
  // App.jsx stays a smoke-only shared consumer (pinned by ci-semantic-scope);
  // S29b coverage for its screens still arrives via the probe, unit test,
  // manifest helper and contracts above.
});

test('assigned review runs the cross-domain probe with security coverage',()=>{
  for(const path of ['packages/adapters/owner-scope.mjs','examples/vnext/assigned-procurement/contracts/main.tsp',
    'scripts/vnext/probe-assigned-review-http.mjs','tests/vnext/assigned-review.test.mjs']){
    assert.deepEqual(plan([path]),[['security','full'],['semantic','smoke']]);
  }
});
// Exercise the real execution plan rather than weakening the existing broad selector.
test('UI-only execution is focused; mixed, unknown and explicit full stay conservative',()=>{
 const ui=['packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/modular/templates/web/src/TaskRunner.jsx','scripts/vnext/probe-account-ui-browser.mjs','docs/CI.md'];
 const p=selectExecution(ui);
 assert.equal(p.focus,'ui');
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/compiler/src/index.ts','examples/vnext/account-notes/contracts/main.tsp','packages/adapters/auth-runtime.mjs','package-lock.json','unknown.mjs']){
  const paths=[...ui,extra];
  assert.deepEqual(selectExecution(paths),{result:select(paths),focus:'default',checks:[]});
 }
 assert.deepEqual(selectExecution(ui,{full:true}),{result:select(ui,{full:true}),focus:'default',checks:[]});
 assert.equal(selectExecution(['docs/CI.md']).focus,'default');
});

test('isolated acceptance fixtures and probes select only their real witnesses',()=>{
 const plan=selectExecution(['examples/vnext/external-error-format/contracts/main.tsp','scripts/vnext/probe-account-http.mjs','docs/CI.md']);
 assert.equal(plan.focus,'witness');
 assert.deepEqual(plan.checks,['account','error-format']);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const p of ['packages/adapters/modular/templates/DomainRuntime.java','package-lock.json','unknown.mjs']){
  assert.equal(selectExecution(['scripts/vnext/probe-error-format-http.mjs',p]).focus,'default');
 }
 assert.equal(selectExecution(['scripts/vnext/probe-error-format-http.mjs'],{full:true}).focus,'default');
 assert.equal(selectExecution(['examples/vnext/external-error-format/unrecognized.js']).focus,'default');
});
test('legacy quality is skipped only for known vNext paths',()=>{
 for(const paths of [['packages/compiler/src/index.ts'],['packages/adapters/modular/templates/DomainRuntime.java','examples/vnext/account-notes/contracts/main.tsp'],['tests/vnext/error-format.test.mjs','docs/CI.md']]){
  assert.equal(selectLegacyQuality(paths),false);
  assert.equal(selectLegacyQuality(paths,{full:true}),true);
 }
 for(const paths of [[],['src/protocolia/compiler.py'],['tests/test_v02.py'],['pyproject.toml'],['package-lock.json'],['.github/workflows/ci.yml'],['packages/compiler/src/index.ts','unknown.py']])assert.equal(selectLegacyQuality(paths),true);
});

test('CoffeeMaker common candidate runs as a single two-target witness with its integration wiring',()=>{
 const runner='experiments/five-system-holdout/run-coffee-common.mjs';
 const paths=[runner,'scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml','experiments/five-system-holdout/S29.md'];
 for(const inputs of [[runner],paths,['examples/vnext/coffee-task-menu/contracts/main.tsp']]){
  const plan=selectExecution(inputs);
  assert.equal(plan.focus,'witness');assert.deepEqual(plan.checks,['coffee-common']);
  assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 }
 assert.equal(selectExecution([...paths,'packages/compiler/src/index.ts']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('composed interval changes retain ordinary technical consumers and add their real witness',()=>{
 const fixture='examples/vnext/wolf-composed/contracts/main.tsp',runner='experiments/five-system-holdout/run-wolf-composed.mjs';
 const focused=selectExecution([fixture,runner]);
 assert.equal(focused.focus,'witness');assert.deepEqual(focused.checks,['wolf-composed']);
 const kernel=[fixture,runner,'packages/adapters/interval-exclusion.mjs','packages/adapters/compound-reference.mjs','packages/compiler/src/index.ts','tests/vnext/shared-interval.test.mjs'];
 const p=selectExecution(kernel);assert.equal(p.focus,'default');assert.deepEqual(p.checks,['wolf-composed']);
 assert.equal(p.result.semantic,'smoke');assert.equal(p.result.atomic,'smoke');assert.equal(p.result.credit,'none');
 assert.equal(selectExecution([...kernel,'unknown.mjs']).result.credit,'full');
 assert.deepEqual(selectExecution(kernel,{full:true}).checks,[]);
 assert.ok(Object.values(selectExecution(kernel,{full:true}).result).every(x=>x==='full'));
});

test('bounded clock UI stack reuses the two complete candidates but cannot hide kernel changes',()=>{
 const paths=['tests/vnext/clock-ui.test.mjs','packages/contracts/src/ir.ts','packages/contracts/src/index.ts','packages/contracts/lib/main.tsp','packages/compiler/src/index.ts','packages/adapters/account-ui.mjs','packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/modular/templates/web/src/TaskRunner.jsx','examples/vnext/wolf-composed/contracts/main.tsp','experiments/five-system-holdout/run-wolf-composed.mjs','scripts/vnext/probe-task-menu-browser.mjs','.github/workflows/integration.yml','scripts/ci/select-suites.mjs'];
 const plan=selectExecution(paths);
 assert.equal(plan.focus,'witness');assert.deepEqual(plan.checks,['coffee-common','wolf-composed']);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'packages/adapters/interval-exclusion.mjs']).focus,'default');
 assert.equal(selectExecution([...paths,'packages/adapters/nest/templates/main.ts']).focus,'default');
 assert.equal(selectExecution([...paths,'unknown.mjs']).result.credit,'full');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('reviewed composed persistence selects both complete systems and native atomic proof, never credit',()=>{
 const paths=['packages/adapters/interval-exclusion.mjs','packages/adapters/compound-reference.mjs','tests/vnext/shared-interval.test.mjs','tests/vnext/clock-ui.test.mjs','experiments/five-system-holdout/run-wolf-composed.mjs','packages/contracts/src/ir.ts','packages/contracts/src/index.ts','packages/contracts/lib/main.tsp','packages/compiler/src/index.ts','packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/account-ui.mjs','packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/modular/templates/web/src/TaskRunner.jsx','scripts/vnext/probe-task-menu-browser.mjs','examples/vnext/wolf-composed/contracts/main.tsp','examples/vnext/wolf-composed/tspconfig.yaml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml','docs/CI.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'composition');
 assert.deepEqual(p.checks,['coffee-common','wolf-composed']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke'],['atomic','smoke']]);
 for(const extra of ['packages/adapters/modular/templates/SecurityConfig.java','packages/adapters/owner-scope.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs']){
  assert.equal(selectExecution([...paths,extra]).focus,'default');
 }
 assert.equal(selectExecution([...paths,'examples/vnext/credit-foundation/contracts/main.tsp']).result.credit,'full');
 assert.equal(selectExecution([...paths,'packages/adapters/modular/templates/SecurityConfig.java']).result.security,'full');
 assert.equal(selectExecution([...paths,'unknown.mjs']).result.credit,'full');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
 assert.equal(selectExecution(paths.filter(p=>p!=='tests/vnext/shared-interval.test.mjs')).focus,'default');
});

test('declared login lookup adds the second-domain lifecycle witness and nothing unrelated',()=>{
 const paths=['packages/adapters/account-login-wire.mjs','packages/adapters/account-login-wire.d.mts','packages/adapters/account-profile.mjs','packages/adapters/account-ui.mjs',
  'packages/adapters/publication-ui.mjs','packages/adapters/modular/templates/web/src/App.jsx','packages/cli/passport-bundle.mjs','packages/compiler/src/index.ts',
  'packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs',
  'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','tests/vnext/account-login-wire.test.mjs','tests/vnext/account-login-wire-generation.test.mjs',
  'examples/vnext/account-lifecycle/contracts/main.tsp','examples/vnext/account-lifecycle/tspconfig.yaml','scripts/vnext/probe-account-lifecycle-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');assert.deepEqual(p.checks,['account','error-format','realworld-account','account-lifecycle']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/owner-scope.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).focus,'witness');
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-account-lifecycle-http.mjs')).focus,'default');
});

test('typed storage adds its own witness and the create/validation regressions, nothing unrelated',()=>{
 const paths=['packages/adapters/typed-storage.mjs','packages/adapters/typed-storage.d.mts','packages/adapters/jhipster/src/index.ts',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/web/src/App.jsx',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'scripts/research/project-passport.mjs','tests/vnext/gen2-typed-storage.test.mjs',
  'examples/vnext/inspection-log/contracts/main.tsp','examples/vnext/inspection-log/tspconfig.yaml','scripts/vnext/probe-inspection-log-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','coffee-common','wolf-composed','typed-storage']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/owner-scope.mjs','packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-inspection-log-http.mjs')).checks,p.checks);
});

test('declared transport forms add their own witness and the list/error/transition regressions, nothing unrelated',()=>{
 const paths=['packages/adapters/transport-wire.mjs','packages/adapters/transport-wire.d.mts','packages/adapters/query-plan.mjs','packages/adapters/compound-patch.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/ContractApplication.java',
  'packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'packages/adapters/read-response.mjs','scripts/vnext/probe-error-format-http.mjs',
  'tests/vnext/gen3-transport.test.mjs','tests/vnext/gen3-bodies.test.mjs','scripts/vnext/openapi-conformance.mjs',
  'examples/vnext/notice-board/contracts/main.tsp','examples/vnext/notice-board/tspconfig.yaml','scripts/vnext/probe-notice-board-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/owner-scope.mjs','packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-notice-board-http.mjs')).checks,p.checks);
});

test('relational scope adds its own witness and replays every transport witness, nothing unrelated',()=>{
 const paths=['packages/adapters/parent-path.mjs','packages/adapters/query-plan.mjs','packages/adapters/transport-wire.mjs','packages/adapters/typed-storage.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java',
  'packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/modular/templates/web/src/RelatedNavigation.js',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'tests/vnext/gen4-relational.test.mjs','tests/vnext/gen2-typed-storage.test.mjs',
  'examples/vnext/course-catalog/contracts/main.tsp','examples/vnext/course-catalog/tspconfig.yaml','scripts/vnext/probe-course-catalog-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/owner-scope.mjs','packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-course-catalog-http.mjs')).checks,p.checks);
});

test('owner composition adds its own witness and replays every relational and local-owner witness, nothing unrelated',()=>{
 const paths=['packages/adapters/guarded-write.mjs','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','packages/adapters/parent-path.mjs',
  'packages/adapters/query-plan.mjs','packages/adapters/typed-storage.mjs','packages/cli/passport-bundle.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/web/src/App.jsx',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'tests/vnext/gen5-ownership.test.mjs','examples/vnext/recipe-share/contracts/main.tsp','examples/vnext/recipe-share/tspconfig.yaml','scripts/vnext/probe-recipe-share-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-recipe-share-http.mjs')).checks,p.checks);
});

test('structured values add their own witness and replay every owner-composition witness, nothing unrelated',()=>{
 const paths=['packages/adapters/structured-values.mjs','packages/adapters/guarded-write.mjs','packages/adapters/jhipster/src/index.ts','scripts/research/project-passport.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/modular/templates/web/src/style.css',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'tests/vnext/gen6-structured-values.test.mjs','examples/vnext/venue-directory/contracts/main.tsp','examples/vnext/venue-directory/tspconfig.yaml','scripts/vnext/probe-venue-directory-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-venue-directory-http.mjs')).checks,p.checks);
});

test('GEN-7 refusal bodies and composed public reads replay every structured-value witness, nothing unrelated',()=>{
 const paths=['examples/vnext/external-error-format/contracts/main.tsp','examples/vnext/recipe-share/contracts/main.tsp',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/SecurityConfig.java',
  'packages/adapters/nest/templates/main.ts','packages/adapters/public-read.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'scripts/vnext/probe-error-format-http.mjs','scripts/vnext/probe-recipe-share-http.mjs',
  'tests/vnext/error-format.test.mjs','tests/vnext/gen5-ownership.test.mjs','tests/vnext/public-read.test.mjs',
  'scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-error-format-http.mjs')).checks,p.checks);
});

test('declared account lifecycle adds the library witness and the local-owner witness, nothing unrelated',()=>{
 const paths=['packages/adapters/account-roles.mjs','packages/adapters/account-roles.d.mts','packages/adapters/key-availability.mjs','packages/adapters/key-availability.d.mts',
  'packages/adapters/account-profile.mjs','packages/adapters/account-ui.mjs','packages/adapters/public-read.mjs','packages/adapters/jhipster/src/index.ts',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/AccountTokens.java','packages/adapters/modular/templates/DomainRuntime.java',
  'packages/adapters/modular/templates/SecurityConfig.java','packages/adapters/modular/templates/compose.yaml','packages/adapters/modular/templates/web/src/App.jsx',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts','packages/cli/passport-bundle.mjs','packages/cli/protocolia.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'scripts/research/project-passport.mjs','tests/vnext/semantic-surface.test.mjs','tests/vnext/gen1-account-lifecycle.test.mjs',
  'examples/vnext/library-accounts/contracts/main.tsp','examples/vnext/library-accounts/tspconfig.yaml','scripts/vnext/probe-library-accounts-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/GENERALIZACION_EJECUCION.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','account-lifecycle','local-account-related','library-accounts']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/owner-scope.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).focus,'witness');
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-library-accounts-http.mjs')).focus,'default');
});

test('reviewed account transport selects account, error and identity collision witnesses without unrelated suites',()=>{
 const paths=['packages/adapters/account-relationships.mjs','packages/adapters/account-relationships.d.mts','packages/adapters/public-read.mjs','packages/cli/passport-bundle.mjs','tests/vnext/semantic-surface.test.mjs','scripts/research/project-passport.mjs','packages/adapters/jhipster/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts','packages/adapters/account-ui.mjs','packages/adapters/account-profile.mjs','scripts/vnext/probe-realworld-account-http.mjs','packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs','packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/SecurityConfig.java','examples/vnext/realworld-account-edge/contracts/main.tsp','examples/vnext/realworld-account-edge/tspconfig.yaml','tests/vnext/account-profile.test.mjs','.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');assert.deepEqual(p.checks,['account','error-format','realworld-account']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/modular/templates/AccountTokens.java','packages/adapters/owner-scope.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.equal(selectExecution([...paths,extra]).focus,'default');
 assert.equal(selectExecution([...paths,'examples/vnext/credit-foundation/contracts/main.tsp']).result.credit,'full');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('local owner FK and nested public account read run only their real witnesses',()=>{
 const paths=['packages/adapters/read-response.mjs','packages/adapters/owner-scope.mjs','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs','packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/SecurityConfig.java','packages/compiler/src/index.ts','packages/cli/passport-bundle.mjs','scripts/research/project-passport.mjs','tests/vnext/read-response.test.mjs','tests/vnext/owner-scope.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp','examples/vnext/local-account-related-read/tspconfig.yaml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml'];
 const p=selectExecution(paths);assert.equal(p.focus,'witness');assert.deepEqual(p.checks,['account','local-account-related']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(['examples/vnext/local-account-related-read/contracts/main.tsp']).focus,'witness');
 for(const extra of ['packages/adapters/auth-runtime.mjs','packages/adapters/modular/templates/AccountTokens.java','package-lock.json','unknown.mjs','examples/vnext/credit-foundation/contracts/main.tsp'])assert.equal(selectExecution([...paths,extra]).focus,'default');
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/owner-scope.mjs')).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('stable resource alias changes select existing account witnesses and preserve fallback',()=>{
 const paths=['packages/contracts/src/ir.ts','packages/contracts/src/index.ts','packages/contracts/lib/main.tsp','packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','packages/adapters/public-read.mjs','packages/adapters/jhipster/src/index.ts','tests/vnext/semantic-surface.test.mjs','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs','packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/cli/passport-bundle.mjs','scripts/research/project-passport.mjs','examples/vnext/local-account-related-read/contracts/main.tsp','scripts/vnext/probe-realworld-account-http.mjs','tests/vnext/resource-alias.test.mjs','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs'];
 const p=selectExecution(paths);assert.equal(p.focus,'witness');assert.deepEqual(p.checks,['account','local-account-related']);assert.equal(p.result.credit,'none');
 for(const extra of ['unknown.mjs','package-lock.json','packages/adapters/auth-runtime.mjs','examples/vnext/credit-foundation/contracts/main.tsp'])assert.equal(selectExecution([...paths,extra]).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('original RealWorld acceptance runner selects only its generated candidate and HTTP witness',()=>{
 const paths=['experiments/five-system-holdout/run-realworld-composed-http.mjs','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml'];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,['realworld-composed','realworld-original-http']);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});
test('publication pages retain prior backend witnesses and run the original browser oracle',()=>{
 const paths=["examples/vnext/realworld-composed/contracts/main.tsp","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","packages/compiler/src/index.ts","packages/adapters/publication-ui.mjs","packages/adapters/publication-ui.d.mts","packages/adapters/nest/generate.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/web/src/PublicationApp.jsx","packages/adapters/modular/templates/web/src/PublicationMain.jsx","packages/adapters/modular/templates/web/src/Publication.css","packages/adapters/modular/templates/web/src/default-avatar.svg","tests/vnext/publication-ui.test.mjs","experiments/five-system-holdout/run-realworld-composed-browser.mjs",".github/workflows/integration.yml"];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,["account","local-account-related","realworld-composed","realworld-original-http","realworld-original-browser"]);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
});
test('explicit external error and account normalization scope retains earlier HTTP witnesses',()=>{
 const paths=["examples/vnext/realworld-composed/contracts/main.tsp","packages/adapters/account-profile.mjs","packages/adapters/domain-pattern.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/pom.xml","packages/adapters/nest/templates/main.ts","packages/adapters/owner-scope.mjs","packages/adapters/read-response.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","tests/vnext/account-profile.test.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/error-format.test.mjs"];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,["account","error-format","local-account-related","realworld-account","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
});
test('public alias and owner policy runs previous-profile HTTP and original RealWorld only',()=>{
 const paths=['packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts','packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/nest/templates/main.ts','tests/vnext/resource-alias.test.mjs','examples/vnext/realworld-composed/contracts/main.tsp','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs'];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,['account','local-account-related','realworld-composed','realworld-original-http']);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
});
test('active tag catalog and composed source exercise only relevant dual-target jobs',()=>{
 const paths=['packages/compiler/src/index.ts','packages/contracts/src/ir.ts','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','packages/adapters/public-read.mjs','packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts','packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/SecurityConfig.java','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/jhipster/src/index.ts','scripts/research/project-passport.mjs','tests/vnext/semantic-surface.test.mjs','tests/vnext/resource-alias.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp','examples/vnext/realworld-composed/contracts/main.tsp','examples/vnext/realworld-composed/tspconfig.yaml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml'];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,['account','local-account-related','realworld-composed']);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.deepEqual(selectExecution(['examples/vnext/realworld-composed/contracts/main.tsp']).checks,['realworld-composed']);
 for(const extra of ['unknown.mjs','package-lock.json','packages/adapters/auth-runtime.mjs','examples/vnext/credit-foundation/contracts/main.tsp'])assert.equal(selectExecution([...paths,extra]).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});
test('resource relational filter changes select the local account witnesses only',()=>{
 const paths=['packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','tests/vnext/resource-alias.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/vnext/GENERALIZACION.md'];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,['account','local-account-related']);
 assert.equal(plan.result.semantic,'smoke');assert.equal(plan.result.credit,'none');
 assert.equal(selectExecution([...paths,'packages/adapters/nest/templates/main.ts']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).result.credit,'full');
});

 test('isolated local SPA evidence does not trigger unrelated integration suites',()=>{
 const paths=["experiments/five-system-holdout/run-realworld-composed-browser.mjs",".github/workflows/integration.yml"];
 const plan=selectExecution(paths);
 assert.deepEqual(plan.checks,["realworld-composed","realworld-local-spa"]);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test("publication failure handling retains both browser modes and HTTP acceptance",()=>{
 const paths=["packages/adapters/nest/generate.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/web/src/PublicationApp.jsx","packages/adapters/modular/templates/web/src/PublicationMain.jsx","tests/vnext/publication-ui.test.mjs","experiments/five-system-holdout/run-realworld-composed-browser.mjs",".github/workflows/integration.yml"];
 const p=selectExecution(paths);assert.deepEqual(p.checks,["realworld-composed","realworld-original-http","realworld-original-browser","realworld-local-spa"]);assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=="none"),[["semantic","smoke"]]);assert.equal(selectExecution([...paths,"package-lock.json"]).focus,"default");
});

test('windowed aggregate exact composition retains protected read and HTTP regressions',()=>{
 const paths=["examples/vnext/tpcc-stock-level/contracts/main.tsp","examples/vnext/tpcc-stock-level/tspconfig.yaml","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/protected-collection.mjs","packages/adapters/windowed-distinct-aggregate.d.mts","packages/adapters/windowed-distinct-aggregate.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","tests/vnext/windowed-distinct-aggregate.test.mjs","tests/vnext/windowed-distinct-contract.test.mjs","scripts/vnext/probe-protocol-selection-http.mjs","packages/cli/passport-bundle.mjs","packages/adapters/jhipster/src/index.ts","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const p=selectExecution(paths);
 assert.deepEqual(p.checks,['protected-collection','selected-read','protocol-selection','realworld-composed','realworld-original-http']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('ranked command composition selects semantic HTTP and atomic smoke without credit suites',()=>{
 const paths=["examples/vnext/tpcc-payment-composed/contracts/main.tsp","examples/vnext/tpcc-payment-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-command-sql.mjs","packages/adapters/ranked-command-wire.d.mts","packages/adapters/ranked-command-wire.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/adapters/ranked-transaction-runtime.mjs","packages/adapters/selected-read.d.mts","packages/adapters/selected-read.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","tests/vnext/ranked-command-candidate.test.mjs","tests/vnext/ranked-command-contract.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/selected-read.test.mjs","tests/vnext/semantic-surface.test.mjs","scripts/vnext/probe-protocol-selection-http.mjs",".github/workflows/integration.yml"];
 const p=selectExecution(paths);
 assert.equal(p.focus,'ranked-composition');
 assert.deepEqual(p.checks,["protected-collection","selected-read","protocol-selection","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke'],['atomic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('ranked history and text composition retains exact scoped runtime witnesses',()=>{
 const paths=["examples/vnext/tpcc-payment-composed/contracts/main.tsp","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-command-sql.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/adapters/ranked-transaction-runtime.mjs","scripts/vnext/probe-protocol-selection-http.mjs","tests/vnext/ranked-command-candidate.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/ranked-command-contract.test.mjs","experiments/five-system-holdout/tpcc_oracle.py"];
 const p=selectExecution(paths);
 assert.equal(p.focus,'ranked-composition');
 assert.deepEqual(p.checks,["protected-collection","selected-read","protocol-selection","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke'],['atomic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

 test('ranked collection composition retains prior witnesses and executes the new two-target probe',()=>{
 const paths=["examples/vnext/tpcc-order-composed/contracts/main.tsp","examples/vnext/tpcc-order-composed/tspconfig.yaml","experiments/five-system-holdout/test_tpcc_new_order_oracle.py","experiments/five-system-holdout/tpcc_new_order_oracle.py","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/ranked-collection-command.d.mts","packages/adapters/ranked-collection-command.mjs","packages/adapters/ranked-collection-plan.mjs","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-ranked-collection-http.mjs","tests/vnext/ranked-collection-contract.test.mjs","tests/vnext/ranked-collection-plan.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const p=selectExecution(paths);
 assert.equal(p.focus,'ranked-collection');
 assert.deepEqual(p.checks,["protected-collection","selected-read","protocol-selection","ranked-collection","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke'],['atomic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.equal(selectExecution(paths.filter(p=>p!=="scripts/vnext/probe-ranked-collection-http.mjs")).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
 });

 test('partitioned pending composition retains previous ranked and deferred witnesses',()=>{
 const paths=["examples/vnext/tpcc-delivery-composed/contracts/main.tsp","examples/vnext/tpcc-delivery-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/partitioned-pending-job.d.mts","packages/adapters/partitioned-pending-job.mjs","packages/adapters/partitioned-pending-plan.mjs","packages/adapters/ranked-collection-plan.mjs","packages/adapters/ranked-command-candidate.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-partitioned-pending-http.mjs","tests/vnext/partitioned-pending-contract.test.mjs","tests/vnext/partitioned-pending-plan.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const p=selectExecution(paths);
 assert.equal(p.focus,'partitioned-pending');
 assert.deepEqual(p.checks,["protected-collection","selected-read","protocol-selection","ranked-collection","deferred-jobs","partitioned-pending","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke'],['atomic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-partitioned-pending-http.mjs')).focus,'default');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
 });

test('managed identity composition selects both targets without unrelated credit families',()=>{
 const paths=["examples/vnext/managed-identity-candidate/contracts/main.tsp","examples/vnext/managed-identity-candidate/tspconfig.yaml","packages/adapters/authentication-attempt-policy.mjs","packages/adapters/authentication-attempt-sql.mjs","packages/adapters/authentication-session-sql.mjs","packages/adapters/domain-pattern.mjs","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/AccountTokens.java","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/application.properties","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-authentication-session-sql.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/authentication-attempt-policy.test.mjs","tests/vnext/authentication-attempt-sql.test.mjs","tests/vnext/authentication-session-sql.test.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/managed-identity-contract.test.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-identity');
 assert.deepEqual(result.checks,["managed-identity","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'package-lock.json']).focus,'default');
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-managed-identity-http.mjs')).focus,'default');
});


test('mixed TPC-C probe only selects the existing dual-target witness',()=>{
 const paths=['scripts/vnext/probe-partitioned-pending-http.mjs','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml'];
 for(const selected of [[paths[0]],paths,[...paths,'experiments/five-system-holdout/TPC-C-MIXED-WITNESS.md']]){
  const p=selectExecution(selected);
  assert.equal(p.focus,'witness');
  assert.deepEqual(p.checks,['partitioned-pending']);
  assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 }
 for(const other of ['package-lock.json','packages/adapters/ranked-collection-plan.mjs','packages/adapters/modular/templates/DomainRuntime.java','scripts/ci/other.mjs'])
  assert.equal(selectExecution([...paths,other]).focus,'default');
 assert.notEqual(selectExecution(paths.slice(1)).focus,'witness');
 assert.ok(Object.values(selectExecution(paths,{full:true}).result).every(v=>v==='full'));
});

test('managed administration selects expanded identity and shared regressions without credit families',()=>{
 const paths=["examples/vnext/managed-administration-candidate/contracts/main.tsp","examples/vnext/managed-administration-candidate/tspconfig.yaml","packages/adapters/managed-administration-sql.mjs","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-administration-sql.test.mjs","packages/adapters/jhipster/src/index.ts","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-administration');
 assert.deepEqual(result.checks,["managed-administration","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-administration-sql.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual read composes the identity and admin witness without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-read-candidate/contracts/main.tsp","examples/vnext/managed-contextual-read-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-read.d.mts","packages/adapters/managed-contextual-read.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-read.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-read');
 assert.deepEqual(result.checks,["managed-contextual-read","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-read.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual transition composes read and identity witnesses without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-transition-candidate/contracts/main.tsp","examples/vnext/managed-contextual-transition-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-transition.d.mts","packages/adapters/managed-contextual-transition.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-transition.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-transition');
 assert.deepEqual(result.checks,["managed-contextual-transition","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-transition.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual edit composes discovery and the lifecycle without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-edit-candidate/contracts/main.tsp","examples/vnext/managed-contextual-edit-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-edit.d.mts","packages/adapters/managed-contextual-edit.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-edit.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-edit');
 assert.deepEqual(result.checks,["managed-contextual-edit","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-edit.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual discovery composes the lifecycle without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-list-candidate/contracts/main.tsp","examples/vnext/managed-contextual-list-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-list.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-list');
 assert.deepEqual(result.checks,["managed-contextual-list","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-list.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual creation composes the lifecycle without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-create-candidate/contracts/main.tsp","examples/vnext/managed-contextual-create-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-create.d.mts","packages/adapters/managed-contextual-create.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-create.test.mjs","tests/vnext/semantic-surface.test.mjs",".github/workflows/integration.yml"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-create');
 assert.deepEqual(result.checks,["managed-contextual-create","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-create.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual reassignment composes edit, discovery and the lifecycle without credit families',()=>{
 const paths=["examples/vnext/managed-contextual-reassign-candidate/contracts/main.tsp","examples/vnext/managed-contextual-reassign-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-reassign.d.mts","packages/adapters/managed-contextual-reassign.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-reassign.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-reassign');
 assert.deepEqual(result.checks,["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-reassign.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('managed contextual policy consolidation runs the all-family reassignment witness without credit families',()=>{
 const paths=["packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","scripts/research/project-passport.mjs","tests/vnext/managed-contextual-policy.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-policy');
 assert.deepEqual(result.checks,["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-policy.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('typed contextual values run the composed reassignment witness that exercises create and edit',()=>{
 const paths=["packages/adapters/managed-contextual-create.d.mts","packages/adapters/managed-contextual-create.mjs","packages/adapters/managed-contextual-edit.mjs","packages/adapters/managed-contextual-value.d.mts","packages/adapters/managed-contextual-value.mjs","packages/cli/passport-bundle.mjs","tests/vnext/managed-contextual-create.test.mjs","tests/vnext/managed-contextual-edit.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'managed-contextual-value');
 assert.deepEqual(result.checks,["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-value.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('the iTrust2 UC6 increment runs its own candidate plus the contextual list and reassignment witnesses',()=>{
 const paths=["examples/vnext/itrust-uc6-appointment-request/contracts/main.tsp","examples/vnext/itrust-uc6-appointment-request/tspconfig.yaml","packages/adapters/domain-pattern.mjs","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/managed-contextual-policy.mjs","scripts/vnext/probe-itrust-uc6-http.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/managed-contextual-list.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'itrust-uc6');
 assert.deepEqual(result.checks,["itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-itrust-uc6-http.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('the iTrust2 transaction log increment runs the composed candidate plus the identity and contextual witnesses',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","examples/vnext/itrust-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'transaction-log');
 assert.deepEqual(result.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(result.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-itrust-transaction-log-http.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('identity events in the transaction log reuse the transaction log witnesses',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-transaction-log.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'transaction-log-local');
 assert.deepEqual(result.checks,["itrust-transaction-log","managed-contextual-reassign"]);
 assert.equal(selectExecution(paths.filter(p=>p!=='tests/vnext/managed-transaction-log.test.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
 assert.equal(selectExecution([...paths,'packages/compiler/src/index.ts']).focus,'default');
 assert.equal(selectExecution([...paths,'scripts/ci/select-suites.mjs']).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('own password change reuses the transaction log witnesses and the managed identity regressions',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs","scripts/ci/select-suites.mjs","scripts/ci/select-suites.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'transaction-log');
 assert.deepEqual(result.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-identity-sql.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
});

test('several contextual resources reuse the composed contextual and transaction log witnesses',()=>{
 const paths=["packages/adapters/managed-contextual-create.mjs","packages/adapters/managed-contextual-edit.d.mts","packages/adapters/managed-contextual-edit.mjs","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-read.mjs","packages/adapters/managed-contextual-reassign.d.mts","packages/adapters/managed-contextual-reassign.mjs","packages/adapters/managed-contextual-transition.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","tests/vnext/managed-contextual-policy.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'transaction-log');
 assert.deepEqual(result.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-read.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
});

test('account profiles reuse the composed contextual and transaction log witnesses',()=>{
 const paths=[...["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-profile.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-contextual-profile.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"],"experiments/five-system-holdout/ITRUST-DEMOGRAPHICS.md","scripts/ci/select-suites.mjs","scripts/ci/select-suites.test.mjs"];
 const result=selectExecution(paths);
 assert.equal(result.focus,'transaction-log');
 assert.deepEqual(result.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-profile.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'unknown-executable.mjs']).focus,'default');
});

test('password reset retains security smoke and composed dual-target witnesses, not credit',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/public-read.mjs","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 const r=selectExecution(paths);
 assert.equal(r.focus,'managed-password-reset');
 assert.deepEqual(r.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http"]);
 assert.deepEqual(Object.entries(r.result).filter(([,v])=>v!=='none'),[['security','smoke'],['semantic','smoke']]);
 assert.equal(selectExecution([...paths,'unknown.mjs']).focus,'default');
 assert.equal(selectExecution([...paths,'package-lock.json']).result.credit,'full');
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/public-read.mjs')).focus,'default');
 assert.equal(selectExecution(paths,{full:true}).result.credit,'full');
 assert.deepEqual(selectExecution([...paths,'scripts/ci/select-suites.mjs']),r);
});

test('the administered catalog keeps the shared transaction-log witnesses and nothing financial',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-catalog.mjs","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-catalog.test.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-contextual-profile.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 const r=selectExecution([...paths,'experiments/five-system-holdout/ITRUST-HOSPITALS.md','docs/CI.md']);
 assert.equal(r.focus,'transaction-log');
 assert.deepEqual(r.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(r.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-catalog.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'packages/adapters/modular/templates/SecurityConfig.java']).focus,'default');
 assert.equal(selectExecution([...paths,'package-lock.json']).result.credit,'full');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('the UC9/UC10 catalog resources keep the transaction-log witnesses on their exact path set',()=>{
 const paths=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/managed-catalog.mjs","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-value.d.mts","packages/adapters/managed-contextual-value.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-catalog.test.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-transaction-log.test.mjs"];
 const r=selectExecution([...paths,'experiments/five-system-holdout/ITRUST-CATALOGS.md','docs/CI.md']);
 assert.equal(r.focus,'transaction-log');
 assert.deepEqual(r.checks,["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]);
 assert.deepEqual(Object.entries(r.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution(paths.filter(p=>p!=='packages/adapters/managed-contextual-value.mjs')).focus,'default');
 assert.equal(selectExecution([...paths,'packages/adapters/managed-contextual-read.mjs']).focus,'default');
 assert.equal(selectExecution([...paths,'package-lock.json']).result.credit,'full');
 assert.equal(selectExecution(paths,{full:true}).focus,'default');
});

test('S31 manifest replays every five-system witness on one tree and nothing else',async()=>{
 const {s31Manifest,s31Checks}=await import('./select-suites.mjs');
 const {readFileSync}=await import('node:fs');
 const manifest=JSON.parse(readFileSync(new URL('../../'+s31Manifest,import.meta.url),'utf8'));
 assert.deepEqual([...Object.values(manifest.systems).flat()].sort(),[...s31Checks].sort());
 const plan=selectExecution([s31Manifest,'.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs']);
 assert.equal(plan.focus,'s31');
 assert.deepEqual(plan.checks,[...s31Checks]);
 assert.deepEqual(Object.entries(plan.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 assert.equal(selectExecution([s31Manifest,'packages/adapters/nest/templates/main.ts']).focus,'default');
 assert.ok(Object.values(selectExecution([s31Manifest],{full:true}).result).every(v=>v==='full'));
});

test('regeneration and its populated-workshop probe select the migration family only',()=>{
 const paths=["packages/cli/regeneration.mjs","scripts/vnext/probe-workshop-itemized.mjs","tests/vnext/regeneration.test.mjs"];
 for(const p of paths)assert.deepEqual(plan([p]),[['workshop','smoke']]);
 assert.deepEqual(plan([...paths,'scripts/ci/select-suites.mjs','docs/CI.md']),[['workshop','smoke']]);
 assert.equal(selectExecution(paths).focus,'default');
 assert.equal(select([...paths,'examples/vnext/credit-append-boundary/contracts/main.tsp']).credit,'full');
 assert.equal(select([...paths,'unknown.mjs']).credit,'full');
 assert.deepEqual(plan(paths,{full:true}),groups.map(g=>[g,'full']));
 const guards=['packages/cli/database-preflight.mjs','packages/cli/evolution-approval.mjs','tests/vnext/database-preflight.test.mjs','tests/vnext/evolution-approval.test.mjs'];
 assert.deepEqual(plan([...paths,...guards.slice(2)]),[['workshop','smoke']]);
 assert.deepEqual(plan([...paths,...guards]),[['workshop','smoke'],['semantic','smoke'],['atomic','smoke']]);
 for(const p of guards.slice(0,2))assert.deepEqual(plan([p]),[['semantic','smoke'],['atomic','smoke']],p+' alone is routed as before');
 for(const p of guards.slice(2))assert.equal(select([p]).credit,'full',p+' alone keeps the fallback');
});
test('the disposable copies of the CLI replay the workshop stage and drill witness with their smoke witnesses',()=>{
 const paths=['packages/cli/compose.mjs','packages/cli/runtime-stage.mjs','packages/cli/cutover-recovery.mjs','tests/vnext/disposable-account-secret.test.mjs'];
 const expected=[['workshop','smoke'],['semantic','smoke'],['atomic','smoke']];
 assert.deepEqual(plan(paths),expected);
 assert.deepEqual(plan([...paths,'scripts/ci/select-suites.mjs','docs/CI.md']),expected);
 assert.deepEqual(plan(['tests/vnext/disposable-account-secret.test.mjs']),expected);
 assert.equal(assertExecutablePrScope(selectExecution(paths)),undefined);
 assert.equal(select([...paths,'unknown.mjs']).credit,'full');
});
test('an unreviewed all-full fallback blocks execution before jobs, never a green skip',()=>{
 const unknown=selectExecution(['unknown-source.mjs']);
 assert.throws(()=>assertExecutablePrScope(unknown),/CI_SCOPE_REVIEW_REQUIRED/);
 assert.throws(()=>assertExecutablePrScope(selectExecution(['package-lock.json'])),/CI_SCOPE_REVIEW_REQUIRED/);
 assert.throws(()=>assertExecutablePrScope(selectExecution([]),{verified:false}),/CI_SCOPE_REVIEW_REQUIRED/);
 assert.equal(assertExecutablePrScope(unknown,{explicitFull:true}),undefined);
 assert.equal(assertExecutablePrScope(unknown,{explicitFull:true,verified:false}),undefined);
 assert.equal(assertExecutablePrScope(selectExecution(["packages/cli/regeneration.mjs","scripts/vnext/probe-workshop-itemized.mjs","tests/vnext/regeneration.test.mjs"])),undefined);
 assert.equal(assertExecutablePrScope(selectExecution(['packages/adapters/auth-runtime.mjs'])),undefined);
 assert.equal(assertExecutablePrScope(selectExecution(['examples/vnext/credit-append-boundary/contracts/main.tsp'])),undefined);
});

test('F1 declared binding replays every GEN-7 witness and the sign-up witnesses, nothing unrelated',()=>{
 const paths=['packages/adapters/transport-wire.mjs','packages/adapters/capability-check.mjs','packages/adapters/capability-check.d.mts',
  'packages/adapters/account-ui.mjs','packages/adapters/publication-ui.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/modular/templates/SecurityConfig.java','packages/adapters/modular/templates/web/src/App.jsx',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/compiler/src/index.ts','packages/contracts/src/ir.ts','packages/cli/protocolia.mjs','packages/cli/capability-report.mjs',
  'scripts/vnext/capability-parity.mjs','examples/vnext/priced-document-candidate/tspconfig.yaml','tests/vnext/f1-binding.test.mjs',
  'examples/vnext/binding-canonical/contracts/main.tsp','examples/vnext/binding-canonical/tspconfig.yaml',
  'examples/vnext/binding-declared/contracts/main.tsp','examples/vnext/binding-declared/tspconfig.yaml','scripts/vnext/probe-declared-binding-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/ROADMAP_DEFINITIVO.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-declared-binding-http.mjs')).checks,p.checks);
});

test('F2 reference authority replays the F1 profile and adds its own witness, nothing unrelated',()=>{
 const paths=['packages/adapters/guarded-write.mjs','packages/adapters/owner-scope.mjs',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java',
  'packages/adapters/nest/templates/main.ts','packages/cli/passport-bundle.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'tests/vnext/f2-reference-authority.test.mjs','examples/vnext/board-cards/contracts/main.tsp','examples/vnext/board-cards/tspconfig.yaml',
  'scripts/vnext/probe-board-cards-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/ROADMAP_DEFINITIVO.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='scripts/vnext/probe-board-cards-http.mjs')).checks,p.checks);
});

test('F2 shared access replays the reference authority profile and adds its own witness, nothing unrelated',()=>{
 const paths=['packages/adapters/shared-access.mjs','packages/adapters/shared-access.d.mts','packages/adapters/guarded-write.mjs','packages/adapters/owner-scope.mjs',
  'packages/adapters/typed-storage.mjs','packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts',
  'packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/cli/passport-bundle.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'scripts/research/project-passport.mjs','tests/vnext/f2-shared-access.test.mjs',
  'examples/vnext/shared-gardens/contracts/main.tsp','examples/vnext/shared-gardens/tspconfig.yaml','scripts/vnext/probe-shared-gardens-http.mjs',
  '.github/workflows/integration.yml','scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','docs/CI.md','docs/vnext/ROADMAP_DEFINITIVO.md'];
 const p=selectExecution(paths);
 assert.equal(p.focus,'witness');
 assert.deepEqual(p.checks,['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority','shared-access']);
 assert.deepEqual(Object.entries(p.result).filter(([,v])=>v!=='none'),[['semantic','smoke']]);
 for(const extra of ['packages/adapters/account-roles.mjs','examples/vnext/credit-foundation/contracts/main.tsp','package-lock.json','unknown.mjs'])assert.notEqual(selectExecution([...paths,extra]).checks.join(),p.checks.join());
 assert.notDeepEqual(selectExecution(paths.filter(p=>p!=='packages/adapters/shared-access.mjs')).checks,p.checks);
 // The hierarchy witness alone (a later change) selects the same profile.
 const tree=['packages/adapters/shared-access.mjs','packages/adapters/shared-access.d.mts','tests/vnext/f2-shared-access.test.mjs','packages/compiler/src/index.ts',
  'packages/adapters/nest/generate.mjs','packages/adapters/nest/templates/main.ts','packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java',
  'examples/vnext/shared-folders/contracts/main.tsp','examples/vnext/shared-folders/tspconfig.yaml','scripts/vnext/probe-shared-folders-http.mjs'];
 assert.deepEqual(selectExecution(tree).checks,p.checks);
 // The query witness selects it too, with or without the query planner,
 // whose other queries the related-query and transport witnesses replay.
 const tickets=['examples/vnext/shared-tickets/contracts/main.tsp','examples/vnext/shared-tickets/tspconfig.yaml','scripts/vnext/probe-shared-tickets-http.mjs',
  'tests/vnext/f2-queries.test.mjs','packages/adapters/shared-access.mjs','packages/compiler/src/index.ts','packages/adapters/modular/templates/web/src/App.jsx'];
 assert.deepEqual(selectExecution(tickets).checks,p.checks);
 assert.deepEqual(selectExecution([...tickets,'packages/adapters/query-plan.mjs','scripts/vnext/openapi-conformance.mjs']).checks,p.checks);
 // Links kept with their inverse select it too.
 const links=['packages/adapters/inverse-link.mjs','packages/adapters/inverse-link.d.mts','tests/vnext/f2-inverse-link.test.mjs',
  'examples/vnext/linked-notes/contracts/main.tsp','examples/vnext/linked-notes/tspconfig.yaml','scripts/vnext/probe-linked-notes-http.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs'];
 assert.deepEqual(selectExecution(links).checks,p.checks);
 assert.notDeepEqual(selectExecution(links.filter(x=>x!=='tests/vnext/f2-inverse-link.test.mjs')).checks,p.checks);
 // Atomic batches select it too, with both runtimes' guarded write.
 const batches=['packages/adapters/batch-write.mjs','packages/adapters/batch-write.d.mts','tests/vnext/f2-batch.test.mjs',
  'examples/vnext/errand-board/contracts/main.tsp','examples/vnext/errand-board/tspconfig.yaml','scripts/vnext/probe-errand-board-http.mjs',
  'examples/vnext/shared-tickets/contracts/main.tsp','scripts/vnext/probe-shared-tickets-http.mjs',
  'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
  'packages/adapters/owner-scope.mjs','packages/adapters/typed-storage.mjs','packages/adapters/shared-access.mjs',
  'packages/compiler/src/index.ts','packages/contracts/src/ir.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs'];
 assert.deepEqual(selectExecution(batches).checks,p.checks);
 assert.notDeepEqual(selectExecution(batches.filter(x=>x!=='tests/vnext/f2-batch.test.mjs')).checks,p.checks);
 // The S33-R collaboration primitives and their acceptance witness select it too.
 const collaboration=['packages/adapters/stamped-field.mjs','packages/adapters/stamped-field.d.mts','tests/vnext/f2-stamped.test.mjs','tests/vnext/f2-collaboration.test.mjs',
  'examples/vnext/team-projects/contracts/main.tsp','examples/vnext/team-projects/tspconfig.yaml','scripts/vnext/probe-team-projects-http.mjs',
  'examples/vnext/shared-tickets/contracts/main.tsp','scripts/vnext/probe-shared-tickets-http.mjs',
  'packages/adapters/shared-access.mjs','packages/adapters/guarded-write.mjs','packages/adapters/structured-values.mjs','packages/adapters/query-plan.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs'];
 assert.deepEqual(selectExecution(collaboration).checks,p.checks);
 assert.notDeepEqual(selectExecution(collaboration.filter(x=>!x.startsWith('tests/'))).checks,p.checks);
 // F4 levels per operation and per property, with their witness, select it too.
 const levels=['tests/vnext/f4-levels.test.mjs','examples/vnext/studio-bookings/contracts/main.tsp','examples/vnext/studio-bookings/tspconfig.yaml',
  'scripts/vnext/probe-studio-bookings-http.mjs','scripts/research/project-passport.mjs',
  'packages/adapters/shared-access.mjs','packages/adapters/shared-access.d.mts','packages/adapters/guarded-write.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs'];
 assert.deepEqual(selectExecution(levels).checks,p.checks);
 assert.notDeepEqual(selectExecution(levels.filter(x=>!x.startsWith('tests/'))).checks,p.checks);
 // F4 derivations, with their witness, select it too.
 const derivations=['packages/adapters/derivation.mjs','packages/adapters/derivation.d.mts','tests/vnext/f4-derivations.test.mjs',
  'examples/vnext/print-quotes/contracts/main.tsp','examples/vnext/print-quotes/tspconfig.yaml','scripts/vnext/probe-print-quotes-http.mjs',
  'packages/adapters/exact-decimal.mjs','packages/adapters/typed-storage.mjs','packages/adapters/structured-values.mjs','packages/adapters/jhipster/src/index.ts',
  'packages/adapters/shared-access.mjs','packages/adapters/shared-access.d.mts','tests/vnext/semantic-surface.test.mjs','scripts/research/project-passport.mjs',
  'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
  'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs'];
 assert.deepEqual(selectExecution(derivations).checks,p.checks);
 assert.notDeepEqual(selectExecution(derivations.filter(x=>!x.startsWith('tests/'))).checks,p.checks);
 // F3: a declared extension adds its own witness, and its own evolution probe covers a regeneration change.
 const extension=['packages/adapters/extension.mjs','packages/adapters/extension.d.mts','tests/vnext/f3-extension.test.mjs',
  'examples/vnext/product-labels/contracts/main.tsp','examples/vnext/product-labels/extensions/nestjs/ean13-check.mjs',
  'scripts/vnext/probe-product-labels-http.mjs','scripts/vnext/probe-product-labels-evolution.mjs',
  'packages/compiler/src/index.ts','packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java','packages/cli/protocolia.mjs'];
 const e=selectExecution(extension);
 assert.deepEqual(e.checks,[...p.checks,'extension']);
 assert.equal(e.result.workshop,'none');assert.equal(e.result.credit,'none');
 assert.equal(selectExecution([...extension,'packages/cli/regeneration.mjs']).result.workshop,'none');
 assert.deepEqual(selectExecution([...extension,'packages/cli/regeneration.mjs']).checks,e.checks);
 assert.notDeepEqual(selectExecution(extension.filter(x=>x!=='tests/vnext/f3-extension.test.mjs')).checks,e.checks);
 // R10: the create form and reader controls replay every generated screen (the team-projects step runs under the UI focus).
 const screens=selectExecution(['packages/adapters/ui-create.mjs','scripts/vnext/probe-team-projects-browser.mjs','packages/adapters/modular/templates/web/src/App.jsx',
  'packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs']);
 assert.equal(screens.focus,'ui');assert.deepEqual(screens.checks,[]);assert.equal(screens.result.credit,'none');
});
test('F4.C named public rows replay the shared-access profile and add the pin-wall witness',()=>{
 const paths=['packages/adapters/public-read.mjs','packages/adapters/guarded-write.mjs','packages/adapters/shared-access.mjs','packages/adapters/nest/templates/main.ts',
  'tests/vnext/f4-public-named-row.test.mjs','examples/vnext/pin-wall/contracts/main.tsp','examples/vnext/pin-wall/tspconfig.yaml','scripts/vnext/probe-pin-wall-http.mjs',
  'scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml','docs/CI.md'];
 const r=selectExecution(paths);
 assert.equal(r.focus,'witness');
 assert.ok(r.checks.includes('pin-wall')&&r.checks.includes('shared-access')&&r.checks.includes('reference-authority')&&r.checks.includes('owner-composition'));
 assert.equal(assertExecutablePrScope(r),undefined);
 assert.equal(select([...paths,'unknown.mjs']).credit,'full');
});
test('the create-form module with its unit test and the generated screens select the UI focus',()=>{
 const paths=['packages/adapters/ui-create.mjs','tests/vnext/ui-create.test.mjs','packages/adapters/modular/templates/web/src/App.jsx'];
 const r=selectExecution(paths);
 assert.equal(r.focus,'ui');
 assert.deepEqual(r.checks,[]);
 assert.equal(assertExecutablePrScope(r),undefined);
 assert.equal(selectExecution(['tests/vnext/ui-create.test.mjs']).focus,'ui');
 const withWitness=[...paths,'scripts/vnext/probe-print-quotes-browser.mjs','.github/workflows/integration.yml'];
 assert.equal(selectExecution(withWitness).focus,'ui');
 assert.equal(assertExecutablePrScope(selectExecution(withWitness)),undefined);
 assert.equal(select([...paths,'unknown.mjs']).credit,'full');
});
