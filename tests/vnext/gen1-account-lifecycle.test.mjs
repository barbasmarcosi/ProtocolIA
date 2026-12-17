// GEN-1: account lifecycle composed from declared, reusable pieces (sign-up
// acknowledgment, current-account projection, key availability, declared
// roles, administration and removal, password bounds). Positive generation on
// both targets plus closed negative variants; HTTP/DB/browser behaviour is
// checked by scripts/vnext/probe-library-accounts-http.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {compile,NodeHost} from "@typespec/compiler";
import {getOpenAPI3} from "@typespec/openapi3";
import {compileDomain} from "../../packages/compiler/dist/index.js";
import {generate as nest} from "../../packages/adapters/nest/generate.mjs";
import {generate as spring} from "../../packages/adapters/modular/generate.mjs";
import {accountRolePlan,accountAdminPlans,accountRoleSql,accountAdminSql} from "../../packages/adapters/account-roles.mjs";
import {keyAvailabilityPlans} from "../../packages/adapters/key-availability.mjs";

const library=readFileSync("examples/vnext/library-accounts/contracts/main.tsp","utf8");
async function build(source,{emit=true}={}){
 const root=mkdtempSync(resolve("tests/vnext/.gen1-"));
 try{
  const path=join(root,"main.tsp");writeFileSync(path,source);
  const program=await compile(NodeHost,path,{noEmit:true});
  const ir=compileDomain(program);
  const codes=program.diagnostics.filter(d=>d.severity==="error").map(d=>d.code);
  if(!ir||codes.length)return {codes};
  const [result]=await getOpenAPI3(program,{"openapi-versions":["3.1.0"]});
  const out={codes,ir,errors:{}};
  if(emit)for(const [target,generate] of [["nest",nest],["spring",spring]]){
   try{generate(structuredClone(ir),structuredClone(result.document),join(root,target));
    out[target]=target==="nest"?readFileSync(join(root,"nest/src/manifest.json"),"utf8"):readFileSync(join(root,"spring/src/main/java/dev/protocolia/modular/Manifest.java"),"utf8");
   }catch(error){out.errors[target]=String(error.message);}
  }
  return out;
 }finally{rmSync(root,{recursive:true,force:true});}
}
const variant=(...pairs)=>{let s=library;for(const [a,b] of pairs){assert.ok(s.includes(a),a);s=s.replace(a,b);}return s;};
async function refused(source,pattern){
 const r=await build(source);
 if(process.env.GEN1_TRACE)console.log(JSON.stringify({codes:r.codes,errors:r.errors}));
 if(r.codes.length){assert.ok(r.codes.some(c=>pattern.test(c)),r.codes.join(" "));return;}
 assert.ok(r.errors.nest&&r.errors.spring,"both targets must refuse: "+JSON.stringify(r.errors));
 assert.match(r.errors.nest,pattern);assert.match(r.errors.spring,pattern);
}

