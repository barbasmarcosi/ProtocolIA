// F2: naming a row needs the authority to write it. @reference(entity,
// onDelete, "write") on a field of an owner-composed entity means a writer may
// name only a target row it may itself write (the row's owner, or a holder of
// the target's owner override). The rule is compiled once into the IR and
// planned target-neutrally; both targets check it on create and on edit.
// Contracts that cannot keep the rule safe are refused at compile time, and a
// tampered IR is refused by both generators. HTTP, PostgreSQL and OpenAPI on
// both targets: scripts/vnext/probe-board-cards-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {namedRowPlans} from "../../packages/adapters/guarded-write.mjs";

const source=readFileSync("examples/vnext/board-cards/contracts/main.tsp","utf8");
async function build(text,{emit=true,tamper}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f2-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,errors:{}};
  if(tamper)tamper(ir);
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=readFileSync(join(root,target,target==="nest"?"src/manifest.json":"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
const ref='@reference("Board", "restrict", "write") board: int32;';

test("the authority is compiled into the IR and planned for create and edit on both targets",async()=>{
 const r=await build(source);
 assert.deepEqual(r.errors,{});
 const card=r.ir.entities.find(e=>e.name==="Card");
 assert.deepEqual(card.fields.find(f=>f.name==="board").reference,{target:"Board",onDelete:"restrict",authority:"write"});
 const [plan]=namedRowPlans(r.ir,card);
 assert.equal(plan.field,"board");assert.equal(plan.override,"boards.moderate");
 assert.match(plan.lock,/^SELECT t\."keeper" AS "o" FROM "board" t WHERE t\."id" = :value FOR SHARE$/);
 assert.match(r.nest,/"namedRows"/);assert.match(r.nest,/FOR SHARE/);
 assert.match(r.spring,/NAMED_ROWS/);assert.match(r.spring,/FOR SHARE/);
 // Without the authority, the existing rule still applies unchanged: an
 // owned row naming another member's owned row has no safe meaning and both
 // targets keep refusing it.
 const plain=await build(variant([ref,'@reference("Board") board: int32;']));
 const pcard=plain.ir.entities.find(e=>e.name==="Card");
 assert.equal(pcard.fields.find(f=>f.name==="board").reference.authority,undefined);
 assert.deepEqual(namedRowPlans(plain.ir,pcard),[]);
 assert.ok(plain.errors.nest&&plain.errors.spring,JSON.stringify(plain.errors));
});

test("contracts that cannot keep the rule safe are refused at compile time",async()=>{
 for(const [label,text] of [
  ["unknown authority",variant([ref,'@reference("Board", "restrict", "read") board: int32;'])],
  ["target without a write owner",variant(['@ownerIdentity("writes") @ownerOverride("boards.moderate") @minLength(1) @maxLength(128) keeper: string;','@minLength(1) @maxLength(128) keeper: string;'])],
  ["source without an owner",variant(['@ownerIdentity("writes") @ownerOverride("boards.moderate") @minLength(1) @maxLength(128) author: string;','@minLength(1) @maxLength(128) author: string;'])],
 ]){
  const r=await build(text,{emit:false});
  assert.ok(r.codes?.includes("@protocolia/compiler/invalid-reference-authority")||r.codes?.some(c=>c.endsWith("invalid-reference-authority")),label+': '+JSON.stringify(r.codes));
 }
});

test("a tampered IR is refused by both generators before anything is emitted",async()=>{
 const tamperings={
  "unknown authority":ir=>{ir.entities.find(e=>e.name==="Card").fields.find(f=>f.name==="board").reference.authority="admin";},
  "target owner made editable":ir=>{const op=ir.operations.find(o=>o.name==="renameBoard");op.editFields=[...op.editFields,"keeper"];},
  "authority without an owner on the target":ir=>{const f=ir.entities.find(e=>e.name==="Board").fields.find(f=>f.name==="keeper");delete f.ownerManaged;delete f.ownerScope;delete f.ownerOverride;},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(source,{tamper});
  assert.ok(r.errors.nest,label+' (nest)');assert.ok(r.errors.spring,label+' (spring)');
 }
});
