// F2: a directed link between two rows of one kind kept together with its
// declared inverse (@inverseLink). Checked at compile time and again by both
// generators, which emit the same CHECK and triggers. HTTP, PostgreSQL and
// OpenAPI on both targets: scripts/vnext/probe-linked-notes-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {inverseLinkPlans,inverseLinkSchema} from "../../packages/adapters/inverse-link.mjs";

const source=readFileSync("examples/vnext/linked-notes/contracts/main.tsp","utf8");
async function build(text,{emit=true,tamper}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f2l-"));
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
    out[target]=readFileSync(join(root,target,target==="nest"?"src/schema.sql":"src/main/resources/db/migration/V1__contract_baseline.sql"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
const link=ir=>ir.entities.find(e=>e.name==="NoteLink");

test("a link and its inverse are planned the same way on both targets",async()=>{
 const r=await build(source);
 assert.deepEqual(r.errors,{});
 assert.deepEqual(link(r.ir).inverseLink,{source:"source",target:"target",kind:"kind",
  pairs:{cites:"cited_by",cited_by:"cites",replaces:"replaced_by",replaced_by:"replaces",related:"related"}});
 const plan=inverseLinkPlans(r.ir).get("NoteLink");
 assert.equal(plan.linked,"Note");assert.deepEqual(plan.copy,[]);
 const ddl=inverseLinkSchema(r.ir).join("\n");
 assert.match(ddl,/CHECK \("source" <> "target"\)/);
 assert.match(ddl,/pg_trigger_depth\(\) > 1/);
 assert.match(ddl,/AFTER INSERT OR DELETE ON "note_link"/);
 assert.match(ddl,/BEFORE UPDATE OF "source", "target", "kind"/);
 assert.match(ddl,/WHEN 'cites' THEN 'cited_by'/);assert.match(ddl,/WHEN 'related' THEN 'related'/);
 for(const t of ["nest","spring"]){
  assert.ok(r[t].includes(ddl.split("\n")[0]),t);
  assert.match(r[t],/protocolia_inverse_note_link_frozen/,t);
  assert.match(r[t],/fk_note_link_target FOREIGN KEY \(target\) REFERENCES note \(id\) ON DELETE CASCADE/,t);
 }
});

test("links that cannot be kept with their inverse are refused at compile time",async()=>{
 const refused=[
  ["a kind without an inverse",['"cites:cited_by,replaces:replaced_by,related:related"','"cites:cited_by,related:related"']],
  ["a kind with two inverses",['"cites:cited_by,replaces:replaced_by,related:related"','"cites:cited_by,cited_by:related,replaces:replaced_by"']],
  ["no uniqueness over the three fields",['@uniqueTogether("source,target,kind") @view("Enlaces")','@uniqueTogether("source,target") @view("Enlaces")']],
  ["source and target of different kinds",['@reference("Note", "cascade", "read") target: int32;','@reference("Notebook", "cascade", "read") target: int32;']],
  ["a target that does not cascade",['@reference("Note", "cascade", "read") target: int32;','@reference("Note", "restrict", "read") target: int32;']],
  ["a link not reached through its source",['@entity @accessVia("source") @inverseLink','@entity @accessVia("target") @inverseLink']],
  ["a kind that is free text",['    kind: LinkKind;\n  }','    @minLength(1) @maxLength(20) kind: string;\n  }']],
  ["an identity chosen by the client",['@publicIdentity @unique @serverIdentity id: int32;\n    @reference("Note", "cascade", "write") source','@publicIdentity @unique @minValue(1) id: int32;\n    @reference("Note", "cascade", "write") source']],
  ["a link changed in place",['  @route("/api/note-links/{id}") @delete','  model NoteLinkChange { kind?: LinkKind; }\n  @route("/api/note-links/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "NoteLink") @editFields("kind") @capability("notes.write")\n  op relabel(@path id: int32, @body input: NoteLinkChange): NoteLink | Missing | Invalid | Unauthorized | Forbidden;\n  @route("/api/note-links/{id}") @delete']],
  ["a field naming another link field",['@inverseLink("source", "target", "kind"','@inverseLink("source", "source", "kind"']],
 ];
 for(const [label,pair] of refused){
  const r=await build(variant(pair),{emit:false});
  assert.ok(r.codes?.length,label+": accepted");
 }
});

test("a tampered link is refused by both generators before anything is emitted",async()=>{
 const tamperings={
  "inverse that is not an involution":ir=>{link(ir).inverseLink.pairs.cites="related";},
  "kind added without an inverse":ir=>{link(ir).fields.find(f=>f.name==="kind").choices.push({value:"mentions",label:"mentions"});},
  "unsafe kind value":ir=>{const p=link(ir).inverseLink.pairs;link(ir).fields.find(f=>f.name==="kind").choices.push({value:"x'; DROP",label:"x"});p["x'; DROP"]="x'; DROP";},
  "unsafe identifier":ir=>{link(ir).inverseLink.kind="kind\"; DROP";},
  "client identity":ir=>{delete link(ir).fields.find(f=>f.name==="id").serverIdentity;},
  "uniqueness dropped":ir=>{link(ir).uniqueTogether=["source","target"];},
  "unique copied field":ir=>{link(ir).fields.push({name:"label",type:"string",required:true,nullable:false,unique:true});},
 };
 for(const [label,tamper] of Object.entries(tamperings)){
  const r=await build(source,{tamper});
  for(const t of ["nest","spring"]){
   assert.ok(r.errors[t],label+": "+t+" accepted");
   assert.doesNotMatch(r.errors[t],/ENOENT/,label+": "+t);
  }
 }
});
