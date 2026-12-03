import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { resolve,join } from 'node:path';
import { generate as nest } from '../../packages/adapters/nest/generate.mjs';
import { generate as spring } from '../../packages/adapters/modular/generate.mjs';
const project=resolve('examples/vnext/priced-document-candidate');
const source=readFileSync(join(project,'contracts/main.tsp'),'utf8');
const config=readFileSync(join(project,'tspconfig.yaml'),'utf8');
const temp=mkdtempSync(resolve('examples/vnext/.priced-contract-'));
function compile(name,code,valid){
 const dir=join(temp,name);
 mkdirSync(join(dir,'contracts'),{recursive:true});
 writeFileSync(join(dir,'contracts/main.tsp'),code);
 writeFileSync(join(dir,'tspconfig.yaml'),config);
 const r=spawnSync('node',['node_modules/@typespec/compiler/cmd/tsp.js','compile',dir],{encoding:'utf8',timeout:60000});
 if(r.error)throw r.error;
 const logs=r.stdout+r.stderr;
 assert.equal(r.status===0,valid,name+' '+logs);
 const out=join(dir,'tsp-output','@protocolia','compiler','ir.json');
 if(!valid){
   assert.match(logs,/invalid-priced-document|public-write|unsupported-behavior/,name+' unexpected diagnostic');
   assert.equal(existsSync(out),false);
   return;
 }
 const ir=JSON.parse(readFileSync(out,'utf8'));
 const op=ir.operations.find(o=>o.behavior.kind==='commitPricedDocument');
 assert.ok(op);
 assert.equal(op.behavior.pricedDocument.profile,'local-int32-v0');
 assert.equal(op.behavior.pricedDocument.maxRows,20);
 assert.equal(op.capability,'documents.commit');
 assert.deepEqual(op.statuses,[201,400,401,403,409]);
 for(const [name,generate] of [['nest',nest],['spring',spring]]){
   const target=join(dir,name);
   assert.throws(()=>generate(ir,{},target),/UNSUPPORTED_PRICED_DOCUMENT_RUNTIME/);
   assert.equal(existsSync(target),false);
 }
 return op;
}
try{
 compile('valid',source,true);
 const variants=[
  ['public',s=>s.replace('documents.commit','public')],
  ['unknown-reference',s=>s.replace('"CatalogEntry","PricedLine"','"Unknown","PricedLine"')],
  ['unknown-field',s=>s.replace('scopeCode,available,priceMinor','scopeCode,unknown,priceMinor')],
  ['extra-client-total',s=>s.replace('lines:LineInput[];','lines:LineInput[]; totalMinor:int32;')],
  ['extra-client-price',s=>s.replace('model LineInput {','model LineInput { snapshotPrice:int32;')],
  ['rows-bound',s=>s.replace('@maxItems(20)','@maxItems(21)')],
  ['quantity-bound',s=>s.replace('model LineInput {','model LineInput {').replace(/(model LineInput \{[\s\S]*?)@maxValue\(1000\)/,'$1@maxValue(999)')],
  ['missing-optin',s=>s.split('\n').filter(l=>!l.includes('@pricedDocument(')).join('\n')],
  ['missing-conflict',s=>s.replace(' | Conflict;',';')],
  ['wrong-verb',s=>s.replace('@post','@put')],
  ['missing-unique',s=>s.replace('@uniqueTogether("documentNumber,catalogCode")','')],
  ['direct-write',s=>s.replace('  @error model Invalid', '  @route("/api/direct") @post @behavior("create","PricedLine") @capability("lines.write") op direct(@body input:PricedLine): { @statusCode _:201; @body record:PricedLine; } | Invalid | Unauthorized | Forbidden | Conflict;\n  @error model Invalid')]
 ];
 for(const [name,mutate] of variants){const changed=mutate(source);assert.notEqual(changed,source,name);compile(name,changed,false);}
 console.log('PRICED_DOCUMENT_CONTRACT_CANDIDATE_PASS 12 negative cases; both adapters fail closed');
}finally{rmSync(temp,{recursive:true,force:true});}
