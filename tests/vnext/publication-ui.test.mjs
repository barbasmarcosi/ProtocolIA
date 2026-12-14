import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {publicationUiManifest,publicationPagePaths} from "../../packages/adapters/publication-ui.mjs";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {resolve,join} from "node:path";
test("public publication plan is opt-in, binds reviewed fields and rejects unsafe page paths",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/realworld-composed/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,JSON.stringify(program.diagnostics.map(d=>d.message)));
 const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=result.document,p=publicationUiManifest(ir,api);
 assert.equal(p.operations.detail.path,"/api/articles/{slug}");
 assert.deepEqual(p.filters,{tag:"tag",author:"author",favorited:"favorited"});
 assert.ok(p.signupFields.includes("password"));
 assert.equal(publicationPagePaths(p).length,9);
 assert.equal(p.pageSize,10);
 assert.equal(p.child.maxLength,16000);
 for(const pageSize of [0,51,1.5,NaN,undefined]){const bad=structuredClone(ir);bad.operations.find(o=>o.uiPublication).uiPublication.pageSize=pageSize;assert.throws(()=>publicationUiManifest(bad),/Invalid publication UI/);}
 const different=structuredClone(ir);different.operations.find(o=>o.uiPublication).uiPublication.pageSize=7;assert.equal(publicationUiManifest(different).pageSize,7);
 const plain=structuredClone(ir);delete plain.operations.find(o=>o.uiPublication).uiPublication;
 assert.equal(publicationUiManifest(plain),null);
 const renamed=structuredClone(ir),m=renamed.operations.find(o=>o.uiPublication).uiPublication;m.brand="Journal";m.routes[5]="/entry/{key}";
 assert.equal(publicationUiManifest(renamed).routes.detail,"/entry/{key}");
 for(const route of ["/api/{key}","/assets/{key}","/health","/profile/{key}","/article/{key}/../x"]){const bad=structuredClone(ir);bad.operations.find(o=>o.uiPublication).uiPublication.routes[5]=route;assert.throws(()=>publicationUiManifest(bad),/Invalid publication UI/);}
 const dir=mkdtempSync(resolve("tests/vnext/.publication-"));
 try{
  for(const [target,generate,manifest] of [["nest",nest,"dist/static/protocolia-ui.json"],["spring",spring,"src/main/resources/static/protocolia-ui.json"]]){
   const root=join(dir,target);generate(structuredClone(ir),structuredClone(api),root);
   const emitted=JSON.parse(readFileSync(join(root,manifest),"utf8"));
   assert.deepEqual(emitted.publication,p);
   assert.deepEqual(JSON.parse(readFileSync(join(root,"web/src/publication-plan.json"),"utf8")),p);
   assert.match(readFileSync(join(root,"web/src/main.jsx"),"utf8"),/PublicationApp/);
   assert.ok(readFileSync(join(root,"web/src/PublicationApp.jsx"),"utf8").includes("p.operations"));
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
