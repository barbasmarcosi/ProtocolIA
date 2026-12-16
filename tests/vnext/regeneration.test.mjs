import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,renameSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {diffContracts,additiveSql,validateOpenApiEvolution,entityInsertions,schemaInsertions,authorizationChange,lengthChanges,rangeChanges,requiredChanges,renameChanges,evolutionDeclaration,evolutionDirectives,backfillChanges,choiceChanges,computedChanges,computedRuleChanges,referenceChanges} from "../../packages/cli/regeneration.mjs";
import {sealApp,verifyApp} from "../../packages/cli/ownership.mjs";
import {migrationColumnMoves} from "../../packages/cli/database-preflight.mjs";

const base={
  irVersion:"vnext-a0.1",namespace:"Acme",
  entities:[
    {name:"Equipment",publicIdentity:"code",view:"Equipment",fields:[
      {name:"code",type:"string",required:true,nullable:false,unique:true,maxLength:40},
      {name:"name",type:"string",required:true,nullable:false,unique:false,maxLength:80}
    ]},
    {name:"Inspection",publicIdentity:"number",fields:[
      {name:"number",type:"string",required:true,nullable:false,unique:true,maxLength:40},
      {name:"equipmentCode",type:"string",required:true,nullable:false,unique:false,maxLength:40,
        reference:{target:"Equipment",onDelete:"restrict"}}
    ]}
  ],
  operations:[
    {name:"getEquipment",entity:"Equipment",capability:"equipment.read",method:"GET",
      path:"/api/equipment/{code}",behavior:{kind:"get"},statuses:[200]}
  ]
};
const change=fn=>{const current=structuredClone(base);fn(current);return current;};
test("A5 accepts label/order/nullable optional addition without dropping columns",()=>{
  const evolved=change(ir=>{
    ir.entities[0].view="Revised Equipment";
    ir.entities[1].fields.unshift({name:"checkedAt",type:"utcDateTime",required:false,nullable:true,unique:false});
  });
  const plan=diffContracts(base,evolved);
  assert.equal(plan.compatible,true);
  assert.equal(plan.changes.length,2);
  assert.equal(additiveSql(plan),"ALTER TABLE inspection ADD COLUMN checked_at TIMESTAMP WITH TIME ZONE;");
});
test("A5 rejects changing public identity, field type, permissions, deletion and required addition",()=>{
  const mutations=[
    ir=>{ir.entities[0].publicIdentity="name";},
    ir=>{ir.entities[0].fields[1].type="int32";},
    ir=>{ir.operations[0].capability="public";},
    ir=>{ir.entities[0].fields.pop();},
    ir=>{ir.entities[0].fields.push({name:"new",type:"string",required:true,nullable:false});},
    ir=>{ir.entities[0].fields.push({name:"new",type:"string",required:false,nullable:false});},
    ir=>{ir.entities[0].fields.push({name:"new",type:"string",required:false,nullable:true,unique:true});},
    ir=>{ir.entities.pop();}
  ];
  for(const mutate of mutations){
    const plan=diffContracts(base,change(mutate));
    assert.equal(plan.compatible,false,JSON.stringify(plan));
    assert.throws(()=>additiveSql(plan),/Refusing destructive migration/);
  }
});
test("A5 allows additive integer and string columns with contract constraints",()=>{
  const next=change(ir=>ir.entities[0].fields.push({
    name:"count",type:"int32",required:false,nullable:true,unique:false,min:0
  },{name:"description",type:"string",required:false,nullable:true,unique:false,maxLength:90}));
  assert.match(additiveSql(diffContracts(base,next)),/ALTER TABLE equipment ADD COLUMN count INTEGER CHECK \(count>=0\)/);
  assert.match(additiveSql(diffContracts(base,next)),/description VARCHAR\(90\)/);
});
function fixture(){
  const root=mkdtempSync(join(tmpdir(),"protocolia-a5-unit-"));
  for(const path of ["src/main/java/dev","src/main/resources","web/src","extensions"]){
    mkdirSync(join(root,path),{recursive:true});
  }
  writeFileSync(join(root,"src/main/java/dev/Generated.java"),"public final class Generated {}");
  writeFileSync(join(root,"src/main/resources/application.properties"),"app=ok\n");
  writeFileSync(join(root,"web/src/App.jsx"),"export default function App(){}");
  writeFileSync(join(root,"protocolia-contract-ir.json"),JSON.stringify(base));
  writeFileSync(join(root,"protocolia-contract-openapi.json"),JSON.stringify({openapi:"3.1.0",components:{schemas:{}}}));
  writeFileSync(join(root,"protocolia-build.json"),JSON.stringify({builder:"protocolia-cli-vnext-a2"}));
  writeFileSync(join(root,"extensions/consumer.txt"),"keep me");
  return root;
}
test("A5 checksum seal permits independent consumer extensions and catches generated edits",()=>{
  const root=fixture();
  sealApp(root);verifyApp(root);
  writeFileSync(join(root,"extensions/consumer.txt"),"keep me unchanged");
  verifyApp(root);
  writeFileSync(join(root,"web/src/App.jsx"),"modified generated UI");
  assert.throws(()=>verifyApp(root),/Managed files modified/);
});
test("A5 ownership detects new foreign source file in managed tree",()=>{
  const root=fixture();
  sealApp(root);
  writeFileSync(join(root,"src/main/java/dev/Injected.java"),"class Injected{}");
  assert.throws(()=>verifyApp(root),/Managed files modified/);
});
test("A5 missing seal fails closed rather than assuming a legacy output is safe",()=>{
  assert.throws(()=>verifyApp(fixture()),/Unsealed output/);
});

test("A5 rejects hidden HTTP DTO/validation drift even when IR is unchanged",()=>{
  const oldIr=change(ir=>ir.operations.push({
    name:"createInspection",entity:"Inspection",capability:"inspections.write",
    method:"POST",path:"/api/inspections",behavior:{kind:"create"},request:"InspectionRequest",statuses:[201]
  }));
  const newIr=structuredClone(oldIr);
  newIr.entities[1].fields.push({name:"checkedAt",type:"utcDateTime",required:false,nullable:true,unique:false});
  const property={type:["string","null"],format:"date-time"};
  const oldApi={openapi:"3.1.0",info:{title:"X",version:"1"},
    components:{schemas:{
      Inspection:{type:"object",properties:{number:{type:"string"}}},
      InspectionRequest:{type:"object",properties:{number:{type:"string"}}}
    }},paths:{}};
  const nextApi=structuredClone(oldApi);
  nextApi.components.schemas.Inspection.properties.checkedAt=structuredClone(property);
  nextApi.components.schemas.InspectionRequest.properties.checkedAt=structuredClone(property);
  const diff=diffContracts(oldIr,newIr);
  assert.equal(diff.compatible,true);
  assert.deepEqual(validateOpenApiEvolution(oldApi,nextApi,oldIr,newIr,diff),[]);
  const unsafe=structuredClone(nextApi);
  unsafe.components.schemas.InspectionRequest.properties.checkedAt.maxLength=20;
  assert.match(validateOpenApiEvolution(oldApi,unsafe,oldIr,newIr,diff).join(";"),
    /does not match entity and create-request/);
  const invisible=structuredClone(oldApi);
  invisible.components.schemas.InspectionRequest.properties.number.maxLength=19;
  assert.match(validateOpenApiEvolution(oldApi,invisible,oldIr,oldIr,diffContracts(oldIr,oldIr)).join(";"),
    /Undeclared OpenAPI/);
});

test("R4 verifies all generated Nest security files in the app ownership seal",()=>{
  const root=fixture();
  mkdirSync(join(root,"src"),{recursive:true});
  for(const name of ["main.ts","BffSession.ts","BffKeyring.ts","ProviderWebhookVerifier.ts"])
    writeFileSync(join(root,"src",name),"export const moduleName = "+JSON.stringify(name)+";");
  sealApp(root);
  verifyApp(root);
  for(const name of ["BffSession.ts","BffKeyring.ts","ProviderWebhookVerifier.ts"]){
    const path=join(root,"src",name),old=readFileSync(path,"utf8");
    writeFileSync(path,old+"\\n// injection\\n");
    assert.throws(()=>verifyApp(root),/Managed files modified/);
    writeFileSync(path,old);
    verifyApp(root);
  }
});

test("generated operational SQL is sealed and manual changes are rejected",()=>{
  const root=fixture();
  for(const name of [
    "protocolia-provider-journal-runtime-isolation.sql",
    "protocolia-provider-journal-truncate-upgrade.sql",
    "protocolia-reconciliation-internal-export.sql",
    "protocolia-tenant-rls-role-candidate.sql",
    "protocolia-subject-role-guard-candidate.sql"
  ]){
    writeFileSync(join(root,name),"SELECT 1;");
    sealApp(root);
    verifyApp(root);
    writeFileSync(join(root,name),"SELECT 2;");
    assert.throws(()=>verifyApp(root),/Managed files modified/);
    writeFileSync(join(root,name),"SELECT 1;");
  }
});

for(const path of ["src/main", "web/src", "protocolia-contract-ir.json", "protocolia-ownership.json"]){
  test("ownership rejects linked managed root or ancestor: "+path,t=>{
    const root=fixture();t.after(()=>rmSync(root,{recursive:true,force:true}));
    sealApp(root);
    const original=join(root,path),saved=original+"-saved";
    renameSync(original,saved);symlinkSync(saved,original);
    assert.throws(()=>verifyApp(root),/Symbolic link/);
    assert.throws(()=>sealApp(root),/Symbolic link/);
  });
}
test("ownership rejects broken managed links rather than omitting them",t=>{
  const root=fixture();t.after(()=>rmSync(root,{recursive:true,force:true}));
  sealApp(root);
  symlinkSync(join(root,"absent"),join(root,"protocolia-provider-journal-runtime-isolation.sql"));
  assert.throws(()=>verifyApp(root),/Symbolic link/);
  assert.throws(()=>sealApp(root),/Symbolic link/);
});

const reminder={name:"ServiceReminder",publicIdentity:"reminderId",fields:[
  {name:"reminderId",type:"string",required:true,nullable:false,unique:true,maxLength:32},
  {name:"equipmentCode",type:"string",required:true,nullable:false,unique:false,maxLength:40,
    reference:{target:"Equipment",onDelete:"restrict"}}
]};
const reminderOp={name:"getServiceReminder",entity:"ServiceReminder",capability:"equipment.read",
  method:"GET",path:"/api/service-reminders/{reminderId}",behavior:{kind:"get"},statuses:[200]};
