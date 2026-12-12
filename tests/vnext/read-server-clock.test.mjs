import test from "node:test";
import assert from "node:assert/strict";
import {ordinaryField,serverTimestampDefault,relatedReadPlans} from "../../packages/adapters/read-response.mjs";
const f={name:"createdAt",type:"utcDateTime",required:true,nullable:false,unique:false,serverTimestamp:true};
test("server clock is opt-in and limited to required ordinary UTC fields",()=>{
 assert.ok(ordinaryField(f));assert.match(serverTimestampDefault(f),/DEFAULT date_trunc\('milliseconds',statement_timestamp\(\)\)/);
 assert.equal(serverTimestampDefault({...f,serverTimestamp:undefined}),"");
 for(const x of [{...f,serverTimestamp:false},{...f,type:"string"},{...f,nullable:true},{...f,unique:true},{...f,required:false}])assert.equal(ordinaryField(x),false);
 const e={name:"Record",publicIdentity:"code",fields:[{name:"code",type:"string",required:true,nullable:false,unique:true},f]};
 const operations=["get","listPage"].map(kind=>({name:kind,entity:"Record",method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"records",fields:["createdAt"],...(kind==="listPage"?{count:"count"}:{})}}));
 operations.push({name:"create",entity:"Record",method:"POST",capability:"records.write",behavior:{kind:"create"}});
 const ir={entities:[e],operations};
 assert.equal(relatedReadPlans(ir).plans.size,2);
 for(const mutate of [x=>x.operations[0].responseMapping.fields=["code"],x=>x.operations[2].capability="public",x=>x.operations.push({name:"patch",entity:"Record",method:"PATCH",capability:"records.write",behavior:{kind:"patchFields"}}),x=>x.entities[0].fields[1].serverTimestamp=false]){
  const y=structuredClone(ir);mutate(y);assert.throws(()=>relatedReadPlans(y),/Unsupported/);
 }
});
