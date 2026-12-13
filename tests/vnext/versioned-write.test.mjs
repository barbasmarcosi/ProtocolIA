import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {versionedDocuments,versioningSql,assertVersionedWire,expectedRevision} from "../../packages/adapters/versioning.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

async function load(domain){
 const program=await compile(NodeHost,resolve("examples/vnext/versioned-"+domain,"contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 assert.deepEqual(result.diagnostics.filter(d=>d.severity==="error"),[]);
 return {ir,api:result.document};
}

test("revision triggers check the transaction revision, bump it and follow it",async()=>{
 const {ir}=await load("purchase-draft");
 const sql=versioningSql(ir).join("\n");
 assert.match(sql,/ALTER TABLE "draft" ADD COLUMN document_version INTEGER NOT NULL DEFAULT 1/);
 assert.match(sql,/BEFORE UPDATE OR DELETE ON "draft"/);
 assert.match(sql,/ERRCODE='PZ428'/);assert.match(sql,/ERRCODE='PZ412'/);
 assert.match(sql,/set_config\('protocolia\.if_match', NEW\.document_version::text, true\)/);
 assert.match(sql,/BEFORE INSERT OR UPDATE OR DELETE ON "draft_line"/);
 assert.match(sql,/UPDATE "draft" SET document_version = document_version WHERE "code" = NEW\."draft_code"/);
 assert.match(sql,/Document reference is immutable/);
 assert.match(sql,/BEFORE TRUNCATE ON "draft_line"/);
 // Only versioned-document operations carry a precondition; creation of a document needs none.
 const marked=ir.operations.filter(o=>o.precondition==="ifMatch").map(o=>o.name).sort();
 assert.deepEqual(marked,["changeItem","clearDraft","createDraftLine","deleteDraft","deleteDraftLine","renameDraft","submitDraft"]);
 assert.equal(validateIr(ir),ir);
 for(const [value,expected] of [[undefined,""],['"7"',"7"],['W/"7"',null],['"0"',null],['"2147483648"',null],['"1", "2"',null],["7",null]])
  assert.equal(expectedRevision(value),expected,String(value));
});

test("rejects unsupported versioned profiles before generating",async()=>{
 const {ir}=await load("purchase-draft");
 const op=(i,n)=>i.operations.find(o=>o.name===n);
 for(const mutate of [
  i=>{delete op(i,"renameDraft").precondition;},
  i=>op(i,"createDraft").precondition="ifMatch",
  i=>op(i,"getDraft").precondition="ifMatch",
  i=>op(i,"deleteDraftLine").statuses=op(i,"deleteDraftLine").statuses.filter(s=>s!==412),
  i=>op(i,"changeItem").behavior.field=op(i,"changeItem").behavior.input="draftCode",
  i=>i.entities[1].versionedBy="item",
  i=>i.entities[0].versioned=false,
  i=>{i.entities[1].versioned=true;},
  i=>i.entities[0].fields.push({name:"documentVersion",type:"int32",required:true,nullable:false,unique:false}),
  i=>i.operations.push({...op(i,"renameDraft"),name:"bump",behavior:{kind:"atomicIncrement",field:"title"}}),
  i=>{const r=i.entities[1].fields.find(f=>f.name==="draftCode");r.reference={...r.reference,onDelete:"cascade"};}
 ]){
  const copy=structuredClone(ir);mutate(copy);
  assert.throws(()=>versionedDocuments(copy),/Unsupported versioned document/);
 }
});

for(const domain of ["purchase-draft","schedule"]){
 test("S24 source generates both targets and the wire must expose revisions: "+domain,async()=>{
  const {ir,api}=await load(domain);
  assert.doesNotThrow(()=>assertVersionedWire(ir,api));
  const temp=mkdtempSync(resolve("tests/vnext/.s24-"));
  try{
   for(const [name,generate] of [["nest",nest],["spring",spring]]){
    const out=join(temp,name);generate(structuredClone(ir),structuredClone(api),out);
    // S24b: the UI manifest tells the client which writes need a revision.
    const ui=JSON.parse(readFileSync(join(out,name==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
    const uiOps=ui.resources.flatMap(r=>[...Object.values(r.operations),...r.transitions,...r.patchFieldsOptions]);
    assert.ok(uiOps.filter(o=>o.precondition==="ifMatch").length>=5,name+" UI preconditions");
    assert.ok(ui.resources.some(r=>r.entity.versioned===true)&&ui.resources.some(r=>r.entity.versionedBy!==undefined));
    if(name==="nest"){
     const manifest=JSON.parse(readFileSync(join(out,"src/manifest.json"),"utf8"));
     assert.ok(manifest.entities.some(e=>e.versioned===true));
     assert.ok(manifest.operations.filter(o=>o.precondition==="ifMatch").length>=6);
    }else{
     const manifest=readFileSync(join(out,"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
     assert.match(manifest,/VERSIONED_ENTITIES=java\.util\.Set\.of\("/);
     assert.match(manifest,/PRECONDITION_OPS=java\.util\.Set\.of\("/);
    }
    // A write that stops requiring If-Match on the wire is refused.
    const loose=structuredClone(api),rename=ir.operations.find(o=>o.behavior.kind==="patchFields"&&o.precondition);
    for(const p of loose.paths[rename.path].patch.parameters)if(String(p.name).toLowerCase()==="if-match")p.required=false;
    assert.throws(()=>generate(structuredClone(ir),loose,join(temp,"loose-"+name)),/If-Match wire/);
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
}

test("S24 compiler rejects documents without If-Match or 412/428 before emitting IR",async()=>{
 const source=readFileSync("examples/vnext/versioned-purchase-draft/contracts/main.tsp","utf8");
 const temp=mkdtempSync(resolve("tests/vnext/.s24-negative-"));
 try{
  for(const [from,to] of [
   ['op renameDraft(@path code:string,@header("If-Match") ifMatch:string,','op renameDraft(@path code:string,'],
   ['op submitDraft(@path code:string,@header("If-Match") ifMatch:string):DraftView|Missing|Invalid|Conflict|Unauthorized|Forbidden|Stale|RevisionRequired;',
    'op submitDraft(@path code:string,@header("If-Match") ifMatch:string):DraftView|Missing|Invalid|Conflict|Unauthorized|Forbidden|RevisionRequired;'],
   ['@versionedBy("draftCode")','@versionedBy("item")'],
   ['op createDraftLine(@header("If-Match") ifMatch:string,','op createDraftLine(']
  ]){
   assert.equal(source.split(from).length,2,from);
   const path=join(temp,"main.tsp");writeFileSync(path,source.replace(from,to));
   const program=await compile(NodeHost,path,{noEmit:true});
   assert.equal(compileDomain(program),undefined,to);
   assert.ok(program.diagnostics.some(d=>d.code==="protocolia-invalid-versioned-document"),program.diagnostics.map(d=>d.code).join(","));
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});
