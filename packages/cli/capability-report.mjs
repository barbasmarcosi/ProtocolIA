// F1: `protocolia check <project>` compiles a contract without emitting and
// reports, per target, whether it generates and, if not, every refused
// operation found by the explicit partial analysis. It never builds an app.
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {compileDomain} from "../compiler/dist/index.js";
import {checkTarget,analyzeTarget} from "../adapters/capability-check.mjs";

export async function checkProject(project){
  const config=readFileSync(join(project,"tspconfig.yaml"),"utf8");
  const entry=config.match(/^entrypoint:\s*(\S+)/m)?.[1]??"main.tsp";
  const main=join(project,entry);
  if(!existsSync(main))throw Error("Contract entrypoint not found: "+entry);
  const program=await compile(NodeHost,main,{noEmit:true});
  const ir=compileDomain(program);
  const errors=program.diagnostics.filter(d=>d.severity==="error").map(d=>({code:d.code,message:d.message}));
  if(!ir||errors.length){
    console.log(JSON.stringify({project,compiled:false,errors},null,2));return false;
  }
  const [api]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const spec=JSON.parse(JSON.stringify(api.document));
  const targets={};
  for(const t of ["nestjs","modular-spring"]){
    const r=checkTarget(t,ir,spec);
    targets[t]=r.ok?{generates:true}:{generates:false,...analyzeTarget(t,ir,spec)};
  }
  const ok=Object.values(targets).every(t=>t.generates);
  console.log(JSON.stringify({project,compiled:true,operations:ir.operations.length,targets,
    note:ok?"Both targets generate this contract":"Not buildable: refusals listed per target (partial analysis; no app emitted)"},null,2));
  return ok;
}
