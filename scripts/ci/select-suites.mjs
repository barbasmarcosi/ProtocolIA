import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
// Product regression families are selected only by direct domain changes,
// explicit full coverage, or conservative fallback. Technical capabilities
// use the smallest existing real PostgreSQL witnesses.
export const groups=['credit','workshop','security','provider','cocome','external','details','semantic','atomic','exact','replay'];
const ranks={none:0,smoke:1,full:2};
const standaloneResearch=new Set(['experiments/five-system-holdout/s11-realworld-recheck.mjs','.github/workflows/research.yml','experiments/five-system-holdout/s9-baseline.mjs','experiments/five-system-holdout/s9-coffee-browser.mjs','experiments/five-system-holdout/s9-wolf-acceptance.mjs','experiments/five-system-holdout/s9-realworld-acceptance.mjs','experiments/five-system-holdout/s9-tpcc-payment.mjs','examples/vnext/tpcc-local-payment-s9/contracts/main.tsp','examples/vnext/tpcc-local-payment-s9/tspconfig.yaml']);
const nonExecutable=p=>standaloneResearch.has(p)||p.startsWith('.github/ci/archive/')||p.startsWith('docs/')||p.endsWith('.md')||p.startsWith('.github/ISSUE_TEMPLATE/');
const routing=new Set(['scripts/ci/select-suites.mjs','scripts/ci/select-suites.test.mjs','tests/vnext/ci-semantic-scope.test.mjs','.github/workflows/integration.yml']);
const collection=/^packages\/adapters\/(create-integer-bounds|relation-selection|related-collection-candidate|owned-collection-mutation-candidate|batch-increment)\.(mjs|d\.mts)$/;
const collectionTests=/^tests\/vnext\/(owned-collection|related-decrement|batch-increment|integer-expression|integer-effect)\.test\.mjs$/;
const sharedInput=new Set(['packages/contracts/src/ir.ts','packages/compiler/src/index.ts','packages/adapters/nest/generate.mjs','packages/adapters/modular/generate.mjs','scripts/research/project-passport.mjs','packages/cli/passport-bundle.mjs']);
export function select(paths,{full=false}={}){
 const result=Object.fromEntries(groups.map(g=>[g,full?'full':'none']));
 const mark=(g,level='smoke')=>{if(ranks[level]>ranks[result[g]])result[g]=level;};
 const all=level=>groups.forEach(g=>mark(g,level));
 if(full)return result;
 const executable=paths.filter(p=>!nonExecutable(p));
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
  if(routing.has(p)){mark('semantic');continue;}
  if(p==='scripts/vnext/probe-credit-repayment-native.mjs'){mark('replay');continue;}
  if(p==='experiments/five-system-holdout/s11-related-principal.mjs'||p.startsWith('examples/vnext/read-related-principal-s11/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s11-principal-read.mjs'||p.startsWith('examples/vnext/read-principal-s11/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s11-count-read.mjs'||p.startsWith('examples/vnext/read-count-s11/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s11-composed-read.mjs'||p.startsWith('examples/vnext/read-composed-s11/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s11-scalar-membership.mjs'||p.startsWith('examples/vnext/read-scalar-membership-s11/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-read-through.mjs'||p==='tests/vnext/read-through.test.mjs'||p.startsWith('examples/vnext/read-through-s10/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-read-filters.mjs'||p==='tests/vnext/read-filters.test.mjs'||p.startsWith('examples/vnext/read-filters-s10/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-read-collection.mjs'||p==='tests/vnext/read-collection.test.mjs'||p.startsWith('examples/vnext/read-collection-s10/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-related-read.mjs'||p==='tests/vnext/related-read.test.mjs'||p.startsWith('examples/vnext/related-read-s10/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-read-response.mjs'||p==='tests/vnext/read-response.test.mjs'||p.startsWith('examples/vnext/read-response-s10/')){mark('semantic');mark('security','full');continue;}
  if(p==='experiments/five-system-holdout/s10-public-read.mjs'||p==='tests/vnext/public-read.test.mjs'||p.startsWith('examples/vnext/public-catalog-s10/')){mark('semantic');continue;}
  if(p==='experiments/five-system-holdout/s10-tpcc-conditional.mjs'||p.startsWith('examples/vnext/tpcc-conditional-stock-s10/')){mark('semantic');mark('atomic');continue;}
  if(p==='experiments/five-system-holdout/s10-domain-formats.mjs'||/^packages\/adapters\/domain-pattern\.(mjs|d\.mts)$/.test(p)||(p==='tests/vnext/domain-pattern.test.mjs'||p==='tests/vnext/a14-query.test.mjs')){mark('semantic');continue;}
  if(p==='experiments/five-system-holdout/s10-empty-text.mjs'||p==='packages/adapters/empty-text.mjs'||p==='tests/vnext/empty-text.test.mjs'){mark('semantic');continue;}
  if(p==='scripts/vnext/probe-atomic-command-composition.mjs'){mark('atomic');continue;}
  if(p.startsWith('examples/vnext/measurement-effect-flow/')||p==='scripts/vnext/probe-measurement-effect-flow-http.mjs'){mark('semantic');mark('atomic');continue;}
  if(/^packages\/adapters\/projection-dataflow\.(mjs|d\.mts)$/.test(p)){mark('atomic');mark('replay');continue;}
  if(/^packages\/adapters\/integer-(expression|effect)\.(mjs|d\.mts)$/.test(p)){mark('semantic');mark('atomic');continue;}
  if(collection.test(p)||collectionTests.test(p)||/^(examples\/vnext\/coffee-round1\/|experiments\/five-system-holdout\/(probe-coffee-round1|probe-owned-collection-http)\.mjs$)/.test(p)){mark('semantic');continue;}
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
  // security/persistence/financial changes still require ci:full before merge.
  if(/^packages\/(compiler|contracts|cli|adapters)\//.test(p)||p==='scripts/research/project-passport.mjs'){mark('semantic');mark('atomic');continue;}
  // Dependency changes and unknown executable changes never opt out.
  all('full');
 }
 return result;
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
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let full=process.env.FULL==='true'||process.env.EVENT_NAME!=='pull_request';
 let base=null,paths=[];
 if(!full){
  try{({base,paths}=changedPathsForMerge(process.env.PR_HEAD_SHA));}
  catch(error){console.error('Cannot inspect actual merge tree; selecting full coverage:',error.message);}
  if(!base)full=true;
 }
 const result=select(paths,{full});
 console.log(JSON.stringify({base,paths:paths.length,full,result}));
 appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(result).map(([k,v])=>k+'='+v+'\n').join(''));
}
