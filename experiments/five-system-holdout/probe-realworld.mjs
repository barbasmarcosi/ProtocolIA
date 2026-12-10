import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const [source,output]=process.argv.slice(2);mkdirSync(output,{recursive:true});
const wire=readFileSync(join(source,'specs/api/openapi.yml'),'utf8'),contract=readFileSync('examples/vnext/realworld-holdout/contracts/main.tsp','utf8');
const expected=[];let path;
for(const line of wire.split('\n')){
 const p=line.match(/^  (\/[^:]+):$/);if(p){path=p[1];continue;}
 if(/^components:/.test(line))break;
 const m=line.match(/^    (get|post|put|delete|patch):$/);if(m)expected.push(m[1].toUpperCase()+' /api'+path);
}
const actual=[...contract.matchAll(/@route\("([^"]+)"\)\s+@(get|post|put|delete|patch)\b/g)].map(x=>x[2].toUpperCase()+' '+x[1]);
assert.equal(expected.length,19);assert.deepEqual(actual.sort(),expected.sort(),'All original method/path pairs required');
const start=Date.now();
const r=spawnSync('node_modules/.bin/tsp',['compile','examples/vnext/realworld-holdout'],{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});
if(r.error)throw r.error;
const log=(r.stdout??'')+(r.stderr??'');writeFileSync(join(output,'realworld-compile.log'),log);
const result={system:'realworld',sourceRevision:'4248dbe042138a357578c15a655a38c12abba353',routes:19,exactWireVerified:false,compilerExit:r.status,elapsedMs:Date.now()-start,build:'not attempted',runtime:'not run',externalAcceptance:'not run',status:r.status===0?'UNVERIFIED_CONTRACT':'BLOCKED_CONTRACT',diagnostics:log.split('\n').filter(l=>/error|warning/i.test(l)).slice(0,100)};
writeFileSync(join(output,'realworld-round0.json'),JSON.stringify(result,null,2)+'\n');console.log('FIVE_SYSTEM_ROUND0 '+JSON.stringify(result));
if(r.status!==0&&!log.includes('error'))throw Error('Compiler failed without diagnostic');
