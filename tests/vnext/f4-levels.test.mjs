// F4 levels on shared records, checked on examples/vnext/studio-bookings:
// roles of the domain each giving one level (@accessGrant(..., "role=level")),
// the level an operation needs on its row (@accessLevel), a property answered
// only from a level up (@readLevel) and exact decimal edits. The HTTP
// behaviour on both targets is checked by scripts/vnext/probe-studio-bookings-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {accessLevels,sharedAccessPlan,sharedAccessSchema} from "../../packages/adapters/shared-access.mjs";
import {assertGuardedWrites} from "../../packages/adapters/guarded-write.mjs";

const source=readFileSync("examples/vnext/studio-bookings/contracts/main.tsp","utf8");
async function build(text){
 const root=mkdtempSync(resolve("tests/vnext/.f4l-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,text);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  return {ir,codes:program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code),messages:program.diagnostics.map(d=>d.message).join("\n")};
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=source;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};

test("roles, operation levels, hidden properties and exact edits compose with shared access",async()=>{
 const {ir,codes,messages}=await build(source);
 assert.deepEqual(codes,[],messages);
 const staff=ir.entities.find(e=>e.name==="Staff");
 assert.deepEqual(staff.accessGrant.roles,{instructor:"write",manager:"admin"});
 assert.match(sharedAccessSchema(ir).join("\n"),/CASE g\."role" WHEN 'instructor' THEN 2 WHEN 'manager' THEN 3 ELSE 0 END/);
 assert.deepEqual([...accessLevels(ir)].sort(),[
  ["cancelBooking",{level:3}],["changePayout",{level:3}],["createPayout",{level:3,field:"studio"}],
  ["getPayout",{level:3}],["listPayouts",{level:3}],["renameStudio",{level:3}]]);
 assert.deepEqual(sharedAccessPlan(ir,"Room").hidden,{hourlyCost:3});
 assert.deepEqual(sharedAccessPlan(ir,"Booking").hidden,{});
 const writes=assertGuardedWrites(ir);
 // A cancellation needs admin though a booking is written at write; a payout
 // the writer may not read is answered as missing.
 assert.equal(writes.get("cancelBooking").access.need,3);
 assert.equal(writes.get("changeBooking").access.need,2);
 assert.equal(writes.get("changePayout").access.read,3);
 assert.equal(writes.get("changeBooking").access.read,undefined);
 assert.equal(writes.get("renameStudio").access.need,3);
 // Exact decimals are edited with the stored precision, scale and bounds.
 assert.deepEqual(writes.get("changeRate").fields.map(f=>[f.name,f.type]),[["hourlyRate","decimal"]]);
});

test("levels outside their safe shape are refused",async()=>{
 const cases=[
  // An operation level only raises what an operation of a shared record needs.
  [['@route("/api/staff/{id}") @get @behavior("get", "Staff") @capability','@route("/api/staff/{id}") @get @behavior("get", "Staff") @accessLevel("read") @capability'],"invalid-access-level"],
  [['@route("/api/bookings/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Booking") @editFields("title,hours") @capability','@route("/api/bookings/{id}") @patch(#{implicitOptionality: false}) @behavior("patchFields", "Booking") @editFields("title,hours") @accessLevel("write") @capability'],"invalid-shared-access"],
  [['@route("/api/staff/{id}") @put @behavior("patchFields", "Staff") @editFields("role") @capability','@route("/api/staff/{id}") @put @behavior("patchFields", "Staff") @editFields("role") @accessLevel("admin") @capability'],"invalid-shared-access"],
  [['@route("/api/studios") @post @behavior("create", "Studio") @capability','@route("/api/studios") @post @behavior("create", "Studio") @accessLevel("admin") @capability'],"invalid-shared-access"],
  [['@route("/api/members") @post @behavior("create", "Member") @issueToken("token") @capability','@route("/api/members") @post @behavior("create", "Member") @issueToken("token") @accessLevel("admin") @capability'],"invalid-shared-access"],
  [['@accessLevel("admin") @capability("studio.write")\n  op cancelBooking','@accessLevel("owner") @capability("studio.write")\n  op cancelBooking'],"invalid-access-level"],
  // A hidden property is optional and plain, and whoever writes or queries it holds its level.
  [['@readLevel("admin") @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyCost?: decimal | null;','@readLevel("admin") @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyCost: decimal | null;'],"invalid-shared-access"],
  [['@readLevel("admin") @encode(string)','@readLevel("read") @encode(string)'],"invalid-shared-access"],
  [['    @minLength(1) @maxLength(120) title: string;\n    @minValue(1) @maxValue(12) hours: int32;\n  }','    @minLength(1) @maxLength(120) title: string;\n    @readLevel("admin") @minValue(1) @maxValue(12) hours?: int32;\n  }'],"invalid-shared-access"],
  [['@behavior("queryPage", "Room") @queryOrder("name", "asc")','@behavior("queryPage", "Room") @queryOrder("hourlyCost", "asc")'],"invalid-shared-access"],
  // Roles name every choice of the grant's level, each with a level.
  [['"instructor=write,manager=admin"','"instructor=write"'],"invalid-shared-access"],
  [['"instructor=write,manager=admin"','"instructor=write,manager=owner"'],"invalid-shared-access"],
  [['"instructor=write,manager=admin"','"instructor=write,manager=admin,guest=read"'],"invalid-shared-access"],
  // An exact decimal edit repeats the stored bounds.
  [['model RateChange { @encode(string) @exactDecimal(10, 2, "0", "99999999.99") hourlyRate: decimal; }','model RateChange { @encode(string) @exactDecimal(10, 3, "0", "99999999.99") hourlyRate: decimal; }'],"invalid-edit-fields"],
 ];
 for(const [pair,code] of cases){
  const {codes,messages}=await build(variant(pair));
  assert.ok(codes.includes("protocolia-"+code),pair[1]+" -> "+codes.join(",")+"\n"+messages.slice(0,600));
 }
});
