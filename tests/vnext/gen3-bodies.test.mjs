// GEN-3: body envelopes and per-operation projections composed from the
// existing @requestEnvelope/@responseEnvelope and @readResponse decorators.
// A domain outside the known evaluation systems (a tool workshop) checks that
// {tool:{...}} envelopes on a create, read and edit, and projections of the
// written row on a create, edit and transition reach the IR, the OpenAPI and
// both targets in a contract that also pages, and that malformed declarations
// and tampered IR are refused. HTTP/DB/browser and OpenAPI conformance run on
// both targets in scripts/vnext/probe-notice-board-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertTransportWire,bodyEnvelopes} from "../../packages/adapters/transport-wire.mjs";
import {openApiConformance} from "../../scripts/vnext/openapi-conformance.mjs";

const workshop=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Workshop" })
namespace Workshop {
  @entity model Rack {
    @publicIdentity @unique @minLength(1) @maxLength(20) code: string;
    @minLength(1) @maxLength(40) room: string;
  }
  @entity model Tool {
    @publicIdentity @unique @minLength(1) @maxLength(20) tag: string;
    @reference("Rack", "restrict") rack: string;
    @minLength(1) @maxLength(60) name: string;
    @minValue(0) @maxValue(1000) uses: int32;
    @initial("stored") @minLength(1) @maxLength(20) phase: string;
  }
  @entity model Bin {
    @publicIdentity @unique @minLength(1) @maxLength(20) code: string;
    @minLength(1) @maxLength(60) label: string;
    @minValue(0) @maxValue(50) slots: int32;
    full: boolean;
    @initial("open") @minLength(1) @maxLength(20) state: string;
  }
  model RackIn { @minLength(1) @maxLength(20) code: string; @minLength(1) @maxLength(40) room: string; }
  model ToolIn { @minLength(1) @maxLength(20) tag: string; rack: string; @minLength(1) @maxLength(60) name: string; @minValue(0) @maxValue(1000) uses: int32; @minLength(1) @maxLength(20) phase: string; }
  model ToolEnvelope { tool: ToolIn; }
  model ToolReply { tool: Tool; }
  model NameIn { @minLength(1) @maxLength(60) name: string; }
  model NameEnvelope { tool: NameIn; }
  model BinIn { @minLength(1) @maxLength(20) code: string; @minLength(1) @maxLength(60) label: string; @minValue(0) @maxValue(50) slots: int32; full: boolean; @minLength(1) @maxLength(20) state: string; }
  model LabelIn { @minLength(1) @maxLength(60) label: string; }
  model BinMade { bin: { code: string; full: boolean; }; }
  model BinLabel { bin: { code: string; label: string; }; }
  model BinList { bins: { code: string; full: boolean; }[]; count: int32; }
  model RackPage { items: Rack[]; limit: int32; offset: int32; total: int32; }
  model BinState { bin: { code: string; state: string; }; }
  model BinView { bin: { code: string; label: string; slots: int32; }; }
  model ToolSheet {
    @pageRole("items") rows: Tool[];
    @pageRole("index") sheet: int32;
    @pageRole("total") total: int32;
  }
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @route("/api/racks") @post @behavior("create", "Rack") @capability("tools.write")
  op addRack(@body input: RackIn): { @statusCode _: 201; @body rack: Rack; } | Conflict | BadRequest;
  @route("/api/racks/{code}") @get @behavior("get", "Rack") @capability("tools.read")
  op getRack(@path code: string): Rack | NotFound;
  @route("/api/racks") @get @behavior("listPage", "Rack") @capability("tools.read")
  op listRacks(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): RackPage | BadRequest;
  @route("/api/tools") @post @behavior("create", "Tool") @capability("tools.write")
  @requestEnvelope("tool") @responseEnvelope("tool")
  op lend(@body input: ToolEnvelope): { @statusCode _: 201; @body reply: ToolReply; } | Conflict | BadRequest;
  @route("/api/tools/{tag}") @get @behavior("get", "Tool") @capability("tools.read") @responseEnvelope("tool")
  op getTool(@path tag: string): ToolReply | NotFound;
  @route("/api/tools") @get @behavior("listPage", "Tool") @capability("tools.read")
  op listTools(@query @pageRole("index", 1) @minValue(1) @maxValue(100) sheet?: int32 = 1,
               @query @pageRole("size") @minValue(1) @maxValue(20) size?: int32 = 5): ToolSheet | BadRequest;
  @route("/api/tools/{tag}/name") @put @behavior("patchFields", "Tool", "name", "name") @capability("tools.write")
  @requestEnvelope("tool") @responseEnvelope("tool")
  op rename(@path tag: string, @body input: NameEnvelope): ToolReply | NotFound | BadRequest;
  @route("/api/tools/{tag}/service") @post @behavior("transition", "Tool", "phase") @transition("stored", "service") @capability("tools.write")
  @responseEnvelope("tool")
  op service(@path tag: string): ToolReply | NotFound | Conflict;
  @route("/api/bins") @post @behavior("create", "Bin") @readResponse("bin", "code,full") @capability("tools.write")
  op addBin(@body input: BinIn): { @statusCode _: 201; @body bin: BinMade; } | Conflict | BadRequest;
  @route("/api/bins/{code}") @get @behavior("get", "Bin") @readResponse("bin", "code,label,slots") @capability("tools.read")
  op getBin(@path code: string): BinView | NotFound;
  @route("/api/bins") @get @behavior("listPage", "Bin") @readResponse("bins", "code,full", "count") @capability("tools.read")
  op listBins(@query @minValue(1) @maxValue(20) limit?: int32 = 10, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): BinList | BadRequest;
  @route("/api/bins/{code}/label") @patch @behavior("patchFields", "Bin", "label", "label") @readResponse("bin", "code,label") @capability("tools.write")
  op resize(@path code: string, @body input: LabelIn): BinLabel | NotFound | BadRequest;
  @route("/api/bins/{code}/seal") @post @behavior("transition", "Bin", "state") @transition("open", "sealed") @readResponse("bin", "code,state") @capability("tools.write")
  op seal(@path code: string): BinState | NotFound | Conflict;
  @route("/health") @get @behavior("health", "Rack") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen3b-"));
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
const variant=(...pairs)=>{let s=workshop;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source,{emit:false});
 assert.ok(r.codes?.some(c=>pattern.test(c)),"expected "+pattern+" got "+JSON.stringify(r.codes));
}

