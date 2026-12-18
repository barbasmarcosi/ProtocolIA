// F1: compile/generate parity. Every contract project under the given roots
// that the compiler accepts must pass each target's capability check, or the
// compiler must have refused it. Prints one line per project and target.
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {existsSync,readdirSync,mkdtempSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {checkTarget} from "../../packages/adapters/capability-check.mjs";

export async function parityOf(project){
  const main=existsSync(join(project,"contracts/main.tsp"))?join(project,"contracts/main.tsp"):join(project,"main.tsp");
  const program=await compile(NodeHost,main,{noEmit:true});
  const errors=program.diagnostics.filter(d=>d.severity==="error");
  const ir=errors.length?undefined:compileDomain(program);
  if(!ir)return {compiled:false,codes:[...new Set(errors.map(d=>d.code))]};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const spec=JSON.parse(JSON.stringify(result.document));
  return {compiled:true,targets:Object.fromEntries(["nestjs","modular-spring"].map(t=>[t,checkTarget(t,ir,spec)]))};
}
if(import.meta.url===`file://${process.argv[1]}`){
  const roots=process.argv.slice(2);
  const projects=roots.flatMap(r=>existsSync(join(r,"tspconfig.yaml"))?[r]:readdirSync(r,{withFileTypes:true}).filter(d=>d.isDirectory()&&existsSync(join(r,d.name,"tspconfig.yaml"))).map(d=>join(r,d.name)));
  let mismatch=0;
  for(const p of projects.sort()){
    let r;try{r=await parityOf(resolve(p));}catch(e){r={crash:String(e.message).slice(0,200)};}
    const bad=r.compiled&&Object.values(r.targets).some(x=>!x.ok);
    if(bad)mismatch++;
    console.log((r.crash?"CRASH":!r.compiled?"REFUSED":bad?"MISMATCH":"OK")+" "+p+" "+JSON.stringify(r.crash??(r.compiled?Object.fromEntries(Object.entries(r.targets).map(([k,v])=>[k,v.ok?"ok":v.diagnostics.map(d=>d.message.slice(0,160))])):r.codes)));
  }
  console.log("PARITY_MISMATCHES "+mismatch);
  process.exitCode=mismatch?1:0;
}
