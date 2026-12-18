// GEN-6: structured values. An entity field may hold an embedded value (a
// plain model up to three levels deep), an ordered bounded list of scalars or
// enum members, or an ordered set of references to another entity's key kept in
// a link table (existing targets only, or created on first use by a writer that
// holds the target's create grant). The venue witness and a second domain (a
// lab register) check the IR, the shared plan, both generators and the
// generated screen; malformed contracts and tampered IR are refused.
// HTTP/DB/browser and OpenAPI conformance are checked on both targets by
// scripts/vnext/probe-venue-directory-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertStructuredValues,referenceListReadSql,referenceListTableSql,structuredColumnSql,structuredValueSpec} from "../../packages/adapters/structured-values.mjs";

const venues=readFileSync(resolve("examples/vnext/venue-directory/contracts/main.tsp"),"utf8");
const lab=`import "@typespec/http";
import "@protocolia/domain";
using TypeSpec.Http;
using ProtocolIA.Domain;
@service(#{ title: "Lab" })
namespace Lab {
  model Health { status: string; }
  @error model NotFound { @statusCode _: 404; message: string; }
  @error model Bad { @statusCode _: 400; message: string; }
  @error model Clash { @statusCode _: 409; message: string; }
  @error model NoAuth { @statusCode _: 401; message: string; }
  @error model Denied { @statusCode _: 403; message: string; }
  @minValue(1) @maxValue(9999) scalar InstrumentNo extends int32;
  @minLength(1) @maxLength(12) scalar Tag extends string;
  enum Unit { mg: "mg", ml: "ml" }
  model Reading { @minValue(0) @maxValue(100000) amount: int32; unit: Unit; @minLength(1) @maxLength(40) note?: string; }
  @entity model Instrument {
    @publicIdentity @unique @serverIdentity id: int32;
    @unique @minValue(1) @maxValue(9999) serial: int32;
    @minLength(1) @maxLength(40) maker: string;
  }
  @entity model Sample {
    @publicIdentity @unique @serverIdentity id: int32;
    @minLength(1) @maxLength(60) label: string;
    reading: Reading;
    @maxItems(4) tags?: Tag[];
    @minItems(1) @maxItems(3) @distinctItems @referenceList("Instrument", "serial", "existing") instruments: InstrumentNo[];
  }
  model InstrumentIn { @minValue(1) @maxValue(9999) serial: int32; @minLength(1) @maxLength(40) maker: string; }
  model InstrumentPage { items: Instrument[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model SamplePage { items: Sample[]; @minValue(1) @maxValue(50) limit: int32; @minValue(0) offset: int32; @minValue(0) total: int32; }
  model SampleIn { @minLength(1) @maxLength(60) label: string; reading: Reading; @maxItems(4) tags?: Tag[]; @minItems(1) @maxItems(3) instruments: InstrumentNo[]; }
  model SampleEdit { reading?: Reading; @maxItems(4) tags?: Tag[]; }
  @route("/api/instruments") @post @behavior("create", "Instrument") @capability("lab.admin")
  op addInstrument(@body input: InstrumentIn): { @statusCode _: 201; @body instrument: Instrument; } | Bad | Clash | NoAuth | Denied;
  @route("/api/instruments/{id}") @get @behavior("get", "Instrument") @capability("lab.read")
  op getInstrument(@path id: int32): Instrument | NotFound | Bad | NoAuth | Denied;
  @route("/api/instruments") @get @behavior("listPage", "Instrument") @capability("lab.read")
  op listInstruments(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): InstrumentPage | Bad | NoAuth | Denied;
  @route("/api/samples") @post @behavior("create", "Sample") @capability("lab.write")
  op addSample(@body input: SampleIn): { @statusCode _: 201; @body sample: Sample; } | Bad | NoAuth | Denied;
  @route("/api/samples/{id}") @get @behavior("get", "Sample") @capability("lab.read")
  op getSample(@path id: int32): Sample | NotFound | Bad | NoAuth | Denied;
  @route("/api/samples") @get @behavior("listPage", "Sample") @capability("lab.read")
  op listSamples(@query @minValue(1) @maxValue(50) limit?: int32 = 20, @query @minValue(0) @maxValue(1000) offset?: int32 = 0): SamplePage | Bad | NoAuth | Denied;
  @route("/api/samples/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Sample") @editFields("reading,tags") @capability("lab.write")
  op editSample(@path id: int32, @body input: SampleEdit): Sample | NotFound | Bad | NoAuth | Denied;
  @route("/api/samples/{id}") @delete @behavior("delete", "Sample") @capability("lab.write")
  op dropSample(@path id: int32): { @statusCode _: 204; } | NotFound | Bad | NoAuth | Denied;
  @route("/health") @get @behavior("health", "Instrument") @capability("public")
  op health(): Health;
}
`;
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen6-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const errors=program.diagnostics.filter(d=>d.severity==="error");
  const codes=errors.map(d=>d.code);
  if(!ir||codes.length)return {codes,messages:errors.map(d=>d.message)};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,openapi:JSON.parse(JSON.stringify(result.document)),errors:{}};
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=target==="nest"?{manifest:readFileSync(join(root,"nest/src/manifest.json"),"utf8"),schema:readFileSync(join(root,"nest/src/schema.sql"),"utf8")}:
     {manifest:readFileSync(join(root,"spring/src/main/java/dev/protocolia/modular/Manifest.java"),"utf8")};
    out[target].ui=JSON.parse(readFileSync(join(root,target,target==="nest"?"dist/static/protocolia-ui.json":"src/main/resources/static/protocolia-ui.json"),"utf8"));
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(base,...pairs)=>{let s=base;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source,{emit:false});
 assert.ok(r.codes?.some(c=>pattern.test(c)),"expected "+pattern+" got "+JSON.stringify(r.codes)+" "+JSON.stringify(r.messages));
}
async function refusedByGenerators(source,pattern){
 const r=await build(source);
 assert.deepEqual(r.codes,[]);
 for(const target of ["nest","spring"])assert.match(r.errors[target]??"",pattern,target);
}

