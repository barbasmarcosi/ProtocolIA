import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const groups=['credit','workshop','security','provider','cocome','external','details'];
const ranks={none:0,smoke:1,full:2};
export function select(paths,{full=false}={}){
 const result=Object.fromEntries(groups.map(g=>[g,full?'full':'none']));
 const mark=(g,level)=>{if(ranks[level]>ranks[result[g]])result[g]=level;};
 const all=level=>groups.forEach(g=>mark(g,level));
 for(const p of paths){
  if(p.startsWith('.github/ci/archive/')||p.startsWith('docs/')||p.endsWith('.md')||p.startsWith('.github/ISSUE_TEMPLATE/'))continue;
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
  if(/^packages\/(compiler|contracts|cli|adapters)\//.test(p)||/^package(-lock)?\.json$/.test(p)){all('smoke');continue;}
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