test("workshop: body envelopes and per-operation projections reach the IR, OpenAPI and both targets",async()=>{
 const r=await build(workshop);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.deepEqual(bodyEnvelopes(op("lend")),{requestEnvelope:"tool",responseEnvelope:"tool"});
 assert.deepEqual(bodyEnvelopes(op("getTool")),{responseEnvelope:"tool"});
 assert.deepEqual(bodyEnvelopes(op("rename")),{requestEnvelope:"tool",responseEnvelope:"tool"});
 assert.deepEqual(bodyEnvelopes(op("service")),{responseEnvelope:"tool"});
 assert.deepEqual(bodyEnvelopes(op("listTools")),{});
 // The behaviour input is the wrapped model: its fields and limits are those of ToolIn.
 assert.equal(op("lend").behavior.kind,"create");assert.equal(op("rename").behavior.field,"name");
 for(const [n,m] of [["addBin",{envelope:"bin",fields:["code","full"]}],["getBin",{envelope:"bin",fields:["code","label","slots"]}],
   ["resize",{envelope:"bin",fields:["code","label"]}],["listBins",{envelope:"bins",fields:["code","full"],count:"count"}],["seal",{envelope:"bin",fields:["code","state"]}]])
  assert.deepEqual(op(n).responseMapping,m,n);
 assert.doesNotThrow(()=>assertTransportWire(r.ir));
 const spec=openApiConformance(r.openapi);
 assert.doesNotThrow(()=>spec.request("POST","/api/tools",{body:{tool:{tag:"T1",rack:"R1",name:"Drill",uses:0,phase:"stored"}}}));
 assert.throws(()=>spec.request("POST","/api/tools",{body:{tag:"T1",rack:"R1",name:"Drill",uses:0,phase:"stored"}}),/nonconformance|required|additional/);
 assert.doesNotThrow(()=>spec.response("POST","/api/bins",201,JSON.stringify({bin:{code:"B1",full:false}})));
 assert.throws(()=>spec.response("POST","/api/bins",201,JSON.stringify({bin:{code:"B1",full:false,label:"leak"}})),/additional properties/);
 assert.throws(()=>spec.response("PATCH","/api/bins/{code}/label",200,JSON.stringify({code:"B1",label:"x"})),/nonconformance|required|additional/);
 // Both runtimes receive the same envelopes and projections.
 const nestManifest=JSON.parse(r.nest.manifest),nestOps=nestManifest.operations??nestManifest.ops;
 const nestOp=n=>nestOps.find(o=>o.name===n);
 assert.equal(nestOp("lend").requestEnvelope,"tool");assert.equal(nestOp("lend").responseEnvelope,"tool");
 assert.equal(nestOp("service").responseEnvelope,"tool");assert.equal(nestOp("service").requestEnvelope,undefined);
 for(const n of ["addBin","resize","seal","listBins"])assert.deepEqual(nestOp(n).responseMapping,op(n).responseMapping,n);
 for(const n of ["lend","rename","service","getTool"])assert.match(r.spring.manifest,new RegExp('"'+n+'"'),n);
 for(const n of ["addBin","resize","seal","getBin","listBins"])assert.match(r.spring.manifest,new RegExp('Map\\.entry\\("'+n+'",new ReadResponse\\("bins?"'),n);
 for(const target of ["nest","spring"]){
  const tool=r[target].ui.resources.find(x=>x.entity.name==="Tool");
  assert.equal(tool.operations.create.requestEnvelope,"tool",target);assert.equal(tool.operations.create.responseEnvelope,"tool",target);
  assert.equal(tool.operations.get.responseEnvelope,"tool",target);
  assert.equal(tool.transitions.find(t=>t.name==="service").responseEnvelope,"tool",target);
  // Projected rows are not a complete record, so their entity has no CRUD screen.
  assert.deepEqual(r[target].ui.apiOnlyResources,["Bin"],target);
  assert.ok(r[target].ui.resources.some(x=>x.entity.name==="Rack"),target);
 }
});

