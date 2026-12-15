import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync,mkdtempSync,rmSync,cpSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {bindManagedRecords,assertManagedRecordSchema,withoutRecords,RECORD_KINDS,RECORD_STATUSES,RECORD_FUNCTION_PATTERNS} from "../../packages/adapters/managed-record.mjs";
import {managedContextualPolicySql,bindManagedContextualPolicy} from "../../packages/adapters/managed-contextual-policy.mjs";
import {bindManagedTransactionLog} from "../../packages/adapters/managed-transaction-log.mjs";

// The UC7 office visits of the composed iTrust2 contract, compiled from source.
const root="examples/vnext/itrust-composed";
const source=readFileSync(join(root,"contracts/main.tsp"),"utf8");
const compile=src=>{
 const tmp=mkdtempSync(join("examples/vnext",".record-"));
 try{
  cpSync(join(root,"contracts"),join(tmp,"contracts"),{recursive:true});
  cpSync(join(root,"tspconfig.yaml"),join(tmp,"tspconfig.yaml"));
  writeFileSync(join(tmp,"contracts/main.tsp"),src);
  const r=spawnSync(join(process.cwd(),"node_modules/.bin/tsp"),["compile",tmp],{encoding:"utf8",timeout:120000});
  assert.equal(r.status,0,(r.stdout??"")+(r.stderr??""));
  const load=f=>JSON.parse(readFileSync(join(tmp,"tsp-output",f),"utf8"));
  return {ir:load("@protocolia/compiler/ir.json"),api:load("@typespec/openapi3/openapi.json")};
 }finally{rmSync(tmp,{recursive:true,force:true});}
};
const built=compile(source);
const clone=()=>structuredClone(built.ir);
const op=(ir,name)=>ir.operations.find(o=>o.name===name);
const entity=(ir,name)=>ir.entities.find(e=>e.name===name);
const families=Object.keys(RECORD_KINDS);

test("office visits bind the record families with author, subject, references and scopes",()=>{
 const plans=bindManagedRecords(built.ir);
 assert.deepEqual(families.map(f=>plans[f].map(p=>[p.operation,p.gate,p.scope??null,p.eligible]).sort()),[
  [["createOfficeVisit","visits.document",null,["hcp"]]],
  [["viewOfficeVisit","visits.read","any",["hcp"]],["viewOwnOfficeVisit","visits.own","subject",["patient"]]],
  [["listDocumentedOfficeVisits","visits.read","author",["hcp"]],["listOwnOfficeVisits","visits.own","subject",["patient"]]],
  [["editOfficeVisit","visits.document","any",["hcp"]]]]);
 const create=plans.record_create[0];
 assert.deepEqual([create.entity,create.key,create.author,create.subject,create.subjectRoles],["OfficeVisit","code","hcp","patient",["patient"]]);
 assert.deepEqual(create.fields,[
  {name:"patient",type:"account"},{name:"hospital",type:"reference",target:"Hospital"},
  {name:"date",type:"string",min:16,max:16,pattern:"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$",moment:'YYYY-MM-DD"T"HH24:MI'},
  {name:"type",type:"enum",values:["general-checkup","general-ophthalmology","ophthalmology-surgery"]},
  {name:"notes",type:"string",min:0,max:500},{name:"prescheduled",type:"int32",min:0,max:1}]);
 assert.ok(withoutRecords(built.ir).operations.every(o=>!o.behavior.kind.startsWith("managedRecord")));
 assert.deepEqual(bindManagedRecords({entities:[],operations:[]}),Object.fromEntries(families.map(f=>[f,[]])));
 const policy=bindManagedContextualPolicy(built.ir);
 assert.ok(policy.resources.includes("OfficeVisit"));
 assert.deepEqual(policy.operations.filter(o=>o.family.startsWith("record_")).map(o=>o.family+":"+o.operation).sort(),
  families.flatMap(f=>plans[f].map(p=>f+":"+p.operation)).sort());
 // The transaction log resolves the other account of each visit entry from the record itself.
 const log=bindManagedTransactionLog(built.ir).entries.filter(e=>e.family.startsWith("record_"));
 assert.deepEqual(log.map(e=>[e.code,e.operation,e.secondary??null,e.secondaryViewable]),[
  [800,"createOfficeVisit",["patient"],true],[801,"viewOfficeVisit",["patient"],true],[802,"editOfficeVisit",["patient"],true],
  [810,"viewOwnOfficeVisit",["hcp"],true],[897,"listDocumentedOfficeVisits",null,false],[898,"listOwnOfficeVisits",null,false]]);
});

