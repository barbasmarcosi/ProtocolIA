import test from "node:test";
import assert from "node:assert/strict";
import {clockPatchAllowed,clockUpdateSql,relatedReadPlans,serverTimestampDefault} from "../../packages/adapters/read-response.mjs";
const clock=(name,mode)=>({name,type:"utcDateTime",required:true,nullable:false,unique:false,serverTimestamp:mode});
const ordinary=(name,unique=false)=>({name,type:"string",required:true,nullable:false,unique});
function candidate(){
 const e={name:"Record",publicIdentity:"code",fields:[ordinary("code",true),ordinary("title"),clock("createdAt",true),clock("updatedAt","update")]};
 const ops=["get","listPage"].map(kind=>({name:kind,entity:e.name,method:"GET",path:kind==="get"?"/api/records/{code}":"/api/records",capability:"public",behavior:{kind},responseMapping:{envelope:"records",fields:["title","createdAt","updatedAt"],...(kind==="listPage"?{count:"count"}:{})}}));
 ops.push({name:"create",entity:e.name,method:"POST",capability:"records.write",behavior:{kind:"create"}},
 {name:"edit",entity:e.name,method:"PATCH",path:"/api/records/{code}",capability:"records.write",statuses:[200,400,401,403,404],behavior:{kind:"patchFields",field:"title",input:"title"}});
 return {entities:[e],operations:ops};
}
test("update clock is a closed opt-in profile and SQL is shared",()=>{
 const ir=candidate();assert.ok(clockPatchAllowed(ir,ir.operations[3]));assert.equal(relatedReadPlans(ir).plans.size,2);
 const sql=clockUpdateSql(ir).join("\n");assert.match(sql,/BEFORE UPDATE ON "record"/);assert.match(sql,/NEW\."created_at" := OLD\."created_at"/);assert.match(sql,/NEW\."title" IS DISTINCT FROM OLD\."title"/);assert.match(sql,/GREATEST\(OLD\."updated_at",date_trunc\('milliseconds',clock_timestamp\(\)\)\)/);assert.match(sql,/ELSE NEW\."updated_at" := OLD\."updated_at"/);
 assert.equal(serverTimestampDefault(ir.entities[0].fields[3]),serverTimestampDefault(ir.entities[0].fields[2]));
 for(const mutate of [x=>x.operations[3].capability="public",x=>x.operations[3].behavior.field="createdAt",x=>x.operations[3].behavior.audit=["title"],x=>x.operations[3].path="/api/wrong",x=>x.operations.pop(),x=>x.operations[3].behavior.input="other",x=>x.entities[0].fields[2].serverTimestamp="update"]){
  const v=structuredClone(ir);mutate(v);assert.throws(()=>relatedReadPlans(v),/Unsupported/);
 }
});
test("nullable clock patch requires an explicit, unconstrained text value or null",()=>{
 const ir=candidate(),field=ir.entities[0].fields[1];
 field.nullable=true;
 assert.ok(clockPatchAllowed(ir,ir.operations[3]));
 assert.match(clockUpdateSql(ir).join("\n"),/NEW\."title" IS DISTINCT FROM OLD\."title"/);
 for(const changes of [{required:false},{unique:true},{minLength:1},{maxLength:10},{pattern:"x"},{type:"int32"}]){
  const v=structuredClone(ir);
  Object.assign(v.entities[0].fields[1],changes);
  assert.equal(clockPatchAllowed(v,v.operations[3]),false);
  assert.throws(()=>relatedReadPlans(v),/Unsupported/);
 }
});