test("workshop: malformed envelopes are refused",async()=>{
 await refused(variant(['model ToolEnvelope { tool: ToolIn; }','model ToolEnvelope { tool: ToolIn; note: string; }']),/invalid-envelope/);
 await refused(variant(['model ToolEnvelope { tool: ToolIn; }','model ToolEnvelope { tool?: ToolIn; }']),/invalid-envelope/);
 await refused(variant(['model ToolEnvelope { tool: ToolIn; }','model ToolEnvelope { tool: string; }']),/invalid-envelope/);
 await refused(variant(['model ToolReply { tool: Tool; }','model ToolReply { item: Tool; }']),/invalid-envelope/);
 await refused(variant(['@requestEnvelope("tool") @responseEnvelope("tool")\n  op lend','@requestEnvelope("item") @responseEnvelope("tool")\n  op lend']),/invalid-envelope/);
 // Only creates, reads, edits and transitions carry body envelopes.
 await refused(variant(['@capability("tools.read")\n  op listTools','@capability("tools.read") @responseEnvelope("rows")\n  op listTools']),/invalid-envelope/);
 await refused(variant(['@route("/health") @get @behavior("health", "Rack") @capability("public")','@route("/health") @get @behavior("health", "Rack") @capability("public") @responseEnvelope("status")']),/invalid-envelope|envelope/);
});

test("workshop: mutation projections publish only required scalars of the written row",async()=>{
 await refused(variant(['@readResponse("bin", "code,full")','@readResponse("bin", "code,missing")']),/invalid-read-response/);
 // A reference, another envelope or a respondWith cannot ride on a projected write.
 await refused(variant(['@behavior("transition", "Tool", "phase") @transition("stored", "service") @capability("tools.write")\n  @responseEnvelope("tool")',
   '@behavior("transition", "Tool", "phase") @transition("stored", "service") @capability("tools.write")\n  @readResponse("tool", "tag,rack")']),/invalid-read-response/);
 await refused(variant(['@readResponse("bin", "code,state")','@readResponse("bin", "code,state") @responseEnvelope("bin")']),/invalid-read-response|invalid-envelope/);
 // Deletes and lists keep their own forms.
 await refused(variant(['@route("/api/racks") @post @behavior("create", "Rack")','@route("/api/racks") @post @behavior("create", "Rack") @readResponse("rack", "code") @readRelated("x", "room", "code")']),/invalid-read-response|related/);
});

test("the shared guards refuse tampered envelopes and projections on both generators",async()=>{
 const r=await build(workshop,{emit:false});
 const tamper=(name,f)=>{const ir=structuredClone(r.ir);f(ir.operations.find(o=>o.name===name),ir);return ir;};
 const cases=[
  [tamper("listTools",o=>{o.responseEnvelope="rows";}),/body envelope/],
  [tamper("getTool",o=>{o.requestEnvelope="tool";}),/body envelope/],
  [tamper("lend",o=>{o.requestEnvelope="tool; DROP";}),/body envelope/],
  [tamper("health",o=>{o.responseEnvelope="status";}),/body envelope/],
  [tamper("resize",o=>{o.responseMapping.fields=["code","label","secret"];}),/projection|unbound|field/],
  [tamper("seal",o=>{o.responseMapping.related=[{name:"x"}];}),/projection|profile|related/]];
 for(const [ir,pattern] of cases)
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi),resolve("tests/vnext/.gen3b-unused")),pattern);
});

