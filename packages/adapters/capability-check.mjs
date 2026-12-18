// F1: one capability check per target, run on the compiled IR and OpenAPI
// before any application file is emitted. The check is the target's own
// generator run into a disposable directory, so the compiler-side answer and
// the generator can never disagree. A refusal names the operation (or entity)
// when the generator's message does.
//
// analyzeTarget() is an explicit partial analysis for reports: it removes each
// refused operation in turn and checks again, to list every refusal it can
// find. It never emits an application and its result is never a build.
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {generate as nest} from "./nest/generate.mjs";
import {generate as spring} from "./modular/generate.mjs";

const GENERATORS={nestjs:nest,"modular-spring":spring};
function subjectOf(ir,message){
  const words=String(message).split(/[\s:,()"']+/).filter(Boolean).reverse();
  for(const w of words){
    if((ir.operations??[]).some(o=>o.name===w))return {operation:w};
    if((ir.entities??[]).some(e=>e.name===w))return {entity:w};
  }
  return {};
}
export function checkTarget(target,ir,openapi){
  const generate=GENERATORS[target];
  if(!generate)throw Error("Unknown target "+target);
  const dir=mkdtempSync(join(tmpdir(),"protocolia-check-"));
  try{
    generate(structuredClone(ir),structuredClone(openapi),join(dir,"app"));
    return {target,ok:true,diagnostics:[]};
  }catch(error){
    const message=String(error?.message??error);
    return {target,ok:false,diagnostics:[{...subjectOf(ir,message),message}]};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
export function analyzeTarget(target,ir,openapi,{limit=200}={}){
  let current=structuredClone(ir);const refused=[];
  for(let i=0;i<limit;i++){
    const r=checkTarget(target,current,openapi);
    if(r.ok)return {target,partial:refused.length>0,refused,remainingOperations:current.operations.map(o=>o.name)};
    const d=r.diagnostics[0];refused.push(d);
    if(!d.operation)return {target,partial:true,refused,blockedBy:d.entity?"entity":"application",remainingOperations:null};
    current={...current,operations:current.operations.filter(o=>o.name!==d.operation)};
  }
  return {target,partial:true,refused,remainingOperations:null};
}
