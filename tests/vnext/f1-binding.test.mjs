// F1: declared HTTP binding. One behaviour (examples/vnext/binding-canonical)
// is served by another verb and success status (binding-declared): the IR
// keeps the canonical method and statuses that every check and planner reads,
// and records only the served verb and status in wire. Malformed or tampered
// bindings are refused before anything is emitted. HTTP, PostgreSQL and
// OpenAPI conformance on both targets: scripts/vnext/probe-declared-binding-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {assertTransportWire,wireMethod,wireBinding,uiMethod} from "../../packages/adapters/transport-wire.mjs";
import {checkTarget} from "../../packages/adapters/capability-check.mjs";

const declared=readFileSync("examples/vnext/binding-declared/contracts/main.tsp","utf8");
const canonical=readFileSync("examples/vnext/binding-canonical/contracts/main.tsp","utf8");
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.f1-"));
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
const variant=(...pairs)=>{let s=declared;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
const strip=ir=>({...ir,namespace:"X",title:undefined,operations:ir.operations.map(o=>{const {wire,...rest}=o;
 const w={...(wire??{})};delete w.method;delete w.success;delete w.pathIdentity;delete w.page;
 return {...rest,path:rest.path.replace("{booking}","{code}"),...(Object.keys(w).length?{wire:w}:{})};})});

test("one behaviour, two bindings: the IR keeps the canonical form and records the served wire",async()=>{
 const [a,b]=[await build(canonical),await build(declared)];
 assert.deepEqual([a.errors,b.errors],[{},{}]);
 const op=(r,n)=>r.ir.operations.find(o=>o.name===n);
 for(const n of ["register","book","changeBooking"])
  assert.deepEqual([op(b,n).method,op(b,n).statuses.filter(s=>s<300)],[op(a,n).method,op(a,n).statuses.filter(s=>s<300)],n);
 assert.deepEqual(op(b,"book").wire,{method:"PUT",success:200});
 assert.deepEqual(op(b,"register").wire,{success:200});
 assert.deepEqual(op(b,"changeBooking").wire,{pathIdentity:"booking",method:"POST"});
 assert.equal(op(a,"book").wire,undefined);
 assert.deepEqual([wireMethod(op(b,"book")),wireMethod(op(a,"book")),wireMethod(op(b,"changeBooking"))],["PUT","POST","POST"]);
 assert.deepEqual(wireBinding(op(b,"register")),{createdStatus:200});
 assert.deepEqual(uiMethod(op(b,"changeBooking")),{method:"POST",canonicalMethod:"PATCH"});
 // Apart from the wire, both profiles compile to the same behaviour.
 const entities=r=>JSON.stringify(r.ir.entities);
 assert.equal(entities(a),entities(b));
 const sa=strip(a.ir),sb=strip(b.ir);
 for(const n of ["register","signIn","me","book","getBooking","changeBooking"]){
  const x=sa.operations.find(o=>o.name===n),y=sb.operations.find(o=>o.name===n);
  assert.deepEqual({...y,statuses:undefined},{...x,statuses:undefined},n);
 }
 // OpenAPI publishes the declared binding.
 assert.ok(b.openapi.paths["/api/bookings"].put&&!b.openapi.paths["/api/bookings"].post);
 assert.ok(b.openapi.paths["/api/bookings"].put.responses["200"]&&!b.openapi.paths["/api/bookings"].put.responses["201"]);
 assert.ok(b.openapi.paths["/api/bookings/{booking}"].post&&!b.openapi.paths["/api/bookings/{booking}"].patch);
 assert.ok(b.openapi.paths["/api/members"].post.responses["200"]);
 // Both runtimes and the shared UI serve the declared verb and status.
 const nestOps=JSON.parse(b.nest.manifest).operations??JSON.parse(b.nest.manifest).ops;
 const nestOp=n=>nestOps.find(o=>o.name===n);
 assert.deepEqual([nestOp("book").method,nestOp("book").wireMethod,nestOp("book").createdStatus],["POST","PUT",200]);
 assert.deepEqual([nestOp("changeBooking").method,nestOp("changeBooking").wireMethod],["PATCH","POST"]);
 assert.equal(nestOp("register").createdStatus,200);
 assert.match(b.spring.manifest,/new Op\("book","PUT","\/api\/bookings"/);
 assert.match(b.spring.manifest,/new Op\("changeBooking","POST","\/api\/bookings\/\{booking\}"/);
 assert.match(b.spring.manifest,/CREATED_STATUS=java\.util\.Map\.ofEntries\(java\.util\.Map\.entry\("book",200\),java\.util\.Map\.entry\("register",200\)\)/);
 assert.match(a.spring.manifest,/CREATED_STATUS=java\.util\.Map\.ofEntries\(\);/);
 for(const target of ["nest","spring"]){
  const res=b[target].ui.resources.find(x=>x.entity.name==="Booking");
  assert.equal(res.operations.create.method,"PUT",target);
  const edit=JSON.stringify(b[target].ui).match(/"name":"changeBooking","method":"POST","canonicalMethod":"PATCH"/);
  assert.ok(edit,target);
 }
});

test("bindings outside the closed table are refused before emission",async()=>{
 const refusedByTarget=async source=>{
  const r=await build(source);
  if(r.codes)return r.codes;
  return Object.keys(r.errors);
 };
 // A POST edit whose body mixes required and optional fields has no canonical form.
 const mixed=await refusedByTarget(variant(["model BookingChange { @minLength(1) @maxLength(20) court?:string;","model BookingChange { @minLength(1) @maxLength(20) court:string;"]));
 assert.ok(mixed.length,"mixed POST edit must be refused");
 // A read served by another verb stays refused.
 const read=await refusedByTarget(variant(['@route("/api/bookings/{booking}") @get @behavior("get"','@route("/api/bookings/{booking}") @post @behavior("get"']));
 assert.ok(read.length,"POST read must be refused");
});

test("a tampered IR binding is refused by both generators",async()=>{
 const b=await build(declared,{emit:false});
 const tamper=[
  o=>o.name==="getBooking"&&(o.wire={...o.wire,method:"POST"}),
  o=>o.name==="book"&&(o.wire={...o.wire,method:"DELETE"}),
  o=>o.name==="book"&&(o.wire={...o.wire,success:204}),
  o=>o.name==="changeBooking"&&(o.wire={...o.wire,success:200}),
  o=>o.name==="changeBooking"&&(o.wire={...o.wire,method:"PUT"}),
  o=>o.name==="register"&&(o.statuses=[200,400,409]),
  o=>o.name==="listBookings"&&(o.wire={...o.wire,method:"POST"}),
 ];
 for(const [i,t] of tamper.entries()){
  const ir=structuredClone(b.ir);ir.operations.forEach(t);
  assert.throws(()=>assertTransportWire(ir),/Invalid declared|Unsupported/,"case "+i);
  for(const target of ["nestjs","modular-spring"])
   assert.equal(checkTarget(target,structuredClone(ir),structuredClone(b.openapi)).ok,false,target+" case "+i);
 }
});

test("sign-up, sign-in and the own profile are separate operations",async()=>{
 const cut=(source,start)=>{const i=source.indexOf(start),j=source.indexOf(";",source.indexOf("\n op ",i))+1;assert.ok(i>0&&j>i,start);return source.slice(0,i)+source.slice(j);};
 // The own-profile read may be left out; sign-up may answer a declared 200.
 const noProfile=await build(cut(declared,'@route("/api/me")'));
 assert.deepEqual(noProfile.errors,{});
 assert.equal(noProfile.ir.operations.some(o=>o.behavior.kind==="currentAccount"),false);
 for(const target of ["nest","spring"])assert.equal(noProfile[target].ui.account?.current??noProfile[target].ui.account?.currentAccount,undefined,target);
 // Without sign-up nobody could sign in: still refused by both targets.
 const noSignUp=await build(cut(declared,'@route("/api/members")'));
 assert.ok(noSignUp.codes.length||Object.keys(noSignUp.errors).length===2,JSON.stringify(noSignUp.codes));
 assert.equal(noSignUp.nest??noSignUp.spring,undefined);
});