test("I1 plans a new related entity and its operations as an entity addition",()=>{
  const plan=diffContracts(base,change(ir=>{ir.entities.push(structuredClone(reminder));ir.operations.push(structuredClone(reminderOp));}));
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  assert.deepEqual(plan.changes.map(c=>c.kind),["addEntity","addOperation"]);
  assert.equal(plan.changes[0].table,"service_reminder");
  assert.equal(plan.changes[1].newEntity,true);
  // The SQL must come from the generator, never from a guess.
  assert.throws(()=>additiveSql(plan),/derived from the generator/);
  assert.equal(additiveSql({...plan,derivedSql:["CREATE TABLE service_reminder (\n  x INTEGER\n);"]}),
    "CREATE TABLE service_reminder (\n  x INTEGER\n);");
});
test("I1 refuses mixing an entity addition with other changes, and colliding tables",()=>{
  // Schema-only changes travel together: all of their SQL comes from the generator.
  const together=diffContracts(base,change(ir=>{
    ir.entities.push(structuredClone(reminder));
    ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20});
  }));
  assert.equal(together.compatible,true,JSON.stringify(together.blockers));
  const mixed=diffContracts(base,change(ir=>{
    ir.entities.push(structuredClone(reminder));
    ir.operations.push({...structuredClone(ir.operations[0]),name:"secondLookup",path:ir.operations[0].path+"/second"});
  }));
  assert.equal(mixed.compatible,false);
  const internal=diffContracts(base,change(ir=>ir.entities.push({...structuredClone(reminder),name:"ProtocoliaAuditEvent"})));
  assert.match(internal.blockers.join(";"),/collides/);
  const existingOpChange=diffContracts(base,change(ir=>{
    ir.entities.push(structuredClone(reminder));ir.operations[0].capability="public";}));
  assert.equal(existingOpChange.compatible,false);
});
test("I1 takes only whole statements that create or constrain the new table",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY",");",
    "CREATE TABLE inspection (","  number VARCHAR(40) PRIMARY KEY",");",
    "ALTER TABLE inspection ADD CONSTRAINT fk_inspection_equipment_code FOREIGN KEY (equipment_code) REFERENCES equipment (code) ON DELETE RESTRICT;"];
  const table=["CREATE TABLE service_reminder (","  reminder_id VARCHAR(32) PRIMARY KEY",");"];
  const fk="ALTER TABLE service_reminder ADD CONSTRAINT fk_service_reminder_equipment_code FOREIGN KEY (equipment_code) REFERENCES equipment (code) ON DELETE RESTRICT;";
  const index='CREATE INDEX IF NOT EXISTS idx_pia_1 ON "service_reminder" ("equipment_code");';
  const after=[...before.slice(0,6),...table,before[6],fk,index];
  const ok=entityInsertions(before,after,["service_reminder"]);
  assert.deepEqual(ok.blockers,[]);
  assert.deepEqual(ok.sql,[table.join("\n"),fk+"\n"+index]);
  const changed=entityInsertions(before,after.map(l=>l==="  number VARCHAR(40) PRIMARY KEY"?"  number VARCHAR(80) PRIMARY KEY":l),["service_reminder"]);
  assert.match(changed.blockers.join(";"),/Existing generated schema changes/);
  for(const extra of [
    "CREATE TABLE protocolia_audit_event (id BIGSERIAL PRIMARY KEY);",
    "CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN DELETE FROM service_reminder; END $$;",
    "ALTER TABLE equipment ADD CONSTRAINT x CHECK (code <> 'service_reminder');",
    "DROP TABLE equipment;"]){
    const r=entityInsertions(before,[...after,extra],["service_reminder"]);
    assert.match(r.blockers.join(";"),/outside the evolved tables/,extra);
    assert.deepEqual(r.sql,[]);
  }
});

