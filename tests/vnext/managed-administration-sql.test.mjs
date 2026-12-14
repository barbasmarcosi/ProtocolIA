import test from "node:test";
import assert from "node:assert/strict";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {managedAdministrationSql} from "../../packages/adapters/managed-administration-sql.mjs";
import {resolve} from "node:path";
test("admin lifecycle SQL is bound to declared roles and never publishes credentials",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/managed-identity-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir);
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=JSON.parse(JSON.stringify(out.document));
 const p=managedAdministrationSql(ir,api),ddl=p.schema.join("\n");
 assert.equal(p.readiness,"internal-only");
 assert.equal(p.directoryMax,100);
 assert.equal((ddl.match(/decision:=public\.pia_managed_access/g)||[]).length,4);
 assert.equal((ddl.match(/\? 'accounts\.manage'/g)||[]).length,4);
 assert.match(ddl,/jsonb_build_object\('code',i\."code",'mid',i\."mid",'role',i\."role",'enabled',i\."enabled"\)/);
 assert.doesNotMatch(ddl,/password_hash|SELECT \*|SECURITY DEFINER/);
 assert.match(ddl,/ORDER BY i\."code" LIMIT p_limit\+1/);
 assert.match(ddl,/pg_advisory_xact_lock\(137173,427\)/);
 assert.match(ddl,/DELETE FROM public\.protocolia_auth_attempt WHERE subject_kind='account'/);
 assert.match(ddl,/REVOKE ALL ON FUNCTION public\.pia_managed_admin_view/);
 assert.throws(()=>{ir.operations=ir.operations.filter(o=>o.behavior.kind!=="managedProvision"&&o.behavior.kind!=="managedLogout");managedAdministrationSql(ir,api);},/provision\/logout pair/);
});

test("explicit managed administration contract binds the complete closed four-operation surface",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/managed-administration-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
 const api=JSON.parse(JSON.stringify(out.document));
 const {assertManagedIdentityLoginSchema}=await import("../../packages/adapters/managed-identity-plan.mjs");
 const {validateIr}=await import("../../scripts/research/project-passport.mjs");
 assert.equal(validateIr(ir),ir);
 const p=assertManagedIdentityLoginSchema(ir,api);
 assert.deepEqual(Object.keys(p.adminOperations).sort(),["managedAdminDelete","managedAdminList","managedAdminUpdate","managedAdminView"]);
 for(const mutate of [i=>i.operations=i.operations.filter(o=>o.behavior.kind!=="managedAdminList"),i=>i.operations.find(o=>o.behavior.kind==="managedAdminDelete").capability="identity.patient",i=>i.operations.find(o=>o.behavior.kind==="managedAdminView").path="/api/{mid}"]){
  const copy=JSON.parse(JSON.stringify(ir));
  mutate(copy);
  assert.throws(()=>assertManagedIdentityLoginSchema(copy,api),/Unsupported/);
 }
});

test("both targets emit the managed administration candidate with explicit SQL and no public CRUD",async()=>{
 const program=await compile(NodeHost,resolve("examples/vnext/managed-administration-candidate/contracts/main.tsp"),{noEmit:true});
 const ir=compileDomain(program);assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
 const [out]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});const api=JSON.parse(JSON.stringify(out.document));
 const {generate:nest}=await import("../../packages/adapters/nest/generate.mjs");
 const {generate:spring}=await import("../../packages/adapters/modular/generate.mjs");
 const {mkdtempSync,readFileSync,rmSync}=await import("node:fs");const {tmpdir}=await import("node:os");const {join}=await import("node:path");
 const dir=mkdtempSync(join(tmpdir(),"pia-managed-admin-"));
 try{
   nest(ir,api,join(dir,"nest"));spring(ir,api,join(dir,"spring"));
   for(const file of ["nest/src/schema.sql","spring/src/main/resources/db/migration/V1__contract_baseline.sql"]){
     const ddl=readFileSync(join(dir,file),"utf8");
     for(const kind of ["view","list","update","delete"])assert.match(ddl,new RegExp("CREATE FUNCTION public.pia_managed_admin_"+kind));
   }
   assert.ok(!ir.operations.some(o=>["create","get","listPage","delete"].includes(o.behavior.kind)));
 }finally{rmSync(dir,{recursive:true,force:true});}
});
