// F2: access granted per record, to accounts and to groups, and reached
// through relations (@accessGrant, @accessVia, reference authority read,
// write or admin, onDelete cascade for shared rows). The model is checked at
// compile time and again by both generators, which plan the same level
// function per record kind; reads keep only readable rows and writes need
// their level after the row is locked. HTTP, PostgreSQL and OpenAPI on both
// targets: scripts/vnext/probe-shared-gardens-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {sharedAccessModel,sharedAccessPlans,sharedAccessSchema} from "../../packages/adapters/shared-access.mjs";

const source=readFileSync("examples/vnext/shared-gardens/contracts/main.tsp","utf8");
async function build(text,{emit=true,tamper}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f2s-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes,messages:program.diagnostics.map(d=>d.message).join("\n")};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,errors:{}};
  if(tamper)tamper(ir);
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=readFileSync(join(root,target,target==="nest"?"src/manifest.json":"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
    out[target+"Schema"]=readFileSync(join(root,target,target==="nest"?"src/schema.sql":"src/main/resources/db/migration/V1__contract_baseline.sql"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("the model is compiled into the IR and planned the same way on both targets",async()=>{
 const r=await build(source);
 assert.deepEqual(r.errors,{});
 const byName=n=>r.ir.entities.find(e=>e.name===n);
 assert.deepEqual(byName("GardenShare").accessGrant,{resource:"garden",principal:"gardener",level:"level"});
 assert.deepEqual(byName("Note").accessVia,{field:"bed"});
 assert.deepEqual(byName("Bed").fields.find(f=>f.name==="garden").reference,{target:"Garden",onDelete:"cascade",authority:"write"});
 const model=sharedAccessModel(r.ir);
 assert.ok(model);
 const plans=sharedAccessPlans(r.ir);
 for(const name of ["Garden","Crew","CrewMember","GardenShare","GardenCrewShare","Bed","Note"])assert.ok(plans.get?plans.get(name):plans[name],name);
 const schema=sharedAccessSchema(r.ir).join("\n");
 assert.match(schema,/protocolia_level_garden\(/);assert.match(schema,/protocolia_level_note\(/);
 assert.match(schema,/STABLE/);
 for(const t of ["nest","spring"]){
  assert.match(r[t],/protocolia_level_garden/,t);
  assert.match(r[t+"Schema"],/CREATE OR REPLACE FUNCTION protocolia_level_bed|FUNCTION protocolia_level_bed/,t);
  assert.match(r[t+"Schema"],/ON DELETE CASCADE/,t);
 }
 assert.match(r.spring,/SHARED_ACCESS/);assert.match(r.spring,/ACCESS_CHECKS/);
 assert.match(r.nest,/"sharedAccess"/);
});

test("contracts that cannot keep shared access safe are refused at compile time",async()=>{
 const refused=[
  ["grant without one row per resource and principal",['@accessGrant("garden", "gardener", "level") @uniqueTogether("garden,gardener")','@accessGrant("garden", "gardener", "level")']],
  ["grant resource that does not cascade",['@reference("Garden", "cascade") garden: int32;\n    @reference("Gardener", "cascade")','@reference("Garden", "restrict") garden: int32;\n    @reference("Gardener", "cascade")']],
  ["group named without the authority to read it",['@reference("Crew", "cascade", "read") crew: int32;','@reference("Crew", "cascade") crew: int32;']],
  ["shared record without an owner",['@ownerIdentity("writes") @minLength(1) @maxLength(128) founder: string;','@minLength(1) @maxLength(128) founder: string;']],
  ["row reached through a record that is not shared",['@entity @accessVia("garden")','@entity @accessVia("name")']],
  ["reference to a shared row without a level",['@reference("Bed", "cascade", "read") bed: int32;','@reference("Bed", "cascade") bed: int32;']],
 ];
 for(const [label,pair] of refused){
  const r=await build(variant(pair),{emit:false});
  assert.ok(r.codes?.length,label+": accepted");
  assert.ok(r.codes.some(c=>/invalid-shared-access|invalid-reference|invalid-access/.test(c)),label+": "+JSON.stringify(r.codes)+" "+r.messages);
 }
});

test("a tampered IR is refused by both generators before anything is emitted",async()=>{
 const tamperings={
  "unknown level on a via":ir=>{ir.entities.find(e=>e.name==="Bed").fields.find(f=>f.name==="garden").reference.authority="owner";},
  "grant level widened beyond the known levels":ir=>{ir.entities.find(e=>e.name==="GardenShare").fields.find(f=>f.name==="level").choices.push({name:"root",value:"root"});},
  "via cycle":ir=>{ir.entities.find(e=>e.name==="Bed").accessVia={field:"garden"};const g=ir.entities.find(e=>e.name==="Garden");g.accessVia={field:"keeper"};},
  "public read of a shared record":ir=>{ir.operations.find(o=>o.name==="getGarden").capability="public";},
  "unsafe identifier":ir=>{ir.entities.find(e=>e.name==="Note").accessVia={field:"bed\"; DROP"};},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(source,{tamper});
  for(const t of ["nest","spring"]){
   assert.ok(r.errors[t],label+": "+t+" accepted");
   assert.doesNotMatch(r.errors[t],/ENOENT/,label+": "+t);
  }
 }
});

// Hierarchy: a shared record's own optional parent (@accessVia on it). Levels
// are inherited down; moves are serialized per kind, never close a cycle and
// stay within the depth bound. Second witness of a different domain:
// examples/vnext/shared-folders with scripts/vnext/probe-shared-folders-http.mjs.
const folders=readFileSync("examples/vnext/shared-folders/contracts/main.tsp","utf8");
const fvariant=(...pairs)=>{let s=folders;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("a hierarchy is planned with inherited levels and guarded moves on both targets",async()=>{
 const r=await build(folders);
 assert.deepEqual(r.errors,{});
 const plan=sharedAccessPlans(r.ir).get("Folder");
 assert.equal(plan.tree.field,"parent");
 assert.match(plan.tree.lock,/pg_advisory_xact_lock\(hashtext\('protocolia_tree_folder'\)\)/);
 assert.match(plan.tree.move,/WITH RECURSIVE up/);assert.match(plan.tree.move,/> 32 THEN 2/);
 assert.deepEqual(plan.named.map(n=>[n.field,n.need]),[["parent",2]]);
 const fn=sharedAccessSchema(r.ir).find(x=>x.includes("FUNCTION protocolia_level_folder("));
 assert.match(fn,/WITH RECURSIVE up/);assert.match(fn,/max\(GREATEST\(/);
 for(const t of ["nest","spring"]){
  assert.match(r[t],/protocolia_tree_folder/,t);
  assert.match(r[t+"Schema"],/FOREIGN KEY \(parent\) REFERENCES folder \(id\) ON DELETE CASCADE/,t);
 }
});

test("self references outside a shared hierarchy are refused",async()=>{
 const refused=[
  ["self reference without @accessVia",['@entity @accessVia("parent") @view("Carpetas")','@entity @view("Carpetas")']],
  ["hierarchy without the level it needs",['@reference("Folder", "cascade", "write") parent?: int32 | null;','@reference("Folder", "cascade") parent?: int32 | null;']],
  ["required parent",['@reference("Folder", "cascade", "write") parent?: int32 | null;','@reference("Folder", "cascade", "write") parent: int32;']],
 ];
 for(const [label,pair] of refused){
  const r=await build(fvariant(pair),{emit:false});
  assert.ok(r.codes?.length,label+": accepted");
 }
});

test("a tampered hierarchy is refused by both generators",async()=>{
 const tamperings={
  "hierarchy to another kind":ir=>{ir.entities.find(e=>e.name==="Folder").fields.find(f=>f.name==="parent").reference.target="Circle";},
  "hierarchy on a reached row":ir=>{const d=ir.entities.find(e=>e.name==="Document");d.fields.find(f=>f.name==="folder").reference.target="Document";},
  "required hierarchy":ir=>{const f=ir.entities.find(e=>e.name==="Folder").fields.find(f=>f.name==="parent");f.required=true;},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(folders,{tamper});
  for(const t of ["nest","spring"]){
   assert.ok(r.errors[t],label+": "+t+" accepted");
   assert.doesNotMatch(r.errors[t],/ENOENT/,label+": "+t);
  }
 }
});
