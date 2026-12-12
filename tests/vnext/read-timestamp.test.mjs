import test from "node:test";
import assert from "node:assert/strict";
import {ordinaryField,assertProjectedScalar,relatedReadPlans} from "../../packages/adapters/read-response.mjs";
const f={name:"createdAt",type:"utcDateTime",required:true,nullable:false,unique:false};
test("portable timestamps require an exact date-time wire scalar",()=>{
 assert.equal(ordinaryField(f),true);
 assert.doesNotThrow(()=>assertProjectedScalar({}, {type:"string",format:"date-time"},f));
 for(const s of [{type:"string"},{type:"string",format:"date"},{type:"string",format:"date-time",nullable:true},{type:["string","null"],format:"date-time"}])assert.throws(()=>assertProjectedScalar({},s,f),/Unsupported/);
 for(const x of [{...f,nullable:true},{...f,unique:true},{...f,required:false},{...f,reference:{target:"Author",onDelete:"restrict"}}])assert.equal(ordinaryField(x),false);
});
test("both direct and related time fields use the same UTC millisecond SQL",()=>{
 const key=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:name==="code",...extra});
 const author={name:"Author",publicIdentity:"code",fields:[key("code"),{...f,name:"joinedAt"}]};
 const entry={name:"Entry",publicIdentity:"code",fields:[key("code"),f,key("authorCode",{reference:{target:"Author",onDelete:"restrict"}})]};
 const ir={entities:[author,entry],operations:[author,entry].flatMap(e=>["get","listPage"].map(kind=>({name:e.name+kind,entity:e.name,method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"records",fields:[e===entry?"createdAt":"joinedAt"],...(kind==="listPage"?{count:"count"}:{}),...(e===entry?{related:{name:"author",reference:"authorCode",fields:["joinedAt"]}}:{})}})))};
 const {plans}=relatedReadPlans(ir);
 assert.equal(plans.size,4);
 for(const sql of [plans.get("Entryget").nest,plans.get("EntrylistPage").spring]){
  assert.match(sql,/to_char\(s\."created_at" AT TIME ZONE 'UTC'/);assert.match(sql,/to_char\(t\."joined_at" AT TIME ZONE 'UTC'/);assert.match(sql,/HH24:MI:SS.MS/);
 }
 assert.match(plans.get("Authorget").nest,/to_char\(s\."joined_at"/);
 ir.operations[1].responseMapping.fields=["code"];assert.throws(()=>relatedReadPlans(ir),/Unsupported/);
});
