import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const [out,reports]=process.argv.slice(2);
const gate=[
 ['1','nine table layouts and consistency'],['2.4','new order atomic stock changes, remote stock, invalid-item rollback'],['2.5','payment deltas, history, remote customer, last-name resolution'],['2.6','order status latest order and lines'],['2.7','delivery oldest order per district, deferred completion'],['2.8','stock level distinct items last 20 orders'],['3','ACID and consistency tests'],['4','population and scale'],['5','workload and response time'],['6','terminal and driver profile'],['7–9','disclosure, pricing and audit (separate certification scope)']
];
const r=spawnSync('npm',['run','app:build','--','examples/vnext/tpcc-holdout','--target','nestjs','--out',out,'--passport'],{encoding:'utf8',timeout:300000,maxBuffer:16*1024*1024});if(r.error)throw r.error;
const log=r.stdout+r.stderr;writeFileSync(join(reports,'tpcc-full-build.log'),log);
const result={system:'tpcc',fullSystem:'NOT_APPROVED',buildExit:r.status,diagnostics:log.replace(/\x1b\[[0-9;]*m/g,'').split('\n').filter(x=>/error|unsupported|invalid/i.test(x)).slice(-40),gates:gate.map(([clause,requirement])=>({clause,requirement,status:r.status===0?'NOT_RUN':'BLOCKED_BUILD'})),scope:'full original clauses retained; logical layouts and semantics incomplete; oracle unit tests do not count as generated acceptance'};
writeFileSync(join(reports,'tpcc-full-gate.json'),JSON.stringify(result,null,2)+'\n');console.log('TPCC_FULL_GATE '+JSON.stringify(result));
