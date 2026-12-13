import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {selectedReadPlans} from "../../packages/adapters/selected-read.mjs";
import {validateIr} from "../../scripts/research/project-passport.mjs";

// S27: alternative criteria sets, a response rooted at a nested read and
// optional values omitted when absent, validated against the external shape.
async function load(source){
 const temp=mkdtempSync(resolve("tests/vnext/.s27-"));
 try{
  const path=join(temp,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  return {ir,program,api:result.document};
 }finally{rmSync(temp,{recursive:true,force:true});}
}
const tpcc=readFileSync("examples/vnext/tpcc-order-status/contracts/main.tsp","utf8");
const tickets=readFileSync("examples/vnext/selected-ticket-status/contracts/main.tsp","utf8");
const generateBoth=async(ir,api)=>{
 const temp=mkdtempSync(resolve("tests/vnext/.s27-gen-"));
 try{for(const [name,generate] of [["nest",nest],["spring",spring]])generate(structuredClone(ir),structuredClone(api),join(temp,name));}
 finally{rmSync(temp,{recursive:true,force:true});}
};

test("TPC-C 2.6: two body alternatives, a response rooted at the latest order, optional keys omitted",async()=>{
 const {ir,api}=await load(tpcc);
 assert.ok(ir);
 const op=ir.operations.find(o=>o.name==="orderStatus");
 assert.deepEqual(op.behavior.alternatives.map(a=>[a.criteria.map(c=>c.parameter+"="+c.field).join(","),a.order.field,a.position,a.source]),[
  ["warehouse=district.warehouse,district=district.districtNumber,customerNumber=customerNumber","customerNumber","only","body"],
  ["warehouse=district.warehouse,district=district.districtNumber,lastName=lastName","firstName","lowerMedian","body"]]);
 assert.equal(op.responseMapping.root,"order");
 assert.deepEqual(op.responseMapping.omitWhenNull,["order.carrier","order.lines.deliveryAt"]);
 // The external route and models are unchanged: POST, the same body and result.
 assert.deepEqual([op.method,op.path,op.request],["POST","/api/order-status","CustomerSelection"]);
 const plan=selectedReadPlans(ir).get("orderStatus");
 assert.deepEqual([plan.source,plan.shared.sort(),plan.alternatives.length],["body",["district","warehouse"],2]);
 assert.deepEqual(plan.requiredReads,["districts.read","order-lines.read","orders.read"]);
 for(const a of plan.alternatives){
  assert.match(a.nest,/WHERE q\.result IS NOT NULL$/);
  assert.match(a.nest,/jsonb_build_object\('order',pia_root\.r - 'lines' - 'total','lines',pia_root\.r -> 'lines','total',pia_root\.r -> 'total'\)/);
  assert.match(a.nest,/jsonb_strip_nulls\(jsonb_build_object\('carrier',/);
 }
 assert.equal(validateIr(ir),ir);
 await generateBoth(ir,api);
});

test("help desk: three query alternatives with one shared parameter",async()=>{
 const {ir,api}=await load(tickets);
 const op=ir.operations.find(o=>o.name==="ticketStatus");
 assert.deepEqual(op.behavior.alternatives.map(a=>a.criteria.map(c=>c.parameter).join(",")+":"+a.position),["region,accountNumber:only","region,email:only","region,surname:first"]);
 assert.deepEqual(op.responseMapping.omitWhenNull,["ticket.closedAt","ticket.notes.author"]);
 const plan=selectedReadPlans(ir).get("ticketStatus");
 assert.deepEqual([plan.source,plan.shared],["query",["region"]]);
 assert.equal(validateIr(ir),ir);
 await generateBoth(ir,api);
});

test("single selections keep their IR, plan and SQL",async()=>{
 const {ir}=await load(readFileSync("examples/vnext/selected-customer-orders/contracts/main.tsp","utf8"));
 for(const op of ir.operations.filter(o=>o.behavior.kind==="selectOne")){
  assert.equal(op.behavior.alternatives,undefined);
  assert.equal(op.responseMapping.root,undefined);
  assert.equal(op.responseMapping.omitWhenNull,undefined);
  const plan=selectedReadPlans(ir).get(op.name);
  assert.equal(plan.alternatives.length,1);
  assert.equal(plan.nest,plan.alternatives[0].nest);
  assert.doesNotMatch(plan.nest,/pia_root|IS NOT NULL/);
 }
});

test("refuses ambiguous alternatives and misdeclared roots",async()=>{
 const sel='@selectOne("warehouse=district.warehouse,district=district.districtNumber,customerNumber","customerNumber","asc","only")';
 const byName='@selectOne("warehouse=district.warehouse,district=district.districtNumber,lastName","firstName","asc","lowerMedian")';
 const cases=[
  [byName,sel],                                                                                   // the same parameter set twice
  ["customerNumber?:int32;lastName?:string;","customerNumber:int32;lastName?:string;"],           // a non-shared parameter required
  ["model CustomerSelection {warehouse:string;","model CustomerSelection {warehouse?:string;"],   // a shared parameter optional
  [byName,'@selectOne("warehouse=district.warehouse,district=customerNumber,lastName","firstName","asc","lowerMedian")'], // one name, two fields
  ['@readResponse("customer","code")','@readResponse("customer","code,firstName")'],             // a rooted read publishes the anchor
  ['@readRoot("order")','@readRoot("lines")'],                                                     // not a nested read
  ["model OrderResult {order:OrderRecord;lines:OrderLine[];@encode(string) total:decimal;}","model OrderResult {order:OrderRecord;lines:OrderLine[];}"], // aggregate missing on the wire
  ["model OrderResult {order:OrderRecord;","model OrderResult {order:OrderRecord|null;"],          // a rooted read is never null: 404
  ["|Invalid|Missing|Conflict|Unauthenticated|Forbidden;\n @route(\"/health\")","|Invalid|Missing|Unauthenticated|Forbidden;\n @route(\"/health\")"] // "only" needs 409
 ];
 for(const [from,to] of cases){
  assert.equal(tpcc.split(from).length,2,from);
  const {ir,api}=await load(tpcc.replace(from,to));
  // Refused by the compiler, or by the adapters before any app is generated.
  if(ir){
   const temp=mkdtempSync(resolve("tests/vnext/.s27-gen-"));
   try{assert.throws(()=>nest(structuredClone(ir),structuredClone(api),join(temp,"nest")),/Unsupported|requires|selection|root/,to);}
   finally{rmSync(temp,{recursive:true,force:true});}
  }
 }
});
