import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {validateIr} from '../../scripts/research/project-passport.mjs';
import {compileOwnerScopes} from '../../packages/adapters/owner-scope.mjs';

function fixture(name,run){
  const dir=mkdtempSync('examples/vnext/.assigned-');
  try{
    const source='examples/vnext/assigned-'+name;
    for(const f of ['contracts','tspconfig.yaml'])cpSync(join(source,f),join(dir,f),{recursive:true});
    const file=join(dir,'contracts/main.tsp'),original=readFileSync(file,'utf8');
    run(dir,(change=x=>x)=>{
      const text=change(original);
      writeFileSync(file,text);
      const r=spawnSync('node_modules/.bin/tsp',['compile',dir],{encoding:'utf8',timeout:60000});
      const log=r.stdout+r.stderr;
      if(text!==original){
        assert.equal(r.status,1,log);
        assert.match(log,/protocolia-(invalid-assigned-review|owner-unsupported-behavior)/);
        return;
      }
      assert.equal(r.status,0,log);
      const load=f=>JSON.parse(readFileSync(join(dir,'tsp-output',f),'utf8'));
      return [load('@protocolia/compiler/ir.json'),load('@typespec/openapi3/openapi.json')];
    });
  }finally{rmSync(dir,{recursive:true,force:true});}
}
for(const name of ['appointment','procurement'])test('assigned review compiles and rejects forged IR on both targets: '+name,()=>fixture(name,(dir,compile)=>{
  const [ir,api]=compile();
  const scope=compileOwnerScopes(ir).get(ir.entities[0].name);
  assert.equal(scope.review.column,name==='appointment'?'provider':'approver');
  assert.equal(validateIr(ir),ir);
  const step=x=>x.operations.find(o=>o.name==='approve');
  const assignee=x=>x.entities[0].fields.find(f=>f.assignedReviewer);
  const changes=[
    x=>{assignee(x).assignedReviewer=false;},
    x=>{assignee(x).required=false;},
    x=>{delete x.entities[0].fields.find(f=>f.ownerManaged).ownerManaged;},
    x=>{x.entities[0].fields[0].assignedReviewer=true;},
    x=>{step(x).behavior.audit=[];},
    x=>{step(x).behavior.from='other';},
    x=>{step(x).behavior.reserve={};},
    x=>{step(x).method='GET';},
    x=>{step(x).capability='public';},
    x=>{for(const op of x.operations.filter(o=>o.behavior.kind==='transition'))op.capability=scope.review.read;}
  ];
  for(const generate of [nest,spring]){
    generate(ir,api,join(dir,generate===nest?'nest':'spring'));
    for(const change of changes){
      const copy=structuredClone(ir);change(copy);
      assert.throws(()=>validateIr(copy));
      assert.throws(()=>generate(copy,api,join(dir,'invalid')));
    }
  }
}));
test('the compiler requires explicit assignment, separate grants and immutable routing',()=>fixture('appointment',(_,compile)=>{
  compile(s=>s.replace('@assignedReviewer ',''));
  compile(s=>s.replaceAll('appointments.decide','appointments.write'));
  compile(s=>s.replace('@assignedReviewer @minLength(1) @maxLength(128)','@assignedReviewer @minLength(1) @maxLength(64)'));
}));
