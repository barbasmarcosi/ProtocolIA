import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

// S29b: the generated entry screen of a contract that declares @account is
// published in protocolia-ui.json (login, sign-up, current account), and the
// generic task runner receives the declarative data it needs for delimited
// text import/export and related toggles. Presentation only: the runtime
// remains the authority for credentials, tokens, grants and writes.
async function load(source){
 const temp=mkdtempSync(resolve("tests/vnext/.s29b-"));
 try{
  const path=join(temp,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
const manifestPath=(root,target)=>join(root,target,
 target==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json");
const webPath=(root,target,file)=>join(root,target,"web","src",file);

test("both targets publish the account entry screen declared by the contract",async()=>{
 const source=readFileSync("examples/vnext/account-notes/contracts/main.tsp","utf8");
 const {ir,api}=await load(source);
 assert.ok(ir);
 assert.equal(validateIr(ir),ir);
 assert.deepEqual(ir.entities.filter(e=>e.account).map(e=>e.name),["Member"]);
 const temp=mkdtempSync(resolve("tests/vnext/.s29b-gen-"));
 try{
  for(const [target,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,target));
   const manifest=JSON.parse(readFileSync(manifestPath(temp,target),"utf8"));
   const account=manifest.account;
   assert.ok(account,target+" publishes an account entry screen");
   assert.equal(account.entity,"Member",target);
   assert.equal(account.loginField,"email",target);
   assert.equal(account.scheme,"Token",target);
   // The sign-up form is built from the account entity's writable fields only.
   assert.deepEqual(account.fields.map(f=>f.name),["username","email","bio"],target);
   assert.deepEqual([account.login.name,account.login.method,account.login.path],
     ["signIn","POST","/api/users/login"],target);
   assert.deepEqual([account.login.requestEnvelope,account.login.responseEnvelope,
     account.login.password,account.login.token],["user","user","password","token"],target);
   assert.deepEqual([account.signUp.name,account.signUp.method,account.signUp.path,
     account.signUp.password,account.signUp.token],
     ["register","POST","/api/users","password","token"],target);
   assert.deepEqual([account.current.name,account.current.method,account.current.path],
     ["currentUser","GET","/api/user"],target);
   // Sign-up is the public entry flow, not a generic create screen of the resource.
   const member=manifest.resources.find(r=>r.entity.name==="Member");
   assert.ok(member,target+" still lists the account entity");
   assert.equal(member.operations.create,undefined,target);
   assert.equal(member.operations.listPage.method,"GET",target);
   // The shipped React app reads this block; the server stays authoritative.
   const app=readFileSync(webPath(temp,target,"App.jsx"),"utf8");
   assert.match(app,/config\?\.account/,target);
   assert.match(app,/data-testid="account-signup"/,target);
   assert.match(app,/account\.scheme\+" "\+token/,target);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("contracts without @account publish no account entry screen",async()=>{
 const {ir,api}=await load(readFileSync("examples/vnext/wolf-files/contracts/main.tsp","utf8"));
 assert.equal(ir.entities.some(e=>e.account),false);
 const temp=mkdtempSync(resolve("tests/vnext/.s29b-nogen-"));
 try{
  for(const [target,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,target));
   assert.equal(JSON.parse(readFileSync(manifestPath(temp,target),"utf8")).account,undefined,target);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("both targets publish runner data for import, export and related toggles",async()=>{
 const contracts=[
  ["examples/vnext/wolf-files/contracts/main.tsp",{
   tasks:[
    {name:"importCatalog",kind:"importRecords",request:"text",sections:undefined},
    {name:"exportSchedule",kind:"exportRecords",sections:2,request:undefined}]}],
  ["examples/vnext/account-notes/contracts/main.tsp",{
   tasks:[
    {name:"favorite",kind:"relate",respondWith:"getArticle",field:"article"},
    {name:"unfavorite",kind:"unrelate",respondWith:"getArticle",field:"article"}]}]
 ];
 for(const [path,expected] of contracts){
  const {ir,api}=await load(readFileSync(path,"utf8"));
  assert.ok(ir,path);
  assert.equal(validateIr(ir),ir,path);
  const temp=mkdtempSync(resolve("tests/vnext/.s29b-tasks-"));
  try{
   for(const [target,generate] of [["nest",nest],["spring",spring]]){
    generate(structuredClone(ir),structuredClone(api),join(temp,target));
    const tasks=JSON.parse(readFileSync(manifestPath(temp,target),"utf8")).tasks;
    assert.ok(Array.isArray(tasks),target+" "+path);
    for(const wanted of expected.tasks){
     const task=tasks.find(t=>t.name===wanted.name);
     assert.ok(task,target+" publishes "+wanted.name);
     const op=ir.operations.find(o=>o.name===wanted.name);
     assert.equal(task.kind,wanted.kind);
     assert.equal(task.capability,op.capability);
     assert.deepEqual([task.method,task.path],[op.method,op.path]);
     if(wanted.request!==undefined)assert.equal(task.textRecords?.request,wanted.request,target);
     if(wanted.sections!==undefined)assert.equal(task.textExport?.sections,wanted.sections,target);
     if(wanted.respondWith!==undefined)assert.equal(task.respondWith,wanted.respondWith,target);
     if(wanted.field!==undefined)assert.equal(task.behavior?.field,wanted.field,target);
    }
    // The shipped runner treats related toggles, imports and exports specially.
    const runner=readFileSync(webPath(temp,target,"TaskRunner.jsx"),"utf8");
    assert.match(runner,/RELATION_KINDS/,target);
    assert.match(runner,/task\.textRecords/,target);
    assert.match(runner,/task\.kind==="exportRecords"/,target);
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 }
});

test("the new menu entries are presentation only",async()=>{
 // Removing the S29b tasks changes nothing but the uiTask keys: no operation,
 // capability, route or response shape depends on the menu.
 for(const path of ["examples/vnext/wolf-files/contracts/main.tsp","examples/vnext/account-notes/contracts/main.tsp"]){
  const source=readFileSync(path,"utf8");
  const plain=source.replace(/ @uiTask\("[^"]*", \d+\)/g,"");
  assert.notEqual(plain,source,path);
  const withTasks=await load(source),withoutTasks=await load(plain);
  assert.ok(withTasks.ir&&withoutTasks.ir,path);
  const stripped=structuredClone(withTasks.ir);
  for(const op of stripped.operations)delete op.uiTask;
  assert.deepEqual(stripped.operations,withoutTasks.ir.operations,path);
  assert.deepEqual(withTasks.api.paths,withoutTasks.api.paths,path);
 }
});
