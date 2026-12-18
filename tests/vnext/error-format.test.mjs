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

// S27c: an operation may publish its own refusal body. Only the declared
// {"<envelope>":{"<field>":["<message>"]}} shape reaches the IR, only for the
// statuses the runtime already raises, and both generated runtimes answer it.
async function load(source){
 const temp=mkdtempSync(resolve("tests/vnext/.s27c-"));
 try{
  const path=join(temp,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"open-versions":["3.1.0"]}).catch(async()=>getOpenAPI3(program,{"openapi-versions":["3.1.0"]}));
  return {ir,program,api:result.document};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
const fixture=()=>readFileSync("examples/vnext/external-error-format/contracts/main.tsp","utf8");

test("a declared external error body reaches the IR only where the contract declares it",async()=>{
 const {ir,api}=await load(fixture());
 assert.ok(ir);
 assert.equal(validateIr(ir),ir);
 const byName=Object.fromEntries(ir.operations.map(o=>[o.name,o]));
 assert.deepEqual(byName.createArticle.errorBodies,[{status:422,envelope:"errors"}]);
 // Declared without a body (`message:string`) or not declared at all: unchanged.
 assert.equal(byName.listArticles.errorBodies,undefined);
 assert.equal(byName.getArticle.errorBodies,undefined);
 assert.equal(byName.deleteArticle.errorBodies,undefined);
 const directory=mkdtempSync(resolve("tests/vnext/.s27c-gen-"));
 try{
  for(const [target,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(directory,target));
  }
  const manifest=JSON.parse(readFileSync(join(directory,"nest","src/manifest.json"),"utf8"));
  const operation=manifest.operations.find(o=>o.name==="createArticle");
  assert.deepEqual(operation.errorBodies,[{status:422,envelope:"errors"}],"nest publishes the declared body");
  // No declaration leaks into the operations that do not declare one.
  assert.equal(manifest.operations.find(o=>o.name==="listArticles").errorBodies,undefined);
  const java=readFileSync(join(directory,"spring","src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
  assert.ok(java.includes('java.util.Map.entry("createArticle",List.of(new ErrorBody(422,"errors",List.of(),null,null)))'),"spring publishes the declared body");
  assert.equal((java.match(/new ErrorBody\([^;]*?,null,null\)/g)??[]).length,1,"spring publishes no other declared error map");
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test("only the supported body shape is published",async()=>{
 // A map of string arrays is the supported shape; anything else keeps the
 // engine's own refusal instead of inventing a body.
 const variants=[
  ["model ErrorBody { errors: string; }",false],
  ["model ErrorBody { errors: Record<int32[]>; }",false],
  ["model ErrorBody { errors: Record<string[]>; other: string; }",false],
  ["model ErrorBody { errors: Record<string[]>; }",true]
 ];
 for(const [model,expected] of variants){
  const source=fixture().replace("model ErrorBody { errors: Record<string[]>; }",model);
  const {ir}=await load(source);
  assert.ok(ir,model);
  assert.equal(Boolean(ir.operations.find(o=>o.name==="createArticle").errorBodies),expected,model);
 }
});

test("the declared body is presentation of the contract, not a new authority",async()=>{
 // Removing the error body changes nothing but the published refusal: the
 // routes, capabilities and success envelopes stay identical.
 const withBody=await load(fixture());
 const withoutBody=await load(fixture().replace(/@error model Invalid \{[^}]*\}/,"@error model Invalid {@statusCode _:422;message:string;}"));
 assert.deepEqual(Object.keys(withBody.api.paths),Object.keys(withoutBody.api.paths));
 const strip=ir=>structuredClone(ir).operations.map(o=>{const copy={...o};delete copy.errorBodies;delete copy.statuses;return copy;});
 assert.deepEqual(strip(withBody.ir),strip(withoutBody.ir));
});


test("explicit error message rules reach the IR and reject undeclared statuses or duplicate selectors",async()=>{
 const original=fixture();
 const match=/\bop createArticle\(/;
 assert.match(original,match);
 const annotated=original.replace(match,'@errorMessage(422,"title","cannot be blank","blank")\n op createArticle(');
 const {ir}=await load(annotated);
 assert.ok(ir);
 assert.deepEqual(ir.operations.find(o=>o.name==="createArticle").errorBodies,[{status:422,envelope:"errors",messages:[{key:"title",message:"cannot be blank",code:"blank"}]}]);
 for(const rule of ['@errorMessage(418,"title","bad")','@errorMessage(422,"title","one","blank") @errorMessage(422,"title","two","blank")']){
  const invalid=await load(original.replace(match,rule+'\n op createArticle('));
  assert.equal(invalid.ir,undefined);
 }
});

// GEN-7: a declared body may answer one refusal cause with an explicit shape.
const shaped=(o,cause)=>o.errorBodies?.find(b=>b.cause===cause);
test("shaped refusal bodies reach the IR by cause, with roles, constants and empty bodies",async()=>{
 const {ir,api}=await load(fixture());
 const byName=Object.fromEntries(ir.operations.map(o=>[o.name,o]));
 const rename=byName.renameBookmark;
 assert.deepEqual(rename.errorBodies.map(b=>[b.status,b.cause]),[[400,"validation"],[401,"unauthenticated"],[403,"forbidden"],[403,"owner"],[404,"missing"]]);
 assert.deepEqual(shaped(rename,"owner").fields,[{name:"type",value:"https://problems.example/not-owner"},{name:"title",role:"reason"},
  {name:"status",role:"status"},{name:"detail",role:"message"},{name:"instance",role:"path"}]);
 assert.deepEqual(shaped(rename,"owner").messages,[{key:"detail",message:"Only who saved this bookmark may rename it",code:"owner"}]);
 assert.equal(shaped(rename,"forbidden").messages,undefined,"a cause message stays with its own body");
 assert.deepEqual(shaped(rename,"missing").fields,[],"no body properties: the refusal answers empty");
 assert.deepEqual(shaped(byName.saveBookmark,"validation").messages,[{key:"label",message:"label must have 1 to 80 characters",code:"invalid_format"}]);
 // The S27c error map of another operation is untouched.
 assert.deepEqual(byName.createArticle.errorBodies,[{status:422,envelope:"errors"}]);
 const directory=mkdtempSync(resolve("tests/vnext/.gen7-gen-"));
 try{
  for(const [target,generate] of [["nest",nest],["spring",spring]])generate(structuredClone(ir),structuredClone(api),join(directory,target));
  const manifest=JSON.parse(readFileSync(join(directory,"nest","src/manifest.json"),"utf8"));
  assert.deepEqual(manifest.operations.find(o=>o.name==="renameBookmark").errorBodies,rename.errorBodies);
  const java=readFileSync(join(directory,"spring","src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
  assert.ok(java.includes('new ErrorBody(403,"",List.of(new ErrorMessage("detail","Only who saved this bookmark may rename it","owner")),"owner",List.of(new ErrorField("type",null,"https://problems.example/not-owner"),new ErrorField("title","reason",null)'));
  assert.ok(java.includes('new ErrorBody(404,"",List.of(),"missing",List.of())'));
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test("shaped refusal bodies refuse unknown causes, wrong role types, moved statuses and ambiguity",async()=>{
 const original=fixture();
 const owner='@error @refusal("owner") model ProblemNotOwner {';
 assert.ok(original.includes(owner));
 const cases=[
  ["invalid-refusal-body","unknown cause",original.replace(owner,'@error @refusal("teapot") model ProblemNotOwner {')],
  ["invalid-refusal-body","owner refusal moved to a conflict status",original.replace(/(model ProblemNotOwner \{\s*@statusCode _: )403/,"$1409")],
  ["invalid-refusal-body","missing refusal moved to 400",original.replace('@refusal("missing") model ProblemMissing { @statusCode _: 404; }','@refusal("missing") model ProblemMissing { @statusCode _: 400; }')],
  ["invalid-refusal-body","status role typed as text",original.replace('@errorField("status") status: int32;\n    @errorField("issues")','@errorField("status") status: string;\n    @errorField("issues")')],
  ["invalid-refusal-body","issues outside a validation refusal",original.replace(/(model ProblemForbidden \{[^}]*?)@errorField\("path"\) instance: string;/,'$1@errorField("issues") instance: string[];')],
  ["invalid-refusal-body","a property that is neither role nor constant",original.replace('@error @refusal("missing") model ProblemMissing { @statusCode _: 404; }','@error @refusal("missing") model ProblemMissing { @statusCode _: 404; reason: string; }')],
  ["invalid-refusal-body","one role twice",original.replace(/(model ProblemForbidden \{[^}]*?)@errorField\("path"\) instance: string;/,'$1@errorField("message") instance: string;')],
  ["ambiguous-error-body","an error map and a shaped body for one refusal",original.replace("op saveBookmark(@body input: BookmarkInput):\n      {@statusCode _: 201; @body bookmark: Bookmark;} | ProblemInvalid","op saveBookmark(@body input: BookmarkInput):\n      {@statusCode _: 201; @body bookmark: Bookmark;} | ProblemInvalid | Invalid")],
  ["invalid-error-message","an owner message without its body",original.replace('@errorMessage(403,"detail","Only who saved this bookmark may rename it","owner")','@errorMessage(403,"detail","Only who saved this bookmark may rename it","owner")\n  @errorMessage(401,"detail","Sign in","owner")')],
 ];
 for(const [code,name,source] of cases){
  assert.notEqual(source,original,name+": fixture changed");
  const {ir,program}=await load(source);
  assert.equal(ir,undefined,name);
  assert.ok(program.diagnostics.some(d=>d.code==="protocolia-"+code),name+" is refused as "+code);
 }
});
