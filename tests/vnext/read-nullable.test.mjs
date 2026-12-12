import test from "node:test";
import assert from "node:assert/strict";
import {assertProjectedScalar,ordinaryField,relatedReadPlans} from "../../packages/adapters/read-response.mjs";
const field={name:"bio",type:"string",required:true,nullable:true,unique:false};
test("required nullable wire scalar accepts only exact string/null union",()=>{
 const api={openapi:"3.1.0"};
 for(const s of [{type:["string","null"]},{anyOf:[{type:"string"},{type:"null"}]}])assert.doesNotThrow(()=>assertProjectedScalar(api,s,field));
 for(const s of [{type:"string"},{type:"null"},{type:["string","null","integer"]},{anyOf:[{type:"string"},{type:"integer"}]},{type:["string","null"],default:null},{type:"string",nullable:true},{anyOf:[{type:"string",enum:["x"]},{type:"null"}]}])assert.throws(()=>assertProjectedScalar(api,s,field),/Unsupported read response mapping/);
 assert.doesNotThrow(()=>assertProjectedScalar({openapi:"3.0.3"},{type:"string",nullable:true},field));
 assert.throws(()=>assertProjectedScalar(api,{type:["string","null"]},{...field,required:false}),/Unsupported/);
 assert.throws(()=>assertProjectedScalar(api,{type:["string","null"]},{...field,nullable:false}),/Unsupported/);
});
test("nullable keys, foreign keys, hidden and optional fields are not admitted",()=>{
 assert.equal(ordinaryField(field),true);
 for(const f of [{...field,unique:true},{...field,reference:{target:"Author",onDelete:"restrict"}},{...field,required:false},{...field,readCapability:"private.read"},{...field,type:"int32"}])assert.equal(ordinaryField(f),false);
 const key=name=>({name,type:"string",required:true,nullable:false,unique:name==="code"});
 const root={name:"Entry",publicIdentity:"code",fields:[key("code"),{...field,name:"description"},{...key("authorCode"),reference:{target:"Author",onDelete:"restrict"}}]};
 const author={name:"Author",publicIdentity:"code",fields:[key("code"),field]};
 const operations=[root,author].flatMap(e=>["get","listPage"].map(kind=>({name:e.name+kind,entity:e.name,method:"GET",capability:"public",behavior:{kind},responseMapping:{envelope:"records",fields:[e===root?"description":"bio"],...(kind==="listPage"?{count:"count"}:{}),...(e===root?{related:{name:"author",reference:"authorCode",fields:["bio"]}}:{})}})));
 const ir={entities:[root,author],operations};const plan=relatedReadPlans(ir).plans.get("Entryget");
 assert.match(plan.nest,/s\."description"/);assert.match(plan.nest,/t\."bio"/);
 operations[3].responseMapping.fields=["code"];assert.throws(()=>relatedReadPlans(ir),/Unsupported/);
});

test("unsupported JDL projection cannot veto the canonical IR",async()=>{
 const {planJhipster,emitJdl,emitJhipsterApplicationJdl}=await import("../../packages/adapters/jhipster/dist/index.js");
 const ir={irVersion:"vnext-a0.1",namespace:"NullableExample",entities:[{name:"Profile",publicIdentity:"code",fields:[{name:"code",type:"string",required:true,nullable:false,unique:true},field]}],operations:[]};
 const plan=planJhipster(ir);assert.equal(plan.canEmitJdl,false);assert.equal(plan.fullContractSupported,false);
 assert.ok(plan.blockers.some(b=>b.code==="REQUIRED_NULLABLE_FIELD_UNSUPPORTED"&&b.detail.includes("Profile.bio")));
 assert.throws(()=>emitJdl(ir),/required-but-nullable/);assert.throws(()=>emitJhipsterApplicationJdl(ir),/required-but-nullable/);
 const compatible=structuredClone(ir);compatible.entities[0].fields[1].nullable=false;
 assert.equal(planJhipster(compatible).canEmitJdl,true);assert.match(emitJdl(compatible),/bio String required/);
});
