import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {selectedReadPlans,selectedReadIndexes,rankedIdentitySelection} from "../../packages/adapters/selected-read.mjs";
import {bindProtectedCollections} from "../../packages/adapters/protected-collection.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

const text=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",minLength:1,maxLength:20,...extra});
function example(){
 const entities=[
  {name:"Customer",publicIdentity:"code",fields:[text("code"),text("district"),text("last"),text("first")]},
  {name:"Purchase",publicIdentity:"code",fields:[text("code"),text("customerCode",{reference:{target:"Customer",onDelete:"restrict"}}),{name:"number",type:"int32",required:true,nullable:false,unique:false,min:1,max:1000}]},
  {name:"Line",publicIdentity:"code",maxCardinality:{maximum:15,scope:"purchaseCode"},fields:[text("code"),text("purchaseCode",{reference:{target:"Purchase",onDelete:"restrict"}}),{name:"position",type:"int32",required:true,nullable:false,unique:false,min:1,max:15}]}];
 const operations=entities.flatMap(e=>["get","listPage","create"].map(kind=>({name:e.name+kind,entity:e.name,method:kind==="create"?"POST":"GET",
  path:"/api/"+e.name.toLowerCase()+(kind==="get"?"/{code}":""),capability:e.name.toLowerCase()+(kind==="create"?".write":".read"),behavior:{kind},
  statuses:kind==="get"?[200,400,401,403,404]:kind==="create"?[201,400,401,403,409]:[200,400,401,403]})));
 operations.push({name:"health",entity:"Customer",method:"GET",path:"/health",capability:"public",behavior:{kind:"health"},statuses:[200]});
 operations.push({name:"pickCustomer",entity:"Customer",method:"GET",path:"/api/pick-customer",capability:"customer.read",
  behavior:{kind:"selectOne",select:{criteria:[{parameter:"district",field:"district"},{parameter:"last",field:"last"}],order:{field:"first",direction:"asc"},position:"lowerMedian"}},
  responseMapping:{envelope:"customer",fields:["code","first"]},statuses:[200,400,401,403,404]});
 operations.push({name:"latestPurchase",entity:"Purchase",method:"GET",path:"/api/latest-purchase",capability:"purchase.read",
  behavior:{kind:"selectOne",select:{criteria:[{parameter:"customerCode",field:"customerCode"}],order:{field:"number",direction:"desc"},position:"first"}},
  responseMapping:{envelope:"purchase",fields:["code","number"],collections:[{name:"lines",child:"Line",reference:"purchaseCode",fields:["code","position"],order:{field:"position",direction:"asc"}}]},
  statuses:[200,400,401,403,404]});
 const ir={irVersion:"vnext-a0.1",namespace:"Test",entities,operations};
 bindProtectedCollections(ir);
 return ir;
}
const op=(ir,name)=>ir.operations.find(o=>o.name===name);

test("plans one snapshot statement: candidates, count and the positioned row",()=>{
 const plans=selectedReadPlans(example());
 const pick=plans.get("pickCustomer"),latest=plans.get("latestPurchase");
 assert.match(pick.nest,/row_number\(\) OVER \(ORDER BY s\."first" COLLATE "C" ASC,s\."code" COLLATE "C" ASC\)/);
 assert.match(pick.nest,/count\(\*\) OVER \(\)/);
 assert.match(pick.nest,/WHERE s\."district" = \$1 AND s\."last" = \$2\)/);
 assert.ok(pick.nest.endsWith("WHERE s.pia_selection_row = (s.pia_selection_count+1)/2"));
 assert.match(pick.spring,/s\."district" = :district AND s\."last" = :last/);
 assert.deepEqual(pick.parameters,[{name:"district",type:"string",minLength:1,maxLength:20},{name:"last",type:"string",minLength:1,maxLength:20}]);
 assert.deepEqual(pick.requiredReads,[]);
 assert.match(latest.nest,/ORDER BY s\."number" DESC,s\."code" COLLATE "C" ASC/);
 assert.ok(latest.nest.endsWith("WHERE s.pia_selection_row = 1"));
 assert.match(latest.nest,/jsonb_agg\(.*ORDER BY t\."position" ASC,t\."code" COLLATE "C" ASC\)/);
 assert.deepEqual(latest.requiredReads,["line.read"]);
 assert.doesNotMatch(latest.nest,/;|LIMIT|OFFSET/);
 for(const [position,expr] of [["first","1"],["last","s.pia_selection_count"],["only","1"]]){
  const ir=example();op(ir,"pickCustomer").behavior.select.position=position;
  if(position==="only")op(ir,"pickCustomer").statuses.push(409);
  assert.ok(selectedReadPlans(ir).get("pickCustomer").nest.endsWith("= "+expr));
 }
 assert.doesNotThrow(()=>validateIr(example()));
});