test("I2 turns new elements of an existing table into ALTER TABLE ADD",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY",");",
    "CREATE TABLE inspection (","  number VARCHAR(40) PRIMARY KEY,","  status VARCHAR(20)",");"];
  const after=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY",");",
    "CREATE TABLE inspection (","  number VARCHAR(40) PRIMARY KEY,","  status VARCHAR(20),",
    "  severity VARCHAR(10),","  amount NUMERIC(12,2),","  backup_code VARCHAR(40),",
    "  CONSTRAINT ck_inspection_severity CHECK (severity IN ('low', 'high'))",");",
    "ALTER TABLE inspection ADD CONSTRAINT fk_inspection_backup_code FOREIGN KEY (backup_code) REFERENCES equipment (code) ON DELETE RESTRICT;",
    'CREATE INDEX IF NOT EXISTS idx_pia_2 ON "inspection" ("backup_code");'];
  const ok=schemaInsertions(before,after,{alteredTables:["inspection"]});
  assert.deepEqual(ok.blockers,[]);
  assert.deepEqual(ok.sql,[
    "ALTER TABLE inspection ADD COLUMN severity VARCHAR(10);",
    "ALTER TABLE inspection ADD COLUMN amount NUMERIC(12,2);",
    "ALTER TABLE inspection ADD COLUMN backup_code VARCHAR(40);",
    "ALTER TABLE inspection ADD CONSTRAINT ck_inspection_severity CHECK (severity IN ('low', 'high'));",
    after[11]+"\n"+after[12]]);
  // A table the plan does not alter, a column that needs a value, or a dropped line is refused.
  assert.match(schemaInsertions(before,after,{alteredTables:["equipment"]}).blockers.join(";"),/does not alter|outside/);
  for(const line of ["  severity VARCHAR(10) NOT NULL","  severity VARCHAR(10) DEFAULT 'low'","  severity BIGSERIAL PRIMARY KEY"]){
    const r=schemaInsertions(before,after.map(l=>l==="  severity VARCHAR(10),"?line+",":l),{alteredTables:["inspection"]});
    assert.match(r.blockers.join(";"),/needs? a value|would need a value/,line);
    assert.deepEqual(r.sql,[]);
  }
  assert.match(schemaInsertions(before,after.filter(l=>l!=="  status VARCHAR(20),"),{alteredTables:["inspection"]}).blockers.join(";"),/Existing generated schema changes/);
  // A foreign key on a table that gains no field is not this evolution's.
  const foreign="ALTER TABLE equipment ADD CONSTRAINT fk_equipment_x FOREIGN KEY (x) REFERENCES inspection (number);";
  assert.match(schemaInsertions(before,[...after,foreign],{alteredTables:["inspection"]}).blockers.join(";"),/outside the evolved tables/);
});
test("I2 plans new optional fields of any supported kind, and refuses ones that change existing rows",()=>{
  const field=extra=>change(ir=>ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20,...extra}));
  for(const extra of [{choices:["a","b"]},{type:"decimal",decimal:{precision:12,scale:2},maxLength:undefined}]){
    const plan=diffContracts(base,field(extra));
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.equal(plan.changes[0].derived,true);
    assert.throws(()=>additiveSql(plan),/derived from the generator/);
  }
  assert.equal(diffContracts(base,field({})).changes[0].derived,undefined);
  for(const [extra,message] of [[{required:true,nullable:false},/optional, nullable/],[{unique:true},/optional, nullable/],
    [{initial:"a"},/initial|existing rows/],[{serverTimestamp:true},/existing rows/],[{computedSum:["a"]},/existing rows|computed field/]]){
    assert.match(diffContracts(base,field(extra)).blockers.join(";"),message,JSON.stringify(extra));
  }
  const mixed=diffContracts(base,change(ir=>{
    ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20,choices:["a"]});
    ir.operations[0].capability="public";}));
  assert.equal(mixed.compatible,false);
});
test("I3 plans moving operations to a capability the old contract never named",()=>{
  const moved=diffContracts(base,change(ir=>{ir.operations[0].capability="equipment.inspect";}));
  assert.equal(moved.compatible,true,JSON.stringify(moved.blockers));
  assert.deepEqual(moved.changes,[{kind:"changeCapability",operation:"getEquipment",
    from:"equipment.read",to:"equipment.inspect"}]);
  assert.equal(additiveSql(moved),"");
  // A name the old contract already uses, anywhere in it, is refused.
  const named=change(ir=>{ir.entities[0].fields.push({name:"x",type:"string",required:false,nullable:true,unique:false,uiHelp:"equipment.audit"});});
  assert.match(diffContracts(named,change(ir=>{ir.entities[0].fields.push({name:"x",type:"string",required:false,nullable:true,unique:false,uiHelp:"equipment.audit"});ir.operations[0].capability="equipment.audit";})).blockers.join(";"),/never named/);
  for(const [to,message] of [["public",/public/],["Bad Name",/never named/]])
    assert.match(diffContracts(base,change(ir=>{ir.operations[0].capability=to;})).blockers.join(";"),message,to);
  const mixed=diffContracts(base,change(ir=>{ir.operations[0].capability="equipment.inspect";
    ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20});}));
  assert.match(mixed.blockers.join(";"),/own evolution step/);
  const routed=diffContracts(base,change(ir=>{ir.operations[0].capability="equipment.inspect";ir.operations[0].path+="x";}));
  assert.match(routed.blockers.join(";"),/routing\/capability changed/);
});
test("I3 refuses a capability move that lets a built-in role call more",()=>{
  const grants=(read,write)=>({readCapabilities:read,writeCapabilities:write,auditCapabilities:[],
    assignmentCapabilities:[],fieldReadCapabilities:[]});
  const oldIr={operations:[{name:"get",capability:"a.read"},{name:"create",capability:"a.write"}]};
  const renamed={operations:[{name:"get",capability:"a.read"},{name:"create",capability:"a.manage"}]};
  assert.deepEqual(authorizationChange(oldIr,grants(["a.read"],["a.write"]),renamed,grants(["a.read"],["a.manage"])).blockers,[]);
  // A generator that put the new name in the reader's list would open writes to readers.
  assert.match(authorizationChange(oldIr,grants(["a.read"],["a.write"]),renamed,grants(["a.read","a.manage"],[])).blockers.join(";"),
    /lets the reader call create/);
  assert.match(authorizationChange(oldIr,grants(["a.read"],["a.write","a.submit"]),renamed,grants(["a.read"],["a.manage"])).blockers.join(";"),
    /reader also submits/);
});
test("I4 plans a text field's new maximum length as its own step",()=>{
  for(const [to,narrows] of [[160,false],[60,true]]){
    const plan=diffContracts(base,change(ir=>{ir.entities[0].fields[1].maxLength=to;}));
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.deepEqual(plan.changes,[{kind:"changeMaxLength",entity:"Equipment",field:"name",from:80,to,narrows}]);
    // Without SQL taken from the generator there is nothing to apply.
    assert.throws(()=>additiveSql(plan),/not derived from the generator/);
    assert.equal(additiveSql({...plan,derivedSql:["ALTER TABLE equipment ALTER COLUMN name TYPE VARCHAR("+to+");"]}),
      "ALTER TABLE equipment ALTER COLUMN name TYPE VARCHAR("+to+");");
  }
  // Identity, reference and unique fields keep their length.
  assert.match(diffContracts(base,change(ir=>{ir.entities[0].fields[0].maxLength=60;})).blockers.join(";"),/identity, unique or reference/);
  assert.match(diffContracts(base,change(ir=>{ir.entities[1].fields[1].maxLength=60;})).blockers.join(";"),/identity, unique or reference/);
  // Any other change to the same field, or a length change mixed with other changes, is refused.
  assert.match(diffContracts(base,change(ir=>{ir.entities[0].fields[1].maxLength=160;ir.entities[0].fields[1].minLength=2;})).blockers.join(";"),/Incompatible field/);
  assert.match(diffContracts(base,change(ir=>{ir.entities[0].fields[1].maxLength=160;
    ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20});})).blockers.join(";"),/own evolution step/);
});
test("I4 takes only the VARCHAR length of the changed columns from the generated schema",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  name VARCHAR(80) NOT NULL CHECK (char_length(name) >= 1)",");"];
  const changeOf=to=>[{kind:"changeMaxLength",entity:"Equipment",field:"name",from:80,to}];
  const widened=before.map(l=>l.replace("VARCHAR(80)","VARCHAR(160)"));
  assert.deepEqual(lengthChanges(before,widened,changeOf(160)),
    {blockers:[],sql:["ALTER TABLE equipment ALTER COLUMN name TYPE VARCHAR(160);"]});
  // A different check, another column or an extra line is not a length change.
  for(const after of [
    widened.map(l=>l.replace(">= 1",">= 2")),
    before.map(l=>l.replace("VARCHAR(40)","VARCHAR(60)")),
    [...widened.slice(0,3),"  note VARCHAR(20)",");"]
  ])assert.ok(lengthChanges(before,after,changeOf(160)).blockers.length,after.join("|"));
  // The generator must actually change the column.
  assert.match(lengthChanges(before,before,changeOf(160)).blockers.join(";"),/no column/);
});
test("I4 accepts only the declared maxLength in the entity and its request models",()=>{
  const plan={changes:[{kind:"changeMaxLength",entity:"Equipment",field:"name",from:80,to:160}]};
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate"}]};
  const api=len=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",properties:{name:{type:"string",maxLength:len}}},
    EquipmentCreate:{type:"object",properties:{name:{type:"string",maxLength:len}}},
    Other:{type:"object",properties:{name:{type:"string",maxLength:80}}}}}});
  assert.deepEqual(validateOpenApiEvolution(api(80),api(160),ir,ir,plan),[]);
  const drift=api(160);drift.components.schemas.Other.properties.name.maxLength=160;
  assert.ok(validateOpenApiEvolution(api(80),drift,ir,ir,plan).length);
  const extra=api(160);extra.components.schemas.Equipment.properties.name.minLength=2;
  assert.match(validateOpenApiEvolution(api(80),extra,ir,ir,plan).join(";"),/Unexpected text length/);
});
const counted=change(ir=>{ir.entities[0].fields.push({name:"hours",type:"int32",required:true,nullable:false,unique:false,min:0});});
test("I5 plans an integer field's new bounds as its own step",()=>{
  for(const [edit,to,narrows] of [
    [f=>{f.min=-10;},{min:-10,max:null},false],
    [f=>{f.max=5000;},{min:0,max:5000},true],
    [f=>{delete f.min;},{min:null,max:null},false],
    [f=>{f.min=1;f.max=100;},{min:1,max:100},true]]){
    const next=structuredClone(counted);edit(next.entities[0].fields[2]);
    const plan=diffContracts(counted,next);
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.deepEqual(plan.changes,[{kind:"changeIntRange",entity:"Equipment",field:"hours",
      from:{min:0,max:null},to,narrows}]);
    assert.throws(()=>additiveSql(plan),/not derived from the generator/);
  }
  const mixed=structuredClone(counted);mixed.entities[0].fields[2].min=1;mixed.entities[0].fields[1].maxLength=90;
  assert.match(diffContracts(counted,mixed).blockers.join(";"),/own evolution step/);
  const other=structuredClone(counted);other.entities[0].fields[2].min=1;other.entities[0].fields[2].nullable=true;
  assert.match(diffContracts(counted,other).blockers.join(";"),/Incompatible field/);
});
test("I5 takes only the bound checks of the changed columns from the generated schema",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  hours INTEGER NOT NULL CHECK (hours>=0),","  spare INTEGER NOT NULL CHECK (spare>=0)",");"];
  const changeOf=to=>[{kind:"changeIntRange",entity:"Equipment",field:"hours",from:{min:0,max:null},to}];
  const after=before.map(l=>l.replace("CHECK (hours>=0)","CHECK (hours>=1) CHECK (hours<=100)"));
  const result=rangeChanges(before,after,changeOf({min:1,max:100}));
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.sql.length,3);
  assert.match(result.sql[0],/^DO \$pia\$ .*INTO STRICT.*'equipment'::regclass.*attname='hours'.*\^CHECK \\\(\\\(hours >= '.*DROP CONSTRAINT %I.*END \$pia\$;$/);
  assert.deepEqual(result.sql.slice(1),["ALTER TABLE equipment ADD CHECK (hours>=1);","ALTER TABLE equipment ADD CHECK (hours<=100);"]);
  // Only adding a bound needs no drop.
  assert.deepEqual(rangeChanges(before,before.map(l=>l.replace("CHECK (hours>=0)","CHECK (hours>=0) CHECK (hours<=9)")),
    changeOf({min:0,max:9})).sql,["ALTER TABLE equipment ADD CHECK (hours<=9);"]);
  for(const wrong of [
    before.map(l=>l.replace("CHECK (spare>=0)","CHECK (spare>=1)")),
    before.map(l=>l.replace("hours INTEGER NOT NULL CHECK (hours>=0)","hours INTEGER CHECK (hours>=1)")),
    before.map(l=>l.replace("CHECK (hours>=0)","CHECK (hours>=2)"))
  ])assert.ok(rangeChanges(before,wrong,changeOf({min:1,max:null})).blockers.length,wrong.join("|"));
  assert.match(rangeChanges(before,before,changeOf({min:1,max:null})).blockers.join(";"),/no column/);
});
test("I5 accepts only the declared bounds in the entity and its request models",()=>{
  const plan={changes:[{kind:"changeIntRange",entity:"Equipment",field:"hours",from:{min:0,max:null},to:{min:1,max:100}}]};
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate"}]};
  const api=bounds=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",properties:{hours:{type:"integer",format:"int32",...bounds}}},
    EquipmentCreate:{type:"object",properties:{hours:{type:"integer",format:"int32",...bounds}}}}}});
  assert.deepEqual(validateOpenApiEvolution(api({minimum:0}),api({minimum:1,maximum:100}),ir,ir,plan),[]);
  assert.match(validateOpenApiEvolution(api({minimum:0}),api({minimum:1,maximum:99}),ir,ir,plan).join(";"),/Unexpected integer range/);
  const drift=api({minimum:1,maximum:100});drift.components.schemas.Equipment.properties.hours.format="int64";
  assert.ok(validateOpenApiEvolution(api({minimum:0}),drift,ir,ir,plan).length);
});
test("I7 plans an optional field becoming required, or the reverse, as its own step",()=>{
  const optional=change(ir=>{Object.assign(ir.entities[0].fields[1],{required:false,nullable:true});});
  for(const [from,to,required,impact] of [[base,optional,false,/Responses may carry no value for Equipment.name/],
    [optional,base,true,/Requests without Equipment.name are refused/]]){
    const plan=diffContracts(from,to);
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.equal(plan.changes.length,1);
    assert.deepEqual({...plan.changes[0],clientImpact:undefined},
      {kind:"changeRequired",entity:"Equipment",field:"name",required,clientImpact:undefined});
    assert.match(plan.changes[0].clientImpact,impact);
    assert.throws(()=>additiveSql(plan),/not derived from the generator/);
  }
  // Identity, unique and reference fields, half a change and any other change on the field are refused.
  assert.match(diffContracts(base,change(ir=>{Object.assign(ir.entities[1].fields[1],{required:false,nullable:true});})).blockers.join(";"),
    /identity, unique or reference/);
  assert.match(diffContracts(base,change(ir=>{ir.entities[0].fields[1].required=false;})).blockers.join(";"),/Incompatible field/);
  assert.match(diffContracts(base,change(ir=>{Object.assign(ir.entities[0].fields[1],{required:false,nullable:true,maxLength:90});})).blockers.join(";"),
    /Incompatible field/);
  const mixed=change(ir=>{Object.assign(ir.entities[0].fields[1],{required:false,nullable:true});
    ir.entities[0].fields.push({name:"note",type:"string",required:false,nullable:true,unique:false,maxLength:20});});
  assert.match(diffContracts(base,mixed).blockers.join(";"),/own evolution step/);
});
test("I7 takes only NOT NULL and the not-blank check of the changed columns from the generated schema",()=>{
  const required=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  name VARCHAR(80) NOT NULL CHECK (char_length(name) >= 1) CHECK (char_length(btrim(name)) > 0),",
    "  hours INTEGER NOT NULL CHECK (hours>=0)",");"];
  const optional=required.map(l=>l.replace(" NOT NULL CHECK (char_length(name) >= 1) CHECK (char_length(btrim(name)) > 0)",
    " CHECK (char_length(name) >= 1)"));
  const changeOf=required=>[{kind:"changeRequired",entity:"Equipment",field:"name",required}];
  const relaxed=requiredChanges(required,optional,changeOf(false));
  assert.deepEqual(relaxed.blockers,[]);
  assert.equal(relaxed.sql[0],"ALTER TABLE equipment ALTER COLUMN name DROP NOT NULL;");
  assert.match(relaxed.sql[1],/^DO \$pia\$ .*INTO STRICT.*'equipment'::regclass.*attname='name'.*btrim.*DROP CONSTRAINT %I.*END \$pia\$;$/);
  assert.deepEqual(requiredChanges(optional,required,changeOf(true)),{blockers:[],sql:[
    "ALTER TABLE equipment ALTER COLUMN name SET NOT NULL;","ALTER TABLE equipment ADD CHECK (char_length(btrim(name)) > 0);"]});
  // A number has no blank check.
  const count=[{kind:"changeRequired",entity:"Equipment",field:"hours",required:false}];
  assert.deepEqual(requiredChanges(required,required.map(l=>l.replace("hours INTEGER NOT NULL","hours INTEGER")),count).sql,
    ["ALTER TABLE equipment ALTER COLUMN hours DROP NOT NULL;"]);
  for(const wrong of [
    optional.map(l=>l.replace(">= 1",">= 2")),
    optional.map(l=>l.replace("hours INTEGER NOT NULL","hours INTEGER")),
    required.map(l=>l.replace("code VARCHAR(40) PRIMARY KEY NOT NULL","code VARCHAR(40) PRIMARY KEY"))
  ])assert.ok(requiredChanges(required,wrong,changeOf(false)).blockers.length,wrong.join("|"));
  // The direction must match the plan, and the generator must change the column.
  assert.ok(requiredChanges(required,optional,changeOf(true)).blockers.length);
  assert.match(requiredChanges(required,required,changeOf(false)).blockers.join(";"),/no column/);
});
test("I7 accepts only the declared required change in the entity and its request models",()=>{
  const plan=required=>({changes:[{kind:"changeRequired",entity:"Equipment",field:"name",required}]});
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate",behavior:{kind:"create"}}]};
  const model=req=>({type:"object",required:req?["code","name"]:["code"],properties:{code:{type:"string"},
    name:req?{type:"string",minLength:1,maxLength:80}:{anyOf:[{type:"string"},{type:"null"}],minLength:1,maxLength:80}}});
  const api=req=>({openapi:"3.0.0",paths:{},components:{schemas:{Equipment:model(req),EquipmentCreate:model(req)}}});
  assert.deepEqual(validateOpenApiEvolution(api(true),api(false),ir,ir,plan(false)),[]);
  assert.deepEqual(validateOpenApiEvolution(api(false),api(true),ir,ir,plan(true)),[]);
  // Another bound, another required field or the wrong direction is drift.
  const bound=api(false);bound.components.schemas.Equipment.properties.name.maxLength=90;
  assert.match(validateOpenApiEvolution(api(true),bound,ir,ir,plan(false)).join(";"),/Unexpected required-field/);
  const other=api(false);other.components.schemas.EquipmentCreate.required=[];
  assert.match(validateOpenApiEvolution(api(true),other,ir,ir,plan(false)).join(";"),/Unexpected required-field/);
  assert.ok(validateOpenApiEvolution(api(true),api(false),ir,ir,plan(true)).length);
  // A field that becomes required must be writable when a row is created.
  const unwritable=api(true);delete unwritable.components.schemas.EquipmentCreate.properties.name;
  unwritable.components.schemas.EquipmentCreate.required=["code"];
  const before=api(false);delete before.components.schemas.EquipmentCreate.properties.name;
  assert.match(validateOpenApiEvolution(before,unwritable,ir,ir,plan(true)).join(";"),/part of every create request/);
});
const priced=change(ir=>{ir.entities[0].fields.push({name:"cost",type:"decimal",required:false,nullable:true,unique:false,
  decimal:{precision:10,scale:2,min:"0",max:"99999999.99"}});});
