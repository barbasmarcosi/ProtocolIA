// F4.C (S061) on examples/vnext/pin-wall: a row that anyone reads may name
// another publicly read row only if its writer may write that row (authority
// "write"); such a row may also go with its target (cascade). Cascading
// without that authority stays refused. The HTTP behaviour on both targets is
// checked by scripts/vnext/probe-pin-wall-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {cascadeReferences} from "../../packages/adapters/shared-access.mjs";
import {composedReference} from "../../packages/adapters/guarded-write.mjs";

const source=readFileSync("examples/vnext/pin-wall/contracts/main.tsp","utf8");
async function build(text){
 const root=mkdtempSync(resolve("tests/vnext/.f4p-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,codes:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code),messages:program.diagnostics.map(d=>d.message).join("\n")};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(a,b)=>{assert.ok(source.includes(a),a);return source.replace(a,b);};

test("a public row named under write authority may go with its target",async()=>{
 const {ir,codes,messages}=await build(source);
 assert.deepEqual(codes,[],messages);
 const pin=ir.entities.find(e=>e.name==="Pin"),wall=pin.fields.find(f=>f.name==="wall");
 assert.deepEqual(wall.reference,{target:"Wall",onDelete:"cascade",authority:"write"});
 assert.equal(composedReference(ir,pin,wall),true);
 assert.deepEqual([...cascadeReferences(ir)],["Pin.wall"]);
});

test("cascading without write authority stays refused",async()=>{
 const {ir,codes,messages}=await build(variant('@reference("Wall", "cascade", "write") wall: int32;','@reference("Wall", "cascade") wall: int32;'));
 assert.deepEqual(codes,[],messages);
 const pin=ir.entities.find(e=>e.name==="Pin"),wall=pin.fields.find(f=>f.name==="wall");
 assert.equal(composedReference(ir,pin,wall),false);
 assert.throws(()=>cascadeReferences(ir),/onDelete=cascade only between rows under shared access/);
});
