import test from "node:test";
import assert from "node:assert/strict";
import {compileOwnerScopes,resourceAliasConstraints,resourceTagPlans,resourceMembershipPlans,resourceChildrenPlans,resourceTagListPlans,resourceFeedPlans} from "../../packages/adapters/owner-scope.mjs";
import {relatedReadPlans,clockUpdateSql} from "../../packages/adapters/read-response.mjs";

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

function projectedCandidate(){
 const ir=candidate(),e=ir.entities.find(x=>x.name==="Entry");
 e.fields.push({name:"description",type:"string",required:true,nullable:false,unique:false,minLength:1,maxLength:400});
 for(const o of ir.operations.filter(x=>x.entity===e.name)){
  if(o.responseMapping)o.responseMapping.fields.push("description");
  if(["create","patchFields"].includes(o.behavior.kind)){o.respondWith="entry";o.requestEnvelope="entry";}
  if(o.behavior.kind==="patchFields"){o.editFields=["title","description"];o.method="PUT";o.path="/api/entries/{slug}";}
 }
 return ir;
}
test("projected owned mutation reuses GET by immutable key, not mutable alias",()=>{
 const ir=projectedCandidate(),plans=relatedReadPlans(ir).plans;
 for(const n of ["create","patch"]){
  assert.equal(plans.get(n).mutation,true);
  assert.equal(plans.get(n).principalIssuer,"local-account");
  assert.match(plans.get(n).nest,/WHERE s\."id" = \$1$/);
  assert.match(plans.get(n).spring,/WHERE s\."id" = :key$/);
  assert.doesNotMatch(plans.get(n).nest,/'id'|'authorKey'/);
  assert.match(plans.get(n).nest,/'description'/);
 }
 assert.match(plans.get("entry").nest,/WHERE s\."slug" = \$1$/);
});
test("projected multi-field mutation rejects undeclared authority, identity edits and invalid response binding",()=>{
 for(const mutate of [
  x=>x.operations.find(o=>o.name==="patch").editFields.push("id"),
  x=>x.operations.find(o=>o.name==="patch").editFields.push("authorKey"),
  x=>x.operations.find(o=>o.name==="patch").editFields.push("slug"),
  x=>x.operations.find(o=>o.name==="patch").editFields=["description","description"],
  x=>x.operations.find(o=>o.name==="patch").editFields=["description"],
  x=>delete x.operations.find(o=>o.name==="patch").editFields,
  x=>x.operations.find(o=>o.name==="patch").respondWith="profile",
  x=>x.operations.find(o=>o.name==="patch").responseEnvelope="extra",
  x=>x.operations.find(o=>o.name==="patch").capability="foreign.write",
  x=>x.operations.find(o=>o.name==="create").respondWith="page",
  x=>x.operations.find(o=>o.name==="patch").method="POST"
 ]){const ir=projectedCandidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|Unsupported read response mapping/);}
});

