// GEN-2: typed storage composed from declared pieces (persisted boolean,
// literal default stored when a create omits the property, database-assigned
// int32 public identity, typed int32 reference). Positive generation on a
// second domain (a vehicle fleet), coexistence with string identities, and
// closed negative variants. HTTP/DB/browser behaviour is checked by
// scripts/vnext/probe-inspection-log-http.mjs on both targets.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertTypedStorage,supportedPublicIdentity,integerPathParameters} from "../../packages/adapters/typed-storage.mjs";

const fleet=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Fleet" })
namespace Fleet {
  @entity model Vehicle {
    @publicIdentity @serverIdentity @unique id: int32;
    @minLength(2) @maxLength(12) plate: string;
    electric: boolean;
    inService?: boolean = false;
    @minValue(1) @maxValue(9) seats?: int32 = 4;
    @minLength(2) @maxLength(30) depot?: string = "central";
  }
  @entity model Trip {
    @publicIdentity @serverIdentity @unique id: int32;
    @reference("Vehicle", "restrict") vehicle: int32;
    @minValue(0) @maxValue(5000) km: int32;
    refuelled?: boolean | null;
  }
  @entity model Driver {
    @publicIdentity @unique @minLength(3) @maxLength(20) license: string;
    @minLength(1) @maxLength(60) name: string;
  }
  model VehicleIn { @minLength(2) @maxLength(12) plate: string; electric: boolean; inService?: boolean = false; @minValue(1) @maxValue(9) seats?: int32 = 4; @minLength(2) @maxLength(30) depot?: string = "central"; }
  model TripIn { vehicle: int32; @minValue(0) @maxValue(5000) km: int32; refuelled?: boolean | null; }
  model ServiceIn { inService: boolean; }
  model VehiclePage { items: Vehicle[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model TripPage { items: Trip[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model DriverPage { items: Driver[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Conflict { @statusCode _: 409; message: string; }
  @error model BadRequest { @statusCode _: 400; message: string; }
  @route("/api/vehicles") @post @behavior("create", "Vehicle") @capability("fleet.write")
  op addVehicle(@body input: VehicleIn): { @statusCode _: 201; @body v: Vehicle; } | Conflict | BadRequest;
  @route("/api/vehicles/{id}") @get @behavior("get", "Vehicle") @capability("fleet.read")
  op getVehicle(@path id: int32): Vehicle | NotFound;
  @route("/api/vehicles/{id}/service") @patch @behavior("patchFields", "Vehicle", "inService", "inService") @capability("fleet.write")
  op setService(@path id: int32, @body input: ServiceIn): Vehicle | NotFound | BadRequest;
  @route("/api/vehicles/{id}") @delete @behavior("delete", "Vehicle") @capability("fleet.write")
  op retireVehicle(@path id: int32): { @statusCode _: 204; } | NotFound | Conflict;
  @route("/api/trips") @post @behavior("create", "Trip") @capability("fleet.write")
  op logTrip(@body input: TripIn): { @statusCode _: 201; @body t: Trip; } | Conflict | BadRequest;
  @route("/api/trips/{id}") @get @behavior("get", "Trip") @capability("fleet.read")
  op getTrip(@path id: int32): Trip | NotFound;
  @route("/api/drivers") @post @behavior("create", "Driver") @capability("fleet.write")
  op addDriver(@body input: Driver): { @statusCode _: 201; @body d: Driver; } | Conflict | BadRequest;
  @route("/api/drivers/{license}") @get @behavior("get", "Driver") @capability("fleet.read")
  op getDriver(@path license: string): Driver | NotFound;
  @route("/api/vehicles") @get @behavior("listPage", "Vehicle") @capability("fleet.read")
  op listVehicles(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): VehiclePage | BadRequest;
  @route("/api/trips") @get @behavior("listPage", "Trip") @capability("fleet.read")
  op listTrips(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): TripPage | BadRequest;
  @route("/api/drivers") @get @behavior("listPage", "Driver") @capability("fleet.read")
  op listDrivers(@query @minValue(1) @maxValue(50) limit?: int32 = 25, @query @minValue(0) @maxValue(1000000) offset?: int32 = 0): DriverPage | BadRequest;
  @route("/health") @get @behavior("health", "Vehicle") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen2-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,openapi:result.document,errors:{}};
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=target==="nest"?{manifest:readFileSync(join(root,"nest/src/manifest.json"),"utf8"),sql:readFileSync(join(root,"nest/src/schema.sql"),"utf8")}:
     {manifest:readFileSync(join(root,"spring/src/main/java/dev/protocolia/modular/Manifest.java"),"utf8"),sql:readFileSync(join(root,"spring/src/main/resources/db/migration/V1__contract_baseline.sql"),"utf8")};
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=fleet;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source);
 if(process.env.GEN2_TRACE)console.log(JSON.stringify({codes:r.codes,errors:r.errors}));
 if(r.codes.length){assert.ok(r.codes.some(c=>pattern.test(c)),r.codes.join(" "));return;}
 assert.ok(r.errors.nest&&r.errors.spring,"both targets must refuse: "+JSON.stringify(r.errors));
 assert.match(r.errors.nest,pattern);assert.match(r.errors.spring,pattern);
}
const column=(sql,table,col)=>{
 const body=sql.split(/CREATE TABLE (?:IF NOT EXISTS )?/).find(x=>x.startsWith(table+" ")||x.startsWith(table+"("));
 assert.ok(body,"table "+table);
 const line=body.split("\n").find(l=>l.trim().startsWith(col+" "));
 assert.ok(line,"column "+table+"."+col);return line.trim();
};

test("fleet: typed storage reaches the IR, OpenAPI and both targets",async()=>{
 const r=await build(fleet);
 assert.deepEqual(r.errors,{});
 const f=(e,n)=>r.ir.entities.find(x=>x.name===e).fields.find(x=>x.name===n);
 assert.equal(f("Vehicle","id").serverIdentity,true);assert.equal(f("Vehicle","id").type,"int32");
 assert.equal(f("Vehicle","electric").type,"boolean");
 assert.deepEqual([f("Vehicle","inService").default,f("Vehicle","seats").default,f("Vehicle","depot").default],[false,4,"central"]);
 assert.equal(f("Trip","refuelled").nullable,true);assert.equal(f("Trip","refuelled").default,undefined);
 assert.equal(f("Driver","license").serverIdentity,undefined);
 for(const e of r.ir.entities)assert.ok(supportedPublicIdentity(e),e.name);
 assert.doesNotThrow(()=>assertTypedStorage(r.ir));
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.deepEqual(integerPathParameters(r.ir,op("getVehicle")),["id"]);
 assert.deepEqual(integerPathParameters(r.ir,op("getDriver")),[]);
 const schema=r.openapi.components.schemas;
 assert.equal(schema.Vehicle.properties.electric.type,"boolean");
 for(const [target,out] of [["nest",r.nest],["spring",r.spring]]){
  assert.match(column(out.sql,"vehicle","id"),/^id INTEGER GENERATED ALWAYS AS IDENTITY .*PRIMARY KEY/,target);
  assert.match(column(out.sql,"vehicle","electric"),/^electric BOOLEAN\s+NOT NULL/,target);
  assert.match(column(out.sql,"vehicle","in_service"),/^in_service BOOLEAN DEFAULT false\s+NOT NULL/,target);
  assert.match(column(out.sql,"vehicle","seats"),/^seats INTEGER DEFAULT 4\s+NOT NULL/,target);
  assert.match(column(out.sql,"vehicle","depot"),/^depot VARCHAR\(30\) DEFAULT 'central'\s+NOT NULL/,target);
  assert.match(column(out.sql,"trip","vehicle"),/^vehicle INTEGER\s+NOT NULL/,target);
  assert.doesNotMatch(column(out.sql,"trip","refuelled"),/NOT NULL|DEFAULT/,target);
  // A string identity keeps its existing storage beside the typed tables.
  assert.match(column(out.sql,"driver","license"),/^license VARCHAR\(20\)\s+PRIMARY KEY/,target);
 }
 const nestOps=JSON.parse(r.nest.manifest).operations??JSON.parse(r.nest.manifest).ops;
 const nestOp=n=>nestOps.find(o=>o.name===n);
 assert.deepEqual(nestOp("getVehicle").integerPath,["id"]);
 assert.deepEqual(nestOp("setService").integerPath,["id"]);
 assert.equal(nestOp("getDriver").integerPath,undefined);
 assert.match(r.spring.manifest,/SERVER_IDENTITIES=java\.util\.Set\.of\("Trip","Vehicle"\)|SERVER_IDENTITIES=java\.util\.Set\.of\("Vehicle","Trip"\)/);
 assert.match(r.spring.manifest,/Map\.entry\("Vehicle\.inService",Boolean\.FALSE\)/);
 assert.match(r.spring.manifest,/Map\.entry\("Vehicle\.seats",Integer\.valueOf\(4\)\)/);
 assert.match(r.spring.manifest,/Map\.entry\("Vehicle\.depot","central"\)/);
 assert.match(r.spring.manifest,/Map\.entry\("getVehicle","id"\)/);
 assert.doesNotMatch(r.spring.manifest,/Map\.entry\("getDriver","license"\)/);
});

test("fleet: malformed booleans, identities and defaults are refused",async()=>{
 // Booleans carry no string/number constraints, uniqueness or identity role.
 await refused(variant(["    electric: boolean;","    @unique electric: boolean;"]),/invalid-boolean-field/);
 await refused(variant(["    refuelled?: boolean | null;","    refuelled?: boolean | null;\n    @reference(\"Vehicle\", \"restrict\") checked: boolean;"]),/invalid-boolean-field/);
 // A server identity is a required unbounded int32 public identity of a plain entity.
 await refused(variant(["@publicIdentity @serverIdentity @unique id: int32;\n    @minLength(2)","@publicIdentity @serverIdentity @unique @minValue(1) id: int32;\n    @minLength(2)"]),/invalid-server-identity/);
 await refused(variant(["@entity model Driver {\n    @publicIdentity @unique","@entity model Driver {\n    @publicIdentity @serverIdentity @unique"]),/invalid-server-identity/);
 await refused(variant(["    electric: boolean;","    electric: boolean;\n    @serverIdentity spare: int32;"]),/invalid-server-identity/);
 // Defaults are literals that fit the type and constraints of an optional field.
 await refused(variant(["@maxValue(9) seats?: int32 = 4;\n    @minLength(2) @maxLength(30) depot","@maxValue(9) seats?: int32 = 12;\n    @minLength(2) @maxLength(30) depot"]),/invalid-default/);
 await refused(variant(['depot?: string = "central";\n  }\n  @entity model Trip','depot?: string = "c";\n  }\n  @entity model Trip']),/invalid-default/);
 await refused(variant(["    electric: boolean;","    electric: boolean = true;"]),/invalid-default/);
 // A reference carries the target identity's type.
 await refused(variant(['@reference("Vehicle", "restrict") vehicle: int32;','@reference("Vehicle", "restrict") @minLength(1) @maxLength(12) vehicle: string;']),/invalid-reference/);
});

test("typed storage refuses behaviours that still assume a string key",async()=>{
 const r=await build(fleet,{emit:false});
 const clone=()=>structuredClone(r.ir);
 const a=clone();a.entities.find(e=>e.name==="Vehicle").versioned=true;
 assert.throws(()=>assertTypedStorage(a),/plain entities only Vehicle/);
 const b=clone();b.operations.find(o=>o.name==="setService").audit=["inService"];
 assert.throws(()=>assertTypedStorage(b),/create\/get\/listPage\/queryPage\/patchFields\/transition\/delete only setService/);
 const c=clone();c.operations.find(o=>o.name==="getDriver").relatedRead={entity:"Vehicle"};
 assert.throws(()=>assertTypedStorage(c),/cannot address integer identity storage Vehicle/);
 const d=clone();d.entities.find(e=>e.name==="Trip").fields.find(f=>f.name==="vehicle").type="string";
 assert.throws(()=>assertTypedStorage(d),/Reference type must match the target identity Trip\.vehicle/);
 const e=clone();e.entities.find(x=>x.name==="Vehicle").fields.find(f=>f.name==="depot").default="o'brien";
 assert.throws(()=>assertTypedStorage(e),/Invalid declared default Vehicle\.depot/);
 // Generators share the same guard.
 for(const generate of [nest,spring])assert.throws(()=>generate(a,structuredClone(r.openapi),resolve("tests/vnext/.gen2-unused")),/plain entities only Vehicle|Unsupported|Integer identity/);
});
