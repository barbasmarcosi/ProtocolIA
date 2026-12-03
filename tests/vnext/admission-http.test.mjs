import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import vm from 'node:vm';
import {generate as nest} from '../../packages/adapters/nest/generate.mjs';
import {generate as spring} from '../../packages/adapters/modular/generate.mjs';

const compile=()=>spawnSync('node_modules/.bin/tsp',['compile','examples/vnext/packscheduler-admission-kernel'],{encoding:'utf8'});
const run=compile();assert.equal(run.status,0,run.stdout+run.stderr);
const load=name=>JSON.parse(readFileSync('examples/vnext/packscheduler-admission-kernel/tsp-output/'+name));
const ir=load('@protocolia/compiler/ir.json'),api=load('@typespec/openapi3/openapi.json');

test('both generators reject admission authority, payload and response drift',()=>{
  for(const generate of [nest,spring]){
    const root=mkdtempSync(join(tmpdir(),'admission-http-'));
    try{
      generate(ir,api,join(root,'valid'));
      for(const mutate of [
        x=>x.paths['/api/me/enrollments'].post.requestBody.content['application/json'].schema={type:'object',properties:{actor:{type:'string'}},required:['actor']},
        x=>x.paths['/api/me/enrollments'].post.responses['201'].content['application/json'].schema={type:'string'},
        x=>x.paths['/api/me/enrollments/{name}/{section}'].delete.parameters.push({in:'query',name:'actor',schema:{type:'string'}})
      ]){const bad=structuredClone(api);mutate(bad);assert.throws(()=>generate(ir,bad,join(root,'invalid')));}
      for(const mutate of [
        x=>x.operations.find(o=>o.name==='enroll').capability='public',
        x=>x.entities.find(e=>e.name==='Course').admissionPolicy=undefined,
        x=>x.operations.find(o=>o.name==='withdraw').path='/api/students/{name}/{section}',
        x=>x.operations.find(o=>o.name==='enroll').behavior.audit=['name']
      ]){const bad=structuredClone(ir);mutate(bad);assert.throws(()=>generate(bad,api,join(root,'invalid')));}
    }finally{rmSync(root,{recursive:true,force:true});}
  }
});

test('generated Node command binds only verified subject and redacts database failures',async()=>{
  const source=readFileSync('packages/adapters/nest/templates/admission.ts','utf8');
  const exports={};vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
  const execute=exports.executeAdmission,selector={name:'CSC217',section:'007'};
  const calls=[];const query=async(sql,args)=>{calls.push({sql,args:[...args]});return {rows:[{state:'waitlisted'}]};};
  const call=(subject,caps,input=selector,q=query,withdraw=false)=>execute(subject,caps,'enrollment.self','SELECT trusted($1,$2,$3)',withdraw,input,q);
  assert.equal((await call('alice',['enrollment.self'])).state,'waitlisted');
  assert.deepEqual(calls[0].args,['alice','CSC217','007']);
  for(const [subject,caps,input,status] of [
    [null,[],selector,401],['alice',[],selector,403],
    ['alice',['enrollment.self'],{...selector,actor:'bob'},400],
    ['alice',['enrollment.self'],{...selector,section:7},400]
  ])await assert.rejects(()=>call(subject,caps,input),e=>e.status===status);
  assert.equal(calls.length,1,'rejected inputs must not reach SQL');
  for(const [code,message,status,publicMessage] of [
    ['P0001','duplicate_course',409,'duplicate_course'],['P0002','participant_not_found',404,'not_found'],
    ['P0001','missing_admission_lock',500,'internal_error'],['XX000','secret',500,'internal_error']
  ])await assert.rejects(()=>call('alice',['enrollment.self'],selector,async()=>{throw {code,message}}),e=>e.status===status&&e.message===publicMessage);
  assert.equal(await call('alice',['enrollment.self'],selector,query,true),null);
});

test('generated Java command enforces the same subject, selectors and failure boundary',()=>{
  const dir=mkdtempSync(join(tmpdir(),'admission-java-'));
  try{
    writeFileSync(join(dir,'AdmissionCommand.java'),readFileSync('packages/adapters/modular/templates/AdmissionCommand.java','utf8').replace('package dev.protocolia.modular;',''));
    writeFileSync(join(dir,'Probe.java'),`import java.util.*;import java.sql.*;
public class Probe {
 static int calls=0;
 static Map<String,Object> selector=Map.of("name","CSC217","section","007");
 static AdmissionCommand.Query query=(sql,actor,name,section)->{calls++;if(!actor.equals("alice")||!section.equals("007"))throw new AssertionError();return "waitlisted";};
 static void reject(int expected,Runnable action){try{action.run();throw new AssertionError("accepted");}catch(AdmissionCommand.Failure e){if(e.status!=expected)throw new AssertionError(e.status);}}
 public static void main(String[] args){
  var caps=List.of("enrollment.self");
  Object result=AdmissionCommand.execute("alice",caps,"enrollment.self","sql",false,selector,query);
  if(!((Map<?,?>)result).get("state").equals("waitlisted"))throw new AssertionError();
  reject(401,()->AdmissionCommand.execute(null,caps,"enrollment.self","sql",false,selector,query));
  reject(403,()->AdmissionCommand.execute("alice",List.of(),"enrollment.self","sql",false,selector,query));
  reject(400,()->AdmissionCommand.execute("alice",caps,"enrollment.self","sql",false,Map.of("name","CSC217","section","007","actor","bob"),query));
  if(calls!=1)throw new AssertionError();
  reject(409,()->AdmissionCommand.execute("alice",caps,"enrollment.self","sql",false,selector,(s,a,n,c)->{throw new SQLException("ERROR: duplicate_course\\n  Where: private details","P0001");}));
  reject(404,()->AdmissionCommand.execute("alice",caps,"enrollment.self","sql",false,selector,(s,a,n,c)->{throw new SQLException("membership_not_found","P0002");}));
  try{AdmissionCommand.execute("alice",caps,"enrollment.self","sql",false,selector,(s,a,n,c)->{throw new SQLException("secret","XX000");});throw new AssertionError();}catch(AdmissionCommand.Failure e){if(e.status!=500||!e.getMessage().equals("internal_error"))throw new AssertionError();}
  if(AdmissionCommand.execute("alice",caps,"enrollment.self","sql",true,selector,query)!=null)throw new AssertionError();
 }
}`);
    const helper=readFileSync(join(dir,'AdmissionCommand.java'),'utf8').replace(/^import .*;$/gm,'').replace('public final class AdmissionCommand','final class AdmissionCommand');
    writeFileSync(join(dir,'Probe.java'),readFileSync(join(dir,'Probe.java'),'utf8')+'\n'+helper);
    const run=spawnSync('java',[join(dir,'Probe.java')],{encoding:'utf8'});assert.equal(run.status,0,run.stderr||run.error?.message);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