test("I8 plans an exact decimal field's new bounds as its own step",()=>{
  for(const [edit,to,narrows] of [
    [d=>{d.max="5000.00";},{min:"0",max:"5000.00"},true],
    [d=>{d.min="-10.5";},{min:"-10.5",max:"99999999.99"},false],
    [d=>{delete d.max;},{min:"0",max:null},false],
    [d=>{d.min="0.01";},{min:"0.01",max:"99999999.99"},true],
    [d=>{d.max="99999999.990";},{min:"0",max:"99999999.990"},false]]){
    const next=structuredClone(priced);edit(next.entities[0].fields[2].decimal);
    const plan=diffContracts(priced,next);
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.equal(plan.changes.length,1);
    const {clientImpact,...rest}=plan.changes[0];
    assert.deepEqual(rest,{kind:"changeDecimalRange",entity:"Equipment",field:"cost",from:{min:"0",max:"99999999.99"},to,narrows});
    assert.match(clientImpact,narrows?/are refused; OpenAPI does not show these bounds/:/now accepts/);
    assert.throws(()=>additiveSql(plan),/not derived from the generator/);
  }
  // Precision, scale, a mixed step, or any other change on the field is refused.
  for(const edit of [ir=>{ir.entities[0].fields[2].decimal.scale=3;},
    ir=>{ir.entities[0].fields[2].decimal.precision=12;},
    ir=>{ir.entities[0].fields[2].decimal.max="1";ir.entities[0].fields[2].unique=true;}]){
    const next=structuredClone(priced);edit(next);
    assert.match(diffContracts(priced,next).blockers.join(";"),/Incompatible field/);
  }
  const mixed=structuredClone(priced);mixed.entities[0].fields[2].decimal.max="1";mixed.entities[0].fields[1].maxLength=90;
  assert.match(diffContracts(priced,mixed).blockers.join(";"),/own evolution step/);
  // A decimal that an operation or another field names keeps its bounds.
  const used=structuredClone(priced);
  used.operations.push({name:"tallyEquipment",entity:"Equipment",method:"POST",path:"/api/x",behavior:{kind:"create",audit:["cost"]}});
  const usedNext=structuredClone(used);usedNext.entities[0].fields[2].decimal.max="1";
  assert.match(diffContracts(used,usedNext).blockers.join(";"),/rule or operation uses/);
  const sibling=structuredClone(priced);sibling.entities[0].fields.push({name:"total",type:"decimal",required:false,nullable:true,
    unique:false,greaterThanField:"cost",decimal:{precision:10,scale:2}});
  const siblingNext=structuredClone(sibling);siblingNext.entities[0].fields[2].decimal.max="1";
  assert.match(diffContracts(sibling,siblingNext).blockers.join(";"),/rule or operation uses/);
});
test("I8 takes only the bound checks of the changed decimal columns from the generated schema",()=>{
  const col=(min,max)=>"  cost NUMERIC(10,2) CHECK (cost::text NOT IN ('NaN','Infinity','-Infinity')) CHECK (scale(cost) <= 2)"+
    (min===null?"":" CHECK (cost>="+min+")")+(max===null?"":" CHECK (cost<="+max+")")+",";
  const lines=(min,max)=>["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",col(min,max),
    "  hours INTEGER NOT NULL CHECK (hours>=0)",");"];
  const changeOf=(from,to)=>[{kind:"changeDecimalRange",entity:"Equipment",field:"cost",from,to}];
  const wide={min:"0",max:"99999999.99"};
  const narrowed=rangeChanges(lines("0","99999999.99"),lines("0","5000.00"),changeOf(wide,{min:"0",max:"5000.00"}));
  assert.deepEqual(narrowed.blockers,[]);
  assert.equal(narrowed.sql.length,2);
  assert.match(narrowed.sql[0],/^DO \$pia\$ .*'equipment'::regclass.*attname='cost'.*\^CHECK \\\(\\\(cost <= '.*DROP CONSTRAINT %I.*END \$pia\$;$/);
  assert.equal(narrowed.sql[1],"ALTER TABLE equipment ADD CHECK (cost<=5000.00);");
  assert.deepEqual(rangeChanges(lines("0",null),lines("0","10.5"),changeOf({min:"0",max:null},{min:"0",max:"10.5"})).sql,
    ["ALTER TABLE equipment ADD CHECK (cost<=10.5);"]);
  for(const wrong of [lines("0","5000.01"),lines("1","5000.00"),
    lines("0","5000.00").map(l=>l.replace("scale(cost) <= 2","scale(cost) <= 3")),
    lines("0","5000.00").map(l=>l.replace("hours>=0","hours>=1"))])
    assert.ok(rangeChanges(lines("0","99999999.99"),wrong,changeOf(wide,{min:"0",max:"5000.00"})).blockers.length,wrong.join("|"));
  // An integer change never matches a NUMERIC column, nor the reverse.
  assert.ok(rangeChanges(lines("0","99999999.99"),lines("0","5000.00"),
    [{kind:"changeIntRange",entity:"Equipment",field:"cost",from:wide,to:{min:"0",max:"5000.00"}}]).blockers.length);
  assert.match(rangeChanges(lines("0","99999999.99"),lines("0","99999999.99"),changeOf(wide,{min:"0",max:"5000.00"})).blockers.join(";"),/no column/);
});
test("I8 leaves OpenAPI unchanged, since the decimal bounds are not part of it",()=>{
  const plan={changes:[{kind:"changeDecimalRange",entity:"Equipment",field:"cost",from:{min:"0",max:"9"},to:{min:"0",max:"5"}}]};
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate"}]};
  const api=()=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",properties:{cost:{type:"string",format:"decimal"}}},
    EquipmentCreate:{type:"object",properties:{cost:{type:"string",format:"decimal"}}}}}});
  assert.deepEqual(validateOpenApiEvolution(api(),api(),ir,ir,plan),[]);
  const drift=api();drift.components.schemas.Equipment.properties.cost.pattern="^[0-9]+$";
  assert.ok(validateOpenApiEvolution(api(),drift,ir,ir,plan).length);
});