test("rejects selections that widen authority, visibility or shape",()=>{
 for(const mutate of [
  i=>op(i,"pickCustomer").capability="public",
  i=>op(i,"pickCustomer").capability="other.read",
  i=>op(i,"pickCustomer").path="/api/pick/{code}",
  i=>op(i,"pickCustomer").statuses=[200,400,401,403],
  i=>op(i,"pickCustomer").behavior.select.position="only",
  i=>op(i,"pickCustomer").behavior.select.position="median",
  i=>op(i,"pickCustomer").behavior.select.order.direction="sideways",
  i=>op(i,"pickCustomer").behavior.select.order.field="missing",
  i=>op(i,"pickCustomer").behavior.select.criteria.push({parameter:"missing",field:"missing"}),
  i=>op(i,"pickCustomer").behavior.select.criteria.push({parameter:"last",field:"last"}),
  i=>op(i,"pickCustomer").behavior.select.criteria[0].field="missing.district",
  i=>op(i,"pickCustomer").behavior.select.criteria[0].parameter="1bad",
  i=>op(i,"pickCustomer").behavior.select.criteria=[],
  i=>{op(i,"pickCustomer").behavior.select.criteria=["code","district","last","first","code"].map(n=>({parameter:n,field:n}));},
  i=>op(i,"pickCustomer").behavior.extra=true,
  i=>op(i,"pickCustomer").responseMapping.count="total",
  i=>op(i,"pickCustomer").responseMapping.fields.push("secret"),
  i=>i.entities[0].fields[2].nullable=true,
  i=>i.entities[0].fields.push({...text("owner"),ownerManaged:true}),
  i=>i.entities[0].fields[1].readCapability="district.read",
  i=>op(i,"Customercreate").capability="customer.write.tenant",
  i=>op(i,"Customerget").capability="different.read",
  i=>op(i,"latestPurchase").responseMapping.collections[0].requiredRead="public",
  i=>op(i,"latestPurchase").responseMapping.collections[0].order.field="code",
  i=>i.entities[2].fields.push({...text("note"),readCapability:"line.note"}),
  i=>i.entities[0].futurePolicy=true
 ]){
  const ir=example();mutate(ir);
  assert.throws(()=>selectedReadPlans(ir),/Unsupported (selected read|protected collection)/);
 }
});

