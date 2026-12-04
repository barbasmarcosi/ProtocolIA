import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const groups = ['credit','workshop','security','provider','cocome','external','details'];
// Specific implementations can run their focused suite. Shared generators,
// compiler, CLI, unknown executable changes, or CI edits fail closed to all.
export function select(paths,{full=false}={}) {
 const selected = new Set(full ? groups : []);
 const all = () => groups.forEach(x=>selected.add(x));
 for (const p of paths) {
  if (p.startsWith('.github/ci/archive/')) continue;
  if (p.startsWith('docs/') || p.endsWith('.md') || p.startsWith('.github/ISSUE_TEMPLATE/')) continue;
  if (/^packages\/adapters\/(atomic-command|exact-table)\.(mjs|d\.mts)$/.test(p) || /^(examples\/vnext\/credit-|experiments\/fineract-credit-grand-challenge\/|scripts\/vnext\/(probe-|run-)(atomic-|credit-|exact-table))/.test(p)) { selected.add('credit'); continue; }
  if (/^(examples\/vnext\/workshop-|scripts\/vnext\/probe-(workshop|charge-source)|tests\/vnext\/financial-)/.test(p)) { selected.add('workshop'); continue; }
  if (/^(examples\/vnext\/cocome-|examples\/vnext\/priced-document|experiments\/cocome-|scripts\/vnext\/(probe-|run-)cocome)/.test(p)) { selected.add('cocome'); continue; }
  if (/^(examples\/vnext\/(odin-inventory|open311)|scripts\/vnext\/.*(open311|external-inventory))/.test(p)) { selected.add('external'); continue; }
  if (/^(examples\/vnext\/dynamic-order-|scripts\/vnext\/probe-(versioned-order|dynamic-order)|tests\/vnext\/dynamic-order)/.test(p)) { selected.add('details'); continue; }
  if (/^packages\/adapters\/provider-/.test(p) || /^tests\/vnext\/provider-/.test(p) || /^scripts\/vnext\/probe-provider-/.test(p)) { selected.add('provider');selected.add('security');continue; }
  // Research-only documents/fixtures are separate; source changes may still
  // affect code generation and must not be inferred safe from their name.
  all();
 }
 return Object.fromEntries(groups.map(g=>[g,selected.has(g)]));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const full=process.env.FULL==='true';
 const base=process.env.BASE_SHA;
 // Manual invocation without PR base must run all. Diff failures must fail,
 // never silently emit an empty suite. Merge-ref HEAD is the tested candidate.
 const paths=full||!base?[]:execFileSync('git',['diff','--name-only','-z','--no-renames',base,'HEAD'],{encoding:'utf8',maxBuffer:32*1024*1024}).split('\0').filter(Boolean);
 const result=select(paths,{full:full||!base});
 console.log(JSON.stringify({paths:paths.length,result}));
 appendFileSync(process.env.GITHUB_OUTPUT,Object.entries(result).map(([k,v])=>k+'='+v+'\n').join(''));
}