// I9: a field renamed in place, declared by an @protocolia-evolution comment in the contract.
const renamed=(ir,entity=0,from="name",to="label")=>{
  const next=structuredClone(ir);
  next.entities[entity].fields.find(f=>f.name===from).name=to;
  return next;
};
const renaming=(ir,entity=0,from="name",to="label")=>({renames:[{entity:ir.entities[entity].name,from,to}]});
const planRename=(ir,next=renamed(ir),declaration=renaming(ir))=>diffContracts(ir,next,declaration);
test("I17 plans a new maximum for the amount of a money rule",()=>{
  const money=structuredClone(priced);
  money.operations.push({name:"spendEquipment",entity:"Equipment",method:"POST",path:"/api/x",
    behavior:{kind:"debitExact",stockEntity:"Inspection",quantityField:"cost",audit:["cost"]}});
  for(const max of ["5000.00","999999999.99"]){
    const next=structuredClone(money);next.entities[0].fields[2].decimal.max=max;
    const plan=diffContracts(money,next);
    assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
    assert.equal(plan.changes[0].moneyAmount,true);
    assert.match(plan.changes[0].clientImpact,/keep their minimum and are regenerated with the new maximum/);
  }
  // The minimum, an open maximum, and any other use of the amount keep the fresh-build rule.
  const refused=(edit,base=money)=>{const next=structuredClone(base);edit(next);return diffContracts(base,next).blockers.join(";");};
  assert.match(refused(n=>{n.entities[0].fields[2].decimal.min="1";}),/only the maximum of a money rule's amount/);
  assert.match(refused(n=>{delete n.entities[0].fields[2].decimal.max;}),/only the maximum of a money rule's amount/);
  for(const extra of [{kind:"debitExact",availableField:"cost"},{kind:"createDetails",childEntity:"Equipment",chargeTotalField:"cost"},
    {kind:"reconcileExact",amountField:"cost"}]){
    const other=structuredClone(money);
    other.operations.push({name:"other",entity:"Equipment",method:"POST",path:"/api/y",behavior:extra});
    assert.match(refused(n=>{n.entities[0].fields[2].decimal.max="1";},other),/rule or operation uses/,JSON.stringify(extra));
  }
  const ruled=structuredClone(money);ruled.entities[0].invariants=[{sumOf:"cost"}];
  assert.match(refused(n=>{n.entities[0].fields[2].decimal.max="1";},ruled),/rule or operation uses/);
  const child=structuredClone(priced);
  child.operations.push({name:"tally",entity:"Inspection",method:"POST",path:"/api/z",
    behavior:{kind:"reconcileExact",childEntity:"Equipment",amountField:"cost"}});
  const childNext=structuredClone(child);childNext.entities[0].fields[2].decimal.max="1.00";
  assert.equal(diffContracts(child,childNext).changes[0]?.moneyAmount,true);
});
test("I17 replaces only the database functions whose sole change is the money maximum",()=>{
  const lines=max=>["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  cost NUMERIC(10,2) CHECK (cost>=0) CHECK (cost<="+max+")",");",
    "CREATE FUNCTION protocolia_take(","      v_amount NUMERIC",
    "    ) RETURNS TEXT LANGUAGE plpgsql AS $take$","    BEGIN",
    "      IF v_amount<=0 OR v_amount>"+max+"::NUMERIC OR v_cap>199999999.99::NUMERIC","      THEN RETURN 'no'; END IF;",
    "      RETURN 'ok';","    END $take$;",
    "CREATE FUNCTION protocolia_other(v NUMERIC) RETURNS VOID LANGUAGE plpgsql AS $o$ BEGIN END $o$;"];
  const changes=money=>[{kind:"changeDecimalRange",entity:"Equipment",field:"cost",
    from:{min:"0",max:"99999999.99"},to:{min:"0",max:"5000.00"},...(money?{moneyAmount:true}:{})}];
  const done=rangeChanges(lines("99999999.99"),lines("5000.00"),changes(true));
  assert.deepEqual(done.blockers,[]);
  assert.equal(done.sql.length,3);
  assert.equal(done.sql[1],"ALTER TABLE equipment ADD CHECK (cost<=5000.00);");
  assert.equal(done.sql[2],["CREATE OR REPLACE FUNCTION protocolia_take(",...lines("5000.00").slice(5,12)].join("\n"));
  // Without a money amount, or with any other difference in a function, nothing is derived.
  assert.match(rangeChanges(lines("99999999.99"),lines("5000.00"),changes(false)).blockers.join(";"),/more than decimal ranges/);
  for(const wrong of [l=>l.replace("RETURN 'ok'","RETURN 'yes'"),l=>l.replace("199999999.99::NUMERIC","19999.99::NUMERIC"),
    l=>l.replace("v_amount<=0","v_amount<0")]){
    const after=lines("5000.00").map(wrong);
    assert.ok(rangeChanges(lines("99999999.99"),after,changes(true)).blockers.length,after.join("|"));
  }
  const both=[...changes(true),{kind:"changeDecimalRange",entity:"Equipment",field:"price",moneyAmount:true,
    from:{min:"0",max:"99999999.99"},to:{min:"0",max:"10.00"}}];
  assert.match(rangeChanges(lines("99999999.99"),lines("5000.00"),both).blockers.join(";"),/same maximum/);
});
test("I9 plans a declared field rename as its own step",()=>{
  const plan=planRename(base);
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  const {clientImpact,...rest}=plan.changes[0];
  assert.deepEqual(rest,{kind:"renameField",entity:"Equipment",from:"name",to:"label"});
  assert.match(clientImpact,/Clients must send and read Equipment.label instead of name; stored values are kept/);
  assert.throws(()=>additiveSql(plan),/not derived from the generator/);
  // Without the declaration, the old field is removed and the step is refused.
  assert.match(diffContracts(base,renamed(base)).blockers.join(";"),/Removed field Equipment.name/);
  // Once applied, the declaration left in the project changes nothing.
  assert.deepEqual(planRename(renamed(base),renamed(base),renaming(base)).changes,[]);
  // The declaration must match both contracts.
  assert.match(planRename(base,renamed(base),{renames:[{entity:"Equipment",from:"title",to:"label"}]}).blockers.join(";"),/Rename does not match/);
  assert.match(planRename(base,renamed(base),{renames:[{entity:"Nothing",from:"name",to:"label"}]}).blockers.join(";"),/Rename does not match/);
  // Anything else on the field, or another change in the step, is refused.
  const tightened=renamed(base);tightened.entities[0].fields[1].maxLength=70;
  assert.match(planRename(base,tightened).blockers.join(";"),/keep its type and constraints/);
  const mixed=renamed(base);mixed.entities[0].view="Other";
  assert.match(planRename(base,mixed).blockers.join(";"),/own evolution step/);
  // Identity, unique and reference fields, and fields that behaviour names, keep their names.
  assert.match(planRename(base,renamed(base,0,"code","key"),renaming(base,0,"code","key")).blockers.join(";"),/identity, unique or reference/);
  assert.match(planRename(base,renamed(base,1,"equipmentCode","machineCode"),renaming(base,1,"equipmentCode","machineCode")).blockers.join(";"),/identity, unique or reference/);
  const used=structuredClone(base);
  used.operations.push({name:"findEquipment",entity:"Equipment",method:"GET",path:"/api/x",behavior:{kind:"queryPage",fields:["name"]}});
  assert.match(planRename(used).blockers.join(";"),/rule or operation uses/);
  const ruled=structuredClone(base);ruled.entities[0].uniqueTogether=["code","name"];
  assert.match(planRename(ruled).blockers.join(";"),/rule or operation uses/);
});
test("I9 reads only a strict evolution declaration",()=>{
  assert.deepEqual(evolutionDeclaration(undefined),{renames:[],backfills:[],rewrites:[]});
  assert.deepEqual(evolutionDeclaration({}),{renames:[],backfills:[],rewrites:[]});
  assert.deepEqual(evolutionDeclaration({renames:[{to:"label",entity:"Equipment",from:"name"}]}),
    {renames:[{entity:"Equipment",from:"name",to:"label"}],backfills:[],rewrites:[]});
  for(const bad of [null,[],{renames:{}},{renames:[],note:"x"},{renames:[{entity:"Equipment",from:"name"}]},
    {renames:[{entity:"Equipment",from:"name",to:"label",extra:1}]},{renames:[{entity:"equipment",from:"name",to:"label"}]},
    {renames:[{entity:"Equipment",from:"Name",to:"label"}]},{renames:[{entity:"Equipment",from:"name",to:"name"}]},
    {renames:[{entity:"Equipment",from:"name",to:"label"},{entity:"Equipment",from:"label",to:"title"}]},
    {renames:[{entity:"Equipment",from:"name",to:"a-b"}]}])
    assert.throws(()=>evolutionDeclaration(bad),/INVALID_EVOLUTION_DECLARATION/,JSON.stringify(bad));
  const source=["model Vehicle {","  // @protocolia-evolution rename Vehicle.modelName to modelLabel","  modelLabel: string;","}"].join("\n");
  assert.deepEqual(evolutionDirectives(source),{renames:[{entity:"Vehicle",from:"modelName",to:"modelLabel"}],backfills:[],rewrites:[]});
  assert.deepEqual(evolutionDirectives("model Vehicle { plate: string; }"),{renames:[],backfills:[],rewrites:[]});
  for(const bad of ["// @protocolia-evolution rename Vehicle.modelName modelLabel","// @protocolia-evolution drop Vehicle.modelName",
    "model X {} // @protocolia-evolution rename Vehicle.modelName to modelLabel","// @protocolia-evolution rename Vehicle.model_name to modelLabel"])
    assert.throws(()=>evolutionDirectives(bad),/INVALID_EVOLUTION_DECLARATION/,bad);
});
test("I9 renames the column in place only when nothing else in the generated schema changes",()=>{
  const lines=column=>["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  "+column+" VARCHAR(80) NOT NULL CHECK (char_length(btrim("+column+")) > 0)",");",
    "CREATE TABLE inspection (","  name VARCHAR(80),","  number VARCHAR(40) PRIMARY KEY NOT NULL",");"];
  const changes=[{kind:"renameField",entity:"Equipment",from:"name",to:"label"}];
  // Columns are listed by name, so the renamed one may move and lose its comma.
  const after=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  label VARCHAR(80) NOT NULL CHECK (char_length(btrim(label)) > 0)",");",...lines("name").slice(4)];
  assert.deepEqual(renameChanges(lines("name"),after,changes),
    {blockers:[],sql:["ALTER TABLE equipment RENAME COLUMN name TO label;"]});
  // The other table's column of the same name is not renamed.
  const both=after.map(l=>l==="  name VARCHAR(80),"?"  label VARCHAR(80),":l);
  assert.ok(renameChanges(lines("name"),both,changes).blockers.length);
  // An index, a key or a changed check on the column is more than a rename.
  for(const wrong of [[...after,"CREATE INDEX equipment_label ON equipment (label);"],
    after.map(l=>l.replace("btrim(label)) > 0","btrim(label)) > 1"))])
    assert.match(renameChanges(lines("name"),wrong,changes).blockers.join(";"),/more than a column name/);
  assert.match(renameChanges(lines("name"),lines("name"),changes).blockers.join(";"),/more than a column name/);
});
test("I9 accepts only the renamed property in the entity and its request models",()=>{
  const plan={changes:[{kind:"renameField",entity:"Equipment",from:"name",to:"label"}]};
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate"}]};
  const api=name=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",properties:{code:{type:"string"},[name]:{type:"string",maxLength:80}},required:["code",name]},
    EquipmentCreate:{type:"object",properties:{code:{type:"string"},[name]:{type:"string",maxLength:80}},required:["code",name]}}}});
  assert.deepEqual(validateOpenApiEvolution(api("name"),api("label"),ir,ir,plan),[]);
  const drift=api("label");drift.components.schemas.EquipmentCreate.properties.label.maxLength=70;
  assert.ok(validateOpenApiEvolution(api("name"),drift,ir,ir,plan).length);
  const optional=api("label");optional.components.schemas.Equipment.required=["code"];
  assert.ok(validateOpenApiEvolution(api("name"),optional,ir,ir,plan).length);
  assert.ok(validateOpenApiEvolution(api("name"),api("name"),ir,ir,plan).length);
});

