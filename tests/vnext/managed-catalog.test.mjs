import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {bindManagedCatalogs,managedCatalogSql,assertManagedCatalogSchema,withoutCatalogs,CATALOG_KINDS,CATALOG_STATUSES,CATALOG_FUNCTION_PATTERNS} from "../../packages/adapters/managed-catalog.mjs";
import {managedContextualPolicySql,bindManagedContextualPolicy} from "../../packages/adapters/managed-contextual-policy.mjs";
import {contextualValue} from "../../packages/adapters/managed-contextual-value.mjs";

// The UC5 hospital, UC9 drug and UC10 ICD-10 catalogs of the composed iTrust2 contract, compiled from source.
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

test("three administered resources bind the catalog families, each on its own entity",()=>{
 const plans=bindManagedCatalogs(built.ir);
 const all=["admin","er","hcp","lab","od","oph","patient"],admin=["admin"];
 const sorted=x=>x.map(l=>[...l].sort((a,b)=>a[0]<b[0]?-1:1));
 assert.deepEqual(sorted(families.map(f=>plans[f].map(p=>[p.operation,p.gate,p.eligible]))),sorted([
  [["createHospital","hospitals.manage",admin],["createDrug","drugs.manage",admin],["createDiagnosisCode","diagnoses.manage",admin]],
  [["viewHospital","hospitals.read",all],["viewDiagnosisCode","diagnoses.read",all]],
  [["listHospitals","hospitals.read",all],["listDrugs","drugs.read",all],["listDiagnosisCodes","diagnoses.read",all]],
  [["editHospital","hospitals.manage",admin],["editDrug","drugs.manage",admin],["editDiagnosisCode","diagnoses.manage",admin]],
  [["deleteHospital","hospitals.manage",admin],["deleteDrug","drugs.manage",admin],["deleteDiagnosisCode","diagnoses.manage",admin]]]));
 assert.deepEqual(plans.catalog_list.map(p=>[p.entity,p.key,p.natural,p.maximum,p.fields.map(f=>f.name)]).sort(),[
  ["DiagnosisCode","id","code",50,["code","description"]],
  ["Drug","id","code",50,["code","name","description"]],
  ["Hospital","code","name",50,["name","address","state","zip"]]]);
 // Reference descriptions use the catalog text bound (iTrust2 drugs allow 1024 characters) and may be empty.
 const create=e=>plans.catalog_create.find(p=>p.entity===e);
 assert.deepEqual(create("Drug").fields.find(f=>f.name==="description"),{name:"description",type:"string",min:0,max:1024});
 assert.equal(create("DiagnosisCode").fields.find(f=>f.name==="code").pattern,"^[A-Za-z][0-9][A-Za-z0-9]([.]|[.][A-Za-z0-9]{1,4})?$");
 assert.ok(withoutCatalogs(built.ir).operations.every(o=>!o.behavior.kind.startsWith("managedCatalog")));
 assert.deepEqual(bindManagedCatalogs({entities:[],operations:[]}),Object.fromEntries(families.map(f=>[f,[]])));
 const policy=bindManagedContextualPolicy(built.ir);
 for(const e of ["Hospital","Drug","DiagnosisCode"])assert.ok(policy.resources.includes(e),e);
 assert.deepEqual(policy.operations.filter(o=>o.family.startsWith("catalog_")).map(o=>o.family+":"+o.operation).sort(),
  families.flatMap(f=>plans[f].map(p=>f+":"+p.operation)).sort());
});

test("each family emits one checked function per operation, one closed audit table and one creation-order index per resource",()=>{
 const {plans}=managedContextualPolicySql(built.ir,built.api);
 for(const f of families){
  const ops=plans[f].map(p=>p.operation);
  const tables=plans[f].filter(p=>p.schema.some(l=>l.startsWith("CREATE TABLE public.protocolia_context_"+f+"_event ")));
  assert.equal(tables.length,1,f+" audit table once");
  assert.match(tables[0].schema.join("\n"),new RegExp("CREATE TABLE public\\.protocolia_context_"+f+"_event .*operation IN \\("+[...ops].sort().map(o=>"'"+o+"'").join(",")+"\\)"));
  for(const p of plans[f]){
   assert.match(p.functionName,new RegExp(CATALOG_FUNCTION_PATTERNS[f]));
   const ddl=p.schema.join("\n");
   assert.match(ddl,new RegExp("REVOKE ALL ON FUNCTION public\\."+p.functionName+"\\(text,jsonb\\) FROM PUBLIC;"));
   assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
   for(const s of CATALOG_STATUSES[f])assert.match(ddl,new RegExp("'status',"+s+"\\b"),f+" "+s);
   assert.equal(/CREATE INDEX pia_catalog_order_/.test(ddl),f==="catalog_create",f+" "+p.operation);
  }
 }
 const by=(f,o)=>plans[f].find(p=>p.operation===o).schema.join("\n");
 assert.match(by("catalog_create","createHospital"),/ON CONFLICT \("name"\) DO NOTHING/);
 assert.match(by("catalog_create","createDrug"),/ON CONFLICT \("code"\) DO NOTHING/);
 assert.match(by("catalog_create","createDrug"),/CREATE INDEX pia_catalog_order_drug ON public\."drug" \("id" COLLATE "C"\)/);
 assert.match(by("catalog_create","createDiagnosisCode"),/BETWEEN 0 AND 250/);
 assert.match(by("catalog_create","createDrug"),/BETWEEN 0 AND 1024/);
 assert.match(by("catalog_edit","editHospital"),/FOR UPDATE[\s\S]*EXCEPTION WHEN unique_violation THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(by("catalog_delete","deleteDrug"),/EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(by("catalog_list","listHospitals"),/COLLATE "C"[\s\S]*LIMIT v_limit\+1/);
 assert.match(by("catalog_list","listDrugs"),/resource_id,operation\) VALUES\([^;]*NULL,'listDrugs'\)/);
});

test("catalog text stays bounded and contextual records keep their own bound",()=>{
 const refuses=(mutate,pattern)=>{const ir=clone();mutate(ir);assert.throws(()=>bindManagedCatalogs(ir),pattern);};
 refuses(ir=>{entity(ir,"Drug").fields.find(f=>f.name==="description").maxLength=1025;},/closed scalar catalog fields/);
 refuses(ir=>{delete entity(ir,"Drug").fields.find(f=>f.name==="description").maxLength;},/closed scalar catalog fields/);
 assert.equal(contextualValue({name:"x",type:"string",required:true,minLength:0,maxLength:501}),null);
 assert.deepEqual(contextualValue({name:"x",type:"string",required:true,minLength:0,maxLength:1024},1024),{name:"x",type:"string",min:0,max:1024});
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
