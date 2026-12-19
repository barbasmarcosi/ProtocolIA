import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {cases as publicReadCases,matchesCase,selectPublicReads,routingPaths as publicReadRouting} from './public-read-cases.mjs';
// Product regression families are selected only by direct domain changes,
// explicit full coverage, or conservative fallback. Technical capabilities
// use the smallest existing real PostgreSQL witnesses.
export const groups=['credit','workshop','security','provider','cocome','external','details','semantic','atomic','exact','replay'];
const ranks={none:0,smoke:1,full:2};
const standaloneResearch=new Set(['experiments/five-system-holdout/s11-realworld-recheck.mjs','.github/workflows/research.yml','experiments/five-system-holdout/s9-baseline.mjs','experiments/five-system-holdout/s9-coffee-browser.mjs','experiments/five-system-holdout/s9-wolf-acceptance.mjs','experiments/five-system-holdout/s9-realworld-acceptance.mjs','experiments/five-system-holdout/s9-tpcc-payment.mjs','examples/vnext/tpcc-local-payment-s9/contracts/main.tsp','examples/vnext/tpcc-local-payment-s9/tspconfig.yaml']);
const nonExecutable=p=>publicReadRouting.has(p)||standaloneResearch.has(p)||p.startsWith('.github/ci/archive/')||p.startsWith('docs/')||p.endsWith('.md')||p.startsWith('.github/ISSUE_TEMPLATE/');
const routing=new Set(['scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','tests/vnext/ci-semantic-scope.test.mjs','.github/workflows/integration.yml','.github/workflows/ci.yml']);
const collection=/^packages\/adapters\/(create-integer-bounds|relation-selection|related-collection-candidate|owned-collection-mutation-candidate|batch-increment)\.(mjs|d\.mts)$/;
const collectionTests=/^tests\/vnext\/(owned-collection|related-decrement|batch-increment|integer-expression|integer-effect)\.test\.mjs$/;
const sharedInput=new Set(['packages/contracts/src/ir.ts','packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs','scripts/research/project-passport.mjs','packages/cli/passport-bundle.mjs']);
// Regeneration has a dedicated native, dual-target migration witness on a
// populated database. Keep this stable small family, not one profile per PR.
const evolutionPaths=new Set(["packages/cli/regeneration.mjs","scripts/vnext/probe-workshop-itemized.mjs","tests/vnext/regeneration.test.mjs"]);
// The checkpoint rehearsal and approval guards run inside that same witness on
// every evolution step. They ride it only together with a regeneration change,
// keeping their own selection too; alone they are routed as before.
const evolutionGuards=new Set(["packages/cli/database-preflight.mjs","packages/cli/evolution-approval.mjs","tests/vnext/database-preflight.test.mjs","tests/vnext/evolution-approval.test.mjs"]);
// The disposable copies the CLI starts (app:test, the runtime stage and the
// recovery drill) share their environment setup. The workshop witness runs the
// stage and the drill on both targets; app:test keeps its smoke witnesses.
const disposablePaths=new Set(["packages/cli/compose.mjs","packages/cli/runtime-stage.mjs","packages/cli/cutover-recovery.mjs","tests/vnext/disposable-account-secret.test.mjs"]);
const evolutionScope=paths=>paths.some(p=>evolutionPaths.has(p))&&paths.every(p=>evolutionPaths.has(p)||evolutionGuards.has(p)||routing.has(p));
export function select(paths,{full=false}={}){
 const result=Object.fromEntries(groups.map(g=>[g,full?'full':'none']));
 const mark=(g,level='smoke')=>{if(ranks[level]>ranks[result[g]])result[g]=level;};
 const all=level=>groups.forEach(g=>mark(g,level));
 if(full)return result;
 const executable=paths.filter(p=>!nonExecutable(p));
 if(evolutionScope(executable)){
  mark('workshop');
  // The guard modules keep the witnesses they select on their own as well.
  if(executable.some(p=>p.startsWith('packages/cli/')&&evolutionGuards.has(p))){mark('semantic');mark('atomic');}
  return result;
 }
 if(executable.length&&executable.some(p=>disposablePaths.has(p))&&executable.every(p=>disposablePaths.has(p)||routing.has(p))){
  mark('workshop');mark('semantic');mark('atomic');
  return result;
 }
 const inputAnchor=executable.some(p=>/^packages\/adapters\/create-integer-bounds\.(mjs|d\.mts)$/.test(p));
 const relationAnchor=executable.some(p=>p==='packages/adapters/relation-selection.mjs');
 const expressionAnchor=executable.includes('packages/adapters/integer-expression.mjs');
 // Shared compiler/adapter entrypoints have special scope only for reviewed
 // input changes; unrelated shared edits keep the technical witnesses.
 const narrowInput=inputAnchor&&executable.every(p=>collection.test(p)||collectionTests.test(p)||sharedInput.has(p)||routing.has(p));
 const narrowRelation=relationAnchor&&executable.every(p=>collection.test(p)||collectionTests.test(p)||p==='packages/cli/passport-bundle.mjs'||routing.has(p));
 const narrowExpression=expressionAnchor&&executable.every(p=>collection.test(p)||collectionTests.test(p)||p==='packages/adapters/integer-expression.mjs'||p==='packages/adapters/atomic-command.mjs'||p==='packages/cli/passport-bundle.mjs'||routing.has(p));
 if(narrowInput||narrowRelation||narrowExpression){mark('semantic');if(narrowExpression)mark('atomic');return result;}
 for(const p of executable){
  if(routing.has(p)||p==='experiments/five-system-holdout/run-coffee-common.mjs'||wolfCandidate(p)){mark('semantic');continue;}
  if(/^tests\/vnext\/(shared-interval|compound-reference|interval-exclusion)\.test\.mjs$/.test(p)){mark('semantic');mark('atomic');continue;}
  if(p==='scripts/vnext/probe-credit-repayment-native.mjs'){mark('replay');continue;}
  const publicRead=publicReadCases.find(c=>matchesCase(p,c));
  if(publicRead){mark('semantic');if(publicRead.id!=='s10-public-read')mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-tpcc-conditional.mjs'||p.startsWith('examples/vnext/tpcc-conditional-stock-s10/')){mark('semantic');mark('atomic');continue;}
  if(p==='experiments/five-system-holdout/s10-domain-formats.mjs'||/^packages\/adapters\/domain-pattern\.(mjs|d\.mts)$/.test(p)||(p==='tests/vnext/domain-pattern.test.mjs'||p==='tests/vnext/a14-query.test.mjs')){mark('semantic');continue;}
  if(p==='experiments/five-system-holdout/s10-empty-text.mjs'||p==='packages/adapters/empty-text.mjs'||p==='tests/vnext/empty-text.test.mjs'){mark('semantic');continue;}
  if(p==='scripts/vnext/probe-atomic-command-composition.mjs'){mark('atomic');continue;}
  if(['experiments/five-system-holdout/s18-transfer.mjs','experiments/five-system-holdout/isolate-unbound.mjs','tests/vnext/isolate-unbound.test.mjs'].includes(p)){mark('semantic');continue;}
  if(/^examples\/vnext\/query-(event|orderline)\//.test(p)||p==='scripts/vnext/probe-related-query-http.mjs'||
     p==='packages/adapters/query-plan.mjs'){mark('semantic');mark('security','full');continue;}
  // S21 protected keyed collections: authority and snapshot reads on both targets.
  if(/^examples\/vnext\/protected-collection-(schedule-events|order-lines)\//.test(p)||p==='scripts/vnext/probe-protected-collection-http.mjs'||
     /^tests\/vnext\/protected-collection(-source)?\.test\.mjs$/.test(p)||/^packages\/adapters\/protected-collection\.(mjs|d\.mts)$/.test(p)||
     p==='experiments/five-system-holdout/s21-preflight.mjs'||p.startsWith('experiments/five-system-holdout/s21-candidates/')){
    mark('semantic');mark('security','full');continue;
  }
  // S22 selected reads: authority, snapshot and index checks on both targets.
  if(/^examples\/vnext\/selected-(customer-orders|machine-work)\//.test(p)||p==='scripts/vnext/probe-selected-read-http.mjs'||
     p==='tests/vnext/selected-read.test.mjs'||/^packages\/adapters\/selected-read\.(mjs|d\.mts)$/.test(p)){
    mark('semantic');mark('security','full');continue;
  }
  // S23 nested paths and aggregates: authority and snapshot agreement on both targets.
  if(/^examples\/vnext\/aggregate-(course-plan|invoices)\//.test(p)||p==='scripts/vnext/probe-aggregate-read-http.mjs'||
     p==='tests/vnext/aggregate-read.test.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  // S24 versioned documents: revision triggers and If-Match on both targets.
  if(/^examples\/vnext\/versioned-(purchase-draft|schedule)\//.test(p)||p==='scripts/vnext/probe-versioned-write-http.mjs'||p==='scripts/vnext/probe-versioned-ui.mjs'||
     p==='tests/vnext/versioned-write.test.mjs'||/^packages\/adapters\/versioning\.(mjs|d\.mts)$/.test(p)){
    mark('semantic');mark('security','full');continue;
  }
  // S27 protocol-shaped selections: alternatives, rooted responses, omitted optionals.
  if(/^examples\/vnext\/(tpcc-order-status|selected-ticket-status)\//.test(p)||p==='scripts/vnext/probe-protocol-selection-http.mjs'||
     p==='tests/vnext/protocol-selection.test.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  // S28 deferred jobs on both targets.
  if(p.startsWith('examples/vnext/deferred-reset/')||p==='scripts/vnext/probe-deferred-jobs-http.mjs'||/^packages\/adapters\/deferred-jobs\.(mjs|d\.mts)$/.test(p)){mark('semantic');mark('security','full');continue;}
  // S27b delimited text records on both targets.
  if(p.startsWith('examples/vnext/wolf-files/')||p==='scripts/vnext/probe-text-records-http.mjs'){mark('semantic');mark('security','full');continue;}
  // S26 local accounts and owner-only writes on both targets.
  if(p.startsWith('examples/vnext/account-notes/')||p==='scripts/vnext/probe-account-http.mjs'||/^packages\/adapters\/modular\/templates\/AccountTokens\.java$/.test(p)){
    mark('semantic');mark('security','full');continue;
  }
  // S27c declared external error body on both targets.
  if(p.startsWith('examples/vnext/external-error-format/')||p==='scripts/vnext/probe-error-format-http.mjs'||
     p==='tests/vnext/error-format.test.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  // S23b protected views: several and unbounded collections on both targets.
  if(/^examples\/vnext\/(wolf-final-view|view-playlist|view-expense-report)\//.test(p)||p==='scripts/vnext/probe-view-http.mjs'||p==='tests/vnext/view-read.test.mjs'||p==='tests/vnext/decimal-body-selection.test.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  // S25 document reset: atomic set effects on both targets.
  if(/^packages\/adapters\/document-reset\.(mjs|d\.mts)$/.test(p)||p==='tests/vnext/document-reset.test.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  // S29 task menus: generated UI tasks in a real browser on both targets.
  if(/^examples\/vnext\/(coffee|wolf)-task-menu\//.test(p)||p==='scripts/vnext/probe-task-menu-browser.mjs'||
     p==='tests/vnext/ui-task.test.mjs'||p==='packages/adapters/modular/templates/web/src/TaskRunner.jsx'){
    mark('semantic');mark('security','full');continue;
  }
  // S29b account entry screens and runner import/export/relate tasks in a browser.
  // App.jsx is intentionally not listed: ci-semantic-scope pins it as a
  // smoke-only shared consumer, and every S29b change also touches a path
  // below or one of the account-notes/wolf-files contracts.
  if(p==='scripts/vnext/probe-account-ui-browser.mjs'||p==='tests/vnext/account-ui.test.mjs'||
     p==='packages/adapters/account-ui.mjs'){
    mark('semantic');mark('security','full');continue;
  }
  if(/^examples\/vnext\/assigned-(appointment|procurement)\//.test(p)||p==='scripts/vnext/probe-assigned-review-http.mjs'||
     p==='tests/vnext/assigned-review.test.mjs'||/^packages\/adapters\/owner-scope\.(mjs|d\.mts)$/.test(p)){
    mark('semantic');mark('security','full');continue;
  }
  if(p.startsWith('examples/vnext/measurement-effect-flow/')||p==='scripts/vnext/probe-measurement-effect-flow-http.mjs'){mark('semantic');mark('atomic');continue;}
  if(/^packages\/adapters\/projection-dataflow\.(mjs|d\.mts)$/.test(p)){mark('atomic');mark('replay');continue;}
  if(/^packages\/adapters\/integer-(expression|effect)\.(mjs|d\.mts)$/.test(p)){mark('semantic');mark('atomic');continue;}
  if(collection.test(p)||collectionTests.test(p)||/^(examples\/vnext\/coffee-round1\/|experiments\/five-system-holdout\/(probe-coffee-round1|probe-owned-collection-http|s15-collection-actions)\.mjs$)/.test(p)){mark('semantic');continue;}
  if(/^packages\/adapters\/atomic-command\.(mjs|d\.mts)$/.test(p)){mark('atomic');continue;}
  if(/^packages\/adapters\/exact-table\.(mjs|d\.mts)$/.test(p)){mark('exact');mark('atomic');continue;}
  if(/^packages\/adapters\/(ordered-replay|replay-transaction)\.(mjs|d\.mts)$/.test(p)){mark('replay');mark('atomic');continue;}
  if(/^(examples\/vnext\/credit-|experiments\/fineract-credit-grand-challenge\/|scripts\/vnext\/(probe-|run-)(atomic-|credit-|exact-table|ordered-replay|replay-transaction))/.test(p)){mark('credit','full');continue;}
  if(/^(examples\/vnext\/workshop-|scripts\/vnext\/probe-(workshop|charge-source)|tests\/vnext\/financial-)/.test(p)){mark('workshop','full');continue;}
  if(/^(examples\/vnext\/cocome-|examples\/vnext\/priced-document|experiments\/cocome-|scripts\/vnext\/(probe-|run-)cocome)/.test(p)){mark('cocome','full');continue;}
  if(/^(examples\/vnext\/(odin-inventory|open311)|scripts\/vnext\/.*(open311|external-inventory))/.test(p)){mark('external','full');continue;}
  if(/^(examples\/vnext\/dynamic-order-|scripts\/vnext\/probe-(versioned-order|dynamic-order)|tests\/vnext\/dynamic-order)/.test(p)){mark('details','full');continue;}
  if(/^packages\/adapters\/provider-/.test(p)||/^tests\/vnext\/provider-/.test(p)||/^scripts\/vnext\/probe-provider-/.test(p)){mark('provider','full');mark('security','full');continue;}
  if(/^\.github\/(workflows\/|ci\/archive-manifest\.json$)/.test(p)||/^scripts\/ci\//.test(p)){all('smoke');continue;}
  if(/(auth|jwt|rls|tenant|maker-checker|authority|session|oidc|oauth|security|role-guard|signed-decision)/i.test(p)){mark('semantic');mark('atomic');mark('security','full');continue;}
  // Shared compiler/runtime changes get technical feedback; broad or
  // security/persistence/financial changes require the reviewed affected-capability evidence; explicit full remains available.
  if(/^packages\/(compiler|contracts|cli|adapters)\//.test(p)||p==='scripts/research/project-passport.mjs'){mark('semantic');mark('atomic');continue;}
  // Dependency changes and unknown executable changes never opt out.
  // The PR execution boundary refuses to launch an unreviewed all-full plan.
  all('full');
 }
 return result;
}
// Only presentation consumers and their probes may use this execution profile.
// A contract, shared runtime/compiler, dependency, unknown or mixed change
// falls back to the existing selector; explicit full always wins.
const uiOnly=new Set([
 'packages/adapters/modular/templates/web/src/App.jsx',
 'packages/adapters/modular/templates/web/src/TaskRunner.jsx',
 'packages/adapters/account-ui.mjs',
 'scripts/vnext/probe-task-menu-browser.mjs',
 'scripts/vnext/probe-account-ui-browser.mjs',
 'scripts/vnext/probe-versioned-ui.mjs',
 'tests/vnext/ui-task.test.mjs',
 'tests/vnext/account-ui.test.mjs'
]);
// Only existing acceptance fixtures, their isolated test files and probes.
// A backend/compiler source change or a mixed unknown file cannot enter this profile.
const wolfCandidate=p=>p==='experiments/five-system-holdout/run-wolf-composed.mjs'||p==='examples/vnext/wolf-composed/tspconfig.yaml'||(/^examples\/vnext\/wolf-composed\/contracts\/.+\.tsp$/).test(p);
const wolfKernel=new Set(['packages/adapters/interval-exclusion.mjs','packages/adapters/compound-reference.mjs']);
const witnessGroups = {
 'wolf-composed': ['wolf-composed'],
 'coffee-common': ['coffee-task-menu'],
 'related-query': ['query-event','query-orderline'],
 'protected-collection': ['protected-collection-order-lines','protected-collection-schedule-events'],
 'selected-read': ['selected-customer-orders','selected-machine-work'],
 'aggregate-read': ['aggregate-course-plan','aggregate-invoices'],
 'versioned-write': ['versioned-schedule','versioned-purchase-draft'],
 'protocol-selection': ['tpcc-order-status','selected-ticket-status'],
 'deferred-jobs': ['deferred-reset'],
 'text-records': ['wolf-files'],
 'account': ['account-notes'],
 'local-account-related': ['local-account-related-read'],
 'realworld-composed': ['realworld-composed'],
 'error-format': ['external-error-format'],
 'view': ['wolf-final-view','view-playlist','view-expense-report'],
 'assigned-review': ['assigned-appointment','assigned-procurement']
};
function witnessFor(p){
 if(wolfCandidate(p))return 'wolf-composed';
 if(p==='experiments/five-system-holdout/run-coffee-common.mjs')return 'coffee-common';
 for(const [id,fixtures] of Object.entries(witnessGroups)){
  if(p==='scripts/vnext/probe-'+id+'-http.mjs' || p==='tests/vnext/'+id+'.test.mjs')return id;
  for(const fixture of fixtures){
   const prefix='examples/vnext/'+fixture+'/';
   if(p===prefix+'tspconfig.yaml'||(p.startsWith(prefix+'contracts/')&&p.endsWith('.tsp')))return id;
  }
 }
 return null;
}
// Bounded presentation increment. The compiler edits in this reviewed
// stack only validate display hints; a kernel/runtime or unknown file
// always falls back to ordinary technical/security coverage.
const clockUiPaths=new Set([
 'packages/contracts/src/ir.ts','packages/contracts/src/index.ts','packages/contracts/lib/main.tsp','packages/compiler/src/index.ts',
 'packages/adapters/account-ui.mjs','packages/adapters/modular/templates/web/src/App.jsx',
 'packages/adapters/modular/templates/web/src/TaskRunner.jsx',
 'scripts/vnext/probe-task-menu-browser.mjs','tests/vnext/clock-ui.test.mjs',
 'experiments/five-system-holdout/run-wolf-composed.mjs',
 'examples/vnext/wolf-composed/contracts/main.tsp','examples/vnext/wolf-composed/tspconfig.yaml'
]);
// Reviewed composition of the interval, reference and HHMM invariants with
// the task/file UI. Require all anchors and exact known paths. The two full
// candidate witnesses plus atomic SQL cover the affected behavior, not credit.
// Any additional executable (including authentication or finance) falls back.
const composedPersistencePaths=new Set([
 ...clockUiPaths,
 'packages/adapters/interval-exclusion.mjs','packages/adapters/compound-reference.mjs',
 'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
 'tests/vnext/shared-interval.test.mjs'
]);
// Reviewed local-account transport boundary; no JWT verifier, tenant, role or
// financial changes. Exercise existing account and error witnesses plus
// the new actor collision / envelope / no-directory runtime witness.
const accountEdgePaths=new Set([
 'packages/adapters/account-relationships.mjs','packages/adapters/account-relationships.d.mts','packages/adapters/public-read.mjs',
 'packages/adapters/jhipster/src/index.ts','scripts/research/project-passport.mjs','packages/cli/passport-bundle.mjs','tests/vnext/semantic-surface.test.mjs',
 'packages/adapters/account-profile.mjs','packages/compiler/src/index.ts',
 'packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts','packages/adapters/account-ui.mjs',
 'packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs',
 'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
 'packages/adapters/modular/templates/SecurityConfig.java',
 'examples/vnext/realworld-account-edge/contracts/main.tsp','examples/vnext/realworld-account-edge/tspconfig.yaml',
 'tests/vnext/account-profile.test.mjs','scripts/vnext/probe-realworld-account-http.mjs'
]);
// S32 recovery (GEN-0): declared login lookup and token-only session answers.
// Extends the reviewed account edge with the login-wire module, its login-key
// guard, the generated login form field and a second-domain lifecycle witness
// (HTTP, database, concurrency and browser). No financial or unrelated suites.
const accountLoginPaths=new Set([...accountEdgePaths,
 'packages/adapters/account-login-wire.mjs','packages/adapters/account-login-wire.d.mts',
 'packages/adapters/publication-ui.mjs','packages/adapters/modular/templates/web/src/App.jsx',
 'tests/vnext/account-login-wire.test.mjs','tests/vnext/account-login-wire-generation.test.mjs',
 'examples/vnext/account-lifecycle/contracts/main.tsp','examples/vnext/account-lifecycle/tspconfig.yaml',
 'scripts/vnext/probe-account-lifecycle-http.mjs'
]);
// GEN-1: declared account lifecycle pieces (acknowledged sign-up, key
// availability, declared roles, administration and removal, password bounds).
// Extends the reviewed login edge with the role/availability modules, the
// shared account token helper, the bootstrap variable, the boolean-literal
// codegen relaxation (inactive without boolean enums) and a third-domain
// witness (HTTP, database, concurrency, restart and browser). Owner rows are
// guarded on removal, so the local-owner witness runs too.
const accountLifecyclePaths=new Set([...accountLoginPaths,
 'packages/adapters/account-roles.mjs','packages/adapters/account-roles.d.mts',
 'packages/adapters/key-availability.mjs','packages/adapters/key-availability.d.mts',
 'packages/adapters/modular/templates/AccountTokens.java','packages/adapters/modular/templates/compose.yaml',
 'packages/cli/protocolia.mjs','tests/vnext/gen1-account-lifecycle.test.mjs',
 'examples/vnext/library-accounts/contracts/main.tsp','examples/vnext/library-accounts/tspconfig.yaml',
 'scripts/vnext/probe-library-accounts-http.mjs'
]);
// GEN-2: typed storage (persisted boolean, literal default on absence,
// database-assigned int32 public identity, typed int32 reference). It edits
// the shared create/validation paths of both runtimes and the shared create
// form, so besides its own second-domain witness (HTTP, database, forged
// identity, concurrent inserts and browser) it replays the account, error-body,
// CoffeeMaker (API and browser) and composed WolfScheduler witnesses. No
// financial, tenant, JWT or provider change.
const typedStoragePaths=new Set([
 'packages/adapters/typed-storage.mjs','packages/adapters/typed-storage.d.mts',
 'packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs',
 'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
 'packages/adapters/modular/templates/web/src/App.jsx','packages/adapters/jhipster/src/index.ts',
 'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
 'scripts/research/project-passport.mjs','tests/vnext/gen2-typed-storage.test.mjs','tests/vnext/semantic-surface.test.mjs',
 'examples/vnext/inspection-log/contracts/main.tsp','examples/vnext/inspection-log/tspconfig.yaml',
 'scripts/vnext/probe-inspection-log-http.mjs'
]);
// GEN-3: declared transport forms (page/size envelopes, 200 literal delete
// acknowledgment, PUT/PATCH-declared transitions and whole-body PUT edits),
// body envelopes on plain creates, reads, edits and transitions, per-operation
// @readResponse projections and the canonical Spring error body. It edits the
// plain list statement of both runtimes, the queryPage binding, the Spring
// error path, the read-response guard and the shared list screen, so besides
// its own second-domain witness (HTTP, database, browser and OpenAPI
// request/response conformance) it replays the account, error-body,
// related-query, aggregate-read, typed-storage, RealWorld account, CoffeeMaker
// (API and browser) and composed WolfScheduler witnesses. No financial,
// tenant, JWT or provider change.
const transportWirePaths=new Set([...typedStoragePaths,
 'packages/adapters/transport-wire.mjs','packages/adapters/transport-wire.d.mts',
 'packages/adapters/query-plan.mjs','packages/adapters/compound-patch.mjs',
 'packages/adapters/modular/templates/ContractApplication.java',
 'packages/adapters/read-response.mjs','scripts/vnext/probe-error-format-http.mjs',
 'tests/vnext/gen3-transport.test.mjs','tests/vnext/gen3-bodies.test.mjs','scripts/vnext/openapi-conformance.mjs',
 'examples/vnext/notice-board/contracts/main.tsp','examples/vnext/notice-board/tspconfig.yaml',
 'scripts/vnext/probe-notice-board-http.mjs'
]);
// GEN-4: children addressed under their parent (@parentPath), a parent
// named by another unique field, and reads through a link entity on the path
// or a query filter (@linkFilter). It edits the shared dispatch, create and
// queryPage paths of both runtimes, the query plan, the shared screen's
// routing and related navigation, so besides its own second-domain witness
// (HTTP, database, a parent removed during concurrent creates, browser and
// OpenAPI conformance) it replays every GEN-3 witness. No financial, tenant,
// JWT or provider change.
const relationalScopePaths=new Set([...transportWirePaths,
 'packages/adapters/parent-path.mjs','packages/adapters/modular/templates/web/src/RelatedNavigation.js',
 'tests/vnext/gen4-relational.test.mjs',
 'examples/vnext/course-catalog/contracts/main.tsp','examples/vnext/course-catalog/tspconfig.yaml',
 'scripts/vnext/probe-course-catalog-http.mjs'
]);
// GEN-5: a "writes"-owned entity composed with roles, references and
// children: an override capability, the parent's owner deleting a child,
// guarded generic edits (PUT replace / PATCH partial), boolean transitions and
// owner-checked deletes, each locked and run in one transaction. It edits the
// owner-scope compiler, the read-response guard, the shared dispatch and
// create paths of both runtimes and the shared screen, so besides its own
// second-domain witness (HTTP, database, concurrent writes, tampered requests,
// browser and OpenAPI conformance) it replays every GEN-4 witness and the
// local-owner witness. No financial, tenant, JWT or provider change.
const ownerCompositionPaths=new Set([...relationalScopePaths,
 'packages/adapters/guarded-write.mjs','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs',
 'packages/cli/passport-bundle.mjs','tests/vnext/gen5-ownership.test.mjs',
 'examples/vnext/recipe-share/contracts/main.tsp','examples/vnext/recipe-share/tspconfig.yaml',
 'scripts/vnext/probe-recipe-share-http.mjs'
]);
// GEN-6: structured values (an embedded value up to three levels deep, an
// ordered bounded list, an ordered set of references kept in a link table).
// It edits the compiler, the IR, both runtimes' validation, storage and write
// paths, the passport, the JDL planner's refusal and the shared screen, so
// besides its own second-domain witness (HTTP, database checks, canonical JSON
// on both targets, late failures rolled back with their links, races, browser
// and OpenAPI conformance) it replays every GEN-5 witness. No financial,
// tenant, JWT or provider change.
const structuredValuePaths=new Set([...ownerCompositionPaths,
 'packages/adapters/structured-values.mjs','packages/adapters/jhipster/src/index.ts','scripts/research/project-passport.mjs',
 'packages/adapters/modular/templates/web/src/style.css','tests/vnext/gen6-structured-values.test.mjs',
 'examples/vnext/venue-directory/contracts/main.tsp','examples/vnext/venue-directory/tspconfig.yaml',
 'scripts/vnext/probe-venue-directory-http.mjs'
]);
// GEN-7: refusal bodies by cause, every independent field issue in a declared
// issue list, public reads composed with owner writes and restricting
// references, and a create that states a transition default. It edits the
// contracts, compiler, public-read guard and both runtimes' validation,
// refusal and public paths, so it replays every GEN-6 witness, whose list
// already holds the external-error-format and recipe-share witnesses; the
// public-read representatives run in Research. No financial, tenant, JWT or
// provider change.
const refusalBodyPaths=new Set([...structuredValuePaths,
 'packages/adapters/public-read.mjs','packages/adapters/modular/templates/SecurityConfig.java',
 'tests/vnext/public-read.test.mjs','tests/vnext/error-format.test.mjs',
 'examples/vnext/external-error-format/contracts/main.tsp','examples/vnext/external-error-format/tspconfig.yaml'
]);
// Reviewed local-account ownership/projection composition. The new diagnostic
// executes the original account HTTP assertions plus the owner-FK lifecycle.
// AccountNotes retains legacy owner coverage; Research retains public-read JWT
// representatives. No credit or unrelated full-domain runs for this exact diff.
const localOwnerPaths=new Set([
 'packages/adapters/read-response.mjs','packages/adapters/owner-scope.mjs',
 'packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs',
 'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
 'packages/adapters/modular/templates/SecurityConfig.java','packages/compiler/src/index.ts',
 'packages/cli/passport-bundle.mjs','scripts/research/project-passport.mjs',
 'tests/vnext/read-response.test.mjs','tests/vnext/owner-scope.test.mjs',
 'scripts/vnext/probe-realworld-account-http.mjs',
 'examples/vnext/local-account-related-read/contracts/main.tsp','examples/vnext/local-account-related-read/tspconfig.yaml'
]);
const resourceAliasPaths=new Set([...localOwnerPaths,
 "packages/contracts/src/ir.ts","packages/contracts/src/index.ts","packages/contracts/lib/main.tsp",
 "packages/adapters/public-read.mjs","tests/vnext/resource-alias.test.mjs","scripts/research/project-passport.mjs","packages/adapters/jhipster/src/index.ts","tests/vnext/semantic-surface.test.mjs"
]);
// F1 transport binding: one capability check per target before emission
// (compile/generate parity) and the declared HTTP binding of a create
// (PUT and/or 200) or an edit (POST). It edits the compiler's emit, the route
// registration and create statuses of both runtimes, the Spring public
// sign-up matcher and the shared account and edit screens, so besides its own
// two-profile witness (same behaviour, canonical and declared transport, HTTP,
// PostgreSQL and OpenAPI conformance) it replays every GEN-7 witness and the
// account-lifecycle and library-accounts sign-up witnesses. No financial,
// tenant, JWT or provider change.
const declaredBindingPaths=new Set([...refusalBodyPaths,
 'packages/adapters/capability-check.mjs','packages/adapters/capability-check.d.mts',
 'packages/adapters/account-ui.mjs','packages/adapters/publication-ui.mjs',
 'packages/adapters/create-integer-bounds.mjs','packages/adapters/exact-decimal.mjs',
 'packages/adapters/recipient-inbox.mjs','packages/adapters/versioning.mjs',
 'packages/adapters/account-profile.mjs','packages/adapters/account-relationships.mjs','tests/vnext/account-profile.test.mjs',
 'packages/cli/protocolia.mjs','packages/cli/capability-report.mjs','scripts/vnext/capability-parity.mjs',
 'examples/vnext/priced-document-candidate/tspconfig.yaml','tests/vnext/f1-binding.test.mjs',
 'examples/vnext/binding-canonical/contracts/main.tsp','examples/vnext/binding-canonical/tspconfig.yaml',
 'examples/vnext/binding-declared/contracts/main.tsp','examples/vnext/binding-declared/tspconfig.yaml',
 'scripts/vnext/probe-declared-binding-http.mjs'
]);
// F2 reference authority: a reference that names a row needs the authority to
// write it (owner or owner override), checked on create and on guarded edit by
// both targets. Beside its own witness (board-cards: create and move refused
// for foreign and missing rows, moderator override, restrict on removal, a
// removal racing a post, restart) it replays the F1 profile, which covers
// every GEN-5 owner-composition witness. No financial, tenant, JWT or provider
// change.
const referenceAuthorityPaths=new Set([...declaredBindingPaths,
 'packages/adapters/guarded-write.mjs','packages/adapters/owner-scope.mjs',
 'packages/adapters/nest/templates/main.ts','packages/adapters/modular/templates/DomainRuntime.java',
 'packages/adapters/modular/generate.mjs','packages/cli/passport-bundle.mjs',
 'packages/compiler/src/index.ts','packages/contracts/lib/main.tsp',
 'packages/contracts/src/index.ts','packages/contracts/src/ir.ts',
 'tests/vnext/f2-reference-authority.test.mjs',
 'examples/vnext/board-cards/contracts/main.tsp','examples/vnext/board-cards/tspconfig.yaml',
 'scripts/vnext/probe-board-cards-http.mjs'
]);
// F2 shared access: records shared per row with accounts and groups
// (@accessGrant), rows reached through them (@accessVia), the level a reference
// needs on a shared record, and cascade removal of shared rows. One SQL level
// function per record kind, called by both runtimes on every read and guarded
// write. Beside its own witness (shared-gardens: invisible rows and totals,
// read/write/admin grants, groups, revocation on the next request, moderator
// override, cascade, two write races, restart; shared-folders: levels
// inherited down a hierarchy, no cycle even under racing moves, depth bound;
// shared-tickets: composable queries over shared rows, the caller's level in
// the page and the total; the planner's other queries are replayed by the
// related-query and transport witnesses of this profile; linked-notes: links
// kept together with their declared inverse, duplicates and races refused;
// errand-board: atomic batches that reuse the plan of their single write;
// team-projects: the S33-R acceptance R01-R11 over a lock on a shared record,
// leaving a grant, the caller's level, accounts named by a list who must
// reach its row and a timestamp stamped by a transition, with shared-tickets
// and errand-board as second witnesses).
// it replays the reference authority profile. No financial, tenant, JWT or provider change.
const sharedAccessPaths=new Set([...referenceAuthorityPaths,
 'packages/adapters/shared-access.mjs','packages/adapters/shared-access.d.mts',
 'packages/adapters/typed-storage.mjs','packages/adapters/nest/generate.mjs',
 'scripts/research/project-passport.mjs',
 'tests/vnext/f2-shared-access.test.mjs',
 'examples/vnext/shared-gardens/contracts/main.tsp','examples/vnext/shared-gardens/tspconfig.yaml',
 'scripts/vnext/probe-shared-gardens-http.mjs',
 'examples/vnext/shared-folders/contracts/main.tsp','examples/vnext/shared-folders/tspconfig.yaml',
 'scripts/vnext/probe-shared-folders-http.mjs',
 'tests/vnext/f2-queries.test.mjs',
 'examples/vnext/shared-tickets/contracts/main.tsp','examples/vnext/shared-tickets/tspconfig.yaml',
 'scripts/vnext/probe-shared-tickets-http.mjs',
 'packages/adapters/inverse-link.mjs','packages/adapters/inverse-link.d.mts',
 'tests/vnext/f2-inverse-link.test.mjs',
 'examples/vnext/linked-notes/contracts/main.tsp','examples/vnext/linked-notes/tspconfig.yaml',
 'scripts/vnext/probe-linked-notes-http.mjs',
 'packages/adapters/batch-write.mjs','packages/adapters/batch-write.d.mts',
 'tests/vnext/f2-batch.test.mjs',
 'examples/vnext/errand-board/contracts/main.tsp','examples/vnext/errand-board/tspconfig.yaml',
 'scripts/vnext/probe-errand-board-http.mjs',
 'packages/adapters/stamped-field.mjs','packages/adapters/stamped-field.d.mts',
 'tests/vnext/f2-stamped.test.mjs','tests/vnext/f2-collaboration.test.mjs',
 'examples/vnext/team-projects/contracts/main.tsp','examples/vnext/team-projects/tspconfig.yaml',
 'scripts/vnext/probe-team-projects-http.mjs',
 // F4: roles mapped to levels, an operation's own level, properties answered
 // from a level up and exact decimal edits (studio-bookings).
 'tests/vnext/f4-levels.test.mjs',
 'examples/vnext/studio-bookings/contracts/main.tsp','examples/vnext/studio-bookings/tspconfig.yaml',
 'scripts/vnext/probe-studio-bookings-http.mjs',
 // F4: documents with lines, derivations, conditions and recomputation
 // (print-quotes).
 'packages/adapters/derivation.mjs','packages/adapters/derivation.d.mts',
 'tests/vnext/f4-derivations.test.mjs',
 'examples/vnext/print-quotes/contracts/main.tsp','examples/vnext/print-quotes/tspconfig.yaml',
 'scripts/vnext/probe-print-quotes-http.mjs','scripts/vnext/probe-print-quotes-browser.mjs'
]);
// F3 controlled extensibility: a declared pure calculation computed by an
// owner-provided implementation per target (product-labels: both targets,
// input and output checks, the owner's refusal, capability, restart; and
// evolution in place with persisted data keeping the owner's files, refusing
// an incompatible declaration and an implementation edited only in the app).
// It rides the shared-access witness profile; its evolution probe covers a
// change to the evolution path.
const extensionPaths=new Set([...sharedAccessPaths,
 'packages/adapters/extension.mjs','packages/adapters/extension.d.mts','tests/vnext/f3-extension.test.mjs',
 'examples/vnext/product-labels/contracts/main.tsp','examples/vnext/product-labels/tspconfig.yaml',
 'examples/vnext/product-labels/extensions/protocolia-extensions.json',
 'examples/vnext/product-labels/extensions/nestjs/ean13-check.mjs',
 'examples/vnext/product-labels/extensions/modular-spring/Ean13Check.java',
 'scripts/vnext/probe-product-labels-http.mjs','scripts/vnext/probe-product-labels-evolution.mjs',
 'packages/cli/protocolia.mjs','packages/cli/contract-source-snapshot.mjs','packages/cli/regeneration.mjs',
 'packages/adapters/structured-values.mjs','packages/adapters/jhipster/src/index.ts'
]);
// F4.A R10: the generated create form offers only the fields the create
// request carries and hides change controls from a reader; every generated
// screen replays through the UI focus (which carries no witness check, as the
// integration gate requires), and the team-projects step, which also runs
// under that focus, walks case 27 of docs/vnext/s33r/ACCEPTANCE.md.
// F4.C (S061): a row that anyone reads may name another publicly read row only
// with the authority to write it, and may then go with it (cascade). It edits
// the public-read guard, the guarded-write and shared-access planners and the
// NestJS public read; its witness (pin-wall: anonymous reads, foreign wall 403,
// missing wall 400 with no change on create and move, moderator override,
// removal taking the pins, a removal racing a pin, restart) runs beside the
// shared-access profile, which replays the reference-authority and owner
// witnesses. No financial, tenant, JWT or provider change.
const namedPublicRowPaths=new Set([...sharedAccessPaths,...refusalBodyPaths,
 'tests/vnext/f4-public-named-row.test.mjs',
 'examples/vnext/pin-wall/contracts/main.tsp','examples/vnext/pin-wall/tspconfig.yaml',
 'scripts/vnext/probe-pin-wall-http.mjs'
]);
// F4.B: the create-form module with its unit test also selects the UI focus on
// its own (rows of a document created with its header offer only what the
// row schema carries).
const browserAcceptancePaths=new Set(['packages/adapters/ui-create.mjs','tests/vnext/ui-create.test.mjs','scripts/vnext/probe-print-quotes-browser.mjs','scripts/vnext/probe-team-projects-browser.mjs','scripts/vnext/probe-regeneration-determinism.mjs']);
// S31: CoffeeMaker, WolfScheduler, RealWorld (HTTP, original browser and local SPA), iTrust2 and TPC-C on one tree.
export const s31Manifest='experiments/five-system-holdout/s31-common-sha.json';
export const s31Checks=Object.freeze(["wolf-composed","coffee-common","protocol-selection","ranked-collection","deferred-jobs","partitioned-pending","managed-identity","managed-administration","managed-contextual-read","managed-contextual-transition","managed-contextual-create","managed-contextual-list","managed-contextual-edit","managed-contextual-reassign","itrust-uc6","itrust-transaction-log","text-records","account","error-format","realworld-account","local-account-related","realworld-composed","realworld-original-http","realworld-original-browser","realworld-local-spa"]);
export function selectExecution(paths,{full=false}={}){
 const executable=paths.filter(p=>!nonExecutable(p));
 const semanticOnly=()=>Object.fromEntries(groups.map(g=>[g,g==='semantic'?'smoke':'none']));
 // S31 gate: the common-SHA manifest alone (plus routing) replays every five-system acceptance witness on one engine tree.
 if(!full&&executable.includes(s31Manifest)&&executable.every(p=>p===s31Manifest||routing.has(p))){
  return {result:semanticOnly(),focus:'s31',checks:[...s31Checks]};
 }
 // Exact reviewed iTrust2 UC3/UC13 increment: a declarative transaction log written by triggers on the contextual audit tables and read back per account; the composed iTrust2 candidate runs it natively on both targets, with the identity and contextual witnesses it touches.
 const transactionLogAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","examples/vnext/itrust-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&transactionLogAnchors.every(p=>executable.includes(p))&&executable.every(p=>transactionLogAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Identity events in the same log (UC1/UC2 codes): the same composed candidate and witnesses.
 const transactionLogIdentityAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-transaction-log.test.mjs"];
 if(!full&&transactionLogIdentityAnchors.every(p=>executable.includes(p))&&executable.every(p=>transactionLogIdentityAnchors.includes(p))){
  return {result:semanticOnly(),focus:'transaction-log-local',checks:["itrust-transaction-log","managed-contextual-reassign"]};
 }
 // Reviewed password recovery increment: public reset routes change both runtimes
 // and public-read classification. Keep security smoke and independent legacy
 // account/public read witnesses; no financial or other unrelated families.
 const passwordResetAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/public-read.mjs","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&passwordResetAnchors.every(p=>executable.includes(p))&&executable.every(p=>passwordResetAnchors.includes(p)||routing.has(p))){
  return {result:{...semanticOnly(),security:'smoke'},focus:'managed-password-reset',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http"]};
 }
 // Exact reviewed iTrust2 UC11 own password change: a managed identity operation with its credential audit mapped to log codes 1100/1101; the composed iTrust2 candidate runs it natively on both targets.
 const passwordChangeAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/managed-transaction-log.d.mts","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&passwordChangeAnchors.every(p=>executable.includes(p))&&executable.every(p=>passwordChangeAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed multi-resource contextual policy: one managed identity governs several contextual resources, each bound as its own slice with shared audit tables. Single-resource output is unchanged byte for byte; the composed candidates that run every family natively are the witnesses.
 const multiResourceAnchors=["packages/adapters/managed-contextual-create.mjs","packages/adapters/managed-contextual-edit.d.mts","packages/adapters/managed-contextual-edit.mjs","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-read.mjs","packages/adapters/managed-contextual-reassign.d.mts","packages/adapters/managed-contextual-reassign.mjs","packages/adapters/managed-contextual-transition.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","tests/vnext/managed-contextual-policy.test.mjs"];
 if(!full&&multiResourceAnchors.every(p=>executable.includes(p))&&executable.every(p=>multiResourceAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed iTrust2 UC4/UC12 increment: account-profile read and upsert families on a second contextual resource; the composed iTrust2 candidate runs them natively on both targets with the transaction log and the record-family witnesses.
 const accountProfileAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-profile.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-contextual-profile.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&accountProfileAnchors.every(p=>executable.includes(p))&&executable.every(p=>accountProfileAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed iTrust2 UC6 increment: state-filtered contextual lists and ':' as a portable pattern literal; the UC6 candidate runs create, filtered lists, decisions and withdrawal natively on both targets.
 const itrustUc6Anchors=["examples/vnext/itrust-uc6-appointment-request/contracts/main.tsp","examples/vnext/itrust-uc6-appointment-request/tspconfig.yaml","packages/adapters/domain-pattern.mjs","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/managed-contextual-policy.mjs","scripts/vnext/probe-itrust-uc6-http.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/managed-contextual-list.test.mjs"];
 if(!full&&itrustUc6Anchors.every(p=>executable.includes(p))&&executable.every(p=>itrustUc6Anchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'itrust-uc6',checks:["itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed typed contextual values shared by create inputs and edit fields; the reassignment fixture runs create and edit natively on both targets.
 const managedValueAnchors=["packages/adapters/managed-contextual-create.d.mts","packages/adapters/managed-contextual-create.mjs","packages/adapters/managed-contextual-edit.mjs","packages/adapters/managed-contextual-value.d.mts","packages/adapters/managed-contextual-value.mjs","packages/cli/passport-bundle.mjs","tests/vnext/managed-contextual-create.test.mjs","tests/vnext/managed-contextual-edit.test.mjs"];
 if(!full&&managedValueAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedValueAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-value',checks:["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual policy consolidation; the reassignment fixture binds all six contextual families through the policy table.
 const managedPolicyAnchors=["packages/adapters/managed-contextual-policy.d.mts","packages/adapters/managed-contextual-policy.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","scripts/research/project-passport.mjs","tests/vnext/managed-contextual-policy.test.mjs"];
 if(!full&&managedPolicyAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedPolicyAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-policy',checks:["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual reassignment; its fixture also runs edit, discovery, create, read and state graph witnesses through the shared body-command runtime.
 const managedReassignAnchors=["examples/vnext/managed-contextual-reassign-candidate/contracts/main.tsp","examples/vnext/managed-contextual-reassign-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-reassign.d.mts","packages/adapters/managed-contextual-reassign.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-reassign.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedReassignAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedReassignAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-reassign',checks:["managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual attribute edit; its fixture also runs discovery, create, read and state graph witnesses through the shared body-command runtime.
 const managedEditAnchors=["examples/vnext/managed-contextual-edit-candidate/contracts/main.tsp","examples/vnext/managed-contextual-edit-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-edit.d.mts","packages/adapters/managed-contextual-edit.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-edit.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedEditAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedEditAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-edit',checks:["managed-contextual-edit","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual discovery composition; its fixture also runs create, read and state graph witnesses.
 const managedListAnchors=["examples/vnext/managed-contextual-list-candidate/contracts/main.tsp","examples/vnext/managed-contextual-list-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-list.d.mts","packages/adapters/managed-contextual-list.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-list.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedListAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedListAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-list',checks:["managed-contextual-list","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual creation composition, with read and state graph witnesses.
 const managedCreateAnchors=["examples/vnext/managed-contextual-create-candidate/contracts/main.tsp","examples/vnext/managed-contextual-create-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-create.d.mts","packages/adapters/managed-contextual-create.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-create.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedCreateAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedCreateAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-create',checks:["managed-contextual-create","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual transition composition including the earlier identity and read witnesses.
 const managedTransitionAnchors=["examples/vnext/managed-contextual-transition-candidate/contracts/main.tsp","examples/vnext/managed-contextual-transition-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-transition.d.mts","packages/adapters/managed-contextual-transition.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-transition.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedTransitionAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedTransitionAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-transition',checks:["managed-contextual-transition","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed contextual read composition, including baseline and administration in one fixture.
 const managedContextAnchors=["examples/vnext/managed-contextual-read-candidate/contracts/main.tsp","examples/vnext/managed-contextual-read-candidate/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-contextual-read.d.mts","packages/adapters/managed-contextual-read.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-contextual-read.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedContextAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedContextAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-contextual-read',checks:["managed-contextual-read","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed managed administration extension; expanded fixture includes all baseline identity checks.
 const managedAdminAnchors=["examples/vnext/managed-administration-candidate/contracts/main.tsp","examples/vnext/managed-administration-candidate/tspconfig.yaml","packages/adapters/managed-administration-sql.mjs","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/compiler/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/managed-administration-sql.test.mjs","packages/adapters/jhipster/src/index.ts","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedAdminAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedAdminAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-administration',checks:["managed-administration","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Reviewed managed authentication change: new isolated witness and prior local account/Delivery regression.
 const managedIdentityAnchors=["examples/vnext/managed-identity-candidate/contracts/main.tsp","examples/vnext/managed-identity-candidate/tspconfig.yaml","packages/adapters/authentication-attempt-policy.mjs","packages/adapters/authentication-attempt-sql.mjs","packages/adapters/authentication-session-sql.mjs","packages/adapters/domain-pattern.mjs","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-identity-plan.d.mts","packages/adapters/managed-identity-plan.mjs","packages/adapters/managed-identity-sql.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/AccountTokens.java","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/application.properties","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-authentication-session-sql.mjs","scripts/vnext/probe-managed-identity-http.mjs","tests/vnext/authentication-attempt-policy.test.mjs","tests/vnext/authentication-attempt-sql.test.mjs","tests/vnext/authentication-session-sql.test.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/managed-identity-contract.test.mjs","tests/vnext/managed-identity-plan.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&managedIdentityAnchors.every(p=>executable.includes(p))&&executable.every(p=>managedIdentityAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'managed-identity',checks:["managed-identity","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Reviewed finite window read diff: exercise existing protected selections,
 // projections and RealWorld HTTP alongside the composed TPC-C candidate.
 // Exact reviewed ranked transaction change: preserve read and HTTP witnesses, plus the existing atomic smoke.
 // Probe-only changes run the five-transaction candidate on both targets.
 // A runtime, contract, dependency or unrelated routing change falls back.
 const mixedProbe='scripts/vnext/probe-partitioned-pending-http.mjs';
 const mixedRouting=new Set([mixedProbe,'scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','.github/workflows/integration.yml']);
 if(!full&&executable.includes(mixedProbe)&&executable.every(p=>mixedRouting.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['partitioned-pending']};
 }
 // Exact checked Delivery composition delta, retaining old worker and ranked witnesses.
 const partitionedPendingAnchors=["examples/vnext/tpcc-delivery-composed/contracts/main.tsp","examples/vnext/tpcc-delivery-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/partitioned-pending-job.d.mts","packages/adapters/partitioned-pending-job.mjs","packages/adapters/partitioned-pending-plan.mjs","packages/adapters/ranked-collection-plan.mjs","packages/adapters/ranked-command-candidate.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-partitioned-pending-http.mjs","tests/vnext/partitioned-pending-contract.test.mjs","tests/vnext/partitioned-pending-plan.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&partitionedPendingAnchors.every(p=>executable.includes(p))&&executable.every(p=>partitionedPendingAnchors.includes(p)||routing.has(p))){
  return {result:{...semanticOnly(),atomic:'smoke'},focus:'partitioned-pending',checks:["protected-collection","selected-read","protocol-selection","ranked-collection","deferred-jobs","partitioned-pending","realworld-composed","realworld-original-http"]};
 }
 // Reviewed composed collection delta: retain Payment, protected reads, RealWorld and atomic smoke.
 const rankedCollectionAnchors=["examples/vnext/tpcc-order-composed/contracts/main.tsp","examples/vnext/tpcc-order-composed/tspconfig.yaml","experiments/five-system-holdout/test_tpcc_new_order_oracle.py","experiments/five-system-holdout/tpcc_new_order_oracle.py","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/ranked-collection-command.d.mts","packages/adapters/ranked-collection-command.mjs","packages/adapters/ranked-collection-plan.mjs","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-ranked-collection-http.mjs","tests/vnext/ranked-collection-contract.test.mjs","tests/vnext/ranked-collection-plan.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&rankedCollectionAnchors.every(p=>executable.includes(p))&&executable.every(p=>rankedCollectionAnchors.includes(p)||routing.has(p))){
  return {result:{...semanticOnly(),atomic:'smoke'},focus:'ranked-collection',checks:["protected-collection","selected-read","protocol-selection","ranked-collection","realworld-composed","realworld-original-http"]};
 }
 const rankedAnchors=["examples/vnext/tpcc-payment-composed/contracts/main.tsp","examples/vnext/tpcc-payment-composed/tspconfig.yaml","packages/adapters/jhipster/src/index.ts","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-command-sql.mjs","packages/adapters/ranked-command-wire.d.mts","packages/adapters/ranked-command-wire.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/adapters/ranked-transaction-runtime.mjs","packages/adapters/selected-read.d.mts","packages/adapters/selected-read.mjs","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","tests/vnext/ranked-command-candidate.test.mjs","tests/vnext/ranked-command-contract.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/selected-read.test.mjs","tests/vnext/semantic-surface.test.mjs","scripts/vnext/probe-protocol-selection-http.mjs"];
 if(!full&&rankedAnchors.every(p=>executable.includes(p))&&executable.every(p=>rankedAnchors.includes(p)||routing.has(p))){
  return {result:{...semanticOnly(),atomic:'smoke'},focus:'ranked-composition',checks:["protected-collection","selected-read","protocol-selection","realworld-composed","realworld-original-http"]};
 }
 const rankedHistoryAnchors=["examples/vnext/tpcc-payment-composed/contracts/main.tsp","packages/adapters/modular/generate.mjs","packages/adapters/nest/generate.mjs","packages/adapters/ranked-command-candidate.mjs","packages/adapters/ranked-command-sql.mjs","packages/adapters/ranked-transaction-plan.mjs","packages/adapters/ranked-transaction-runtime.mjs","scripts/vnext/probe-protocol-selection-http.mjs","tests/vnext/ranked-command-candidate.test.mjs","tests/vnext/ranked-transaction-plan.test.mjs","tests/vnext/ranked-command-contract.test.mjs","experiments/five-system-holdout/tpcc_oracle.py"];
 if(!full&&rankedHistoryAnchors.every(p=>executable.includes(p))&&executable.every(p=>rankedHistoryAnchors.includes(p)||routing.has(p))){
  return {result:{...semanticOnly(),atomic:'smoke'},focus:'ranked-composition',checks:["protected-collection","selected-read","protocol-selection","realworld-composed","realworld-original-http"]};
 }
 const windowAnchors=["examples/vnext/tpcc-stock-level/contracts/main.tsp","examples/vnext/tpcc-stock-level/tspconfig.yaml","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/protected-collection.mjs","packages/adapters/windowed-distinct-aggregate.d.mts","packages/adapters/windowed-distinct-aggregate.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","tests/vnext/windowed-distinct-aggregate.test.mjs","tests/vnext/windowed-distinct-contract.test.mjs","scripts/vnext/probe-protocol-selection-http.mjs","packages/cli/passport-bundle.mjs","packages/adapters/jhipster/src/index.ts","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&windowAnchors.every(p=>executable.includes(p))&&executable.every(p=>windowAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['protected-collection','selected-read','protocol-selection','realworld-composed','realworld-original-http']};
 }

 // Reviewed active tag catalog + composed candidate: the exact paths below
 // exercise both backends; unknown/shared unrelated changes retain fallback.
 const originalHttp='experiments/five-system-holdout/run-realworld-composed-http.mjs';
 if(!full&&executable.includes(originalHttp)&&executable.every(p=>p===originalHttp||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['realworld-composed','realworld-original-http']};
 }
 const composedPaths=new Set(['examples/vnext/realworld-composed/contracts/main.tsp','examples/vnext/realworld-composed/tspconfig.yaml']);
 if(!full&&['packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','tests/vnext/resource-alias.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp','examples/vnext/realworld-composed/contracts/main.tsp'].every(p=>executable.includes(p))&&
    executable.every(p=>resourceAliasPaths.has(p)||composedPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','local-account-related','realworld-composed']};
 }
 // Explicit public-resource alias/owner policy; keep previous-profile HTTP
 // regression and replay the original candidate without unrelated families.
 const aliasPolicyAnchors=['packages/contracts/lib/main.tsp','packages/contracts/src/index.ts','packages/contracts/src/ir.ts','packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/modular/generate.mjs','packages/adapters/modular/templates/DomainRuntime.java','packages/adapters/nest/templates/main.ts','tests/vnext/resource-alias.test.mjs','examples/vnext/realworld-composed/contracts/main.tsp'];
 if(!full&&aliasPolicyAnchors.every(p=>executable.includes(p))&&executable.every(p=>aliasPolicyAnchors.includes(p)||routing.has(p)||p===originalHttp)){
  return {result:semanticOnly(),focus:'witness',checks:['account','local-account-related','realworld-composed','realworld-original-http']};
 }
 // Reviewed error-map and account normalization transport: retain the older
 // error, account and resource witnesses plus the original full HTTP replay.
 const externalErrorAnchors=["examples/vnext/realworld-composed/contracts/main.tsp","packages/adapters/account-profile.mjs","packages/adapters/domain-pattern.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/pom.xml","packages/adapters/nest/templates/main.ts","packages/adapters/owner-scope.mjs","packages/adapters/read-response.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","tests/vnext/account-profile.test.mjs","tests/vnext/domain-pattern.test.mjs","tests/vnext/error-format.test.mjs"];
 if(!full&&externalErrorAnchors.every(p=>executable.includes(p))&&executable.every(p=>externalErrorAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:["account","error-format","local-account-related","realworld-account","realworld-composed","realworld-original-http"]};
 }
 // Publication-only UI boot and failure handling, with both original and adapted campaigns.
 const spaUiAnchors=["packages/adapters/nest/generate.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/web/src/PublicationApp.jsx","packages/adapters/modular/templates/web/src/PublicationMain.jsx","tests/vnext/publication-ui.test.mjs","experiments/five-system-holdout/run-realworld-composed-browser.mjs"];
 if(!full&&spaUiAnchors.every(p=>executable.includes(p))&&executable.every(p=>spaUiAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:"witness",checks:["realworld-composed","realworld-original-http","realworld-original-browser","realworld-local-spa"]};
 }
 // Only the local SPA acceptance harness and its routing changed. No engine
 // changes: reuse the two-target semantic matrix without unrelated witnesses.
 if(!full&&executable.includes("experiments/five-system-holdout/run-realworld-composed-browser.mjs")&&executable.every(p=>p==="experiments/five-system-holdout/run-realworld-composed-browser.mjs"||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:["realworld-composed","realworld-local-spa"]};
 }
 // Opt-in publication graph and shared renderer, with original HTTP plus browser oracle.
 const publicationAnchors=["examples/vnext/realworld-composed/contracts/main.tsp","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","packages/compiler/src/index.ts","packages/adapters/publication-ui.mjs","packages/adapters/publication-ui.d.mts","packages/adapters/nest/generate.mjs","packages/adapters/modular/generate.mjs","packages/adapters/nest/templates/main.ts","packages/adapters/modular/templates/SecurityConfig.java","packages/adapters/modular/templates/web/src/PublicationApp.jsx","packages/adapters/modular/templates/web/src/PublicationMain.jsx","packages/adapters/modular/templates/web/src/Publication.css","packages/adapters/modular/templates/web/src/default-avatar.svg","tests/vnext/publication-ui.test.mjs","experiments/five-system-holdout/run-realworld-composed-browser.mjs"];
 if(!full&&publicationAnchors.every(p=>executable.includes(p))&&executable.every(p=>publicationAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:["account","local-account-related","realworld-composed","realworld-original-http","realworld-original-browser"]};
 }
 const resourceFilterAnchors=['packages/compiler/src/index.ts','packages/adapters/owner-scope.mjs','packages/adapters/read-response.mjs','tests/vnext/resource-alias.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp'];
 if(!full&&resourceFilterAnchors.every(p=>executable.includes(p))&&executable.every(p=>resourceFilterAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','local-account-related']};
 }
 if(!full&&['packages/contracts/lib/main.tsp','packages/adapters/owner-scope.mjs','tests/vnext/resource-alias.test.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp'].every(p=>executable.includes(p))&&
    executable.every(p=>resourceAliasPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','local-account-related']};
 }
 if(!full&&['packages/adapters/read-response.mjs','packages/adapters/owner-scope.mjs','scripts/vnext/probe-realworld-account-http.mjs','examples/vnext/local-account-related-read/contracts/main.tsp'].every(p=>executable.includes(p))&&
    executable.every(p=>localOwnerPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','local-account-related']};
 }
 if(!full&&executable.includes('packages/adapters/account-profile.mjs')&&executable.includes('scripts/vnext/probe-realworld-account-http.mjs')&&
    executable.every(p=>accountEdgePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account']};
 }
 if(!full&&['packages/adapters/account-roles.mjs','packages/adapters/key-availability.mjs','scripts/vnext/probe-library-accounts-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>accountLifecyclePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','account-lifecycle','local-account-related','library-accounts']};
 }
 if(!full&&(['packages/adapters/ui-create.mjs','scripts/vnext/probe-team-projects-browser.mjs'].every(p=>executable.includes(p))||
    executable.includes('tests/vnext/ui-create.test.mjs'))&&
    executable.every(p=>browserAcceptancePaths.has(p)||uiOnly.has(p)||extensionPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'ui',checks:[]};
 }
 if(!full&&['packages/adapters/extension.mjs','tests/vnext/f3-extension.test.mjs','scripts/vnext/probe-product-labels-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>extensionPaths.has(p)||routing.has(p))){
  // A focused run is semantic only (the integration gate refuses another
  // group beside it): an evolution change is replayed by the witness's own
  // in-place evolution probe and the regeneration unit tests.
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority','shared-access','extension']};
 }
 if(!full&&['packages/adapters/public-read.mjs','scripts/vnext/probe-pin-wall-http.mjs','tests/vnext/f4-public-named-row.test.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>namedPublicRowPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority','shared-access','pin-wall']};
 }
 if(!full&&['packages/adapters/shared-access.mjs','packages/adapters/inverse-link.mjs','packages/adapters/batch-write.mjs','packages/adapters/stamped-field.mjs','packages/adapters/derivation.mjs'].some(p=>executable.includes(p))&&['tests/vnext/f2-shared-access.test.mjs','tests/vnext/f2-queries.test.mjs','tests/vnext/f2-inverse-link.test.mjs','tests/vnext/f2-batch.test.mjs','tests/vnext/f2-stamped.test.mjs','tests/vnext/f2-collaboration.test.mjs','tests/vnext/f4-levels.test.mjs','tests/vnext/f4-derivations.test.mjs'].some(p=>executable.includes(p))&&
    executable.every(p=>sharedAccessPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority','shared-access']};
 }
 if(!full&&['packages/adapters/guarded-write.mjs','scripts/vnext/probe-board-cards-http.mjs','tests/vnext/f2-reference-authority.test.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>referenceAuthorityPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding','reference-authority']};
 }
 if(!full&&['packages/adapters/transport-wire.mjs','packages/adapters/capability-check.mjs','scripts/vnext/probe-declared-binding-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>declaredBindingPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values','account-lifecycle','library-accounts','declared-binding']};
 }
 if(!full&&['packages/adapters/public-read.mjs','scripts/vnext/probe-error-format-http.mjs','scripts/vnext/probe-recipe-share-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>refusalBodyPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values']};
 }
 if(!full&&['packages/adapters/structured-values.mjs','scripts/vnext/probe-venue-directory-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>structuredValuePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition','structured-values']};
 }
 if(!full&&['packages/adapters/guarded-write.mjs','scripts/vnext/probe-recipe-share-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>ownerCompositionPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope','local-account-related','owner-composition']};
 }
 if(!full&&['packages/adapters/parent-path.mjs','scripts/vnext/probe-course-catalog-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>relationalScopePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire','relational-scope']};
 }
 if(!full&&['packages/adapters/transport-wire.mjs','scripts/vnext/probe-notice-board-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>transportWirePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','related-query','aggregate-read','coffee-common','wolf-composed','typed-storage','transport-wire']};
 }
 if(!full&&['packages/adapters/typed-storage.mjs','scripts/vnext/probe-inspection-log-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>typedStoragePaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','coffee-common','wolf-composed','typed-storage']};
 }
 if(!full&&['packages/adapters/account-login-wire.mjs','scripts/vnext/probe-account-lifecycle-http.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>accountLoginPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['account','error-format','realworld-account','account-lifecycle']};
 }
 if(!full&&['packages/adapters/interval-exclusion.mjs','packages/adapters/compound-reference.mjs',
    'tests/vnext/shared-interval.test.mjs','tests/vnext/clock-ui.test.mjs',
    'experiments/five-system-holdout/run-wolf-composed.mjs'].every(p=>executable.includes(p))&&
    executable.every(p=>composedPersistencePaths.has(p)||routing.has(p))){
  return {result:{...semanticOnly(),atomic:'smoke'},focus:'composition',checks:['coffee-common','wolf-composed']};
 }
 if(!full&&executable.includes('tests/vnext/clock-ui.test.mjs')&&
    executable.every(p=>clockUiPaths.has(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'witness',checks:['coffee-common','wolf-composed']};
 }
 if(!full&&executable.length&&executable.every(p=>uiOnly.has(p))){
  return {result:semanticOnly(),focus:'ui',checks:[]};
 }
 // Reviewed integration routing changes accompanying only the new CoffeeMaker
 // acceptance runner can use its actual dual-target semantic witness instead of
 // also regenerating the older partial CoffeeMaker candidate.
 const coffeeRouting=executable.includes('experiments/five-system-holdout/run-coffee-common.mjs')&&executable.every(p=>witnessFor(p)==='coffee-common'||routing.has(p)||p==='scripts/vnext/probe-task-menu-browser.mjs');
 if(!full&&executable.length&&(executable.every(p=>witnessFor(p))||coffeeRouting)){
  return {result:semanticOnly(),focus:'witness',checks:[...new Set(executable.map(witnessFor).filter(Boolean))].sort()};
 }
 const result=select(paths,{full});
 // Core changes retain the ordinary technical witnesses and additionally
 // Exact reviewed iTrust2 UC5 increment: the generic administered catalog (five families on a resource owned by no account).
 // It changes the shared compiler, contract library, Passport bundle and both runtimes' contextual dispatch, like the UC4/UC12
 // profile increment, and adds no public route or security configuration. The composed iTrust2 transaction log probe runs the
 // whole catalog natively on both targets; the existing transaction-log witnesses cover the shared dispatch and compiler.
 const catalogAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/jhipster/src/index.ts","packages/adapters/managed-catalog.mjs","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-transaction-log.mjs","packages/adapters/modular/generate.mjs","packages/adapters/modular/templates/DomainRuntime.java","packages/adapters/nest/generate.mjs","packages/adapters/nest/templates/main.ts","packages/cli/passport-bundle.mjs","packages/compiler/src/index.ts","packages/contracts/lib/main.tsp","packages/contracts/src/index.ts","packages/contracts/src/ir.ts","scripts/research/project-passport.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-catalog.test.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-contextual-profile.test.mjs","tests/vnext/managed-transaction-log.test.mjs","tests/vnext/semantic-surface.test.mjs"];
 if(!full&&catalogAnchors.every(p=>executable.includes(p))&&executable.every(p=>catalogAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // Exact reviewed iTrust2 UC9/UC10 increment: two more catalog resources (drugs, ICD-10 codes) on the composed contract, a larger
 // reviewed text bound for catalog values only (contextual records keep 500) and room for eight contextual resources per identity.
 // The composed transaction-log probe runs all three catalogs natively; the reassignment and account witnesses cover the shared value and policy code.
 const catalogResourceAnchors=["examples/vnext/itrust-composed/contracts/main.tsp","packages/adapters/managed-catalog.mjs","packages/adapters/managed-contextual-policy.mjs","packages/adapters/managed-contextual-value.d.mts","packages/adapters/managed-contextual-value.mjs","scripts/vnext/probe-itrust-transaction-log-http.mjs","tests/vnext/managed-catalog.test.mjs","tests/vnext/managed-contextual-policy.test.mjs","tests/vnext/managed-transaction-log.test.mjs"];
 if(!full&&catalogResourceAnchors.every(p=>executable.includes(p))&&executable.every(p=>catalogResourceAnchors.includes(p)||routing.has(p))){
  return {result:semanticOnly(),focus:'transaction-log',checks:["itrust-transaction-log","itrust-uc6","managed-contextual-reassign","account","realworld-account","local-account-related","realworld-composed","realworld-original-http","partitioned-pending"]};
 }
 // run the composed candidate when its invariants or contract are touched.
 const wolf= !full&&executable.some(p=>wolfCandidate(p)||wolfKernel.has(p));
 return {result,focus:'default',checks:wolf?['wolf-composed']:[]};
}
// Research uses the same actual merge diff. Only the exact isolated log
// profile may skip unrelated historical public-read representatives; shared
// runtime/contract changes, direct witnesses, routing changes and explicit
// full/fast requests retain the registry's ordinary conservative behavior.
export function selectPublicReadExecution(paths,{full=false,force=false}={}){
 const normal=selectPublicReads(paths,{full,force});
 if(!full&&!force&&!paths.some(p=>publicReadRouting.has(p))&&
    !paths.some(p=>publicReadCases.some(c=>matchesCase(p,c)))&&
    (selectExecution(paths).focus==='transaction-log-local'||evolutionScope(paths.filter(p=>!nonExecutable(p)))))return {mode:'none',selected:[]};
 return normal;
}
// Only known vNext-only files may skip the unchanged legacy Python family.
// Unknown or mixed legacy changes, dependency manifests, workflow changes,
// missing merge metadata and explicit full all run the legacy jobs.
export function selectLegacyQuality(paths,{full=false}={}){
 if(full||!Array.isArray(paths)||!paths.length)return true;
 return !paths.every(p=>
  ["experiments/five-system-holdout/tpcc_new_order_oracle.py","experiments/five-system-holdout/test_tpcc_new_order_oracle.py"].includes(p)||
  p.endsWith('.md')||p.startsWith('docs/')||
  /^packages\/(?:compiler|contracts|cli|adapters)\/.*\.(?:ts|mts|js|mjs|jsx|java|tsp|json|sql|xml|css|html|properties|yaml|yml)$/.test(p)||
  /^(?:tests\/vnext|tests\/research|scripts\/vnext|scripts\/research|scripts\/ci)\/.*\.(?:mjs|js|ts|json)$/.test(p)||
  /^examples\/vnext\/.*\.(?:tsp|yaml|yml|json)$/.test(p)||
  /^experiments\/five-system-holdout\/.*\.(?:mjs|json|tsp|yaml|yml)$/.test(p));
}
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
// Checkout is the actual synthetic PR merge commit. Its first parent is the
// base tree that was actually tested, even when the event's base SHA is stale.
export function mergeComparisonBase(parents,expectedHead){
 if(!Array.isArray(parents)||parents.length!==2||!parents.every(sha)||!sha(expectedHead)||parents[1]!==expectedHead)return null;
 return parents[0];
}
export function changedPathsForMerge(expectedHead,cwd=process.cwd()){
 const git=args=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:32*1024*1024});
 const parents=git(['show','-s','--format=%P','HEAD']).trim().split(/\s+/);
 const base=mergeComparisonBase(parents,expectedHead);
 if(!base)return {base:null,paths:[]};
 return {base,paths:git(['diff','--name-only','-z','--no-renames',base,'HEAD']).split('\0').filter(Boolean)};
}
// Fail closed BEFORE allocating runners. Keep select()/selectExecution() pure
// and conservative: an unresolved diff still proposes full, never a green skip.
// Only explicitly authorized full, manual/scheduled runs and verified focused
// plans may be executed. A blocked PR requires a reviewed route or ci:full.
export function assertExecutablePrScope(plan,{explicitFull=false,verified=true}={}){
 if(explicitFull)return;
 if(!verified)throw Error('CI_SCOPE_REVIEW_REQUIRED: cannot verify PR merge tree. Retry checkout or explicitly request ci:full.');
 if(groups.every(g=>plan.result[g]==='full'))throw Error('CI_SCOPE_REVIEW_REQUIRED: all integration families selected by fallback. Review the actual merge diff and register an affected-capability route, or authorize ci:full and synchronize/reopen the PR.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const isPr=process.env.EVENT_NAME==='pull_request';
 const explicitFull=process.env.FULL==='true'||!isPr;
 let full=explicitFull;
 let base=null,paths=[];
 if(!full){
  try{({base,paths}=changedPathsForMerge(process.env.PR_HEAD_SHA));}
  catch(error){console.error('Cannot inspect actual merge tree:',error.message);}
  if(!base)full=true;
 }
 const {result,focus,checks}=selectExecution(paths,{full});
 console.log(JSON.stringify({base,paths:paths.length,full,focus,checks,result}));
 if(isPr){
  try{assertExecutablePrScope({result,focus,checks},{explicitFull,verified:!!base});}
  catch(error){console.error(error.message);console.error('Paths requiring review:',JSON.stringify(paths));process.exit(2);}
 }
 appendFileSync(process.env.GITHUB_OUTPUT,Object.entries({...result,semantic_focus:focus,semantic_checks:checks.join(',')}).map(([k,v])=>k+'='+v+'\n').join(''));
}
