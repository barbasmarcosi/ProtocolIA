import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {validateIr} from "../../scripts/research/project-passport.mjs";
import {assertManagedIdentityLoginSchema} from "../../packages/adapters/managed-identity-plan.mjs";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {resolve,join} from "node:path";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
test("managed identity is preserved by TypeSpec and Passport; both runtimes emit exclusive managed session routing",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/managed-identity-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);
 assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 assert.equal(validateIr(ir),ir);
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=JSON.parse(JSON.stringify(out.document));
 assert.equal(assertManagedIdentityLoginSchema(ir,api).roles.length,7);
 const dir=mkdtempSync(join(tmpdir(),"pia-managed-"));
 try{
   nest(ir,api,join(dir,"nest"));spring(ir,api,join(dir,"spring"));
   const nd=readFileSync(join(dir,"nest/src/schema.sql"),"utf8");
   const sd=readFileSync(join(dir,"spring/src/main/resources/db/migration/V1__contract_baseline.sql"),"utf8");
   for(const ddl of [nd,sd]){assert.match(ddl,/pia_managed_login/);assert.match(ddl,/pia_managed_access/);assert.match(ddl,/pia_managed_provision/);}
   assert.equal(JSON.parse(readFileSync(join(dir,"nest/src/manifest.json"),"utf8")).managedIdentity.passwordMin,6);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
