// F3: controlled extensibility, checked on examples/vnext/product-labels. The
// HTTP behaviour on both targets is checked by
// scripts/vnext/probe-product-labels-http.mjs and evolution with persisted
// data by scripts/vnext/probe-product-labels-evolution.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {assertComputeOperation,extensionSignature,implementationPath,resolveExtensions} from "../../packages/adapters/extension.mjs";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";

const fixture="examples/vnext/product-labels";
const source=readFileSync(fixture+"/contracts/main.tsp","utf8");
async function build(text){
  const root=mkdtempSync(resolve("tests/vnext/.f3-"));
  try{
    const path=join(root,"main.tsp");writeFileSync(path,text);
    const program=await compile(NodeHost,path,{noEmit:true});
    const ir=compileDomain(program),codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
    const openapi=ir&&!codes.length?(await getOpenAPI3(program,{"openapi-versions":["3.1.0"]}))[0].document:undefined;
    return {ir,codes,openapi};
  }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(a,b)=>{assert.ok(source.includes(a),a);return source.replace(a,b);};
const op=ir=>ir.operations.find(o=>o.name==="checkDigit");

test("a declared calculation compiles to a bounded extension planned on both targets",async()=>{
  const {ir,codes,openapi}=await build(source);
  assert.deepEqual(codes,[]);
  const x=op(ir).behavior.extension;
  assert.deepEqual(x,{name:"ean13-check",version:"1.0",
    input:[{name:"digits",type:"string",required:true,minLength:12,maxLength:12,pattern:"^[0-9]{12}$"}],
    output:[{name:"code",type:"string",required:true,minLength:13,maxLength:13,pattern:"^[0-9]{13}$"},{name:"checkDigit",type:"int32",required:true,min:0,max:9}]});
  assert.deepEqual(op(ir).statuses,[200,400,401,403,422]);
  // The registry names the signature of exactly this declaration.
  const registry=JSON.parse(readFileSync(fixture+"/extensions/protocolia-extensions.json","utf8"));
  assert.equal(registry.extensions[0].signature,extensionSignature(x));
  assert.equal(implementationPath("ean13-check","nestjs"),"nestjs/ean13-check.mjs");
  assert.equal(implementationPath("ean13-check","modular-spring"),"modular-spring/Ean13Check.java");
  const dir=mkdtempSync(join(tmpdir(),"pia-f3-"));
  try{
    nest(structuredClone(ir),structuredClone(openapi),join(dir,"n"));
    const manifest=JSON.parse(readFileSync(join(dir,"n","src","manifest.json"),"utf8"));
    assert.deepEqual(manifest.operations.find(o=>o.name==="checkDigit").compute,{...x,file:"nestjs/ean13-check.mjs"});
    assert.match(readFileSync(join(dir,"n","Dockerfile"),"utf8"),/COPY extensions\/nestjs \.\/extensions\/nestjs/);
    spring(structuredClone(ir),structuredClone(openapi),join(dir,"s"));
    assert.match(readFileSync(join(dir,"s","Dockerfile"),"utf8"),/COPY target\/protocolia-extensions \/app\/extensions/);
    const java=readFileSync(join(dir,"s","src","main","java","dev","protocolia","modular","Manifest.java"),"utf8");
    assert.match(java,/new Compute\("ean13-check","1\.0","protocolia\.extensions\.Ean13Check"/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test("declarations outside the supported shape are refused at compile time",async()=>{
  const cases=[
    ['@behavior("compute", "Label") @extension("ean13-check", "1.0")','@behavior("compute", "Label")'],
    ['@behavior("compute", "Label") @extension("ean13-check", "1.0")','@behavior("compute", "Label") @extension("EAN13", "1.0")'],
    ['@behavior("compute", "Label") @extension("ean13-check", "1.0")','@behavior("compute", "Label") @extension("ean13-check", "v1")'],
    ['@extension("ean13-check", "1.0") @capability("labels.write")','@extension("ean13-check", "1.0") @capability("public")'],
    ['@minValue(0) @maxValue(9) checkDigit: int32;','@minValue(0) @maxValue(9) checkDigit?: int32;'],
    ['@minValue(0) @maxValue(9) checkDigit: int32;','@minValue(0) checkDigit: int32;'],
    ['model Digits { @minLength(12) @maxLength(12) @pattern("^[0-9]{12}$") digits: string; }','model Digits { @minLength(12) @pattern("^[0-9]{12}$") digits: string; }'],
    ['model Digits { @minLength(12) @maxLength(12) @pattern("^[0-9]{12}$") digits: string; }','model Digits { @minLength(12) @maxLength(12) digits: string | null; }'],
    ['CheckedCode | Invalid | Unauthorized | Forbidden | Refused;','CheckedCode | Invalid | Unauthorized | Forbidden;'],
    ['@route("/api/labels/check-digit") @post','@route("/api/labels/check-digit") @put'],
    ['@route("/api/labels/{id}") @get @behavior("get", "Label")','@route("/api/labels/{id}") @get @behavior("get", "Label") @extension("ean13-check", "1.0")'],
  ];
  for(const [a,b] of cases){
    const {codes}=await build(variant(a,b));
    // A public calculation is also a public write, refused by that rule first.
    assert.ok(codes.some(c=>c.endsWith("invalid-extension")||(b.includes('"public"')&&c.endsWith("public-write"))),b+" -> "+JSON.stringify(codes));
  }
});

test("a missing, unused or incompatible implementation stops the build",async()=>{
  const {ir}=await build(source);
  const project=mkdtempSync(join(tmpdir(),"pia-f3-project-"));
  const fresh=()=>{rmSync(join(project,"extensions"),{recursive:true,force:true});cpSync(fixture+"/extensions",join(project,"extensions"),{recursive:true});};
  const registry=join(project,"extensions","protocolia-extensions.json");
  const edit=f=>{const r=JSON.parse(readFileSync(registry,"utf8"));f(r);writeFileSync(registry,JSON.stringify(r));};
  try{
    fresh();
    for(const target of ["nestjs","modular-spring"])
      assert.deepEqual(resolveExtensions(project,ir,target).map(x=>x.file),[implementationPath("ean13-check",target)]);
    const refused=(pattern,target="nestjs",doc=ir)=>{assert.throws(()=>resolveExtensions(project,doc,target),pattern);fresh();};
    rmSync(registry);refused(/Missing extension registry/);
    edit(r=>r.extensions[0].version="1.1");refused(/registered at 1\.1 but declared at 1\.0/);
    edit(r=>r.extensions[0].signature="0".repeat(64));refused(/registered for another declaration/);
    edit(r=>r.extensions.push({name:"other-calc",version:"1.0",signature:"0".repeat(64)}));refused(/registered but no operation declares it/);
    edit(r=>r.extensions[0].path="../x");refused(/Invalid extension registry entry/);
    rmSync(join(project,"extensions","nestjs","ean13-check.mjs"));refused(/has no nestjs implementation/);
    writeFileSync(join(project,"extensions","modular-spring","Ean13Check.java"),"package other;\npublic final class Ean13Check{}\n");refused(/package protocolia\.extensions/,"modular-spring");
    // A changed declaration (a wider answer) needs the owner to register it again.
    const wider=(await build(variant("@minValue(0) @maxValue(9) checkDigit: int32;","@minValue(0) @maxValue(10) checkDigit: int32;"))).ir;
    refused(/registered for another declaration/,"nestjs",wider);
    // A registry with nothing declared is refused too.
    const plain=(await build(variant('  @route("/api/labels/check-digit") @post @behavior("compute", "Label") @extension("ean13-check", "1.0") @capability("labels.write")\n  op checkDigit(@body input: Digits): CheckedCode | Invalid | Unauthorized | Forbidden | Refused;\n',""))).ir;
    refused(/Extension registry without any declared extension/,"nestjs",plain);
  }finally{rmSync(project,{recursive:true,force:true});}
});

test("a tampered extension declaration is refused before anything is emitted",async()=>{
  const {ir,openapi}=await build(source);
  const tamper=[
    x=>{x.input[0].type="object";},x=>{x.output[0].required=false;},x=>{x.input[0].maxLength=undefined;},
    x=>{x.name="../escape";},x=>{x.sql="SELECT 1";},x=>{x.input.push(...Array(8).fill(x.input[0]));},
  ];
  for(const t of tamper){
    const doc=structuredClone(ir);t(op(doc).behavior.extension);
    assert.throws(()=>assertComputeOperation(op(doc)),/Unsupported extension/);
    for(const generate of [nest,spring]){
      const dir=mkdtempSync(join(tmpdir(),"pia-f3-t-"));
      try{assert.throws(()=>generate(structuredClone(doc),structuredClone(openapi),join(dir,"app")));}
      finally{rmSync(dir,{recursive:true,force:true});}
    }
  }
});
