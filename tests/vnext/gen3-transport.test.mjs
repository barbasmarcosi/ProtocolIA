// GEN-3: declared transport forms composed from existing behaviours. A
// third domain (a greenhouse) checks that page/size envelopes, the 200 literal
// delete acknowledgment and declared PUT forms reach the IR, the OpenAPI and
// both targets, and that malformed or unsafe declarations are refused.
// HTTP/DB/browser and OpenAPI conformance are checked on both targets by
// scripts/vnext/probe-notice-board-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertTransportWire,pageBounds,transportMethod,transportStatus} from "../../packages/adapters/transport-wire.mjs";
import {openApiConformance} from "../../scripts/vnext/openapi-conformance.mjs";

const greenhouse=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Greenhouse" })
namespace Greenhouse {
  @entity model Bed {
    @publicIdentity @unique @minLength(1) @maxLength(20) label: string;
    @minLength(1) @maxLength(40) crop: string;
    @minValue(0) @maxValue(100) moisture: int32;
    @initial("idle") @minLength(1) @maxLength(20) phase: string;
  }
  model BedIn { @minLength(1) @maxLength(20) label: string; @minLength(1) @maxLength(40) crop: string; @minValue(0) @maxValue(100) moisture: int32; @minLength(1) @maxLength(20) phase: string; }
  model CropIn { @minLength(1) @maxLength(40) crop: string; }
  model BedSheet {
    @pageRole("items") rows: Bed[];
    @pageRole("index") sheet: int32;
    @pageRole("total") rowCount: int32;
    @pageRole("pages") sheets: int32;
  }
  model BedFind {
    @pageRole("items") items: Bed[];
    @pageRole("size") per: int32;
    @pageRole("total") total: int32;
    @pageRole("first") isFirst: boolean;
    @pageRole("last") isLast: boolean;
  }
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @route("/api/beds") @post @behavior("create", "Bed") @capability("beds.write")
  op plant(@body input: BedIn): { @statusCode _: 201; @body bed: Bed; } | Conflict | BadRequest;
  @route("/api/beds/{label}") @get @behavior("get", "Bed") @capability("beds.read")
  op getBed(@path label: string): Bed | NotFound;
  @route("/api/beds") @get @behavior("listPage", "Bed") @capability("beds.read")
  op listBeds(@query @pageRole("index", 1) @minValue(1) @maxValue(200) sheet?: int32 = 1,
              @query @pageRole("size") @minValue(2) @maxValue(40) rows?: int32 = 8): BedSheet | BadRequest;
  @route("/api/beds/find") @get @behavior("queryPage", "Bed") @queryOrder("moisture", "desc") @capability("beds.read")
  op findBeds(@query @pageRole("index") @minValue(0) @maxValue(99) p?: int32 = 0,
              @query @pageRole("size") @minValue(1) @maxValue(25) per?: int32 = 10,
              @query @queryFilter("crop", "eq") crop?: string): BedFind | BadRequest;
  @route("/api/beds/{label}/crop") @put @behavior("patchFields", "Bed", "crop", "crop") @capability("beds.write")
  op replant(@path label: string, @body input: CropIn): Bed | NotFound | BadRequest;
  @route("/api/beds/{label}/water") @patch @behavior("transition", "Bed", "phase") @transition("idle", "watering") @capability("beds.write")
  op water(@path label: string): Bed | NotFound | Conflict;
  @route("/api/beds/{label}") @delete @behavior("delete", "Bed") @capability("beds.write")
  op clear(@path label: string): { @statusCode _: 200; @body ack: { cleared: true; code: 7; note: "bed cleared"; }; } | NotFound | Conflict;
  @route("/health") @get @behavior("health", "Bed") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen3-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,openapi:JSON.parse(JSON.stringify(result.document)),errors:{}};
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=target==="nest"?{manifest:readFileSync(join(root,"nest/src/manifest.json"),"utf8")}:
     {manifest:readFileSync(join(root,"spring/src/main/java/dev/protocolia/modular/Manifest.java"),"utf8")};
    out[target].ui=JSON.parse(readFileSync(join(root,target,target==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=greenhouse;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source,{emit:false});
 assert.ok(r.codes?.some(c=>pattern.test(c)),"expected "+pattern+" got "+JSON.stringify(r.codes));
}

test("greenhouse: declared transport forms reach the IR, OpenAPI and both targets",async()=>{
 const r=await build(greenhouse);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.deepEqual(op("listBeds").wire,{page:{index:"sheet",size:"rows",base:1,indexMax:200,sizeMin:2,sizeMax:40,sizeDefault:8,
   items:"rows",number:"sheet",total:"rowCount",pages:"sheets"}});
 assert.deepEqual(op("findBeds").wire,{page:{index:"p",size:"per",base:0,indexMax:99,sizeMin:1,sizeMax:25,sizeDefault:10,
   items:"items",sizeField:"per",total:"total",first:"isFirst",last:"isLast"}});
 assert.deepEqual(op("clear").wire,{acknowledgment:{cleared:true,code:7,note:"bed cleared"}});
 assert.deepEqual(op("replant").wire,{replacement:true});
 assert.equal(op("water").method,"PATCH");assert.equal(op("water").wire,undefined);
 assert.doesNotThrow(()=>assertTransportWire(r.ir));
 assert.equal(transportMethod(op("water"),"POST"),"PATCH");assert.equal(transportMethod(op("replant"),"PATCH"),"PUT");
 assert.equal(transportStatus(op("clear"),204),200);assert.equal(transportStatus(op("getBed"),200),200);
 assert.deepEqual(pageBounds(op("listBeds")),{limitMin:2,limitMax:40,limitDefault:8,offsetDefault:0,offsetMax:199*40});
 assert.equal(pageBounds(op("getBed")),undefined);
 // OpenAPI keeps the declared names and the literal acknowledgment.
 const paths=r.openapi.paths;
 assert.deepEqual(paths["/api/beds"].get.parameters.map(p=>p.name),["sheet","rows"]);
 assert.deepEqual(paths["/api/beds/{label}"].delete.responses["200"].content["application/json"].schema.properties.code,{type:"number",enum:[7]});
 assert.ok(paths["/api/beds/{label}/crop"].put&&!paths["/api/beds/{label}/crop"].patch);
 const spec=openApiConformance(r.openapi);
 assert.throws(()=>spec.request("GET","/api/beds",{query:{limit:"5"}}),/Undeclared query parameter limit/);
 assert.throws(()=>spec.request("GET","/api/beds",{query:{sheet:"0"}}),/nonconformance/);
 assert.throws(()=>spec.response("GET","/api/beds",200,JSON.stringify({rows:[],sheet:1,rowCount:0,sheets:0,leak:1})),/additional properties/);
 // Both runtimes receive the same declared wire.
 const nestOps=JSON.parse(r.nest.manifest).operations??JSON.parse(r.nest.manifest).ops;
 const nestOp=n=>nestOps.find(o=>o.name===n);
 assert.deepEqual(nestOp("listBeds").wirePage,op("listBeds").wire.page);
 assert.deepEqual([nestOp("listBeds").limitMin,nestOp("listBeds").limitMax,nestOp("listBeds").limitDefault,nestOp("listBeds").offsetMax],[2,40,8,7960]);
 assert.deepEqual(nestOp("clear").wireAcknowledgment,{cleared:true,code:7,note:"bed cleared"});
 assert.equal(nestOp("getBed").wirePage,undefined);
 assert.match(r.spring.manifest,/Map\.entry\("listBeds",new WirePage\("sheet","rows",1,200,2,40,8,"rows","sheet",null,"rowCount","sheets",null,null\)\)/);
 assert.match(r.spring.manifest,/Map\.entry\("findBeds",new WirePage\("p","per",0,99,1,25,10,"items",null,"per","total",null,"isFirst","isLast"\)\)/);
 assert.match(r.spring.manifest,/Map\.entry\("clear",.*Boolean\.TRUE.*Integer\.valueOf\(7\).*"bed cleared"/);
 for(const target of ["nest","spring"]){
  const bed=r[target].ui.resources.find(x=>x.entity.name==="Bed");
  assert.deepEqual(bed.operations.listPage.wirePage,op("listBeds").wire.page,target);
  assert.equal(bed.operations.patchFields.method,"PUT",target);
  assert.equal(bed.transitions.find(t=>t.name==="water").method,"PATCH",target);
 }
});

test("greenhouse: malformed page/size declarations are refused",async()=>{
 const listing='@query @pageRole("index", 1) @minValue(1) @maxValue(200) sheet?: int32 = 1,';
 await refused(variant([listing,'@query @pageRole("index", 2) @minValue(2) @maxValue(200) sheet?: int32 = 2,']),/invalid-page-wire/);
 await refused(variant([listing,'@query @pageRole("index", 1) @minValue(0) @maxValue(200) sheet?: int32 = 1,']),/invalid-page-wire/);
 await refused(variant([listing,'@query @pageRole("index", 1) @minValue(1) @maxValue(200) sheet?: int32 = 3,']),/invalid-page-wire/);
 await refused(variant([listing,'@query @pageRole("index", 1) @minValue(1) sheet?: int32 = 1,']),/invalid-page-wire/);
 await refused(variant([listing,'@query @pageRole("index", 1) @minValue(1) @maxValue(200000) sheet?: int32 = 1,']),/invalid-page-wire/);
 await refused(variant([listing,'@query @pageRole("index", 1) @minValue(1) @maxValue(200) sheet: int32,']),/invalid-page-wire/);
 await refused(variant([listing,'@header @pageRole("index", 1) @minValue(1) @maxValue(200) sheet?: int32 = 1,']),/invalid-page-wire/);
 await refused(variant(['@minValue(2) @maxValue(40) rows?: int32 = 8','@minValue(2) @maxValue(400) rows?: int32 = 8']),/invalid-page-wire/);
 await refused(variant(['@minValue(2) @maxValue(40) rows?: int32 = 8','@minValue(2) @maxValue(40) rows?: int32 = 50']),/invalid-page-wire/);
 await refused(variant(['@pageRole("size") @minValue(2)','@pageRole("size", 0) @minValue(2)']),/invalid-page-wire/);
 // The canonical names cannot be mixed in.
 await refused(variant(['@maxValue(40) rows?: int32 = 8)','@maxValue(40) rows?: int32 = 8, @query @minValue(1) @maxValue(50) limit?: int32 = 25)']),/invalid-page-wire/);
 // The body declares every property's role, a required total and the entity rows.
 await refused(variant(['    @pageRole("total") rowCount: int32;\n    @pageRole("pages")','    rowCount: int32;\n    @pageRole("pages")']),/invalid-page-wire/);
 await refused(variant(['    @pageRole("pages") sheets: int32;','    @pageRole("pages") sheets: int32;\n    extra: string;']),/invalid-page-wire/);
 await refused(variant(['    @pageRole("total") rowCount: int32;\n    @pageRole("pages")','    @pageRole("total") rowCount?: int32;\n    @pageRole("pages")']),/invalid-page-wire/);
 await refused(variant(['    @pageRole("pages") sheets: int32;','    @pageRole("pages") sheets: string;']),/invalid-page-wire/);
 await refused(variant(['@pageRole("first") isFirst: boolean;','@pageRole("first") isFirst: int32;']),/invalid-page-wire/);
 await refused(variant(['@pageRole("items") rows: Bed[];','@pageRole("items") rows: string[];']),/invalid-page-wire/);
 await refused(variant(['    @pageRole("index") sheet: int32;','    @pageRole("total") sheet: int32;']),/invalid-page-wire/);
 await refused(variant(['    @pageRole("index") sheet: int32;','    @pageRole("cursor") sheet: int32;']),/invalid-page-wire/);
 // Roles belong to listPage/queryPage only.
 await refused(variant(['op getBed(@path label: string)','op getBed(@path label: string, @query @pageRole("size") @minValue(1) @maxValue(5) n?: int32 = 1)']),/invalid-page-wire/);
});

test("greenhouse: acknowledgments, replacements and served routes are closed",async()=>{
 const ack='{ @statusCode _: 200; @body ack: { cleared: true; code: 7; note: "bed cleared"; }; }';
 await refused(variant([ack,'{ @statusCode _: 200; @body ack: { cleared: boolean; }; }']),/invalid-delete-acknowledgment/);
 await refused(variant([ack,'{ @statusCode _: 200; @body ack: { cleared?: true; }; }']),/invalid-delete-acknowledgment/);
 await refused(variant([ack,'{ @statusCode _: 200; @body ack: Bed; }']),/invalid-delete-acknowledgment/);
 await refused(variant([ack,ack+' | { @statusCode _: 204; }']),/invalid-delete-acknowledgment/);
 await refused(variant(['model CropIn { @minLength(1) @maxLength(40) crop: string; }','model CropIn { @minLength(1) @maxLength(40) crop?: string; }']),/invalid-replacement/);
 // Only /api/ (outside the reserved runtime prefix) and GET /health are served.
 await refused(variant(['@route("/api/beds/{label}") @get','@route("/beds/{label}") @get']),/unserved-route/);
 await refused(variant(['@route("/api/beds/{label}") @get','@route("/api/_protocolia/{label}") @get']),/unserved-route/);
 await refused(variant(['@route("/health") @get','@route("/status") @get']),/unserved-route/);
 await refused(variant(['@route("/health") @get','@route("/health") @post']),/unserved-route/);
 // A transition keeps its no-body shape whatever verb it declares.
 await refused(variant(['op water(@path label: string)','op water(@path label: string, @body input: CropIn)']),/transition|body|input/);
});

test("the shared guard refuses tampered transport IR on both generators",async()=>{
 const r=await build(greenhouse,{emit:false});
 const tamper=(name,f)=>{const ir=structuredClone(r.ir);f(ir.operations.find(o=>o.name===name),ir);return ir;};
 const cases=[
  [tamper("getBed",o=>{o.wire={page:structuredClone(r.ir.operations.find(x=>x.name==="listBeds").wire.page)};}),/page/],
  [tamper("listBeds",o=>{o.wire.page.sizeMax=1000;}),/page/],
  [tamper("listBeds",o=>{o.wire.page.total=undefined;}),/page/],
  [tamper("listBeds",o=>{o.wire.page.items="rows; DROP";}),/page|name/],
  [tamper("listBeds",o=>{o.wire.cursor=true;}),/transport form/],
  [tamper("getBed",o=>{o.wire={acknowledgment:{ok:true}};}),/acknowledg/],
  [tamper("clear",o=>{o.statuses=[...o.statuses,204];}),/acknowledg/],
  [tamper("getBed",o=>{o.wire={replacement:true};}),/replacement/],
  [tamper("water",o=>{o.method="DELETE";}),/transition/i]];
 for(const [ir,pattern] of cases){
  assert.throws(()=>assertTransportWire(ir),pattern);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi),resolve("tests/vnext/.gen3-unused")),pattern);
 }
});
