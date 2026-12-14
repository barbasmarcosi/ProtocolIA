import test from "node:test";
import assert from "node:assert/strict";
import {assertReadResponseMappings,relatedReadPlans} from "../../packages/adapters/read-response.mjs";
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

test("nested public profile binds verified local membership and refuses private fields",()=>{
 const f=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:false,...extra});
 const account={name:"Member",publicIdentity:"id",account:{identityMode:"generated",login:"email",capabilities:["self"]},fields:[f("id",{unique:true}),f("alias",{unique:true}),f("email",{unique:true}),f("bio",{required:false,nullable:true})]};
 const entity={name:"Entry",publicIdentity:"key",fields:[f("key",{unique:true}),f("title"),f("authorKey",{reference:{target:"Member",onDelete:"restrict"}})]};
 const operation=(name,entity,kind,method,path,capability,extra={})=>({name,entity,behavior:{kind},method,path,capability,statuses:[200,401,404,422],...extra});
 const projection={relation:"Follow",lookup:"alias",fields:["alias","bio"],membership:"following",envelope:"profile"};
 const ops=[
  operation("register","Member","create","POST","/api/members","public",{password:"password",issueToken:"token"}),
  operation("login","Member","login","POST","/api/members/login","public",{password:"password",issueToken:"token"}),
  operation("self","Member","currentAccount","GET","/api/self","self",{issueToken:"token"}),
  operation("update","Member","updateAccount","PUT","/api/self","self",{issueToken:"token"}),
  ...[["profile","accountProfile","GET","/api/profiles/{alias}","public"],["follow","accountRelate","POST","/api/profiles/{alias}/follow","self"],["unfollow","accountUnrelate","DELETE","/api/profiles/{alias}/follow","self"]].map(([name,kind,method,path,cap])=>operation(name,"Member",kind,method,path,cap,{accountProjection:projection})),
  ...[false,true].map(page=>operation(page?"page":"entry","Entry",page?"listPage":"get","GET",page?"/api/entries":"/api/entries/{key}","public",{responseMapping:{envelope:page?"entries":"entry",fields:["title"],...(page?{count:"count"}:{}),related:{name:"author",reference:"authorKey",fields:["alias","bio"],principalField:"following"}}}))
 ];
 const ir={entities:[account,entity],operations:ops};
 const plans=relatedReadPlans(ir).plans;
 assert.equal(plans.get("entry").principalIssuer,"local-account");
 assert.match(plans.get("entry").nest,/source_id = CAST\(\$2 AS text\)/);
 assert.match(plans.get("page").spring,/source_id = CAST\(:principal AS text\)/);
 assert.doesNotMatch(plans.get("entry").nest,/'email'|'id'/);
 for(const name of ["email","id"]){
  const bad=structuredClone(ir);bad.operations.at(-1).responseMapping.related.fields.push(name);
  assert.throws(()=>relatedReadPlans(bad),/related authority or graph/);
 }
 const forged=structuredClone(ir);for(const op of forged.operations.slice(-2))op.responseMapping.related.principalField="unbound";
 assert.throws(()=>relatedReadPlans(forged),/related authority or graph/);
});
