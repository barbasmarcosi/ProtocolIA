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
// GEN-7: a public read composes with an owner's private entity and its own
// restricting reference; neither changes what an anonymous read returns.
const note={name:'Note',fields:[{name:'body',type:'string',required:true,nullable:false,unique:false,minLength:1,maxLength:200},
 {name:'author',type:'string',required:true,nullable:false,unique:false,ownerManaged:true},
 {name:'entry',type:'string',required:true,nullable:false,unique:false,reference:{target:'Entry',onDelete:'restrict'}}]};
const noteOp=(kind,method,path)=>({entity:'Note',name:'note'+kind,behavior:{kind},method,path,capability:'note.write'});
const composed=()=>{const x=structuredClone(ir);x.entities.push(structuredClone(note));
 x.operations.push(noteOp('create','POST','/api/notes'),noteOp('get','GET','/api/notes/{id}'));return x;};
test('GEN-7 public read composes with an unrelated owner entity and a restricting reference',()=>{
 assert.doesNotThrow(()=>assertPublicReadProfile(composed(),api));
 for(const mutate of [
  x=>x.entities[1].fields[2].reference.onDelete='cascade',
  x=>x.entities[1].fields[2].reference.onDelete='setNull',
  x=>x.operations[4].capability='note.write.tenant',
  x=>x.operations.push({entity:'Entry',name:'retire',behavior:{kind:'transition'},method:'POST',path:'/api/catalog/{code}/retire',capability:'catalog.write'}),
  x=>x.operations.push({entity:'Note',name:'touch',behavior:{kind:'transition',target:'Entry'},method:'POST',path:'/api/notes/{id}/touch',capability:'note.write'})
 ]){const x=composed();mutate(x);assert.throws(()=>assertPublicReadProfile(x,api),/Unsupported public read profile/);}
});
test('GEN-7 public read accepts a server identity, an owner override, a scalar list and a page wire',()=>{
 const x=structuredClone(ir),a=structuredClone(api);
 x.entities[0].fields[0]={name:'code',type:'int32',required:true,nullable:false,unique:true,serverIdentity:true};
 x.entities[0].fields.push({name:'tags',type:'list',items:{type:'string',minLength:1,maxLength:20},maxItems:5,required:true,nullable:false,unique:false});
 const m={type:'object',required:['code','tags'],properties:{code:{type:'integer'},tags:{type:'array',items:{type:'string'}}}};
 a.paths['/api/catalog/{code}'].get.responses[200].content['application/json'].schema=m;
 x.operations[1].wire={page:{index:'page',size:'size',items:'content',total:'totalElements'}};
 a.paths['/api/catalog'].get={...ok({type:'object',required:['content','totalElements'],properties:{content:{type:'array',items:m},totalElements:{type:'integer'}}}),parameters:[{name:'page',in:'query'},{name:'size',in:'query'}]};
 assert.doesNotThrow(()=>assertPublicReadProfile(x,a));
 for(const mutate of [
  (y)=>y.entities[0].fields[0].type='string',
  (y)=>y.entities[0].fields[0].serverIdentity='uuid',
  (y)=>y.entities[0].fields[1].ownerManaged=true,
  (y)=>y.entities[0].fields[1].maxItems=undefined,
  (y)=>{y.entities[0].fields.push({name:'mod',type:'string',required:true,nullable:false,unique:false,maxLength:9,ownerOverride:'admin'});}
 ]){const y=structuredClone(x);mutate(y);assert.throws(()=>assertPublicReadProfile(y,a),/Unsupported public read profile/);}
 const b=structuredClone(a);b.paths['/api/catalog'].get.parameters=[{name:'limit',in:'query'},{name:'offset',in:'query'}];
 assert.throws(()=>assertPublicReadProfile(x,b),/Unsupported public read profile/);
});
test('GEN-7 a public row may carry the integer key of another publicly read row under a restricting reference',()=>{
 const shelf={name:'Shelf',publicIdentity:'id',fields:[{name:'id',type:'int32',required:true,nullable:false,unique:true,serverIdentity:true}]};
 const x=structuredClone(ir),a=structuredClone(api);
 x.entities[0].fields.push({name:'shelf',type:'int32',required:true,nullable:false,unique:false,reference:{target:'Shelf',onDelete:'restrict'}});
 x.entities.push(shelf);
 x.operations.push({entity:'Shelf',name:'getShelf',behavior:{kind:'get'},method:'GET',path:'/api/shelves/{id}',capability:'public'},
  {entity:'Shelf',name:'listShelves',behavior:{kind:'listPage'},method:'GET',path:'/api/shelves',capability:'public'});
 const m={type:'object',required:['code','shelf'],properties:{code:{type:'string'},shelf:{type:'integer'}}},sm={type:'object',required:['id'],properties:{id:{type:'integer'}}};
 a.paths['/api/catalog/{code}'].get.responses[200].content['application/json'].schema=m;
 a.paths['/api/catalog'].get.responses[200].content['application/json'].schema.properties.items.items=m;
 a.paths['/api/shelves/{id}']={get:{...ok(sm),parameters:[{name:'id',in:'path',required:true}]}};
 a.paths['/api/shelves']={get:{...ok({type:'object',required:['items','limit','offset','total'],properties:{items:{type:'array',items:sm},limit:{type:'integer'},offset:{type:'integer'},total:{type:'integer'}}}),parameters:[{name:'limit',in:'query'},{name:'offset',in:'query'}]}};
 assert.doesNotThrow(()=>assertPublicReadProfile(x,a));
 for(const mutate of [
  y=>y.entities[0].fields[1].reference.onDelete='cascade',
  y=>y.entities[0].fields[1].type='string',
  y=>y.operations.filter(o=>o.entity==='Shelf').forEach(o=>o.capability='shelves.read'),
  y=>y.entities[0].fields[1].reference.via='x'
 ]){const y=structuredClone(x);mutate(y);assert.throws(()=>assertPublicReadProfile(y,a),/Unsupported public read profile/);}
});