// I10: a new required field whose stored rows get one declared value.
const withRequired=(ir,field)=>{const next=structuredClone(ir);next.entities[0].fields.push(field);return next;};
const colour={name:"colour",type:"string",required:true,nullable:false,unique:false,minLength:1,maxLength:20};
test("I10 reads backfill directives and declarations strictly",()=>{
  const source=['  // @protocolia-evolution backfill Vehicle.colour with "not recorded"','  // @protocolia-evolution backfill Vehicle.doors with 4',
    '  // @protocolia-evolution backfill Vehicle.price with -12.50'].join("\n");
  assert.deepEqual(evolutionDirectives(source),{renames:[],backfills:[{entity:"Vehicle",field:"colour",text:"not recorded"},
    {entity:"Vehicle",field:"doors",number:"4"},{entity:"Vehicle",field:"price",number:"-12.50"}],rewrites:[]});
  for(const bad of ['// @protocolia-evolution backfill Vehicle.colour with red','// @protocolia-evolution backfill Vehicle.colour "red"',
    '// @protocolia-evolution backfill Vehicle.colour with "a\\"b"'])
    assert.throws(()=>evolutionDirectives(bad),/INVALID_EVOLUTION_DECLARATION/,bad);
  for(const bad of [{backfills:[{entity:"Vehicle",field:"colour"}]},{backfills:[{entity:"Vehicle",field:"colour",text:"x",number:"1"}]},
    {backfills:[{entity:"Vehicle",field:"colour",text:"it's"}]},{backfills:[{entity:"Vehicle",field:"colour",text:" padded"}]},
    {backfills:[{entity:"Vehicle",field:"doors",number:"4."}]},{backfills:[{entity:"Vehicle",field:"doors",number:"1e3"}]},
    {backfills:[{entity:"Vehicle",field:"colour",text:"a"},{entity:"Vehicle",field:"colour",text:"b"}]},
    {renames:[{entity:"Vehicle",from:"colour",to:"tint"}],backfills:[{entity:"Vehicle",field:"tint",text:"b"}]}])
    assert.throws(()=>evolutionDeclaration(bad),/INVALID_EVOLUTION_DECLARATION/,JSON.stringify(bad));
});
test("I10 plans a required field with a declared backfill as its own step",()=>{
  const next=withRequired(base,colour);
  const declared={backfills:[{entity:"Equipment",field:"colour",text:"not recorded"}]};
  const plan=diffContracts(base,next,declared);
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  const {clientImpact,...rest}=plan.changes[0];
  assert.deepEqual(rest,{kind:"addRequiredField",entity:"Equipment",field:colour,value:"not recorded"});
  assert.match(clientImpact,/Requests without Equipment.colour are refused; every stored row gets "not recorded"/);
  assert.throws(()=>additiveSql(plan),/not derived from the generator/);
  // Without the declaration a required new field is refused, as before.
  assert.match(diffContracts(base,next).blockers.join(";"),/must be optional/);
  // Once applied, the declaration left in the contract changes nothing.
  assert.deepEqual(diffContracts(next,next,declared).changes,[]);
  // A later change to the backfilled field is planned on its own.
  const longer=withRequired(base,{...colour,maxLength:40});
  assert.deepEqual(diffContracts(next,longer,declared).changes.map(c=>c.kind),["changeMaxLength"]);
  assert.match(diffContracts(base,base,declared).blockers.join(";"),/Backfill does not match/);
  // The value must meet the field's constraints.
  const bad=(field,value)=>diffContracts(base,withRequired(base,field),{backfills:[{entity:"Equipment",field:field.name,...value}]}).blockers.join(";");
  assert.match(bad(colour,{text:"far too long for twenty"}),/length/);
  assert.match(bad(colour,{number:"3"}),/quoted backfill/);
  assert.match(bad({...colour,choices:[{value:"red",label:"Red"}]},{text:"blue"}),/choices/);
  const doors={name:"doors",type:"int32",required:true,nullable:false,unique:false,min:2,max:5};
  assert.equal(bad(doors,{number:"4"}),"");
  assert.match(bad(doors,{number:"9"}),/bounds/);
  assert.match(bad(doors,{number:"4.5"}),/whole number/);
  const price={name:"price",type:"decimal",required:true,nullable:false,unique:false,decimal:{precision:6,scale:2,min:"0.00",max:"9999.99"}};
  assert.equal(bad(price,{number:"12.50"}),"");
  assert.match(bad(price,{number:"12.505"}),/precision and scale/);
  assert.match(bad(price,{number:"-1"}),/bounds/);
  // Only plain required values: not unique, not a reference, nothing that gives rows meaning.
  assert.match(bad({...colour,unique:true},{text:"x"}),/not unique/);
  assert.match(bad({...colour,ownerManaged:true},{text:"x"}),/only type, length/);
  assert.match(bad({...colour,required:false,nullable:true},{text:"x"}),/must be required/);
  // Another change in the same step is refused.
  const mixed=withRequired(base,colour);mixed.entities[0].view="Other";
  assert.match(diffContracts(base,mixed,declared).blockers.join(";"),/own evolution step/);
});
test("I10 adds the column, fills stored rows and then sets NOT NULL",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,","  name VARCHAR(80) NOT NULL",");"];
  const after=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  colour VARCHAR(20) NOT NULL CHECK (char_length(btrim(colour)) > 0),","  name VARCHAR(80) NOT NULL",");"];
  const changes=[{kind:"addRequiredField",entity:"Equipment",field:colour,value:"not recorded"}];
  assert.deepEqual(backfillChanges(before,after,changes),{blockers:[],sql:[
    "ALTER TABLE equipment ADD COLUMN colour VARCHAR(20) CHECK (char_length(btrim(colour)) > 0);",
    "UPDATE equipment SET colour = 'not recorded';",
    "ALTER TABLE equipment ALTER COLUMN colour SET NOT NULL;"]});
  const number=[{kind:"addRequiredField",entity:"Equipment",field:{name:"doors",type:"int32"},value:"4"}];
  const doors=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,","  doors INTEGER NOT NULL CHECK (doors >= 2),","  name VARCHAR(80) NOT NULL",");"];
  assert.deepEqual(backfillChanges(before,doors,number).sql[1],"UPDATE equipment SET doors = 4;");
  // Anything else in the generated schema is more than the backfilled column.
  assert.ok(backfillChanges(before,[...after,"CREATE INDEX equipment_colour ON equipment (colour);"],changes).blockers.length);
  assert.ok(backfillChanges(before,after.map(l=>l.replace("name VARCHAR(80)","name VARCHAR(90)")),changes).blockers.length);
  assert.match(backfillChanges(before,before,changes).blockers.join(";"),/no column/);
  assert.match(backfillChanges(before,after.map(l=>l.replace("NOT NULL CHECK","NOT NULL DEFAULT 'x' CHECK")),changes).blockers.join(";"),/plain required/);
});
test("I10 accepts only the new required property in the entity and its request models",()=>{
  const plan={changes:[{kind:"addRequiredField",entity:"Equipment",field:colour,value:"not recorded"}]};
  const ir={operations:[{name:"createEquipment",entity:"Equipment",request:"EquipmentCreate",behavior:{kind:"create"}}]};
  const api=withColour=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",properties:{code:{type:"string"},...(withColour?{colour:{type:"string",maxLength:20}}:{})},required:["code",...(withColour?["colour"]:[])]},
    EquipmentCreate:{type:"object",properties:{code:{type:"string"},...(withColour?{colour:{type:"string",maxLength:20}}:{})},required:["code",...(withColour?["colour"]:[])]}}}});
  assert.deepEqual(validateOpenApiEvolution(api(false),api(true),ir,ir,plan),[]);
  const optional=api(true);optional.components.schemas.EquipmentCreate.required=["code"];
  assert.ok(validateOpenApiEvolution(api(false),optional,ir,ir,plan).length);
  const drift=api(true);drift.components.schemas.EquipmentCreate.properties.colour.maxLength=30;
  assert.ok(validateOpenApiEvolution(api(false),drift,ir,ir,plan).length);
  const missing=api(true);delete missing.components.schemas.EquipmentCreate.properties.colour;
  missing.components.schemas.EquipmentCreate.required=["code"];
  assert.ok(validateOpenApiEvolution(api(false),missing,ir,ir,plan).length);
  assert.ok(validateOpenApiEvolution(api(false),api(false),ir,ir,plan).length);
});

// I11: a new required reference on an existing entity, every stored row pointed
// at one declared row of an entity the old contract already has.
const billing={name:"ownerCode",type:"string",required:true,nullable:false,unique:false,minLength:1,maxLength:40,
  reference:{target:"Inspection",onDelete:"restrict"}};
test("I11 plans a new required reference with a declared backfill target",()=>{
  const declared={backfills:[{entity:"Equipment",field:"ownerCode",text:"INS-1"}]};
  const plan=diffContracts(base,withRequired(base,billing),declared);
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  assert.equal(plan.changes[0].kind,"addRequiredField");
  // A reference to its own entity, to an entity the old contract lacks, or that
  // does not restrict deletion is refused.
  const self={...billing,reference:{target:"Equipment",onDelete:"restrict"}};
  assert.match(diffContracts(base,withRequired(base,self),declared).blockers.join(";"),/another entity/);
  const newer=withRequired(base,{...billing,reference:{target:"Site",onDelete:"restrict"}});
  newer.entities.push({name:"Site",publicIdentity:"code",fields:[{name:"code",type:"string",required:true,nullable:false,unique:true,maxLength:40}]});
  assert.match(diffContracts(base,newer,declared).blockers.join(";"),/another entity|own evolution step/);
  const cascade={...billing,reference:{target:"Inspection",onDelete:"cascade"}};
  assert.match(diffContracts(base,withRequired(base,cascade),declared).blockers.join(";"),/restricts deletion/);
  // Without the declaration a new reference is refused, as before.
  assert.ok(diffContracts(base,withRequired(base,billing)).blockers.length);
});
test("I11 fills the rows before the foreign key checks them",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,","  name VARCHAR(80) NOT NULL",");",
    "ALTER TABLE inspection ADD CONSTRAINT fk_inspection_equipment_code FOREIGN KEY (equipment_code) REFERENCES equipment (code) ON DELETE RESTRICT;"];
  const after=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,","  name VARCHAR(80) NOT NULL,",
    "  owner_code VARCHAR(40) NOT NULL CHECK (char_length(owner_code) >= 1)",");",
    "ALTER TABLE equipment ADD CONSTRAINT fk_equipment_owner_code FOREIGN KEY (owner_code) REFERENCES inspection (number) ON DELETE RESTRICT;",
    before[4]];
  const changes=[{kind:"addRequiredField",entity:"Equipment",field:billing,value:"INS-1"}];
  assert.deepEqual(backfillChanges(before,after,changes),{blockers:[],sql:[
    "ALTER TABLE equipment ADD COLUMN owner_code VARCHAR(40) CHECK (char_length(owner_code) >= 1);",
    "UPDATE equipment SET owner_code = 'INS-1';",
    "ALTER TABLE equipment ALTER COLUMN owner_code SET NOT NULL;",
    "ALTER TABLE equipment ADD CONSTRAINT fk_equipment_owner_code FOREIGN KEY (owner_code) REFERENCES inspection (number) ON DELETE RESTRICT;"]});
  // A missing foreign key, or one that cascades, is refused.
  assert.match(backfillChanges(before,after.filter((_,i)=>i!==5),changes).blockers.join(";"),/no foreign key/);
  assert.ok(backfillChanges(before,after.map(l=>l.replace("ON DELETE RESTRICT;","ON DELETE CASCADE;")),changes).blockers.length);
  // A plain backfilled field may not bring a foreign key with it.
  const plain=[{kind:"addRequiredField",entity:"Equipment",field:{...billing,reference:undefined},value:"INS-1"}];
  assert.match(backfillChanges(before,after,plain).blockers.join(";"),/more than the backfilled columns/);
});

// I12: the values of a choice field, with declared rewrites of stored values.
const tier={name:"tier",type:"string",required:false,nullable:true,unique:false,
  choices:[{value:"basic",label:"Basic"},{value:"plus",label:"Plus"},{value:"fleet",label:"Fleet"}]};