test("workshop: path parameters are named freely and bound to the row identity",async()=>{
 const named=variant(['@route("/api/tools/{tag}") @get','@route("/api/tools/{toolTag}") @get'],['op getTool(@path tag: string)','op getTool(@path toolTag: string)'],
  ['@route("/api/bins/{code}/seal")','@route("/api/bins/{bin}/seal")'],['op seal(@path code: string)','op seal(@path bin: string)']);
 const r=await build(named);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.equal(op("getTool").wire.pathIdentity,"toolTag");assert.equal(op("seal").wire.pathIdentity,"bin");
 assert.equal(op("rename").wire?.pathIdentity,undefined);
 assert.ok(r.openapi.paths["/api/tools/{toolTag}"].get.parameters.some(p=>p.name==="toolTag"&&p.in==="path"));
 const nestOps=JSON.parse(r.nest.manifest).operations??JSON.parse(r.nest.manifest).ops;
 assert.deepEqual(nestOps.find(o=>o.name==="getTool").pathIdentity,{parameter:"toolTag",key:"tag"});
 assert.match(r.spring.manifest,/"\/api\/tools\/\{toolTag\}"/);
 // The parameter must carry the identity's type, and only one parameter addresses the row.
 await refused(variant(['@route("/api/tools/{tag}") @get','@route("/api/tools/{n}") @get'],['op getTool(@path tag: string)','op getTool(@path n: int32)']),/invalid-path-binding/);
 await refused(variant(['@route("/api/tools/{tag}") @get','@route("/api/tools/{toolTag}") @get'],['op getTool(@path tag: string)','op getTool(@path toolTag: string, @query tag?: string)']),/invalid-path-binding/);
 // Tampered bindings are refused by the shared guard on both generators.
 const tamper=(name,f)=>{const ir=structuredClone(r.ir);f(ir.operations.find(o=>o.name===name));return ir;};
 for(const ir of [tamper("listTools",o=>{o.wire={...o.wire,pathIdentity:"sheet"};}),tamper("getTool",o=>{o.wire.pathIdentity="other";}),
   tamper("getTool",o=>{o.wire.pathIdentity="tag";}),tamper("addRack",o=>{o.wire={pathIdentity:"code"};})]){
  assert.throws(()=>assertTransportWire(ir),/path identity binding/);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi),resolve("tests/vnext/.gen3b-unused")),/path identity binding/);
 }
});

test("a server-assigned int32 identity composes with transitions, envelopes, projections and named paths",async()=>{
 const counter=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Counter" })
namespace Counter {
  @entity model Visit {
    @publicIdentity @unique @serverIdentity id: int32;
    @minLength(1) @maxLength(40) desk: string;
    @initial("waiting") @minLength(1) @maxLength(20) state: string;
  }
  model VisitIn { @minLength(1) @maxLength(40) desk: string; @minLength(1) @maxLength(20) state: string; }
  model VisitEnvelope { visit: VisitIn; }
  model VisitReply { visit: Visit; }
  model Called { visit: { id: int32; state: string; }; }
  model Page { items: Visit[]; limit: int32; offset: int32; total: int32; }
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @route("/api/visits") @post @behavior("create", "Visit") @requestEnvelope("visit") @responseEnvelope("visit") @capability("visits.write")
  op arrive(@body input: VisitEnvelope): { @statusCode _: 201; @body r: VisitReply; } | BadRequest;
  @route("/api/visits/{visitId}") @get @behavior("get", "Visit") @responseEnvelope("visit") @capability("visits.read")
  op getVisit(@path visitId: int32): VisitReply | NotFound | BadRequest;
  @route("/api/visits") @get @behavior("listPage", "Visit") @capability("visits.read")
  op listVisits(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): Page | BadRequest;
  @route("/api/visits/{visitId}/call") @put @behavior("transition", "Visit", "state") @transition("waiting", "called") @readResponse("visit", "id,state") @capability("visits.write")
  op call(@path visitId: int32): Called | NotFound | Conflict | BadRequest;
  @route("/health") @get @behavior("health", "Visit") @capability("public")
  op health(): Health;
}
`;
 const r=await build(counter);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.equal(op("call").wire.pathIdentity,"visitId");assert.deepEqual(op("call").responseMapping,{envelope:"visit",fields:["id","state"]});
 const nestOps=JSON.parse(r.nest.manifest).operations??JSON.parse(r.nest.manifest).ops;
 assert.deepEqual(nestOps.find(o=>o.name==="call").integerPath,["visitId"]);
 assert.deepEqual(nestOps.find(o=>o.name==="getVisit").integerPath,["visitId"]);
 assert.match(r.spring.manifest,/Map\.entry\("call","visitId"\)/);
 assert.match(r.spring.manifest,/Map\.entry\("getVisit","visitId"\)/);
});
