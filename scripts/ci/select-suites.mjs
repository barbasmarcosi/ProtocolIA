import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const groups=['credit','workshop','security','provider','cocome','external','details','semantic'];
const ranks={none:0,smoke:1,full:2};
// Exact reviewed operation-input profile. Shared entrypoints are eligible
// only together with a profile anchor and no unrelated executable change.
const inputProfile=new Set([
 'packages/adapters/create-integer-bounds.mjs',
 'packages/adapters/create-integer-bounds.d.mts',
 'tests/vnext/owned-collection.test.mjs'
]);
const inputShared=new Set([
 'packages/contracts/src/ir.ts',
 'packages/compiler/src/index.ts',
 'packages/adapters/nest/generate.mjs',
 'packages/adapters/modular/generate.mjs',
 'scripts/research/project-passport.mjs',
 'packages/cli/passport-bundle.mjs'
]);
const routingProfile=new Set([
 'scripts/ci/select-suites.mjs',
 '.github/workflows/integration.yml',
 'tests/vnext/ci-semantic-scope.test.mjs',
 'scripts/ci/select-suites.test.mjs'
]);
const relationProfile=new Set([
 'packages/adapters/relation-selection.mjs',
 'packages/adapters/related-collection-candidate.mjs',
 'packages/cli/passport-bundle.mjs',
 'tests/vnext/related-decrement.test.mjs',
 ...routingProfile
]);
const expressionProfile=new Set([
 'packages/adapters/integer-expression.mjs',
 'packages/adapters/atomic-command.mjs',
 'packages/adapters/batch-increment.mjs',
 'packages/adapters/related-collection-candidate.mjs',
 'packages/cli/passport-bundle.mjs',
 'tests/vnext/integer-expression.test.mjs',
 ...routingProfile
]);
const nonExecutable=p=>p.startsWith('.github/ci/archive/')||p.startsWith('docs/')||p.endsWith('.md')||p.startsWith('.github/ISSUE_TEMPLATE/');
export function select(paths,{full=false}={}){
 const result=Object.fromEntries(groups.map(g=>[g,full?'full':'none']));
 const mark=(g,level)=>{if(ranks[level]>ranks[result[g]])result[g]=level;};
 const all=level=>groups.forEach(g=>mark(g,level));
 if(full)return result;
 const executable=paths.filter(p=>!nonExecutable(p));
 if(executable.includes('packages/adapters/integer-expression.mjs')&&executable.every(p=>expressionProfile.has(p))){
  mark('semantic','smoke');mark('credit','smoke');return result;
 }
 // Narrow scope is opt-in via exact changed paths, never via a PR label.
 // Mixed changes, dependency changes and unknown code use existing broad routing.
 if(executable.length&&(
   (executable.some(p=>inputProfile.has(p))&&executable.every(p=>inputProfile.has(p)||inputShared.has(p)))||
   (executable.includes('packages/adapters/relation-selection.mjs')&&executable.every(p=>relationProfile.has(p)))||
   executable.every(p=>routingProfile.has(p))
 )){
  mark('semantic','smoke');return result;
 }
 for(const p of paths){
  if(nonExecutable(p))continue;
  if(/^(examples\/vnext\/coffee-round1\/|experiments\/five-system-holdout\/(probe-coffee-round1|probe-owned-collection-http)\.mjs$)/.test(p)){mark('semantic','smoke');continue;}
  // The cumulative atomic scenario plus native append and exact arithmetic
  // cover the focused engine change. Older isolated app variants run in full.
  if(/^packages\/adapters\/(atomic-command|exact-table|ordered-replay|replay-transaction)\.(mjs|d\.mts)$/.test(p)){mark('credit','smoke');continue;}
  if(/^(examples\/vnext\/credit-|experiments\/fineract-credit-grand-challenge\/|scripts\/vnext\/(probe-|run-)(atomic-|credit-|exact-table|ordered-replay|replay-transaction))/.test(p)){mark('credit','full');continue;}
  if(/^(examples\/vnext\/workshop-|scripts\/vnext\/probe-(workshop|charge-source)|tests\/vnext\/financial-)/.test(p)){mark('workshop','full');continue;}
  if(/^(examples\/vnext\/cocome-|examples\/vnext\/priced-document|experiments\/cocome-|scripts\/vnext\/(probe-|run-)cocome)/.test(p)){mark('cocome','full');continue;}
  if(/^(examples\/vnext\/(odin-inventory|open311)|scripts\/vnext\/.*(open311|external-inventory))/.test(p)){mark('external','full');continue;}
  if(/^(examples\/vnext\/dynamic-order-|scripts\/vnext\/probe-(versioned-order|dynamic-order)|tests\/vnext\/dynamic-order)/.test(p)){mark('details','full');continue;}
  if(/^packages\/adapters\/provider-/.test(p)||/^tests\/vnext\/provider-/.test(p)||/^scripts\/vnext\/probe-provider-/.test(p)){mark('provider','full');mark('security','full');continue;}
  // Orchestration edits (including retired historical YAML names) are not
  // security-source edits. The archive checker independently verifies identity.
  if(/^\.github\/(workflows\/|ci\/archive-manifest\.json$)/.test(p)||/^scripts\/ci\//.test(p)){all('smoke');continue;}
  // Security-sensitive source is never downgraded to a smoke-only suite.
  if(/(auth|jwt|rls|tenant|maker-checker|authority|session|oidc|oauth|security|role-guard|signed-decision)/i.test(p)){all('smoke');mark('security','full');continue;}
  // Known shared product or orchestration change: one maintained representative
  // per family on PR; full portfolio before critical merge via ci:full.
  if(/^packages\/(compiler|contracts|cli|adapters)\//.test(p)||p==='scripts/research/project-passport.mjs'||/^package(-lock)?\.json$/.test(p)){all('smoke');continue;}
  // Unknown executable source is not assumed safe.
  all('full');
 }
 return result;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const full=process.env.FULL==='true',base=process.env.BASE_SHA;
 const paths=full||!base?[]:execFileSync('git',['diff','--name-only','-z','--no-renames',base,'HEAD'],{encoding:'utf8',maxBuffer:32*1024*1024}).split('\0').filter(Boolean);
 const result=select(paths,{full:full||!base});
 console.log(JSON.stringify({paths:paths.length,result}));
 appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(result).map(([k,v])=>k+'='+v+'\n').join(''));
}
