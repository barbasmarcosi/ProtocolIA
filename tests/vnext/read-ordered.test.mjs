import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {compile,NodeHost} from '@typespec/compiler';
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from '../../packages/compiler/dist/index.js';
import {relatedReadPlans,assertReadResponseMappings} from '../../packages/adapters/read-response.mjs';
import {cardinalitySql} from '../../packages/adapters/cardinality.mjs';

const source=readFileSync('examples/vnext/read-ordered-s13/contracts/main.tsp','utf8');
async function translate(tsp){
 const temp=mkdtempSync(resolve('tests/vnext/order-'));
 try{
  const path=join(temp,'main.tsp');
  writeFileSync(path,tsp);
  const program=await compile(NodeHost,path,{noEmit:true});
  assert.deepEqual(program.diagnostics.map(d=>d.message),[]);
  const ir=compileDomain(program);
  return {ir,errors:program.diagnostics.map(d=>d.code)};
 }finally{rmSync(temp,{recursive:true,force:true});}
}

test('public page ordering validates both TypeSpec and direct IR',async()=>{
 const {ir,errors}=await translate(source);
 assert.deepEqual(errors,[]);
 const page=x=>x.operations.find(o=>o.name==='listArticle');
 const {plans}=relatedReadPlans(ir);
 for(const sql of [plans.get('listArticle').nest,plans.get('listArticle').spring]){
  assert.match(sql,/ORDER BY s\."created_at" DESC, s\."slug" LIMIT/);
  assert.match(sql,/jsonb_agg\(item ORDER BY sort_value DESC, identity\)/);
 }
 assert.match(plans.get('listArticle').nest,/\$5/);
 assert.match(plans.get('listTag').spring,/ORDER BY s\."label" ASC, s\."code"/);
 for(const edit of [
  o=>o.responseMapping.sort.field='body',
  o=>o.responseMapping.sort.field='authorCode',
  o=>o.responseMapping.sort.direction='desc nulls first',
  o=>o.responseMapping.sort.extra=true,
  o=>o.responseMapping.sort=null,
  o=>o.capability='private.read',
  o=>o.responseMapping.filters[0].path='author.bio',
 ]){
  const x=structuredClone(ir);edit(page(x));
  assert.throws(()=>relatedReadPlans(x),/Unsupported/);
 }
 const invalid=structuredClone(ir);
 invalid.operations.find(o=>o.name==='getArticle').responseMapping.sort=page(ir).responseMapping.sort;
 assert.throws(()=>relatedReadPlans(invalid),/public page query/);
 for(const [before,after,code] of [
  ['"createdAt","desc"','"body","desc"','projected-query-order'],
  ['"createdAt","desc"','"createdAt","newest"','projected-query-order'],
  ['"author.username","eq"','"author.bio","eq"','projected-query-filter']
 ]){
  const result=await translate(source.replace(before,after));
  assert.ok(result.errors.includes('protocolia-'+code),result.errors.join(','));
 }
 assert.ok(cardinalitySql(ir).length);
 for(const change of [{entity:'Favorite'},{capability:'public'},{capability:'other.write'}]){
  const x=structuredClone(ir);
  Object.assign(x.operations.find(o=>o.name==='updateTitle'),change);
  assert.throws(()=>cardinalitySql(x),/Unsupported/);
 }
});

test('full scalar junction is explicit on both endpoints and keeps source-first uniqueness',async()=>{
 const {ir,errors}=await translate(source);
 assert.deepEqual(errors,[]);
 const link=x=>x.entities.find(e=>e.name==='EntryTag');
 const mapping=x=>x.operations.find(o=>o.name==='getArticle').responseMapping.through;
 assert.equal(mapping(ir).mode,'scalarAll');
 assert.equal(link(ir).maxCardinality,undefined);
 for(const change of [
  x=>link(x).maxCardinality={scope:'entryCode',maximum:3},
  x=>link(x).uniqueTogether.reverse(),
  x=>mapping(x).mode='scalar',
  x=>mapping(x).fields=['internalNote'],
  x=>mapping(x).fields.push('code'),
  x=>x.operations.find(o=>o.name==='getEntryTag').capability='public',
 ]){
  const v=structuredClone(ir);change(v);
  assert.throws(()=>relatedReadPlans(v),/Unsupported/);
 }
 const mismatched=await translate(source.replaceAll('"scalarAll"','"scalar"'));
 assert.ok(mismatched.errors.includes('protocolia-invalid-read-through'));
 const bounded=await translate(source.replace('@uniqueTogether("entryCode,tagCode")','@maxCardinality(3,"entryCode") @uniqueTogether("entryCode,tagCode")'));
 assert.ok(bounded.errors.includes('protocolia-invalid-read-through'));
});

async function openapi(project){
 const program=await compile(NodeHost,resolve('examples/vnext',project,'contracts/main.tsp'),{noEmit:true});
 assert.deepEqual(program.diagnostics.map(d=>d.message),[]);
 const [result]=await getOpenAPI3(program,{'openapi-versions':['3.1.0']});
 assert.deepEqual(result.diagnostics.filter(d=>d.severity==='error'),[]);
 return result.document;
}

// Compare HTTP success bodies only. Keep all constraints, including maxItems.
// Resolve local schema names and normalize unordered sets of required keys.
function successSchema(doc,path){
 function expand(value){
  if(!value||typeof value!=='object')return value;
  if(Array.isArray(value))return value.map(expand);
  if(value.$ref){
   assert.deepEqual(Object.keys(value),['$ref']);
   assert.match(value.$ref,/^#\/components\/schemas\/[A-Za-z0-9_.-]+$/);
   const schema=doc.components.schemas[value.$ref.split('/').at(-1)];
   assert.ok(schema);return expand(schema);
  }
  return Object.fromEntries(Object.entries(value).map(([key,v])=>[key,key==='required'&&Array.isArray(v)?[...v].sort():expand(v)]));
 }
 return expand(doc.paths[path].get.responses['200'].content['application/json'].schema);
}
test('both article GET success schemas match the frozen partial translation',async()=>{
 const digest=createHash('sha256').update(readFileSync('examples/vnext/realworld-bound-health/contracts/main.tsp')).digest('hex');
 assert.equal(digest,'782a9e6215ad7312daf74bf745d591a6036ed958f9c9dc7aba0d62049038b7a5');
 const frozen=await openapi('realworld-bound-health'),candidate=await openapi('read-ordered-s13');
 for(const path of ['/api/articles','/api/articles/{slug}']){
  assert.deepEqual(successSchema(candidate,path),successSchema(frozen,path));
 }
 const {ir}=await translate(source);
 assert.doesNotThrow(()=>assertReadResponseMappings(ir,candidate));
 candidate.components.schemas.EntrySummary.properties.tagList.maxItems=50;
 assert.throws(()=>assertReadResponseMappings(ir,candidate),/junction cardinality/);
});
