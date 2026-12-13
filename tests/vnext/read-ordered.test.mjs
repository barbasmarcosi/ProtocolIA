import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {compile,NodeHost} from '@typespec/compiler';
import {compileDomain} from '../../packages/compiler/dist/index.js';
import {relatedReadPlans} from '../../packages/adapters/read-response.mjs';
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
