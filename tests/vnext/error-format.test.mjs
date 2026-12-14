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
  assert.ok(java.includes('java.util.Map.entry("createArticle",List.of(new ErrorBody(422,"errors",List.of())))'),"spring publishes the declared body");
  assert.equal((java.match(/new ErrorBody\(/g)??[]).length,1,"spring publishes no other declared body");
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