const withTier=choices=>change(ir=>{ir.entities[0].fields.push({...tier,choices:choices.map(value=>({value,label:value}))});});
test("I12 plans choice additions, removals and declared rewrites",()=>{
  const old=withTier(["basic","plus","fleet"]);
  const added=diffContracts(old,withTier(["basic","plus","fleet","electric"]));
  assert.equal(added.compatible,true,JSON.stringify(added.blockers));
  assert.deepEqual(added.changes[0],{kind:"changeChoices",entity:"Equipment",field:"tier",
    from:["basic","plus","fleet"],to:["basic","plus","fleet","electric"],rewrites:[],narrows:false,
    clientImpact:'Equipment.tier now accepts "electric"'});
  const removed=diffContracts(old,withTier(["basic","plus"]));
  assert.equal(removed.compatible,true);
  assert.match(removed.changes[0].clientImpact,/fails if any stored row holds a removed value/);
  const rewrite={entity:"Equipment",field:"tier",from:"fleet",to:"plus"};
  const rewritten=diffContracts(old,withTier(["basic","plus"]),{rewrites:[rewrite]});
  assert.deepEqual(rewritten.changes[0].rewrites,[{from:"fleet",to:"plus"}]);
  assert.match(rewritten.changes[0].clientImpact,/stored rows with "fleet" get "plus"/);
  // A rewrite must map a removed value to a remaining one.
  for(const bad of [{...rewrite,to:"fleet2"},{...rewrite,from:"basic"}])
    assert.ok(diffContracts(old,withTier(["basic","plus"]),{rewrites:[bad]}).blockers.length,JSON.stringify(bad));
  // Once applied, the declaration changes nothing; one that never applied is refused.
  assert.deepEqual(diffContracts(withTier(["basic","plus"]),withTier(["basic","plus"]),{rewrites:[rewrite]}),
    {compatible:true,changes:[],blockers:[]});
  assert.match(diffContracts(old,old,{rewrites:[rewrite]}).blockers.join(";"),/Rewrite does not match/);
  // Labels only, identity or unique fields, and other changes in the same step are refused.
  const relabelled=change(ir=>{ir.entities[0].fields.push({...tier,choices:tier.choices.map(c=>({...c,label:c.label+"!"}))});});
  assert.match(diffContracts(change(ir=>{ir.entities[0].fields.push(tier);}),relabelled).blockers.join(";"),/label change/);
  const unique=c=>change(ir=>{ir.entities[0].fields.push({...tier,unique:true,choices:c.map(value=>({value,label:value}))});});
  assert.match(diffContracts(unique(["a","b"]),unique(["a","b","c"])).blockers.join(";"),/identity, unique or reference/);
  const mixed=withTier(["basic","plus","fleet","electric"]);mixed.entities[0].view="Other";
  assert.match(diffContracts(old,mixed).blockers.join(";"),/choice change must be its own/);
});
test("I12 replaces the choice check and rewrites only the declared rows",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,",
    "  tier VARCHAR(255) CHECK (tier IN ('basic','plus','fleet'))",");"];
  const after=[before[0],before[1],"  tier VARCHAR(255) CHECK (tier IN ('basic','plus'))",before[3]];
  const changes=[{kind:"changeChoices",entity:"Equipment",field:"tier",from:["basic","plus","fleet"],
    to:["basic","plus"],rewrites:[{from:"fleet",to:"plus"}]}];
  const result=choiceChanges(before,after,changes);
  assert.deepEqual(result.blockers,[]);
  assert.equal(result.sql.length,3);
  assert.match(result.sql[0],/^DO \$pia\$ .*a\.attname='tier' AND pg_get_constraintdef\(k\.oid\) ~ '= ANY \\\(\\\(\?ARRAY\\\['.*DROP CONSTRAINT/);
  assert.deepEqual(result.sql.slice(1),["UPDATE equipment SET tier = 'plus' WHERE tier = 'fleet';",
    "ALTER TABLE equipment ADD CHECK (tier IN ('basic','plus'));"]);
  // Any other difference in the line, or a list that is not the planned one, is refused.
  assert.ok(choiceChanges(before,[before[0],before[1],"  tier VARCHAR(80) CHECK (tier IN ('basic','plus'))",before[3]],changes).blockers.length);
  assert.ok(choiceChanges(before,[before[0],before[1],"  tier VARCHAR(255) CHECK (tier IN ('plus','basic'))",before[3]],changes).blockers.length);
  assert.ok(choiceChanges(before,before,changes).blockers.length);
});
test("I12 reads rewrite directives and declarations strictly",()=>{
  assert.deepEqual(evolutionDirectives('  // @protocolia-evolution rewrite Vehicle.serviceTier "fleet" to "plus"'),
    {renames:[],backfills:[],rewrites:[{entity:"Vehicle",field:"serviceTier",from:"fleet",to:"plus"}]});
  assert.throws(()=>evolutionDirectives('// @protocolia-evolution rewrite Vehicle.serviceTier fleet to plus'),/INVALID_EVOLUTION_DECLARATION/);
  const ok={entity:"Vehicle",field:"serviceTier",from:"fleet",to:"plus"};
  for(const bad of [[{...ok,to:"Plus"}],[{...ok,to:"fleet"}],[ok,{...ok,to:"basic"}],[ok,{...ok,from:"plus",to:"basic"}],[{...ok,extra:1}]])
    assert.throws(()=>evolutionDeclaration({rewrites:bad}),/INVALID_EVOLUTION_DECLARATION/,JSON.stringify(bad));
  assert.throws(()=>evolutionDeclaration({backfills:[{entity:"Vehicle",field:"serviceTier",text:"x"}],rewrites:[ok]}),/more than one declaration/);
});
test("I12 OpenAPI accepts only the field's own enum values changing",()=>{
  const old=withTier(["basic","plus","fleet"]),next=withTier(["basic","plus"]);
  next.operations=old.operations=[];
  const api=values=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Tier:{type:"string",enum:values},
    Equipment:{type:"object",properties:{code:{type:"string"},tier:{anyOf:[{$ref:"#/components/schemas/Tier"},{type:"null"}]}}}}}});
  const plan={changes:[{kind:"changeChoices",entity:"Equipment",field:"tier",from:["basic","plus","fleet"],to:["basic","plus"],rewrites:[]}]};
  assert.deepEqual(validateOpenApiEvolution(api(["basic","plus","fleet"]),api(["basic","plus"]),old,next,plan),[]);
  const shared=api(["basic","plus"]);shared.components.schemas.Other={type:"object",properties:{tier:{$ref:"#/components/schemas/Tier"}}};
  const sharedOld=api(["basic","plus","fleet"]);sharedOld.components.schemas.Other=structuredClone(shared.components.schemas.Other);
  assert.match(validateOpenApiEvolution(sharedOld,shared,old,next,plan).join(";"),/shared with another field/);
  assert.ok(validateOpenApiEvolution(api(["basic","plus","fleet"]),api(["basic","fleet"]),old,next,plan).length);
});

// I13: a new computed field on an existing entity, read from stored fields.
const rate={name:"rate",type:"decimal",required:true,nullable:false,unique:false,decimal:{precision:10,scale:2,min:"0"}};
const hours={name:"hours",type:"decimal",required:true,nullable:false,unique:false,decimal:{precision:6,scale:2,min:"0"}};
const computedValue={name:"value",type:"decimal",required:true,nullable:false,unique:false,decimal:{precision:16,scale:4,min:"0"},
  computedProduct:["rate","hours"]};