test("venues: embedded values, bounded lists and reference lists reach the IR, both targets and the screen",async()=>{
 const r=await build(venues);
 assert.deepEqual(r.codes,[]);assert.deepEqual(r.errors,{});
 const venue=r.ir.entities.find(e=>e.name==="Venue"),field=n=>venue.fields.find(f=>f.name===n);
 const contact=field("contact");
 assert.deepEqual([contact.type,contact.required,contact.nullable],["object",false,true]);
 assert.deepEqual(contact.shape.map(s=>[s.name,s.type,s.required]),[["email","string",true],["phone","string",false],["address","object",true],["listed","boolean",true]]);
 const address=contact.shape.find(s=>s.name==="address");
 assert.deepEqual(address.shape.map(s=>s.name),["street","city","country","position"]);
 assert.deepEqual(address.shape.find(s=>s.name==="country").choices.map(c=>c.value),["ar","uy","cl","br"]);
 const position=address.shape.find(s=>s.name==="position");
 assert.deepEqual([position.required,position.nullable,position.shape.map(s=>[s.name,s.type,s.min,s.max])],
  [false,true,[["latitudeE6","int32",-90000000,90000000],["longitudeE6","int32",-180000000,180000000]]]);
 assert.deepEqual([field("amenities").type,field("amenities").maxItems,field("amenities").distinctItems,field("amenities").items.choices.length],["list",6,true,6]);
 assert.deepEqual([field("capacities").minItems,field("capacities").maxItems,field("capacities").items],[1,12,{type:"int32",min:1,max:5000}]);
 assert.deepEqual(field("features").referenceList,{target:"Feature",key:"code",mode:"create"});
 assert.deepEqual([field("organizers").referenceList.mode,field("organizers").required,field("organizers").nullable],["existing",false,false]);
 // The shared plan: one link table per reference list, grants from the target's operations.
 const plans=assertStructuredValues(r.ir).get("Venue");
 const features=plans.find(p=>p.field==="features"),organizers=plans.find(p=>p.field==="organizers");
 assert.deepEqual([features.table,features.mode,features.readCapability,features.createCapability],["venue__features","create","directory.read","features.write"]);
 assert.deepEqual([organizers.table,organizers.mode,organizers.readCapability,organizers.createCapability],["venue__organizers","existing","organizers.read",undefined]);
 const ddl=referenceListTableSql(r.ir,features);
 assert.match(ddl,/owner_id INTEGER NOT NULL REFERENCES venue\(id\) ON DELETE CASCADE/);
 assert.match(ddl,/PRIMARY KEY \(owner_id, target_id\)/);assert.match(ddl,/UNIQUE \(owner_id, position\)/);
 assert.match(ddl,/FOREIGN KEY \(target_id\) REFERENCES feature\(code\) ON DELETE RESTRICT/);
 assert.equal(referenceListReadSql(organizers),"(SELECT COALESCE(json_agg(t.handle ORDER BY l.position),'[]'::json) FROM venue__organizers l JOIN organizer t ON t.handle = l.target_id WHERE l.owner_id = venue.id)");
 assert.match(structuredColumnSql(field("capacities")),/json_array_length\(capacities\) <= 12 AND json_array_length\(capacities\) >= 1/);
 assert.deepEqual(structuredValueSpec(field("amenities")),{kind:"list",items:field("amenities").items,maxItems:6,distinct:true});
 // OpenAPI keeps the nested shape and the list bounds.
 const schema=r.openapi.components.schemas;
 assert.deepEqual(schema.Contact.required.sort(),["address","email","listed"]);
 assert.equal(schema.Address.properties.position.anyOf.length,2);
 assert.deepEqual([schema.Venue.properties.capacities.minItems,schema.Venue.properties.capacities.maxItems],[1,12]);
 // Both runtimes carry the value spec; the link tables exist on both targets.
 const nestVenue=JSON.parse(r.nest.manifest).entities.find(e=>e.name==="Venue");
 assert.deepEqual(nestVenue.fields.find(f=>f.name==="amenities").value,structuredValueSpec(field("amenities")));
 assert.equal(nestVenue.fields.find(f=>f.name==="features").column,"features");
 assert.equal(nestVenue.fields.find(f=>f.name==="features").link.read,referenceListReadSql(features));
 assert.match(r.nest.schema,/CREATE TABLE venue__features/);assert.match(r.nest.schema,/CREATE TABLE venue__organizers/);
 assert.doesNotMatch(r.nest.schema,/\bfeatures json/);
 assert.match(r.spring.manifest,/venue__features/);assert.match(r.spring.manifest,/venue__organizers/);
 for(const target of ["nest","spring"]){
  const ui=r[target].ui.resources.find(x=>x.entity.name==="Venue");
  assert.deepEqual(ui.entity.fields.filter(f=>f.type==="object"||f.type==="list").map(f=>f.name),["contact","amenities","capacities","features","organizers"],target);
  assert.deepEqual(ui.entity.fields.find(f=>f.name==="contact").shape,contact.shape,target);
  assert.deepEqual(ui.patchFieldsOptions.map(o=>[o.name,o.method,o.editFields]).sort(),
   [["changeVenue","PATCH",["contact","features"]],["replaceVenue","PUT",["name","contact","amenities","capacities","features","organizers"]]],target);
 }
});