function clockedCandidate(){
 const ir=projectedCandidate(),e=ir.entities[1];
 e.fields.push(...[["createdAt",true],["updatedAt","update"]].map(([name,serverTimestamp])=>({name,type:"utcDateTime",required:true,nullable:false,unique:false,serverTimestamp})));
 for(const o of ir.operations.filter(o=>o.entity===e.name&&o.responseMapping))o.responseMapping.fields.push("createdAt","updatedAt");
 return ir;
}
test("owned multi-field clocks reuse the PostgreSQL trigger and format projections",()=>{
 const ir=clockedCandidate(),sql=clockUpdateSql(ir).join("\n"),plans=relatedReadPlans(ir).plans;
 assert.match(sql,/NEW\."created_at" := OLD\."created_at"/);
 assert.match(sql,/NEW\."title" IS DISTINCT FROM OLD\."title" OR NEW\."description" IS DISTINCT FROM OLD\."description"/);
 assert.match(sql,/GREATEST\(OLD\."updated_at",date_trunc/);
 assert.match(plans.get("patch").nest,/to_char\(s\."updated_at" AT TIME ZONE 'UTC'/);
});
test("owned clocks reject mutable or partially published clocks",()=>{
 for(const change of [
 x=>x.entities[1].fields.pop(),
 x=>x.entities[1].fields.at(-1).unique=true,
 x=>x.operations.find(o=>o.name==="patch").editFields.push("updatedAt"),
 x=>x.operations.find(o=>o.name==="page").responseMapping.fields.pop(),
 x=>delete x.operations.find(o=>o.name==="create").respondWith
 ]){const ir=clockedCandidate();change(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|Unsupported read response mapping/);}
});

function taggedCandidate(){
 const ir=clockedCandidate();ir.entities[1].resourceTags={name:"tagList",maximum:10,maxLength:40};return ir;
}
test("ordered resource tags share vocabulary and stay linked to immutable resource identity",()=>{
 const ir=taggedCandidate(),p=resourceTagPlans(ir).get("Entry"),plans=relatedReadPlans(ir).plans;
 assert.match(p.ddl.join("\n"),/REFERENCES entry\(id\) ON DELETE CASCADE/);
 assert.match(p.ddl.join("\n"),/PRIMARY KEY\(resource_id,tag\), UNIQUE\(resource_id,position\)/);
 assert.match(p.ddl.join("\n"),/position < 10/);
 assert.match(plans.get("create").nest,/jsonb_agg\(j.tag ORDER BY j.position\)/);
 assert.match(plans.get("create").nest,/j.resource_id=s\."id"/);
});
test("resource tags reject unsafe names, limits and unsupported publication",()=>{
 for(const mutate of [
  x=>x.entities[1].resourceTags.name="title",
  x=>x.entities[1].resourceTags.maximum=51,
  x=>x.entities[1].resourceTags.maxLength=0,
  x=>x.entities[1].resourceTags.name="author",
  x=>delete x.operations.find(o=>o.name==="create").respondWith,
  x=>x.entities.push({...x.entities[1],name:"PiaTagsEntry",resourceTags:undefined})
 ]){const ir=taggedCandidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|collision|Unsupported/);}
});

function membershipCandidate(){
 const ir=taggedCandidate(),e=ir.entities[1];
 e.resourceMembership={relation:"Favorite",member:"favorited",count:"favoritesCount"};
 ir.entities[0].account.capabilities.push("content.favorite");
 for(const [kind,method] of [["resourceRelate","POST"],["resourceUnrelate","DELETE"]])
   ir.operations.push({name:kind,entity:"Entry",behavior:{kind},method,path:"/api/entries/{slug}/favorite",capability:"content.favorite",statuses:[200,400,401,403,404],respondWith:"entry"});
 return ir;
}
test("resource membership is a persistent unique account/resource pair with contextual count",()=>{
 const ir=membershipCandidate(),p=resourceMembershipPlans(ir),plans=relatedReadPlans(ir).plans;
 assert.match(p.schema.join("\n"),/REFERENCES member\(id\) ON DELETE CASCADE/);
 assert.match(p.schema.join("\n"),/REFERENCES entry\(id\) ON DELETE CASCADE/);
 assert.match(p.schema.join("\n"),/PRIMARY KEY\(source_id,target_id\)/);
 for(const n of ["entry","page","create","patch","resourceRelate","resourceUnrelate"]){
  const plan=plans.get(n);
  assert.match(plan.nest,/'favorited',EXISTS/);
  assert.match(plan.nest,/'favoritesCount',\(SELECT COUNT\(\*\)::integer/);
  assert.equal(plan.principalIssuer,"local-account");
 }
 assert.match(plans.get("resourceRelate").nest,/WHERE s\."id" = \$1$/);
 assert.match(plans.get("page").nest,/CAST\(\$3 AS text\)/);
 assert.equal(plans.get("resourceUnrelate").membership.table,"pia_membership_entry_favorite");
});
test("resource membership rejects forged metadata, public toggles and unpaired routes",()=>{
 for(const mutate of [
  x=>x.entities[1].resourceMembership.member="title",
  x=>x.entities[1].resourceMembership.count="tagList",
  x=>x.entities[1].resourceMembership.relation="x-y",
  x=>x.operations.find(o=>o.name==="resourceRelate").capability="public",
  x=>x.operations.find(o=>o.name==="resourceUnrelate").respondWith="page",
  x=>x.operations.find(o=>o.name==="resourceRelate").path="/api/entries/{id}/favorite",
  x=>x.operations.pop(),
  x=>x.operations.find(o=>o.name==="resourceRelate").requestEnvelope="actor",
  x=>delete x.entities[1].resourceMembership
 ]){const ir=membershipCandidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|Unbound|Unsupported/);}
});

function filteredCandidate(){
 const ir=membershipCandidate(),page=ir.operations.find(o=>o.name==="page");
 page.responseMapping.sort={field:"createdAt",direction:"desc"};
 page.responseMapping.filters=[
  {parameter:"author",path:"author.alias",operator:"eq",minLength:1,maxLength:40},
  {parameter:"favorited",path:"Favorite.alias",operator:"eq",minLength:1,maxLength:40},
  {parameter:"tag",path:"tagList",operator:"eq",minLength:1,maxLength:40}
 ];
 return ir;
}
test("resource filters reuse shared bound predicates for page and total, keeping viewer separate",()=>{
 const plan=relatedReadPlans(filteredCandidate()).plans.get("page");
 assert.equal(plan.filters.length,3);
 assert.match(plan.nest,/t\."alias" = CAST\(\$3 AS text\)/);
 assert.match(plan.nest,/JOIN "member" a ON j.source_id = a\."id" WHERE j.target_id = s\."id" AND a\."alias" = CAST\(\$4 AS text\)/);
 assert.match(plan.nest,/FROM "pia_tag_link_entry" j WHERE j.resource_id = s\."id" AND j.tag = CAST\(\$5 AS text\)/);
 assert.match(plan.nest,/CAST\(\$6 AS text\)/);
 assert.match(plan.spring,/CAST\(:filter1 AS text\)/);
 assert.match(plan.spring,/CAST\(:principal AS text\)/);
 assert.equal(plan.nest.split('j.tag = CAST($5 AS text)').length,3);
 assert.match(plan.nest,/ORDER BY s\."created_at" DESC, s\."id"/);
});
test("resource filters refuse private account selectors and undeclared membership/tag paths",()=>{
 for(const mutate of [
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[1].path="Favorite.email",
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[1].path="Favorite.id",
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[1].path="Other.alias",
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[2].maxLength=41,
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[2].path="tagList.private",
  x=>x.operations.find(o=>o.name==="page").responseMapping.filters[2].operator="contains"
 ]){const ir=filteredCandidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|Unbound|Unsupported/);}
});

