// Local generation only. Preserve the original contract, record variants separately.
import {stripVTControlCharacters} from 'node:util';
import {spawnSync} from 'node:child_process';
import {isolateUnbound} from './isolate-unbound.mjs';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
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
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const args=process.argv.slice(2);
const isolate=args[0]==='--isolate';
if(isolate)args.shift();
if(args.length>1||args.some(name=>!/^[a-zA-Z0-9][a-zA-Z0-9_-]+$/.test(name)))
  throw Error('Expected [--isolate] [example-directory-name]');
const inputs=args.length?[[args[0],args[0],'diagnostic']]:cases;
function generateCase(project,out,row){
    const {name}=row;
    const run=spawnSync('node_modules/.bin/tsp',['compile',project,'--output-dir',out],{encoding:'utf8',timeout:90000});
    if(run.error)throw run.error;
    const log=stripVTControlCharacters(run.stdout+'\n'+run.stderr);
    if(run.status!==0){
      const diagnostics=[...log.matchAll(/ - error ([^:]+): ([^\n]+)/g)].map(([,code,reason])=>({code,reason}));
      if(run.status!==1||!diagnostics.length||diagnostics.some(d=>!d.code.startsWith('protocolia-')))throw Error(name+' compiler infrastructure or source error '+log.slice(-1200));
      row.status=diagnostics.every(d=>d.code==='protocolia-missing-behavior')?'UNBOUND':'REJECTED';
      row.diagnostics=diagnostics;
      return;
    }
    const bytes=readFileSync(join(out,'@protocolia/compiler/ir.json'));
    const ir=JSON.parse(bytes),api=JSON.parse(readFileSync(join(out,'@typespec/openapi3/openapi.json')));
    row.irSha256=digest(bytes);
    row.entities=ir.entities.length;
    row.boundOperations=ir.operations.filter(op=>op.behavior.kind!=='health').map(op=>op.name);
    try{validateIr(ir);}catch(e){row.status='PASSPORT_REJECTED';row.reason=e.message;return;}
    for(const [target,generate] of Object.entries({nest,spring})){
      try{generate(structuredClone(ir),structuredClone(api),join(out,target));row.targets[target]='GENERATED';}
      catch(e){if(e.code||e instanceof TypeError||e instanceof ReferenceError)throw e;row.targets[target]={status:'GENERATION_ERROR',reason:e.message};}
    }
    row.status=Object.values(row.targets).every(v=>v==='GENERATED')?'GENERATED':'GENERATION_ERROR';
}
const dir=mkdtempSync(join(tmpdir(),'pia-transfer-'));
const results=[];
try{
  for(const [system,name,scope] of inputs){
    const project=join('examples/vnext',name);
    const text=readFileSync(join(project,'contracts/main.tsp'),'utf8');
    const row={system,name,scope,sourceSha256:digest(text),acceptance:'NOT_RUN',targets:{}};
    results.push(row);
    generateCase(project,join(dir,name),row);
    if(!isolate||row.status!=='UNBOUND')continue;
    const {source,omitted}=isolateUnbound(text,row.diagnostics);
    const isolated=mkdtempSync('examples/vnext/.diagnostic-');
    try{
      mkdirSync(join(isolated,'contracts'));
      copyFileSync(join(project,'tspconfig.yaml'),join(isolated,'tspconfig.yaml'));
      writeFileSync(join(isolated,'contracts/main.tsp'),source);
      row.isolation={name,omitted,sourceSha256:digest(source),acceptance:'EXCLUDED',targets:{}};
      generateCase(isolated,join(dir,name+'-diagnostic'),row.isolation);
    }finally{rmSync(isolated,{recursive:true,force:true});}
  }
  console.log(JSON.stringify({engine:spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim(),
    trackedChanges:spawnSync('git',['status','--porcelain','-uno'],{encoding:'utf8'}).stdout.trim()!=='',
    scope:'Source generation only. Variants do not replace S9 or establish acceptance.',results},null,2));
}finally{rmSync(dir,{recursive:true,force:true});}
