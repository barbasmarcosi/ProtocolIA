import test from "node:test";
import assert from "node:assert/strict";
import {compileOwnerScopes,resourceAliasConstraints} from "../../packages/adapters/owner-scope.mjs";
import {relatedReadPlans} from "../../packages/adapters/read-response.mjs";

function candidate(){
 const f=(name,extra={})=>({name,type:"string",required:true,nullable:false,unique:false,...extra});
 const account={name:"Member",publicIdentity:"id",account:{identityMode:"generated",login:"email",capabilities:["self","content.write","content.title.write"]},fields:[f("id",{unique:true,minLength:36,maxLength:36}),f("alias",{unique:true}),f("email",{unique:true}),f("bio",{required:false,nullable:true})]};
 const entity={name:"Entry",publicIdentity:"id",resourceAlias:{field:"slug",source:"title"},fields:[f("id",{unique:true,minLength:36,maxLength:36}),f("slug",{unique:true,minLength:1,maxLength:80}),f("title",{minLength:1,maxLength:80}),f("authorKey",{minLength:1,maxLength:128,ownerManaged:true,ownerScope:"writes",reference:{target:"Member",onDelete:"restrict"}})]};
 const op=(name,entity,kind,method,path,capability,extra={})=>({name,entity,behavior:{kind},method,path,capability,statuses:[200,401,404,422],...extra});
 const profile={relation:"Follow",lookup:"alias",fields:["alias","bio"],membership:"following",envelope:"profile"};
 const ir={entities:[account,entity],operations:[
 op("register","Member","create","POST","/api/members","public",{password:"password",issueToken:"token"}),
 op("login","Member","login","POST","/api/members/login","public",{password:"password",issueToken:"token"}),
 op("self","Member","currentAccount","GET","/api/self","self",{issueToken:"token"}),
 op("update","Member","updateAccount","PUT","/api/self","self",{issueToken:"token"}),
 ...[["profile","accountProfile","GET","/api/profiles/{alias}","public"],["follow","accountRelate","POST","/api/profiles/{alias}/follow","self"],["unfollow","accountUnrelate","DELETE","/api/profiles/{alias}/follow","self"]].map(([name,kind,method,path,cap])=>op(name,"Member",kind,method,path,cap,{accountProjection:profile})),
 op("create","Entry","create","POST","/api/entries","content.write",{statuses:[201,400,401,403,409]}),
 op("patch","Entry","patchFields","PATCH","/api/entries/{slug}/title","content.title.write",{behavior:{kind:"patchFields",field:"title",input:"title"},statuses:[200,400,401,403,404,409]}),
 op("delete","Entry","delete","DELETE","/api/entries/{slug}","content.write",{statuses:[204,401,403,404,409]}),
 ...[false,true].map(page=>op(page?"page":"entry","Entry",page?"listPage":"get","GET",page?"/api/entries":"/api/entries/{slug}","public",{statuses:[200,400,401,404],responseMapping:{envelope:page?"entries":"entry",fields:["slug","title"],...(page?{count:"count"}:{}),related:{name:"author",reference:"authorKey",fields:["alias","bio"],principalField:"following"}}}))
 ]};return ir;
}
test("stable resource alias resolves public GET by alias but retains stable primary identity",()=>{
 const ir=candidate(),plan=compileOwnerScopes(ir).get("Entry").resourceAlias;
 assert.deepEqual(plan,{field:"slug",column:"slug",source:"title"});
 const reads=relatedReadPlans(ir).plans;
 assert.match(reads.get("entry").nest,/WHERE s\."slug" = \$1/);
 assert.match(reads.get("entry").spring,/WHERE s\."slug" = :key/);
 assert.doesNotMatch(reads.get("entry").nest,/'id'|'authorKey'/);
 const ddl=resourceAliasConstraints(plan).join("");
 assert.match(ddl,/CHECK \(slug = translate/);assert.match(ddl,/title COLLATE "C"/);
});
test("stable resource alias rejects forged routes, DTO exposure and unsafe identity profiles",()=>{
 for(const mutate of [
 x=>x.entities[1].fields[0].minLength=1,
 x=>x.entities[1].fields[1].unique=false,
 x=>x.entities[1].fields[2].maxLength=81,
 x=>x.operations.find(o=>o.name==="entry").path="/api/entries/{id}",
 x=>x.operations.find(o=>o.name==="entry").responseMapping.fields.push("id"),
 x=>x.operations.find(o=>o.name==="patch").behavior.field="slug",
 x=>x.operations.find(o=>o.name==="patch").statuses.pop(),
 x=>x.entities[1].versioned=true
 ]){const ir=candidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid stable resource alias/);}
});