test("lab: a second domain composes the same structured values",async()=>{
 const r=await build(lab);
 assert.deepEqual(r.codes,[]);assert.deepEqual(r.errors,{});
 const sample=r.ir.entities.find(e=>e.name==="Sample"),field=n=>sample.fields.find(f=>f.name===n);
 assert.deepEqual([field("reading").type,field("reading").required,field("reading").nullable],["object",true,false]);
 assert.deepEqual(field("tags").items,{type:"string",minLength:1,maxLength:12});
 const [plan]=assertStructuredValues(r.ir).get("Sample");
 assert.deepEqual([plan.table,plan.mode,plan.keyType,plan.readCapability],["sample__instruments","existing","int32","lab.read"]);
 // The key need not be the target's identity: links hold the identity, reads return the key.
 assert.equal(referenceListReadSql(plan),"(SELECT COALESCE(json_agg(t.serial ORDER BY l.position),'[]'::json) FROM sample__instruments l JOIN instrument t ON t.id = l.target_id WHERE l.owner_id = sample.id)");
 for(const target of ["nest","spring"]){
  const ui=r[target].ui.resources.find(x=>x.entity.name==="Sample");
  assert.deepEqual(ui.entity.fields.find(f=>f.name==="instruments").referenceList,{target:"Instrument",key:"serial",mode:"existing"},target);
 }
});

test("structured values are refused when they are not plainly declared",async()=>{
 // A list states its size; a stored string its length.
 await refused(variant(venues,["@maxItems(6) @distinctItems amenities: Amenity[];","@distinctItems amenities: Amenity[];"]),/invalid-structured-value/);
 await refused(variant(venues,["@maxItems(6) @distinctItems amenities: Amenity[];","@maxItems(101) @distinctItems amenities: Amenity[];"]),/invalid-structured-value/);
 await refused(variant(venues,["@minItems(1) @maxItems(12) capacities: Seats[];","@minItems(0) @maxItems(0) capacities: Seats[];"]),/invalid-structured-value/);
 await refused(variant(venues,['@minLength(1) @maxLength(60) city: string;','city: string;']),/invalid-structured-value/);
 // A value holds plain parts only: no defaults, no domain decorators, no recursion, no decimals.
 await refused(variant(venues,["listed: boolean;","listed: boolean = true;"]),/invalid-structured-value/);
 await refused(variant(venues,["listed: boolean;","listed: boolean; @minLength(1) @maxLength(9) @unique code: string;"]),/invalid-structured-value/);
 await refused(variant(venues,["    listed: boolean;\n  }","    listed: boolean;\n    parent?: Contact | null;\n  }"]),/invalid-structured-value|unsupported-field/);
 await refused(variant(venues,["listed: boolean;","listed: boolean; price: decimal;"]),/invalid-structured-value|unsupported-field/);
 // A stored value has no identity, uniqueness, reference or owner of its own.
 await refused(variant(venues,["contact?: Contact | null;\n    @maxItems(6)","@unique contact?: Contact | null;\n    @maxItems(6)"]),/invalid-structured-value/);
 // @distinctItems and @referenceList are for lists.
 await refused(variant(venues,["@minLength(1) @maxLength(80) name: string;\n    contact?","@distinctItems @minLength(1) @maxLength(80) name: string;\n    contact?"]),/invalid-structured-value/);
 // A structured field changes only through the generic multi-field edit, which keeps its exact shape.
 await refused(variant(venues,["  model VenueChange {\n    contact?: Contact | null;","  model VenueChange {\n    contact?: Address | null;"]),/invalid-edit-fields/);
 await refused(variant(venues,["  model VenueChange {\n    contact?: Contact | null;\n    @maxItems(10) features?: FeatureCode[];","  model VenueChange {\n    contact?: Contact | null;\n    @maxItems(9) features?: FeatureCode[];"]),/invalid-edit-fields/);
});