const withRate=(...extra)=>change(ir=>{ir.entities[0].fields.push(rate,hours,...extra);});
test("I13 plans a new computed field that reads stored fields",()=>{
  const plan=diffContracts(withRate(),withRate(computedValue));
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  assert.deepEqual(plan.changes.map(c=>[c.kind,c.entity,c.field.name,c.operands]),[["addComputedField","Equipment","value",["rate","hours"]]]);
  assert.match(plan.changes[0].clientImpact,/computes for every stored row from rate, hours; requests do not send it/);
  // Fields the old contract lacks, changed operands, optional or unique results and
  // other changes in the same step are refused.
  assert.match(diffContracts(base,withRate(computedValue)).blockers.join(";"),/computed field|optional/);
  const wider=change(ir=>{ir.entities[0].fields.push({...rate,decimal:{...rate.decimal,max:"5"}},hours,computedValue);});
  assert.match(diffContracts(withRate(),wider).blockers.join(";"),/only read stored fields/);
  assert.match(diffContracts(withRate(),withRate({...computedValue,nullable:true,required:false})).blockers.join(";"),/one required, non-unique computed value/);
  assert.match(diffContracts(withRate(),withRate({...computedValue,unique:true})).blockers.join(";"),/one required, non-unique computed value/);
  const mixed=withRate(computedValue);mixed.entities[0].view="Other";
  assert.match(diffContracts(withRate(),mixed).blockers.join(";"),/computed field must be its own/);
  assert.match(diffContracts(withRate(),withRate({...computedValue,computedProduct:["rate","missing"]})).blockers.join(";"),/only read stored fields/);
});
test("I13 adds only the stored generated column",()=>{
  const before=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,","  rate NUMERIC(10,2) NOT NULL",");"];
  const column="  value NUMERIC(16,4) GENERATED ALWAYS AS (rate * hours) STORED NOT NULL CHECK (value>=0)";
  const after=[before[0],before[1],before[2]+",",column,before[3]];
  const changes=[{kind:"addComputedField",entity:"Equipment",field:computedValue}];
  assert.deepEqual(computedChanges(before,after,changes),{blockers:[],
    sql:["ALTER TABLE equipment ADD COLUMN value NUMERIC(16,4) GENERATED ALWAYS AS (rate * hours) STORED NOT NULL CHECK (value>=0);"]});
  assert.match(computedChanges(before,[before[0],before[1],before[2]+",","  value NUMERIC(16,4) NOT NULL",before[3]],changes).blockers.join(";"),/no stored computed column/);
  assert.match(computedChanges(before,[...after.slice(0,-1),"  extra INTEGER",before[3]].map((l,i,a)=>i===a.length-3?l+",":l),changes).blockers.join(";"),/more than the new computed columns/);
  assert.match(computedChanges(before,before,changes).blockers.join(";"),/no column for the computed field/);
});
// I16: the rule of an existing computed field.
const billed={...hours,name:"billed"};
const withBilled=(...extra)=>change(ir=>{ir.entities[0].fields.push(rate,hours,billed,...extra);});
test("I16 plans a new rule for an existing computed field",()=>{
  const plan=diffContracts(withBilled(computedValue),withBilled({...computedValue,computedProduct:["rate","billed"]}));
  assert.equal(plan.compatible,true,JSON.stringify(plan.blockers));
  assert.deepEqual(plan.changes.map(c=>[c.kind,c.entity,c.field.name,c.operands]),[["changeComputedRule","Equipment","value",["rate","billed"]]]);
  assert.match(plan.changes[0].clientImpact,/computed by the new rule from rate, billed; the database recomputes it for every stored row/);
  // A new type, a field the old contract lacks, a changed operand, a computed value
  // that something else reads and other changes in the same step are refused.
  assert.match(diffContracts(withBilled(computedValue),withBilled({...computedValue,computedProduct:["rate","billed"],decimal:{precision:17,scale:4,min:"0"}})).blockers.join(";"),/Incompatible field/);
  assert.match(diffContracts(withRate(computedValue),withBilled({...computedValue,computedProduct:["rate","billed"]})).blockers.join(";"),/only read stored fields that both contracts have/);
  const changedOperand=change(ir=>{ir.entities[0].fields.push(rate,hours,{...billed,decimal:{...billed.decimal,max:"9"}},{...computedValue,computedProduct:["rate","billed"]});});
  assert.match(diffContracts(withBilled(computedValue),changedOperand).blockers.join(";"),/only read stored fields that both contracts have/);
  const reader={name:"total",type:"decimal",required:true,nullable:false,unique:false,decimal:{precision:16,scale:4,min:"0"},greaterThanField:"value"};
  assert.match(diffContracts(withBilled(computedValue,reader),withBilled({...computedValue,computedProduct:["rate","billed"]},reader)).blockers.join(";"),/uses keeps its rule/);
  const mixed=withBilled({...computedValue,computedProduct:["rate","billed"]});mixed.entities[0].view="Other";
  assert.match(diffContracts(withBilled(computedValue),mixed).blockers.join(";"),/computed rule change must be its own/);
});
test("I16 drops and adds only the changed generated column",()=>{
  const head=["CREATE TABLE equipment (","  code VARCHAR(40) PRIMARY KEY NOT NULL,"];
  const line=expr=>"  value NUMERIC(16,4) GENERATED ALWAYS AS ("+expr+") STORED NOT NULL CHECK (value>=0)";
  const before=[...head,line("rate * hours"),");"],after=[...head,line("rate * billed"),");"];
  const changes=[{kind:"changeComputedRule",entity:"Equipment",field:computedValue}];
  assert.deepEqual(computedRuleChanges(before,after,changes),{blockers:[],sql:["ALTER TABLE equipment DROP COLUMN value;",
    "ALTER TABLE equipment ADD COLUMN value NUMERIC(16,4) GENERATED ALWAYS AS (rate * billed) STORED NOT NULL CHECK (value>=0);"]});
  assert.match(computedRuleChanges(before,before,changes).blockers.join(";"),/does not change the computed rule/);
  assert.match(computedRuleChanges(before,[...head,line("rate * billed").replace("NUMERIC(16,4)","NUMERIC(17,4)"),");"],changes).blockers.join(";"),/name, type and checks/);
  assert.match(computedRuleChanges(before,[...head,line("rate * billed").replace(" CHECK (value>=0)",""),");"],changes).blockers.join(";"),/name, type and checks/);
  assert.match(computedRuleChanges(before,[...head,"  value NUMERIC(16,4) NOT NULL",");"],changes).blockers.join(";"),/no stored computed column/);
  assert.match(computedRuleChanges(before,[head[0],"  code VARCHAR(41) PRIMARY KEY NOT NULL,",line("rate * billed"),");"],changes).blockers.join(";"),/more than the computed rules/);
});
test("I16 the rehearsals read recomputed columns only from a DROP and ADD of the same computed column",async()=>{
  const {recomputedColumns,migrationColumnMoves}=await import("../../packages/cli/database-preflight.mjs");
  const sql="ALTER TABLE vehicle DROP COLUMN labor_value;\nALTER TABLE vehicle ADD COLUMN labor_value NUMERIC(16,4) GENERATED ALWAYS AS (hourly_rate * billed_hours) STORED NOT NULL CHECK (labor_value>=0);";
  const expected={vehicle:{labor_value:{type:"NUMERIC(16,4)",expression:"hourly_rate * billed_hours"}}};
  const plan={changes:[{kind:"changeComputedRule"}]};
  assert.deepEqual(recomputedColumns(plan,sql),expected);
  assert.deepEqual(migrationColumnMoves(sql).recomputed,expected);
  assert.throws(()=>recomputedColumns({changes:[{kind:"addField"}]},"ALTER TABLE v DROP COLUMN c;"),/Only a computed rule change may drop a column/);
  assert.throws(()=>recomputedColumns(plan,"ALTER TABLE v DROP COLUMN c;\nALTER TABLE v ADD COLUMN c TEXT;"),/added again as the same computed column/);
  assert.throws(()=>recomputedColumns(plan,"ALTER TABLE v DROP COLUMN c;\nALTER TABLE v ADD COLUMN d NUMERIC(4,2) GENERATED ALWAYS AS (a * b) STORED NOT NULL;"),/added again as the same computed column/);
  assert.throws(()=>recomputedColumns({changes:[{kind:"changeComputedRule"},{kind:"changeComputedRule"}]},sql),/one DROP and one ADD COLUMN/);
  assert.throws(()=>migrationColumnMoves("ALTER TABLE v DROP COLUMN c;"),/added again as the same computed column/);
});
test("I13 OpenAPI shows the computed field in responses only",()=>{
  const old=withRate(),next=withRate(computedValue);old.operations=[];next.operations=[{name:"createEquipment",entity:"Equipment",request:"EquipmentRequest",
    capability:"equipment.write",method:"POST",path:"/api/equipment",behavior:{kind:"create"},statuses:[201]}];
  old.operations=structuredClone(next.operations);
  const api=(withValue,inRequest=false)=>({openapi:"3.0.0",paths:{},components:{schemas:{
    Equipment:{type:"object",required:["code",...(withValue?["value"]:[])],properties:{code:{type:"string"},...(withValue?{value:{type:"string",format:"decimal"}}:{})}},
    EquipmentRequest:{type:"object",properties:{code:{type:"string"},...(inRequest?{value:{type:"string"}}:{})}}}}});
  const plan={changes:[{kind:"addComputedField",entity:"Equipment",field:computedValue}]};
  assert.deepEqual(validateOpenApiEvolution(api(false),api(true),old,next,plan),[]);
  assert.match(validateOpenApiEvolution(api(false),api(true,true),old,next,plan).join(";"),/must not be part of a request/);
  assert.match(validateOpenApiEvolution(api(false),api(false),old,next,plan).join(";"),/missing from the response model/);
});

// I14: a text field gains or loses its reference to another entity.
const unreferenced=change(ir=>{delete ir.entities[1].fields[1].reference;});
test("I14 plans adding and removing a reference on an existing field",()=>{
  const added=diffContracts(unreferenced,base);
  assert.equal(added.compatible,true,JSON.stringify(added.blockers));
  assert.deepEqual(added.changes.map(c=>[c.kind,c.entity,c.field,c.target]),[["addReference","Inspection","equipmentCode","Equipment"]]);
  assert.match(added.changes[0].clientImpact,/the step fails if any stored row names no Equipment/);
  const dropped=diffContracts(base,unreferenced);
  assert.equal(dropped.compatible,true,JSON.stringify(dropped.blockers));
  assert.deepEqual(dropped.changes.map(c=>[c.kind,c.field]),[["dropReference","equipmentCode"]]);
  assert.match(dropped.changes[0].clientImpact,/stored values are kept/);
  // A changed target, another change to the field, identity or unique fields,
  // self-references and mixed steps are refused.
  const retargeted=change(ir=>{ir.entities[1].fields[1].reference.target="Inspection";});
  assert.equal(diffContracts(base,retargeted).compatible,false);
  const longer=change(ir=>{const f=ir.entities[1].fields[1];delete f.reference;f.maxLength=60;});
  assert.match(diffContracts(base,longer).blockers.join(";"),/Incompatible field\/constraint change/);
  const uniqueField=change(ir=>{ir.entities[1].fields[1].unique=true;});
  const uniqueUnreferenced=structuredClone(uniqueField);delete uniqueUnreferenced.entities[1].fields[1].reference;
  assert.match(diffContracts(uniqueUnreferenced,uniqueField).blockers.join(";"),/identity, unique, choice or non-text/);
  const selfRef=change(ir=>{ir.entities[1].fields[1].reference.target="Inspection";});
  const selfPlain=structuredClone(selfRef);delete selfPlain.entities[1].fields[1].reference;
  assert.match(diffContracts(selfPlain,selfRef).blockers.join(";"),/another entity that both contracts have/);
  const mixed=structuredClone(base);mixed.entities[0].view="Other";
  assert.match(diffContracts(unreferenced,mixed).blockers.join(";"),/reference change must be its own/);
});
test("I14 adds or drops only the foreign key",()=>{
  const tables=["CREATE TABLE inspection (","  number VARCHAR(40) PRIMARY KEY NOT NULL,","  equipment_code VARCHAR(40) NOT NULL",");"];
  const key="ALTER TABLE inspection ADD CONSTRAINT fk_inspection_equipment_code FOREIGN KEY (equipment_code) REFERENCES equipment (code) ON DELETE RESTRICT;";
  const add=[{kind:"addReference",entity:"Inspection",field:"equipmentCode",target:"Equipment"}];
  const drop=[{kind:"dropReference",entity:"Inspection",field:"equipmentCode",target:"Equipment"}];
  assert.deepEqual(referenceChanges(tables,[...tables,key],add),{blockers:[],sql:[key]});
  assert.deepEqual(referenceChanges([...tables,key],tables,drop),
    {blockers:[],sql:["ALTER TABLE inspection DROP CONSTRAINT fk_inspection_equipment_code;"]});
  assert.match(referenceChanges(tables,tables,add).blockers.join(";"),/no foreign key/);
  assert.match(referenceChanges(tables,[...tables,key.replace("RESTRICT","CASCADE")],add).blockers.join(";"),/no foreign key/);
  assert.match(referenceChanges(tables,[...tables,key,"CREATE INDEX extra ON inspection (number);"],add).blockers.join(";"),/more than the foreign keys/);
});

test("I15 db:stage reads renames and rewrites only from the approved migration's own statements",()=>{
  const sql=["BEGIN;","ALTER TABLE vehicle RENAME COLUMN model_name TO model_label;",
    "UPDATE vehicle SET service_tier = 'plus' WHERE service_tier = 'fleet';",
    "UPDATE vehicle SET service_tier = 'basic' WHERE service_tier = 'legacy';",
    "UPDATE vehicle SET fuel_type = 'not recorded';","ALTER TABLE vehicle ADD COLUMN x TEXT;","COMMIT;"].join("\n");
  assert.deepEqual(migrationColumnMoves(sql),{renamed:{vehicle:{model_name:"model_label"}},
    rewritten:{vehicle:{service_tier:[["fleet","plus"],["legacy","basic"]]}},recomputed:{}});
  assert.deepEqual(migrationColumnMoves("ALTER TABLE x ADD COLUMN y TEXT;"),{renamed:{},rewritten:{},recomputed:{}});
  // A statement with another shape moves nothing, so the rows must stay as they were.
  assert.deepEqual(migrationColumnMoves("UPDATE vehicle SET tier = 'a' WHERE other = 'b';"),{renamed:{},rewritten:{},recomputed:{}});
  assert.throws(()=>migrationColumnMoves("ALTER TABLE v RENAME COLUMN a TO b;\nALTER TABLE v RENAME COLUMN a TO c;"),/renamed twice/);
  assert.throws(()=>migrationColumnMoves("UPDATE v SET t = 'a' WHERE t = 'b';\nUPDATE v SET t = 'c' WHERE t = 'b';"),/rewritten twice/);
});
