// Local generation only. Preserve the original contract, record variants separately.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {validateIr} from '../../scripts/research/project-passport.mjs';
const cases=[
  ['coffee','coffee-round1','S9'],
  ['wolf','wolf-holdout-full-interval','S9'],
  ['realworld','realworld-holdout','S9'],
  ['itrust','itrust-holdout-partial','S9'],
  ['itrust','itrust-appointment-witness','S9'],
  ['tpcc','tpcc-holdout','S9'],
  ['wolf','wolf-shared-interval','slice'],
  ['realworld','read-ordered-s13','slice'],
  ['tpcc','tpcc-conditional-stock-s10','slice'],
  ['tpcc','tpcc-local-payment-s9','slice'],
  ['itrust','assigned-appointment','slice'],
  ['procurement','assigned-procurement','transfer-control']
];
const dir=mkdtempSync(join(tmpdir(),'pia-transfer-'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const results=[];
try{
  for(const [system,name,scope] of cases){
    const project=join('examples/vnext',name),out=join(dir,name);
    const row={system,name,scope,sourceSha256:digest(readFileSync(join(project,'contracts/main.tsp'))),
      acceptance:'NOT_RUN',targets:{}};
    results.push(row);
    const run=spawnSync('node_modules/.bin/tsp',['compile',project,'--output-dir',out],{encoding:'utf8',timeout:90000});
    const log=run.stdout+'\n'+run.stderr;
    if(run.status!==0){
      const diagnostics=[...log.matchAll(/ - error ([^:]+): ([^\n]+)/g)].map(([,code,reason])=>({code,reason}));
      if(run.status!==1||!diagnostics.length||diagnostics.some(d=>!d.code.startsWith('protocolia-')))throw Error(name+' compiler infrastructure or source error '+log.slice(-1200));
      row.status=diagnostics.every(d=>d.code==='protocolia-missing-behavior')?'UNBOUND':'REJECTED';
      row.diagnostics=diagnostics;
      continue;
    }
    const bytes=readFileSync(join(out,'@protocolia/compiler/ir.json'));
    const ir=JSON.parse(bytes),api=JSON.parse(readFileSync(join(out,'@typespec/openapi3/openapi.json')));
    row.irSha256=digest(bytes);
    try{validateIr(ir);}catch(e){row.status='PASSPORT_REJECTED';row.reason=e.message;continue;}
    for(const [target,generate] of Object.entries({nest,spring})){
      try{generate(structuredClone(ir),structuredClone(api),join(out,target));row.targets[target]='GENERATED';}
      catch(e){row.targets[target]={status:'GENERATION_ERROR',reason:e.message};}
    }
    row.status=Object.values(row.targets).every(v=>v==='GENERATED')?'GENERATED':'GENERATION_ERROR';
  }
  console.log(JSON.stringify({engine:spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim(),
    trackedChanges:spawnSync('git',['status','--porcelain','-uno'],{encoding:'utf8'}).stdout.trim()!=='',
    scope:'Source generation only. Variants do not replace S9 or establish acceptance.',results},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