test("each record family emits one checked function per operation and one closed audit table",()=>{
 const {plans}=managedContextualPolicySql(built.ir,built.api);
 for(const f of families){
  const ops=plans[f].map(p=>p.operation);
  const tables=plans[f].filter(p=>p.schema.some(l=>l.startsWith("CREATE TABLE public.protocolia_context_"+f+"_event ")));
  assert.equal(tables.length,1,f+" audit table once");
  assert.match(tables[0].schema.join("\n"),new RegExp("operation IN \\("+[...ops].sort().map(o=>"'"+o+"'").join(",")+"\\)"));
  for(const p of plans[f]){
   assert.match(p.functionName,new RegExp(RECORD_FUNCTION_PATTERNS[f]));
   const ddl=p.schema.join("\n");
   assert.match(ddl,new RegExp("REVOKE ALL ON FUNCTION public\\."+p.functionName+"\\(text,jsonb\\) FROM PUBLIC;"));
   assert.match(ddl,/pia_managed_access\(p_digest,false\)/);
   for(const s of RECORD_STATUSES[f])assert.match(ddl,new RegExp("'status',"+s+"\\b"),f+" "+s);
   assert.equal(/CREATE INDEX pia_record_(order|subject|author)_/.test(ddl),f==="record_create",f+" "+p.operation);
  }
 }
 const by=(f,o)=>plans[f].find(p=>p.operation===o).schema.join("\n");
 const create=by("record_create","createOfficeVisit");
 // The author is the session's account; the subject is an enabled patient other than the caller; a missing hospital is a conflict.
 assert.match(create,/VALUES\(v_key,decision->>'account',/);
 assert.match(create,/"enabled"=1 AND "role" IN \('patient'\) FOR SHARE/);
 assert.match(create,/->>'patient'=decision->>'account' THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(create,/EXCEPTION WHEN foreign_key_violation THEN RETURN jsonb_build_object\('status',409\)/);
 assert.match(create,/to_char\(\(p_input->'values'->>'date'\)::timestamp,'YYYY-MM-DD"T"HH24:MI'\)<>/);
 assert.match(by("record_view","viewOwnOfficeVisit"),/AND r\."patient"=decision->>'account' FOR SHARE/);
 assert.doesNotMatch(by("record_view","viewOfficeVisit"),/AND r\."(patient|hcp)"=decision/);
 assert.match(by("record_list","listDocumentedOfficeVisits"),/AND r\."hcp"=decision->>'account' ORDER BY/);
 assert.match(by("record_edit","editOfficeVisit"),/FOR UPDATE[\s\S]*IS DISTINCT FROM p_input->'expected'[\s\S]*UPDATE public\."office_visit" SET "patient"=/);
 assert.doesNotMatch(by("record_edit","editOfficeVisit"),/SET[^;]*"hcp"=/);
});

test("record schemas are checked against the OpenAPI document",()=>{
 for(const f of families)for(const p of bindManagedRecords(built.ir)[f])assertManagedRecordSchema(f)(built.ir,p.operation,built.api);
 const api=structuredClone(built.api);
 delete api.components.schemas.OfficeVisitRecord.properties.hcp;
 api.components.schemas.OfficeVisitRecord.required=api.components.schemas.OfficeVisitRecord.required.filter(x=>x!=="hcp");
 assert.throws(()=>assertManagedRecordSchema("record_view")(built.ir,"viewOfficeVisit",api),/closed record_view DTO/);
 const loose=structuredClone(built.api);
 loose.components.schemas.OfficeVisitValues.properties.notes.maxLength=501;
 assert.throws(()=>assertManagedRecordSchema("record_create")(built.ir,"createOfficeVisit",loose),/exact record field notes/);
});

test("record bindings refuse open, borrowed or crossed authority",()=>{
 const refuses=(mutate,pattern)=>{const ir=clone();mutate(ir);assert.throws(()=>bindManagedRecords(ir),pattern);};
 refuses(ir=>{op(ir,"viewOfficeVisit").capability="public";},/held protected authority/);
 refuses(ir=>{op(ir,"viewOfficeVisit").managedRecord.scope="everyone";},/closed scope/);
 refuses(ir=>{op(ir,"editOfficeVisit").managedRecord.scope="subject";},/closed scope/);
 refuses(ir=>{op(ir,"viewOwnOfficeVisit").managedRecord.scope="any";},/subject roles reach only their own records/);
 refuses(ir=>{op(ir,"viewOfficeVisit").managedRecord.scope="subject";},/subject scope held by subject roles only/);
 refuses(ir=>{op(ir,"listOwnOfficeVisits").managedRecord.scope="author";},/author scope held by author roles only/);
 refuses(ir=>{op(ir,"createOfficeVisit").managedRecord.subjectRoles=["hcp"];},/authors are not subjects/);
 refuses(ir=>{op(ir,"createOfficeVisit").managedRecord.subjectRoles=["admin"];},/subject roles/);
 refuses(ir=>{op(ir,"createOfficeVisit").managedRecord.subject="hcp";},/distinct author and subject/);
 refuses(ir=>{op(ir,"createOfficeVisit").managedRecord.author="hospital";},/account reference hospital/);
 refuses(ir=>{op(ir,"listOwnOfficeVisits").managedRecord.maximum=101;},/bounded list maximum/);
 refuses(ir=>{op(ir,"viewOfficeVisit").managedRecord.extra=true;},/closed descriptor/);
 refuses(ir=>{op(ir,"viewOfficeVisit").statuses=[200,400,401,403];},/closed protected record_view/);
 refuses(ir=>{ir.operations=ir.operations.filter(o=>o.name!=="createOfficeVisit");},/created through exactly one operation/);
 refuses(ir=>{op(ir,"listOwnOfficeVisits").managedRecord.scope="subject";op(ir,"viewOwnOfficeVisit").managedRecord.scope="subject";
  ir.operations.push({...structuredClone(op(ir,"viewOwnOfficeVisit")),name:"viewOwnAgain",path:"/api/office-visits/again",managedRecord:{entity:"OfficeVisit",operation:"viewOwnAgain",scope:"subject"}});},/distinct record_view scopes/);
 refuses(ir=>{entity(ir,"OfficeVisit").fields.find(f=>f.name==="hospital").reference.onDelete="cascade";},/record reference hospital/);
 refuses(ir=>{entity(ir,"OfficeVisit").fields.find(f=>f.name==="notes").maxLength=501;},/closed scalar record field notes/);
 refuses(ir=>{entity(ir,"OfficeVisit").fields.find(f=>f.name==="notes").nullable=true;},/closed scalar record field notes/);
 refuses(ir=>{entity(ir,"OfficeVisit").fields.find(f=>f.name==="patient").unique=true;},/account reference patient/);
});