for(const [domain,position] of [["customer-orders","lowerMedian"],["machine-work","last"]]){
 test("S22 source compiles to both generated targets: "+domain,async()=>{
  const program=await compile(NodeHost,resolve("examples/vnext/selected-"+domain,"contracts/main.tsp"),{noEmit:true});
  const ir=compileDomain(program);
  assert.ok(ir,program.diagnostics.map(d=>d.code+" "+d.message).join("\n"));
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  assert.deepEqual(result.diagnostics.filter(d=>d.severity==="error"),[]);
  assert.ok(ir.operations.some(o=>o.behavior.kind==="selectOne"&&o.behavior.select.position===position));
  assert.equal(validateIr(ir),ir);
  const temp=mkdtempSync(resolve("tests/vnext/.s22-"));
  try{
   for(const [name,generate] of [["nest",nest],["spring",spring]]){
    const out=join(temp,name);generate(structuredClone(ir),structuredClone(result.document),out);
    if(name==="nest"){
     const manifest=JSON.parse(readFileSync(join(out,"src/manifest.json"),"utf8"));
     assert.ok(manifest.operations.filter(o=>o.kind==="selectOne").every(o=>o.selectedRead?.alternatives.length===1&&o.selectedRead.alternatives.every(a=>a.sql.includes("pia_selection_row"))));
    }else assert.match(readFileSync(join(out,"src/main/java/dev/protocolia/modular/Manifest.java"),"utf8"),/SELECTED_READS=java\.util\.Map\.ofEntries\(java\.util\.Map\.entry/);
    // OpenAPI cannot advertise wider criterion bounds than the server enforces.
    const api=structuredClone(result.document);
    const selection=ir.operations.find(o=>o.behavior.kind==="selectOne");
    api.paths[selection.path].get.parameters[0].schema.maxLength=999;
    assert.throws(()=>generate(structuredClone(ir),api,join(temp,"bad-"+name)),/selection parameter bounds/);
   }
  }finally{rmSync(temp,{recursive:true,force:true});}
 });
}

test("S22 compiler rejects invalid selections before emitting IR",async()=>{
 const source=readFileSync("examples/vnext/selected-customer-orders/contracts/main.tsp","utf8");
 const temp=mkdtempSync(resolve("tests/vnext/.s22-negative-"));
 try{
  for(const [from,to] of [
   ['@get @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")','@get @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","median")'],
   ['@get @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")','@get @behavior("selectOne","Customer") @selectOne("districtCode,missing","first","asc","lowerMedian")'],
   ['@get @behavior("selectOne","Customer") @selectOne("districtCode,last","first","asc","lowerMedian")','@get @behavior("selectOne","Customer") @selectOne("districtCode,last","nickname","asc","lowerMedian")'],
   ['@query @minLength(1) @maxLength(16) last:string):CustomerSelectionResponse','@query @minLength(1) @maxLength(16) last?:string):CustomerSelectionResponse'],
   ['@readResponse("customer","code,first,last") @capability("customers.read")\n op selectCustomer','@readResponse("customer","code,first,last") @capability("public")\n op selectCustomer'],
   ['@route("/api/customer-selection")','@route("/api/customer-selection/{districtCode}")'],
   ['Conflict|Unauthorized|Forbidden;\n\n @entity model OrderRecord','Unauthorized|Forbidden;\n\n @entity model OrderRecord']
  ]){
   assert.equal(source.split(from).length,2,from);
   const path=join(temp,"main.tsp");writeFileSync(path,source.replace(from,to));
   const program=await compile(NodeHost,path,{noEmit:true});
   assert.equal(compileDomain(program),undefined,to);
   assert.ok(program.diagnostics.some(d=>d.severity==="error"&&(d.code?.startsWith("protocolia-")||d.code?.startsWith("@typespec/http"))),program.diagnostics.map(d=>d.code).join(","));
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("indexes criteria, order and identity once per distinct selection",()=>{
 const ir=example();
 assert.deepEqual(selectedReadIndexes(ir),[
  'CREATE INDEX pia_selection_0 ON "purchase" ("customer_code","number","code" COLLATE "C");',
  'CREATE INDEX pia_selection_1 ON "customer" ("district","last","first" COLLATE "C","code" COLLATE "C");']);
});

test("ranked key resolution reuses read criteria and carries explicit transaction requirements",()=>{
 const ir=example(),sel=op(ir,"pickCustomer").behavior.select;
 const projection=selectedReadPlans(ir).get("pickCustomer"),key=rankedIdentitySelection(ir,"Customer",sel);
 assert.equal(key.nest.split(" SELECT s.\"code\" AS identity")[0],projection.nest.split(" SELECT jsonb_build_object")[0]);
 assert.match(key.nest,/SELECT s\."code" AS identity,s\.pia_selection_count AS matched/);
 assert.deepEqual(key.requiredReads,["customer.read"]);
 assert.deepEqual(key.transaction,{isolation:"serializable",retry:"entire-transaction",onMissing:404});
 assert.doesNotMatch(key.nest,/UPDATE|INSERT|DELETE|FOR UPDATE|;|jsonb_build_object/);
 const only=rankedIdentitySelection(ir,"Customer",{...sel,position:"only"});
 assert.equal(only.transaction.onAmbiguous,409);
 const unsafe=structuredClone(ir);unsafe.entities[0].fields[1].ownerManaged=true;
 assert.throws(()=>rankedIdentitySelection(unsafe,"Customer",sel),/Unsupported/);
 const contextual=structuredClone(ir);contextual.operations.push({behavior:{kind:"atomicCommand"}});
 assert.throws(()=>rankedIdentitySelection(contextual,"Customer",sel),/contextual authority/);
});
