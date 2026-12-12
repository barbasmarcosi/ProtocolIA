import test from 'node:test';
import assert from 'node:assert/strict';
import {assertPublicReadProfile} from '../../packages/adapters/public-read.mjs';
const field={name:'code',type:'string',required:true,nullable:false,unique:true,minLength:1,maxLength:40};
const entity={name:'Entry',publicIdentity:'code',fields:[field]};
const op=(kind,method,path,capability)=>({entity:'Entry',name:kind,behavior:{kind},method,path,capability});
const ir={entities:[entity],operations:[op('get','GET','/api/catalog/{code}','public'),op('listPage','GET','/api/catalog','public'),op('create','POST','/api/catalog','catalog.write'),op('health','GET','/health','public')]};
const model={type:'object',required:['code'],properties:{code:{type:'string'}}};
const ok=s=>({responses:{200:{content:{'application/json':{schema:s}}}}});
const api={paths:{'/api/catalog/{code}':{get:{...ok(model),parameters:[{name:'code',in:'path',required:true}]}},'/api/catalog':{get:{...ok({type:'object',required:['items','limit','offset','total'],properties:{items:{type:'array',items:model},limit:{type:'integer'},offset:{type:'integer'},total:{type:'integer'}}}),parameters:[{name:'limit',in:'query'},{name:'offset',in:'query'}]}}}};
test('public ordinary GET pair uses exact record and pagination schema',()=>assert.doesNotThrow(()=>assertPublicReadProfile(ir,api)));
test('reject owner/sensitive/reference/tenant/public write/ambiguous route and mixed semantics',()=>{
 for(const mutate of [
  x=>x.entities[0].fields[0].ownerManaged=true,
  x=>x.entities[0].fields[0].readCapability='secret.read',
  x=>x.entities[0].fields[0].reference={target:'Other'},
  x=>x.operations[2].capability='catalog.write.tenant',
  x=>x.operations[2].capability='public',
  x=>x.operations[1].capability='catalog.read',
  x=>x.operations.push(op('queryPage','GET','/api/catalog/search','catalog.read')),
  x=>x.operations.push(op('get','GET','/api/CATALOG/secret','secret.read')),
  x=>x.operations[0].path='/api/_protocolia/{code}',
  x=>x.operations[0].behavior.audit=['code'],
  x=>x.operations[0].method='POST',
  x=>x.entities.push({name:'Other',fields:[{reference:{target:'Entry'}}]})
 ]){const x=structuredClone(ir);mutate(x);assert.throws(()=>assertPublicReadProfile(x,api),/Unsupported public read profile/);}
});
test('reject unsupported wire projection and additional query filters',()=>{
 for(const mutate of [
  x=>x.paths['/api/catalog'].get.parameters.push({name:'tag',in:'query'}),
  x=>x.paths['/api/catalog/{code}'].get.responses[200].content['application/json'].schema={type:'object',required:['article'],properties:{article:model}},
  x=>x.paths['/api/catalog'].get.responses[200].content['application/json'].schema.properties.items.items={type:'object',required:['code','secret'],properties:{code:{type:'string'},secret:{type:'string'}}}
 ]){const x=structuredClone(api);mutate(x);assert.throws(()=>assertPublicReadProfile(ir,x),/Unsupported public read profile/);}
});
