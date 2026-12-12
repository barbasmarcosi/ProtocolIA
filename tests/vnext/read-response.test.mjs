import test from "node:test";
import assert from "node:assert/strict";
import {assertReadResponseMappings} from "../../packages/adapters/read-response.mjs";
const scalar={type:"string"},integer={type:"integer",format:"int32"};
const obj=properties=>({type:"object",required:Object.keys(properties),properties});
const row=obj({title:scalar});
function candidate(page=false){
 const path=page?"/api/entries":"/api/entries/{code}";
 const op={name:"read",path,method:"GET",entity:"Entry",behavior:{kind:page?"listPage":"get"},capability:"public",statuses:[200],responseMapping:{envelope:page?"entries":"entry",fields:["title"],...(page?{count:"count"}:{})}};
 const ir={entities:[{name:"Entry",publicIdentity:"code",fields:["code","title"].map(name=>({name,type:"string",required:true,nullable:false,unique:name==="code"}))}],operations:[op]};
 const schema=page?obj({entries:{type:"array",items:row},count:integer}):obj({entry:row});
 const ep={parameters:page?[{in:"query",name:"limit"},{in:"query",name:"offset"}]:[{in:"path",name:"code",required:true}],responses:{"200":{content:{"application/json":{schema}}}}};
 return {ir,op,ep,api:{paths:{[path]:{get:ep}}}};
}
test("declared record and page shapes bind without inferred names",()=>{
 for(const page of [false,true]){const {ir,api}=candidate(page);assert.doesNotThrow(()=>assertReadResponseMappings(ir,api));}
});
test("reject unauthorized, unbound or malformed mappings",()=>{
 for(const mutate of [x=>x.op.responseMapping.fields=["unknown"],x=>x.op.responseMapping.fields=["title","title"],x=>x.op.responseMapping.envelope="constructor",x=>x.ir.entities[0].fields[1].readCapability="secret.read",x=>x.op.method="POST",x=>x.op.responseMapping.count="entry",x=>x.ep.responses["200"].content["application/json"].schema=obj({entry:obj({title:integer})}),x=>x.ep.parameters.push({in:"query",name:"tag"}),x=>x.op.responseMapping.fields=["code"]]){
  const x=candidate();mutate(x);assert.throws(()=>assertReadResponseMappings(x.ir,x.api),/Unsupported read response mapping/);
 }
});
test("legacy contracts without explicit mapping are unchanged",()=>{
 const {ir,op,api}=candidate();delete op.responseMapping;assert.doesNotThrow(()=>assertReadResponseMappings(ir,api));
});