function childrenCandidate(){
 const ir=filteredCandidate(),e=ir.entities[1];
 e.resourceChildren={relation:"Note",single:"note",many:"notes",identity:"id",body:"text",maxLength:500,created:"createdAt",updated:"updatedAt",author:"writer"};
 ir.entities[0].account.capabilities.push("content.note.write");
 for(const [kind,method,suffix,capability,status] of [["resourceChildCreate","POST","","content.note.write",201],["resourceChildList","GET","","public",200],["resourceChildDelete","DELETE","/{id}","content.note.write",204]])
  ir.operations.push({name:kind,entity:"Entry",behavior:{kind},method,path:"/api/entries/{slug}/notes"+suffix,capability,statuses:[status,400,401,403,404],...(kind==="resourceChildCreate"?{requestEnvelope:"note"}:{})});
 return ir;
}
test("dependent authored collection uses independent numeric identity and immutable parent/author keys",()=>{
 const ir=childrenCandidate(),p=resourceChildrenPlans(ir),plans=relatedReadPlans(ir).plans;
 assert.match(p.schema.join("\n"),/INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY/);
 assert.match(p.schema.join("\n"),/parent_id VARCHAR\(36\) NOT NULL REFERENCES entry\(id\) ON DELETE CASCADE/);
 assert.match(p.schema.join("\n"),/author_id VARCHAR\(36\) NOT NULL REFERENCES member\(id\) ON DELETE CASCADE/);
 assert.match(plans.get("resourceChildList").nest,/c.parent_id=s\."id"/);
 assert.match(plans.get("resourceChildList").nest,/WHERE s\."slug"=\$1/);
 assert.match(plans.get("resourceChildList").nest,/jsonb_agg\(.* ORDER BY c.child_id\)/);
 assert.match(plans.get("resourceChildCreate").nest,/WHERE c.parent_id=\$1 AND c.child_id=\$2/);
 assert.match(plans.get("resourceChildCreate").nest,/CAST\(\$3 AS text\)/);
 assert.match(plans.get("resourceChildList").nest,/'writer'/);
 assert.doesNotMatch(plans.get("resourceChildList").nest,/'author_id'|'parent_id'/);
});
test("dependent resource rejects unpaired routes, public mutations, ambiguous names and forged DTO envelopes",()=>{
 for(const mutate of [
  x=>x.entities[1].resourceChildren.identity="slug",
  x=>x.entities[1].resourceChildren.author="text",
  x=>x.entities[1].resourceChildren.maxLength=0,
  x=>x.operations.find(o=>o.name==="resourceChildCreate").capability="public",
  x=>x.operations.find(o=>o.name==="resourceChildCreate").requestEnvelope="other",
  x=>x.operations.find(o=>o.name==="resourceChildDelete").path="/api/entries/{slug}/other/{id}",
  x=>x.operations.find(o=>o.name==="resourceChildDelete").capability="content.write",
  x=>x.operations.pop(),
  x=>delete x.entities[1].resourceChildren
 ]){const ir=childrenCandidate();mutate(ir);assert.throws(()=>relatedReadPlans(ir),/Invalid|Unbound|Unsupported/);}
});