test("library patrons: lifecycle pieces reach the IR and both targets",async()=>{
 const r=await build(library);
 assert.deepEqual(r.errors,{});
 const op=n=>r.ir.operations.find(o=>o.name===n);
 assert.deepEqual(op("apply").accountReply,{acknowledgment:{registered:true,message:"Patron registered"}});
 assert.deepEqual(op("apply").passwordBounds,{min:10,max:40});
 assert.equal(op("signIn").passwordBounds,undefined);
 assert.deepEqual(op("cardAvailable").keyAvailability,{response:"available"});
 assert.equal(op("makeLibrarian").assignRole,"librarian");
 const roles=accountRolePlan(r.ir);
 assert.deepEqual({initial:roles.initial,bootstrap:roles.bootstrap,column:roles.column},{initial:"patron",bootstrap:"librarian",column:"role"});
 assert.deepEqual(roles.grants.patron,["loans.read","loans.write","patrons.self"]);
 const admin=accountAdminPlans(r.ir);
 assert.deepEqual([...admin.keys()].sort(),["makeLibrarian","removePatron","setRole"]);
 assert.equal(admin.get("setRole").input,"role");assert.equal(admin.get("makeLibrarian").value,"librarian");
 assert.equal(admin.get("makeLibrarian").status,200);
 assert.deepEqual(admin.get("removePatron").owned,[{entity:"Loan",table:"loan",column:"patron"}]);
 // Card availability counts every login column, the address check one key.
 const k=keyAvailabilityPlans(r.ir);
 assert.match(k.get("cardAvailable").nest,/"card_number"=\$1 OR "email"=\$1/);
 const sql=accountRoleSql(r.ir).join("\n");
 assert.match(sql,/ALTER COLUMN role SET DEFAULT 'patron'/);
 assert.match(sql,/CREATE TRIGGER pia_owner_live_loan BEFORE INSERT OR UPDATE OF patron ON public\.loan/);
 const statements=accountAdminSql(r.ir,admin.get("removePatron"),{actor:":a",key:":k",target:":t",value:":v"});
 assert.match(statements.lock,/ORDER BY id FOR UPDATE$/);
 assert.deepEqual(Object.keys(statements).sort(),["guard","lock","owned","remove","target","tombstone"]);
 // Both targets carry the same closed plans.
 const manifest=JSON.parse(r.nest);
 assert.equal(manifest.account.roles.initial,"patron");
 assert.equal(manifest.operations.find(o=>o.name==="removePatron").accountAdmin.kind,"accountDelete");
 assert.match(r.spring,/ACCOUNT_ROLES=new AccountRoles\("role","role","patron","librarian"/);
 assert.match(r.spring,/java\.util\.Map\.entry\("setRole",new AccountAdmin\("accountRole","cardNumber",204/);
});

test("library patrons: unsafe or ambiguous account declarations are refused",async()=>{
 const caps='"patron=patrons.self,loans.read,loans.write;librarian=patrons.self,loans.read,loans.write,patrons.admin"';
 const cases=[
  // The role is never chosen at sign-up.
  [variant(['@maxLength(30) phone?:string|null; @password','@maxLength(30) phone?:string|null; role:PatronRole; @password']),/Invalid account signup DTO/],
  // An administrative grant the initial role already holds is not administrative.
  [variant(['@behavior("accountRole","Patron","cardNumber","role") @capability("patrons.admin")','@behavior("accountRole","Patron","cardNumber","role") @capability("loans.read")']),/administrative account grant that the initial role does not hold/],
  // Every declared grant must belong to some role.
  [variant([caps,'"patron=patrons.self,loans.read,loans.write;librarian=patrons.self,loans.read,loans.write"']),/every account capability belongs to a role/],
  // The bootstrap role differs from the initial one.
  [variant(['loans.write,patrons.admin","librarian")','loans.write,patrons.admin","patron")']),/bootstrap role is a declared role other than the initial one/],
  // Administration names another account by a public key, never the private identity.
  [variant(['@route("/api/patrons/{cardNumber}/role") @put @behavior("accountRole","Patron","cardNumber","role")','@route("/api/patrons/{id}/role") @put @behavior("accountRole","Patron","id","role")'],['op setRole(@path cardNumber:string','op setRole(@path id:string']),/never its private identity/],
  // Removal declares the conflict for accounts that still own records.
  [variant(['|Unauthorized|Forbidden|Missing|Conflict;\n @entity','|Unauthorized|Forbidden|Missing;\n @entity']),/declares 409 for an account that still owns records/],
  // A role-changing input declares 400 for an invalid role.
  [variant(['op setRole(@path cardNumber:string,@body input:RoleChange):{@statusCode _:204;}|Invalid|','op setRole(@path cardNumber:string,@body input:RoleChange):{@statusCode _:204;}|']),/declares 400 for an invalid role/],
  // A 200 answer is a constant acknowledgment only.
  [variant(['model Promoted {promoted:true;}','model Promoted {promoted:boolean;}']),/invalid-account-administration/],
  // Availability is about one unique key with a declared grant.
  [variant(['@behavior("keyAvailable","Patron","cardNumber") @capability("public")\n op cardAvailable(@query cardNumber:string)','@behavior("keyAvailable","Patron","fullName") @capability("public")\n op cardAvailable(@query fullName:string)']),/invalid-key-availability/],
  [variant(['@behavior("keyAvailable","Patron","email","address") @capability("patrons.self")','@behavior("keyAvailable","Patron","email","address") @capability("patrons.audit")']),/Key availability: undeclared grant/],
  // Password bounds stay within reviewed limits.
  [variant(['@password @minLength(10) @maxLength(40) password:string;','@password @minLength(0) @maxLength(40) password:string;']),/invalid-password-bounds/],
  [variant(['@password @minLength(10) @maxLength(40) password:string;','@password @minLength(10) @maxLength(2000) password:string;']),/invalid-password-bounds/],
 ];
 for(const [source,pattern] of cases)await refused(source,pattern);
});
