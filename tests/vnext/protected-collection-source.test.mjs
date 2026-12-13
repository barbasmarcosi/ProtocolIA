import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {compile,NodeHost} from '@typespec/compiler';
import {getOpenAPI3} from '@typespec/openapi3';
import {compileDomain} from '../../packages/compiler/dist/index.js';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';
import {validateIr} from '../../scripts/research/project-passport.mjs';

for(const [domain,order] of [['schedule-events','startMinute'],['order-lines','lineNumber']]){
 const path=resolve('examples/vnext/protected-collection-'+domain,'contracts/main.tsp');
 test('S21 source to both generated target manifests: '+domain,async()=>{
  const temp=mkdtempSync(resolve('tests/vnext/.s21-'));
  try{
   const program=await compile(NodeHost,path,{noEmit:true});
   assert.deepEqual(program.diagnostics.filter(d=>d.severity==='error'),[]);
   const ir=compileDomain(program);
   assert.ok(ir,program.diagnostics.map(d=>d.message).join('\n'));
   assert.deepEqual(program.diagnostics.filter(d=>d.severity==='error'),[]);
   const [result]=await getOpenAPI3(program,{'openapi-versions':['3.1.0']});
   assert.deepEqual(result.diagnostics.filter(d=>d.severity==='error'),[]);
   const api=result.document;
   const op=ir.operations.find(o=>o.responseMapping?.collections?.[0]?.order);
   assert.ok(op);
   assert.equal(op.capability,'parents.read');
   assert.deepEqual(op.responseMapping.collections[0].order,{field:order,direction:'asc'});
   assert.equal(op.responseMapping.collections[0].requiredRead,'lines.read');
   assert.equal(validateIr(ir),ir);
   for(const [name,generate] of [['nest',nest],['spring',spring]]){
    const out=join(temp,name);
    generate(structuredClone(ir),structuredClone(api),out);
    if(name==='nest'){
     const manifest=JSON.parse(readFileSync(join(out,'src/manifest.json'),'utf8'));
     const m=manifest.operations.find(o=>o.name===op.name);
     assert.deepEqual(m.relatedReadCapabilities,['lines.read']);
     assert.match(m.relatedReadSql,/jsonb_agg/);
     assert.ok(m.relatedReadSql.endsWith(' = $1'));
     const source=readFileSync(join(out,'src/main.ts'),'utf8');
     assert.match(source,/op.relatedReadCapabilities.some\(c=>!session.capabilities.includes\(c\)\)/);
    }else{
     const manifest=readFileSync(join(out,'src/main/java/dev/protocolia/modular/Manifest.java'),'utf8');
     assert.match(manifest,/RELATED_READ_CAPABILITIES/);
     assert.ok(manifest.includes('java.util.Map.entry("'+op.name+'",List.of("lines.read"))'));
     const source=readFileSync(join(out,'src/main/java/dev/protocolia/modular/DomainRuntime.java'),'utf8');
     assert.match(source,/relatedReads.stream\(\).anyMatch/);
    }
    for(const mutate of [
     x=>x.responseMapping.collections[0].requiredRead='public',
     x=>x.responseMapping.collections[0].order.field='unbound',
     x=>{delete x.responseMapping.collections[0].order;delete x.responseMapping.collections[0].requiredRead;}
    ]){
     const invalid=structuredClone(ir);mutate(invalid.operations.find(x=>x.name===op.name));
     assert.throws(()=>validateIr(invalid),/Unsupported protected collection/);
     assert.throws(()=>generate(invalid,api,join(temp,'invalid')),/Unsupported protected collection/);
    }
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
}
test('S21 compiler rejects undeclared ordering and stale scope before emitting IR',async()=>{
 const source=readFileSync('examples/vnext/protected-collection-schedule-events/contracts/main.tsp','utf8');
 const temp=mkdtempSync(resolve('tests/vnext/.s21-negative-'));
 try{
  for(const variant of [
   source.replace(',"startMinute","asc")',')'),
   source.replace(',"startMinute","asc")',',"startMinute","random")'),
   source.replace(',"startMinute","asc")',',"scheduleCode","asc")'),
   source.replace('@maxCardinality(50,"scheduleCode") ','')
  ]){
   assert.notEqual(variant,source);
   const path=join(temp,'main.tsp');writeFileSync(path,variant);
   const program=await compile(NodeHost,path,{noEmit:true});
   assert.deepEqual(program.diagnostics.filter(d=>d.severity==='error'),[]);
   assert.equal(compileDomain(program),undefined);
   assert.ok(program.diagnostics.some(d=>d.code==='protocolia-invalid-read-collection'),program.diagnostics.map(d=>d.code).join(','));
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});
