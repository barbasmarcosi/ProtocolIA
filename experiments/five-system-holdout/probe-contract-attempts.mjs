import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const out=process.argv[2];
for(const [name,expected] of [['coffee-holdout-full-attempt',15],['wolf-holdout-full-attempt',20],['realworld-bound-attempt',4]]){
 const root='examples/vnext/'+name,s=readFileSync(join(root,'contracts/main.tsp'),'utf8');
 const routes=[...s.matchAll(/@route\b/g)].length;
 assert.equal(routes,expected,name+' route inventory');
 const r=spawnSync('node_modules/.bin/tsp',['compile',root],{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});if(r.error)throw r.error;
 const log=r.stdout+r.stderr;writeFileSync(join(out,name+'.log'),log);
 const report={candidate:name,routes,compilerExit:r.status,fullSystem:'NOT_APPROVED',runtime:'not run',diagnostics:log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error/i.test(x)).slice(0,80)};
 writeFileSync(join(out,name+'.json'),JSON.stringify(report,null,2)+'\n');console.log('CONTRACT_ATTEMPT '+JSON.stringify(report));
}
