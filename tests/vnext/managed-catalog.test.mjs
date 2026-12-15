import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {bindManagedCatalogs,managedCatalogSql,assertManagedCatalogSchema,withoutCatalogs,CATALOG_KINDS,CATALOG_STATUSES,CATALOG_FUNCTION_PATTERNS} from "../../packages/adapters/managed-catalog.mjs";
import {managedContextualPolicySql,bindManagedContextualPolicy} from "../../packages/adapters/managed-contextual-policy.mjs";

// The UC5 hospital catalog of the composed iTrust2 contract, compiled from source.
const root="examples/vnext/itrust-composed";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
const compile=(src,diagnostic)=>{
 const tmp=mkdtempSync(join("examples/vnext",".catalog-"));
 try{
  cpSync(join(root,"contracts"),join(tmp,"contracts"),{recursive:true});
  cpSync(join(root,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
  writeFileSync(join(tmp,"contracts/main.tsp"),src);
  const r=spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),["compile",tmp],{encoding:"utf8",timeout:120000});
  const log=(r.stdout??"")+(r.stderr??"");
  if(diagnostic){assert.notEqual(r.status,0,log);assert.match(log,diagnostic);return;}
  assert.equal(r.status,0,log);
  const load=f=>JSON.parse(readFileSync(join(tmp,"tsp-output",f),"utf8"));
  return {ir:load("@protocolia/compiler/ir.json"),api:load("@typespec/openapi3/openapi.json")};
 }finally{rmSync(tmp,{recursive:true,force:true});}
};
const built=compile(source);
const clone=()=>structuredClone(built.ir);
const op=(ir,name)=>ir.operations.find(o=>o.name===name);
const entity=(ir,name)=>ir.entities.find(e=>e.name===name);
const families=Object.keys(CATALOG_KINDS);

test("the hospital catalog binds five families on one administered resource",()=>{
 const plans=bindManagedCatalogs(built.ir);
 assert.deepEqual(families.map(f=>plans[f].map(p=>[p.operation,p.gate,p.eligible])),[
  [["createHospital","hospitals.manage",["admin"]]],[["viewHospital","hospitals.read",["admin","hcp","patient"]]],
  [["listHospitals","hospitals.read",["admin","hcp","patient"]]],[["editHospital","hospitals.manage",["admin"]]],[["deleteHospital","hospitals.manage",["admin"]]]]);
 const p=plans.catalog_list[0];
 assert.deepEqual([p.entity,p.key,p.natural,p.maximum,p.fields.map(f=>f.name)],["Hospital","code","name",50,["name","address","state","zip"]]);
 assert.ok(withoutCatalogs(built.ir).operations.every(o=>!o.behavior.kind.startsWith("managedCatalog")));
 assert.deepEqual(bindManagedCatalogs({entities:[],operations:[]}),Object.fromEntries(families.map(f=>[f,[]])));
 const policy=bindManagedContextualPolicy(built.ir);
 assert.ok(policy.resources.includes("Hospital"));
 assert.deepEqual(policy.operations.filter(o=>o.family.startsWith("catalog_")).map(o=>o.family+":"+o.operation),
  ["catalog_create:createHospital","catalog_view:viewHospital","catalog_list:listHospitals","catalog_edit:editHospital","catalog_delete:deleteHospital"]);
});