test("active tags derive distinct ordered vocabulary from live associations and fail closed",()=>{
 const candidate=()=>{const ir=childrenCandidate();ir.operations.push({name:"activeLabels",entity:"Entry",method:"GET",path:"/api/labels",behavior:{kind:"resourceTagList",field:"labels"},capability:"public",statuses:[200,400]});return ir;};
 const ir=candidate(),p=resourceTagListPlans(ir).get("activeLabels"),sql=relatedReadPlans(ir).plans.get("activeLabels");
 assert.equal(p.field,"labels");assert.match(sql.nest,/SELECT DISTINCT tag FROM "pia_tag_link_entry"/);assert.match(sql.nest,/jsonb_agg\(v.tag ORDER BY v.tag COLLATE "C"\)/);assert.equal(sql.nest,sql.spring);
 for(const mutate of [o=>o.capability="content.write",o=>o.method="POST",o=>o.path="/api/entries/overlap",o=>o.behavior.field="constructor",o=>o.request="Fake",o=>o.behavior.input="spoof"]){const x=candidate();mutate(x.operations.at(-1));assert.throws(()=>resourceTagListPlans(x),/Invalid active tag catalog/);}
});
test("contextual feed uses one verified actor and reserves only its declared literal alias",()=>{
 const ir=childrenCandidate(),listing=ir.operations.find(o=>o.behavior.kind==="listPage");
 ir.entities[0].account.capabilities.push("content.feed");
 ir.operations.push({name:"stream",entity:"Entry",method:"GET",path:listing.path+"/stream",behavior:{kind:"resourceFeed",field:listing.name},capability:"content.feed",statuses:[200,400,401,403]});
 const p=resourceFeedPlans(ir).get("stream"),sql=relatedReadPlans(ir).plans.get("stream");
 assert.equal(p.segment,"stream");assert.equal(sql.principalIssuer,"local-account");assert.match(sql.nest,/q.source_id=CAST\(\$3 AS text\)/);
 assert.equal((sql.nest.match(/q.source_id=CAST\(\$3 AS text\)/g)||[]).length,2);
 assert.equal(compileOwnerScopes(ir).get("Entry").resourceAlias.reserved,"stream");
 for(const change of [o=>o.capability="public",o=>o.behavior.field="missing",o=>o.path=listing.path+"/{slug}"]){const x=structuredClone(ir);change(x.operations.at(-1));assert.throws(()=>resourceFeedPlans(x),/Invalid contextual resource feed/);}
});
test("explicit tag editing admits only the declared virtual collection and advances the generated clock on revision",()=>{
 const ir=childrenCandidate(),patch=ir.operations.find(o=>o.name==="patch");
 patch.editFields.push("tagList");
 const plan=compileOwnerScopes(ir).get("Entry").resourceAlias;
 assert.equal(plan.tagEdits,true);
 assert.match(resourceAliasConstraints(plan).join("\n"),/pia_tag_revision BIGINT NOT NULL DEFAULT 0/);
 const clock=clockUpdateSql(ir).join("\n");
 assert.match(clock,/NEW.pia_tag_revision IS DISTINCT FROM OLD.pia_tag_revision/);
 assert.doesNotMatch(clock,/NEW."tag_list"/);
 assert.equal(relatedReadPlans(ir).plans.get("patch").mutation,true);
 for(const change of [x=>x.operations.find(o=>o.name==="patch").editFields.push("unknown"),x=>x.entities[1].fields.push({name:"piaTagRevision",type:"string",required:true,nullable:false,unique:false,minLength:1,maxLength:10})]){
  const x=structuredClone(ir);change(x);assert.throws(()=>compileOwnerScopes(x),/Invalid/);
 }
});
test("digest-suffixed aliases opt in only for projected writes and retain a checked length budget",()=>{
 const ir=childrenCandidate(),e=ir.entities[1];
 e.resourceAlias.mode="digestSuffix";e.fields.find(f=>f.name==="slug").maxLength=128;
 const plan=compileOwnerScopes(ir).get("Entry").resourceAlias;
 assert.equal(plan.digestPrefixMax,63);assert.equal(plan.digestIdentity,"id");
 const ddl=resourceAliasConstraints(plan).join("\n");
 assert.match(ddl,/rtrim\(left\(translate/);assert.match(ddl,/encode\(sha256\(convert_to\(id, 'UTF8'\)\), 'hex'\)/);
 assert.match(ddl,/CHECK \(id ~/);
 assert.equal(relatedReadPlans(ir).plans.get("patch").mutation,true);
 const wrong=structuredClone(ir);wrong.entities[1].resourceAlias.mode="guess";
 assert.throws(()=>compileOwnerScopes(wrong),/Invalid stable resource alias/);
 const small=structuredClone(ir);small.entities[1].fields.find(f=>f.name==="slug").maxLength=65;
 assert.throws(()=>compileOwnerScopes(small),/Invalid/);
});
test("public owner denial explicitly opts into forbidden while retaining the closed write guard",()=>{
 const ir=childrenCandidate(),e=ir.entities[1];
 e.resourceAlias.ownerDenial="forbidden";
 assert.equal(compileOwnerScopes(ir).get("Entry").resourceAlias.ownerDenial,"forbidden");
 const bad=structuredClone(ir);bad.entities[1].resourceAlias.ownerDenial="unknown";
 assert.throws(()=>compileOwnerScopes(bad),/Invalid stable resource alias/);
 const missing=structuredClone(ir),patch=missing.operations.find(o=>o.name==="patch");patch.statuses=patch.statuses.filter(s=>s!==403);
 assert.throws(()=>compileOwnerScopes(missing),/Invalid/);
});
test("child creation honors the declared successful HTTP status",()=>{
 const ir=childrenCandidate(),o=ir.operations.find(o=>o.name==="resourceChildCreate");
 assert.equal(resourceChildrenPlans(ir).plans.get("Entry").createStatus,201);
 o.statuses[0]=200;
 assert.equal(resourceChildrenPlans(ir).plans.get("Entry").createStatus,200);
 o.statuses.push(201);
 assert.throws(()=>relatedReadPlans(ir),/Invalid resource children/);
});
