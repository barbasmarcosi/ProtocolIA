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

// S29: @uiTask declares the generated UI's main task menu. It is presentation
// only: it never adds an operation, a capability or a route.
async function load(source){
 const temp=mkdtempSync(resolve("tests/vnext/.s29-"));
 try{
  const path=join(temp,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
const wolf=readFileSync("examples/vnext/wolf-task-menu/contracts/main.tsp","utf8");
const coffee=readFileSync("examples/vnext/coffee-task-menu/contracts/main.tsp","utf8");
const strip=source=>source.replace(/@uiTask\("[^"]*", \d+\) /g,"");

test("tasks reach the IR and both UI manifests in declared order without changing the contract",async()=>{
 for(const [source,expected] of [
  [wolf,["Crear horario","Agregar curso al horario","Agregar evento","Cambiar título","Quitar curso","Quitar evento","Ver horario final","Reiniciar horario","Agregar curso al catálogo"]],
  [coffee,["Agregar receta","Eliminar recetas","Editar receta","Agregar inventario","Preparar bebida","Agregar ingrediente"]]]){
  const {ir,api}=await load(source);
  assert.ok(ir);
  assert.equal(validateIr(ir),ir);
  const plain=await load(strip(source));
  // Removing the tasks changes nothing but the uiTask keys.
  const withoutTasks=structuredClone(ir);
  for(const op of withoutTasks.operations)delete op.uiTask;
  assert.deepEqual(withoutTasks.operations,plain.ir.operations);
  assert.deepEqual(api.paths,plain.api.paths);
  const temp=mkdtempSync(resolve("tests/vnext/.s29-gen-"));
  try{
   for(const [name,generate] of [["nest",nest],["spring",spring]]){
    generate(structuredClone(ir),structuredClone(api),join(temp,name));
    const manifest=JSON.parse(readFileSync(join(temp,name,name==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
    assert.deepEqual(manifest.tasks.map(t=>t.label),expected,name);
    for(const task of manifest.tasks){
     const op=ir.operations.find(o=>o.name===task.name);
     assert.deepEqual([task.entity,task.kind,task.capability,task.method,task.path],[op.entity,op.behavior.kind,op.capability,op.method,op.path]);
    }
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 }
});

test("contracts without tasks publish no menu",async()=>{
 const {ir,api}=await load(strip(wolf));
 const temp=mkdtempSync(resolve("tests/vnext/.s29-gen-"));
 try{
  nest(structuredClone(ir),structuredClone(api),join(temp,"nest"));
  assert.equal(JSON.parse(readFileSync(join(temp,"nest","dist/static/protocolia-ui.json"),"utf8")).tasks,undefined);
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("refuses tasks that are ambiguous, unsafe to render or not a user action",async()=>{
 const cases=[
  ['@uiTask("Quitar curso", 50)','@uiTask("crear HORARIO", 50)'],                     // duplicate label, case-insensitive
  ['@uiTask("Quitar curso", 50)','@uiTask("", 50)'],                                  // empty label
  ['@uiTask("Quitar curso", 50)','@uiTask("'+"x".repeat(81)+'", 50)'],                // too long
  ['@uiTask("Quitar curso", 50)','@uiTask("<b>Quitar</b>", 50)'],                     // markup
  ['@uiTask("Quitar curso", 50)','@uiTask("Quitar curso", 1000)'],                    // order out of range
  ['@uiTask("Quitar curso", 50)','@uiTask("Quitar curso", -1)'],
  ['op health()','@uiTask("Estado", 90) op health()'],                                // public health check
  ['op getSchedule(','@uiTask("Leer horario", 90) op getSchedule(']                   // plain get: not a menu task
 ];
 for(const [from,to] of cases){
  assert.equal(wolf.split(from).length,2,from);
  const {ir,program}=await load(wolf.replace(from,to));
  assert.equal(ir,undefined,to);
  assert.ok(program.diagnostics.some(d=>/invalid-ui-task/.test(d.code)),to);
 }
});