test("each family emits one checked function, its own closed audit table and the creation-order index",()=>{
 const {plans}=managedContextualPolicySql(built.ir,built.api);
 for(const f of families){
  const [p]=plans[f];
  assert.match(p.functionName,new RegExp(CATALOG_FUNCTION_PATTERNS[f]));
  const ddl=p.schema.join("\n");
  assert.match(ddl,new RegExp("CREATE TABLE public\\.protocolia_context_"+f+"_event .*operation IN \\('"+p.operation+"'\\)"));
  assert.match(ddl,new RegExp("REVOKE ALL ON FUNCTION public\\."+p.functionName+"\\(text,jsonb\\) FROM PUBLIC;"));
  assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
  assert.match(ddl,/RETURN jsonb_build_object\('status',401\)/);
  assert.match(ddl,/RETURN jsonb_build_object\('status',403\)/);
  for(const s of CATALOG_STATUSES[f])assert.match(ddl,new RegExp("'status',"+s+"\\b"),f+" "+s);
  assert.equal(/CREATE INDEX pia_catalog_order_hospital/.test(ddl),f==="catalog_create");
 }
 assert.match(plans.catalog_create[0].schema.join("\n"),/ON CONFLICT \("name"\) DO NOTHING/);
 assert.match(plans.catalog_edit[0].schema.join("\n"),/FOR UPDATE[\s\S]*EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(plans.catalog_delete[0].schema.join("\n"),/EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(plans.catalog_list[0].schema.join("\n"),/COLLATE "C"[\s\S]*LIMIT v_limit\+1/);
 assert.match(plans.catalog_list[0].schema.join("\n"),/resource_id,operation\) VALUES\([^;]*NULL,'listHospitals'\)/);
});

test("catalog bindings refuse open or borrowed shapes",()=>{
 const refuses=(mutate,pattern)=>{const ir=clone();mutate(ir);assert.throws(()=>bindManagedCatalogs(ir),pattern);};
 refuses(ir=>{op(ir,"viewHospital").capability="public";},/held protected authority/);
 refuses(ir=>{op(ir,"viewHospital").capability="nobody.holds";},/undeclared application grant/);
 refuses(ir=>{op(ir,"listHospitals").managedCatalog.maximum=101;},/bounded list maximum/);
 refuses(ir=>{op(ir,"listHospitals").managedCatalog.maximum=0;},/bounded list maximum/);
 refuses(ir=>{op(ir,"viewHospital").managedCatalog.extra=true;},/closed descriptor/);
 refuses(ir=>{op(ir,"viewHospital").managedCatalog.operation="listHospitals";},/exact catalog operation binding/);
 refuses(ir=>{op(ir,"viewHospital").statuses=[200,400,401,403];},/closed protected catalog_view/);
 refuses(ir=>{op(ir,"viewHospital").path="/api/_protocolia/hospitals";},/closed protected catalog_view/);
 refuses(ir=>{op(ir,"viewHospital").method="GET";},/closed protected catalog_view/);
 refuses(ir=>{ir.operations=ir.operations.filter(o=>o.name!=="createHospital");},/created through its own operation/);
 refuses(ir=>{ir.operations.push({...structuredClone(op(ir,"viewHospital")),name:"viewHospitalAgain",path:"/api/hospitals/again",managedCatalog:{entity:"Hospital",operation:"viewHospitalAgain"}});},/one catalog_view operation/);
 refuses(ir=>{entity(ir,"Hospital").fields.find(f=>f.name==="name").unique=false;},/exactly one unique natural key/);
 refuses(ir=>{entity(ir,"Hospital").fields.find(f=>f.name==="zip").unique=true;},/exactly one unique natural key/);
 refuses(ir=>{entity(ir,"Hospital").fields.find(f=>f.name==="address").reference={target:"Identity",onDelete:"restrict"};},/references nothing/);
 refuses(ir=>{entity(ir,"Hospital").fields.find(f=>f.name==="code").minLength=1;},/opaque catalog identity/);
 refuses(ir=>{entity(ir,"Hospital").fields=entity(ir,"Hospital").fields.slice(0,1);},/bounded catalog resource/);
 refuses(ir=>{const v=op(ir,"viewHospital");v.managedCatalog.entity="Identity";v.entity="Identity";},/identity operation bypass/);
});

test("the OpenAPI document must state each family's exact DTO",()=>{
 const refuses=(mutate,family,name,pattern)=>{const api=structuredClone(built.api);mutate(api);assert.throws(()=>assertManagedCatalogSchema(family)(built.ir,name,api),pattern);};
 const schemas=api=>api.components.schemas;
 for(const [f,name] of [["catalog_create","createHospital"],["catalog_view","viewHospital"],["catalog_list","listHospitals"],["catalog_edit","editHospital"],["catalog_delete","deleteHospital"]])
  assert.equal(assertManagedCatalogSchema(f)(built.ir,name,built.api).operation,name);
 refuses(api=>{schemas(api).HospitalWindow.properties.limit.maximum=100;},"catalog_list","listHospitals",/bounded list window/);
 refuses(api=>{schemas(api).HospitalPage.properties.records.maxItems=51;},"catalog_list","listHospitals",/bounded catalog page/);
 refuses(api=>{delete schemas(api).HospitalSelector.properties.target.pattern;},"catalog_view","viewHospital",/opaque catalog selector/);
 refuses(api=>{schemas(api).HospitalValues.properties.zip.maxLength=12;},"catalog_create","createHospital",/exact catalog field zip/);
 refuses(api=>{schemas(api).HospitalRecord.properties.extra={type:"string"};},"catalog_view","viewHospital",/closed catalog_view DTO/);
 refuses(api=>{schemas(api).HospitalEdit.required=["target","values"];},"catalog_edit","editHospital",/closed catalog_edit DTO/);
 refuses(api=>{api.paths["/api/hospitals/delete"].post.responses["204"]={content:{"application/json":{schema:{type:"object"}}}};},"catalog_delete","deleteHospital",/empty delete answer/);
 refuses(api=>{delete api.paths["/api/hospitals/view"].post.responses["404"];},"catalog_view","viewHospital",/closed catalog_view HTTP schema/);
});

test("the compiler refuses catalog metadata on another behavior and open catalog operations",()=>{
 compile(source.replace('@route("/api/hospitals/view") @post @behavior("managedCatalogView","Hospital")','@route("/api/hospitals/view") @post @behavior("managedContextProfile","Hospital")'),/protocolia-invalid-account-operation/);
 compile(source.replace('@route("/api/hospitals/view") @post @behavior("managedCatalogView","Hospital") @capability("hospitals.read")','@route("/api/hospitals/view") @post @behavior("managedCatalogView","Hospital") @capability("public")'),/protocolia-public-write/);
 compile(source.replace("op deleteHospital(@body input:HospitalDelete):{@statusCode _:204;}|","op deleteHospital(@body input:HospitalDelete):HospitalRecord|"),/closed catalog operation/);
});

test("SQL for a family is emitted only for a bound operation",()=>{
 assert.throws(()=>managedCatalogSql(built.ir,"catalog_view","createHospital"),/unbound catalog_view/);
 assert.throws(()=>managedCatalogSql({entities:[],operations:[]},"catalog_view","viewHospital"),/unbound catalog_view/);
});
