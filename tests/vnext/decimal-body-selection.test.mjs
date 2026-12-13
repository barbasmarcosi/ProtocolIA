import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {protectedCollectionPlans} from "../../packages/adapters/protected-collection.mjs";
import {selectedReadPlans} from "../../packages/adapters/selected-read.mjs";

async function load(dir,source){
 const temp=source===undefined?undefined:mkdtempSync(resolve("tests/vnext/.s22b-"));
 const path=temp?join(temp,"main.tsp"):resolve(dir,"contracts/main.tsp");
 if(temp)writeFileSync(path,source);
 try{
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{if(temp)rmSync(temp,{recursive:true,force:true});}
}

test("exact decimal leaves and sums travel as text with the field scale",async()=>{
 const {ir,api}=await load("examples/vnext/view-expense-report");
 assert.ok(ir);
 const sql=protectedCollectionPlans(ir).get("reportView").nest;
 assert.match(sql,/'amount',\(t\."amount"\)::text/);
 assert.match(sql,/'total',\(SELECT round\(COALESCE\(SUM\(t\."amount"\),0\),2\)::text FROM "expense" t/);
 assert.match(sql,/'budgets',\(SELECT round\(COALESCE\(SUM\(d\.v\),0\),2\)::text FROM \(SELECT DISTINCT "g_category_code"\."code" AS k,"g_category_code"\."budget" AS v/);
 assert.match(sql,/'categories',\(SELECT count\(DISTINCT t\."category_code"\)::integer/);
 const temp=mkdtempSync(resolve("tests/vnext/.s22b-gen-"));
 try{
  for(const [name,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,name));
   // A decimal total cannot be advertised as a JSON number.
   const bad=structuredClone(api);
   bad.components.schemas.ReportViewBody.properties.total={type:"number"};
   assert.throws(()=>generate(structuredClone(ir),bad,join(temp,"bad-"+name)),/decimal wire shape/);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});

test("a selection reads its criteria from the body of a read-only POST",async()=>{
 const {ir,api}=await load("examples/vnext/selected-customer-orders");
 assert.ok(ir);
 const op=ir.operations.find(o=>o.name==="lookupCustomer");
 assert.equal(op.method,"POST");assert.equal(op.request,"CustomerCriteria");
 assert.equal(op.behavior.select.source,"body");
 assert.equal(selectedReadPlans(ir).get("lookupCustomer").source,"body");
 // The GET selection keeps its IR (no source key).
 assert.equal(ir.operations.find(o=>o.name==="selectCustomer").behavior.select.source,undefined);
 const temp=mkdtempSync(resolve("tests/vnext/.s22b-gen-"));
 try{
  for(const [name,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,name));
   const loose=structuredClone(api);
   loose.components.schemas.CustomerCriteria.properties.last.maxLength=99;
   assert.throws(()=>generate(structuredClone(ir),loose,join(temp,"loose-"+name)),/selection parameter bounds/);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
 const source=readFileSync("examples/vnext/selected-customer-orders/contracts/main.tsp","utf8");
 for(const [from,to] of [
  ['model CustomerCriteria { @minLength(1) @maxLength(20) districtCode:string; @minLength(1) @maxLength(16) last:string; }',
   'model CustomerCriteria { @minLength(1) @maxLength(20) districtCode:string; @minLength(1) @maxLength(16) last:string; extra:string; }'],
  ['op lookupCustomer(@body input:CustomerCriteria)','op lookupCustomer(@body input:CustomerCriteria,@query x:string)']
 ]){
  assert.equal(source.split(from).length,2,from.slice(0,50));
  const {ir:bad,program}=await load(undefined,source.replace(from,to));
  assert.equal(bad,undefined,to.slice(0,60));
  assert.ok(program.diagnostics.some(d=>d.code==="protocolia-invalid-select-one"),program.diagnostics.map(d=>d.code).join(","));
 }
});

test("a nested selected row and its collection share the selection's statement",async()=>{
 const {ir,api}=await load("examples/vnext/selected-customer-orders");
 const plan=selectedReadPlans(ir).get("orderStatus");
 assert.deepEqual(plan.requiredReads,["lines.read","orders.read"]);
 assert.match(plan.nest,/'order',\(SELECT jsonb_build_object\('code',n\."code",'number',n\."number",'lines',\(SELECT COALESCE\(jsonb_agg\(/);
 assert.match(plan.nest,/FROM "order_line" t WHERE t\."order_code" = n\."code"\)\) FROM "order_record" n WHERE n\."customer_code" = s\."code" ORDER BY n\."number" DESC,n\."code" COLLATE "C" ASC LIMIT 1\)/);
 const temp=mkdtempSync(resolve("tests/vnext/.s22b-gen-"));
 try{
  for(const [name,generate] of [["nest",nest],["spring",spring]]){
   generate(structuredClone(ir),structuredClone(api),join(temp,name));
   // The nested row must be declared nullable on the wire.
   const bad=structuredClone(api);
   bad.components.schemas.StatusCustomer.properties.order={$ref:"#/components/schemas/StatusOrder"};
   assert.throws(()=>generate(structuredClone(ir),bad,join(temp,"bad-"+name)),/nested object or null/);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
 const source=readFileSync("examples/vnext/selected-customer-orders/contracts/main.tsp","utf8");
 for(const [from,to] of [
  ['@readCollection("order.lines",','@readCollection("missing.lines",'],
  ['@readNested("order","OrderRecord","customerCode","code,number","number","desc","first")','@readNested("order","OrderRecord","customerCode","code,number","number","desc","median")'],
  ['@readNested("order","OrderRecord","customerCode","code,number","number","desc","first")','@readNested("order","OrderLine","orderCode","code","lineNumber","desc","first")']
 ]){
  assert.equal(source.split(from).length,2,from.slice(0,50));
  const {ir:bad,program}=await load(undefined,source.replace(from,to));
  assert.equal(bad,undefined,to.slice(0,60));
  assert.ok(program.diagnostics.some(d=>d.severity==="error"&&d.code?.startsWith("protocolia-")),program.diagnostics.map(d=>d.code).join(","));
 }
});

test("timestamps and decimals are projected in canonical text forms; nested rows may aggregate",async()=>{
 const {ir}=await load("examples/vnext/view-expense-report");
 const sql=protectedCollectionPlans(ir).get("reportView").nest;
 assert.match(sql,/'filedAt',to_char\(s\."filed_at" AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS\.MS"Z"'\)/);
 assert.match(sql,/'allowance',\(s\."allowance"\)::text/);
 assert.match(sql,/'spentAt',to_char\(t\."spent_at" AT TIME ZONE 'UTC'/);
 assert.match(sql,/'largest',\(SELECT jsonb_build_object\('position',n\."position",'amount',\(n\."amount"\)::text,'label',"n_g_category_code"\."label"\) FROM "expense" n JOIN "category" "n_g_category_code"/);
 assert.match(sql,/ORDER BY n\."amount" DESC,n\."code" COLLATE "C" ASC LIMIT 1\)/);
 const status=selectedReadPlans((await load("examples/vnext/selected-customer-orders")).ir).get("orderStatus");
 assert.match(status.nest,/'lineCount',\(SELECT count\(\*\)::integer FROM "order_line" t WHERE t\."order_code" = n\."code"\)/);
 // A plain protected GET (not planned by the projection profile) cannot publish a decimal root field.
 const source=readFileSync("examples/vnext/view-expense-report/contracts/main.tsp","utf8");
 const from='@route("/api/reports/{code}") @get @behavior("get","Report") @capability("reports.read")';
 assert.equal(source.split(from).length,2);
 const {ir:bad}=await load(undefined,source.replace(from,from.replace('@capability','@readResponse("report","code,allowance") @capability')));
 assert.equal(bad,undefined);
});