test("reference lists are refused by both generators when their target cannot back them",async()=>{
 await refusedByGenerators(variant(venues,['@maxItems(10) @distinctItems @referenceList("Feature"','@maxItems(10) @referenceList("Feature"']),/@distinctItems/);
 await refusedByGenerators(variant(venues,['@referenceList("Feature", "code", "create")','@referenceList("Feature", "code", "upsert")']),/reference list/);
 await refusedByGenerators(variant(venues,['@referenceList("Organizer", "handle", "existing")','@referenceList("Organizer", "name", "existing")']),/key must be/);
 // A target created on first use needs a plain create of its own.
 await refusedByGenerators(variant(venues,['@referenceList("Organizer", "handle", "existing")','@referenceList("Organizer", "handle", "create")']),/create mode/);
 // Item bounds are the key's bounds.
 await refusedByGenerators(variant(venues,['@minLength(3) @maxLength(24) @pattern("^[a-z][a-z0-9_]{2,23}$") scalar Handle','@minLength(3) @maxLength(20) @pattern("^[a-z][a-z0-9_]{2,19}$") scalar Handle']),/bounds/);
});

test("the shared guard refuses tampered structured IR on both generators",async()=>{
 const r=await build(venues,{emit:false});
 const tamper=f=>{const ir=structuredClone(r.ir);const op=n=>ir.operations.find(o=>o.name===n),field=n=>ir.entities.find(x=>x.name==="Venue").fields.find(x=>x.name===n);f(op,field,ir);return ir;};
 const deep=s=>({name:"deep",required:true,nullable:false,type:"object",shape:s});
 const cases=[
  tamper((op,field)=>{field("amenities").maxItems=0;}),
  tamper((op,field)=>{field("amenities").maxItems=500;}),
  tamper((op,field)=>{field("capacities").items={type:"decimal"};}),
  tamper((op,field)=>{field("contact").shape[0].maxLength=5000;}),
  tamper((op,field)=>{delete field("contact").shape[0].maxLength;}),
  tamper((op,field)=>{field("contact").shape.push(deep([deep([deep([{name:"x",required:true,nullable:false,type:"boolean"}])])]));}),
  tamper((op,field)=>{field("contact").shape.push({name:"email",required:true,nullable:false,type:"boolean"});}),
  tamper((op,field)=>{field("contact").shape[0].name="Bad Name";}),
  tamper((op,field)=>{field("features").distinctItems=false;}),
  tamper((op,field)=>{field("features").referenceList.mode="merge";}),
  tamper((op,field)=>{field("features").referenceList.target="Venue";}),
  tamper((op,field)=>{field("features").nullable=true;}),
  tamper((op,field)=>{field("contact").unique=true;}),
  tamper(op=>{op("changeVenue").editFields=undefined;op("changeVenue").behavior.field="contact";}),
  tamper(op=>{op("listVenues").behavior.sort={field:"capacities",direction:"asc"};}),
  tamper(op=>{op("listVenues").behavior.filters=[{field:"amenities",operator:"eq",parameter:"amenities"}];}),
  tamper(op=>{op("createVenue").behavior.kind="upsert";})];
 for(const [i,ir] of cases.entries()){
  const guard=/structured|Structured|reference|Reference|list|Unsupported|Invalid|edit|value/;
  assert.throws(()=>assertStructuredValues(ir),guard,"case "+i);
  for(const generate of [nest,spring])assert.throws(()=>generate(structuredClone(ir),structuredClone(r.openapi??{}),resolve("tests/vnext/.gen6-unused")),guard,"case "+i);
 }
});
