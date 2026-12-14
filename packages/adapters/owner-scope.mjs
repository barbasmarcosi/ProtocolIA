// S1a: fail-closed subject ownership for single-entity create/get/listPage.
// No arbitrary predicates, interpolation of credentials, bypass capabilities or joins.
const ident=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]*$/.test(x);
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
// One immutable assignment, owner creation and mutually exclusive terminal decisions.
// Capability alone never authorizes reading a different user's rows.
function assignedPlan(ir,entity){
  const assigned=entity.fields.filter(f=>f.assignedReviewer!==undefined);
  if(!assigned.length)return null;
  const reviewer=assigned[0],ops=ir.operations.filter(o=>o.behavior.kind!=="health");
  const find=kind=>ops.find(o=>o.behavior.kind===kind);
  const create=find("create"),read=find("get"),steps=ops.filter(o=>o.behavior.kind==="transition");
  const state=entity.fields.find(f=>f.name===steps[0]?.behavior.field),decide=steps[0]?.capability;
  const grants=[read?.capability,create?.capability,decide];
  const keys=(obj,allowed)=>Object.keys(obj).sort().join(",")===allowed;
  const validState=x=>typeof x==="string"&&/^[a-z][a-z0-9_]{0,39}$/.test(x)&&
    x.length>=(state?.minLength??1)&&x.length<=(state?.maxLength??255);
  if(ir.entities.length!==1||assigned.length!==1||reviewer.assignedReviewer!==true||
    !entity.fields.some(f=>f.ownerManaged===true)||entity.fields.some(f=>f.readCapability||f.reference)||
    new Set(entity.fields.map(f=>snake(f.name))).size!==entity.fields.length||
    !ident(reviewer.name)||reviewer.name===entity.publicIdentity||reviewer.ownerManaged||
    reviewer.type!=="string"||!reviewer.required||reviewer.nullable||reviewer.unique||
    reviewer.initial!==undefined||reviewer.choices||reviewer.pattern||reviewer.minLength!==1||reviewer.maxLength!==128||
    !state||state===reviewer||state.ownerManaged||state.fixedInitial||state.name===entity.publicIdentity||
    state.type!=="string"||!state.required||state.nullable||state.unique||!validState(state.initial)||
    steps.length<1||steps.length>8||ops.length!==steps.length+3||
    ops.some(o=>o.entity!==entity.name||o.responseMapping)||
    grants.some(c=>typeof c!=="string"||!/^([a-z][a-z0-9]*[.])+[a-z][a-z0-9]*$/.test(c)||c.endsWith(".tenant")||c.endsWith(".decide.checked"))||
    new Set(grants).size!==3||!keys(create.behavior,"audit,kind")||
    !Array.isArray(create.behavior.audit)||create.behavior.audit.length!==2||
    ![reviewer.name,state.name].every(n=>create.behavior.audit.includes(n))||
    ops.some(o=>["get","listPage"].includes(o.behavior.kind)&&!keys(o.behavior,"kind"))||
    new Set(steps.map(o=>o.behavior.to)).size!==steps.length||
    steps.some(o=>o.method!=="POST"||o.capability!==decide||!keys(o.behavior,"audit,field,from,kind,to")||
      o.behavior.field!==state.name||o.behavior.from!==state.initial||!validState(o.behavior.to)||
      o.behavior.to===state.initial||!Array.isArray(o.behavior.audit)||o.behavior.audit.length!==1||
      o.behavior.audit[0]!==state.name||o.statuses.join(",")!=="200,400,401,403,404,409"))
    throw Error("Invalid assigned review scope "+entity.name);
  return {column:snake(reviewer.name),decide,read:read.capability};
}
// Narrow local-account owner FK: no arbitrary actor namespace or public account
// directory. Existing owner-managed create/patch/delete behavior is reused.
function localAccountOwner(ir,entity,field){
  if(!field?.ownerManaged||!field.reference)return undefined;
  const account=ir.entities.find(e=>e.name===field.reference.target),key=account?.fields.find(f=>f.name===account.publicIdentity);
  const ops=ir.operations.filter(o=>o.entity===entity.name&&!["health","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind));
  const reads=ops.filter(o=>["get","listPage"].includes(o.behavior.kind));
  const profiles=ir.operations.filter(o=>o.entity===account?.name&&o.behavior.kind==="accountProfile"&&o.capability==="public");
  if(field.ownerScope!=="writes"||account?.account?.identityMode!=="generated"||account===entity||
    !key||key.type!=="string"||!key.required||key.nullable||!key.unique||key.minLength!==36||key.maxLength!==36||
    field.reference.onDelete!=="restrict"||entity.fields.filter(f=>f.reference).length!==1||
    entity.fields.some(f=>f.assignedReviewer||f.readCapability)||entity.account||
    ops.some(o=>!["create","get","listPage","patchFields","delete"].includes(o.behavior.kind)||
      Object.keys(o.behavior).some(k=>!["kind",...(o.behavior.kind==="patchFields"?["field","input"]:[])].includes(k))||
      (!["get","listPage"].includes(o.behavior.kind)&&!account.account.capabilities.includes(o.capability)))||
    reads.length!==2||reads.some(o=>o.capability!=="public"||o.responseMapping?.related?.reference!==field.name||
      o.responseMapping.fields?.includes(field.name)||profiles.filter(p=>p.accountProjection?.membership===o.responseMapping.related.principalField).length!==1))
    throw Error("Invalid local account owner reference "+entity.name+"."+field.name);
  return account;
}
// The alias is not the FK target. It is a unique mutable route selector;
// only the source field may change it and the UUID is generated on create.
function resourceAliasPlan(entity,operations,localAccount){
  const a=entity.resourceAlias;if(a===undefined)return undefined;
  const digest=a?.mode==="digestSuffix",forbidden=a?.ownerDenial==="forbidden";
  const key=entity.fields.find(f=>f.name===entity.publicIdentity),alias=entity.fields.find(f=>f.name===a?.field),source=entity.fields.find(f=>f.name===a?.source);
  const plain=f=>f&&f.type==="string"&&f.required&&!f.nullable&&!f.reference&&!f.ownerManaged&&!f.readCapability&&!f.pattern&&!f.choices&&f.initial===undefined&&!f.fixedInitial;
  const patches=operations.filter(o=>o.behavior.kind==="patchFields");
  if(!localAccount||!a||Object.keys(a).sort().join(",")!==["field","source",...(digest?["mode"]:[]),...(forbidden?["ownerDenial"]:[])].sort().join(",")||!ident(a.field)||!ident(a.source)||
    Object.keys(entity).some(k=>!["name","publicIdentity","fields","resourceAlias","resourceTags","resourceMembership","resourceChildren"].includes(k))||
    new Set([entity.publicIdentity,a.field,a.source]).size!==3||!plain(key)||!key.unique||key.minLength!==36||key.maxLength!==36||
    !plain(alias)||!alias.unique||alias.minLength!==1||!Number.isInteger(alias.maxLength)||alias.maxLength<1||alias.maxLength>128||
    !plain(source)||source.unique||source.minLength!==1||!Number.isInteger(source.maxLength)||source.maxLength<1||source.maxLength>alias.maxLength||
    patches.length!==1||patches[0].behavior.field!==a.source||patches[0].behavior.input!==a.source||!patches[0].statuses.includes(409)||
    operations.some(o=>["get","patchFields","delete"].includes(o.behavior.kind)?
      [...o.path.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]).join(",")!==a.field:
      o.path.includes("{"))||
    operations.filter(o=>["get","listPage"].includes(o.behavior.kind)).some(o=>!o.responseMapping?.fields.includes(a.field)||o.responseMapping.fields.includes(entity.publicIdentity)))
    throw Error("Invalid stable resource alias "+entity.name);
  if(forbidden&&(!patches[0].respondWith||operations.filter(o=>["get","listPage"].includes(o.behavior.kind)).some(o=>o.capability!=="public")||operations.filter(o=>["patchFields","delete"].includes(o.behavior.kind)).some(o=>!o.statuses.includes(403)||!o.statuses.includes(404))))throw Error("Invalid public resource owner denial "+entity.name);
  if(digest&&(alias.maxLength<66||!patches[0].respondWith||!operations.find(o=>o.behavior.kind==="create")?.respondWith))throw Error("Invalid digest suffix resource alias "+entity.name);
  const clocks=entity.fields.filter(f=>f.serverTimestamp!==undefined);
  const validClock=f=>f.type==="utcDateTime"&&f.required&&!f.nullable&&!f.unique&&[true,"update"].includes(f.serverTimestamp)&&Object.keys(f).every(k=>["name","type","required","nullable","unique","serverTimestamp","uiLabel","uiHelp","uiSection","uiPlaceholder"].includes(k));
  if(clocks.length&&(clocks.length!==2||clocks.filter(f=>f.serverTimestamp===true).length!==1||clocks.filter(f=>f.serverTimestamp==="update").length!==1||clocks.some(f=>!validClock(f))||!patches[0].respondWith||!operations.find(o=>o.behavior.kind==="create")?.respondWith||operations.filter(o=>["get","listPage"].includes(o.behavior.kind)).some(o=>clocks.some(f=>!o.responseMapping.fields.includes(f.name)))))throw Error("Invalid resource clock lifecycle "+entity.name);
  const edit=patches[0].editFields,tagEdits=!!entity.resourceTags&&Array.isArray(edit)&&edit.includes(entity.resourceTags.name);
  if(tagEdits&&(!clocks.length||entity.fields.some(f=>snake(f.name)==="pia_tag_revision")||edit.filter(n=>n!==entity.resourceTags.name).length<2))throw Error("Invalid tag edit clock or reserved column "+entity.name);
  if(edit!==undefined&&(!Array.isArray(edit)||edit.length<2||edit.length>8||new Set(edit).size!==edit.length||!edit.includes(a.source)||!patches[0].respondWith||edit.some(n=>{
    if(tagEdits&&n===entity.resourceTags.name)return false;
    const f=entity.fields.find(x=>x.name===n);return !ident(n)||!plain(f)||f.unique||n===entity.publicIdentity||n===a.field||!Number.isInteger(f.minLength)||f.minLength<1||!Number.isInteger(f.maxLength)||f.maxLength<f.minLength;
  })))throw Error("Invalid resource edit fields "+entity.name);
  for(const o of operations.filter(o=>o.respondWith!==undefined||o.editFields!==undefined||o.requestEnvelope!==undefined)){
    const get=operations.find(x=>x.name===o.respondWith);
    if(!["create","patchFields"].includes(o.behavior.kind)||!get||get.behavior.kind!=="get"||get.capability!=="public"||!get.responseMapping?.related||o.responseEnvelope!==undefined||o.precondition!==undefined||o.password!==undefined||o.issueToken!==undefined||
      entity.fields.some(f=>f.ownerManaged?f.name===entity.publicIdentity:f.serverTimestamp!==undefined?!validClock(f):!plain(f))||
      entity.fields.some(f=>!f.ownerManaged&&f.name!==entity.publicIdentity&&f.name!==a.field&&f.unique)||
      (o.editFields!==undefined&&o!==patches[0]))throw Error("Invalid projected resource mutation "+o.name);
  }
  if(entity.resourceTags!==undefined){
    const t=entity.resourceTags;
    if(!t||Object.keys(t).sort().join(",")!=="maxLength,maximum,name"||!ident(t.name)||["constructor","prototype"].includes(t.name)||entity.fields.some(f=>f.name===t.name)||!Number.isInteger(t.maximum)||t.maximum<1||t.maximum>50||!Number.isInteger(t.maxLength)||t.maxLength<1||t.maxLength>128||!operations.find(o=>o.behavior.kind==="create")?.respondWith||!patches[0].respondWith||operations.filter(o=>["get","listPage"].includes(o.behavior.kind)).some(o=>o.responseMapping.related?.name===t.name||o.responseMapping.fields.includes(t.name)||o.responseMapping.collection||o.responseMapping.through||o.responseMapping.countRelation||o.responseMapping.principalMembership))throw Error("Invalid resource tags "+entity.name);
  }
  return {field:a.field,column:snake(a.field),source:a.source,...(tagEdits?{tagEdits:true}:{}),...(digest?{digestPrefixMax:alias.maxLength-65,digestIdentity:snake(entity.publicIdentity)}:{}),...(forbidden?{ownerDenial:"forbidden"}:{})};
}
// Both generators emit the same DB invariant as their ASCII slug normalizer.
// C collation and translate make the result independent of database locale.
export function resourceAliasConstraints(plan){
  if(!plan)return [];
  const col=snake(plan.field),source=snake(plan.source);
  if(!ident(col)||!ident(source))throw Error("Invalid resource alias SQL identifiers");
  if(plan.reserved!==undefined&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(plan.reserved))throw Error("Invalid reserved alias");
  const base="translate(btrim(regexp_replace("+source+" COLLATE \"C\", '[^A-Za-z0-9]+', '-', 'g'), '-'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')";
  let value=base,extra=[];
  if(plan.digestPrefixMax!==undefined){
    if(!Number.isInteger(plan.digestPrefixMax)||plan.digestPrefixMax<1||plan.digestPrefixMax>63||!ident(plan.digestIdentity))throw Error("Invalid digest alias SQL plan");
    const key=plan.digestIdentity;
    extra=["  CHECK ("+base+" <> '')","  CHECK ("+key+" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')"];
    value="rtrim(left("+base+", "+plan.digestPrefixMax+"), '-') || '-' || encode(sha256(convert_to("+key+", 'UTF8')), 'hex')";
  }
  return ["  CHECK ("+col+" = "+value+")",...extra,...(plan.reserved?["  CHECK ("+col+" <> '"+plan.reserved+"')"]:[]),...(plan.tagEdits?["  pia_tag_revision BIGINT NOT NULL DEFAULT 0 CHECK (pia_tag_revision >= 0)"]:[])];
}
// Per-resource-type tag vocabulary and ordered many-to-many relation.
export function resourceTagPlans(ir){
  const plans=new Map(),tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const e of ir.entities.filter(e=>e.resourceTags!==undefined)){
    const t=e.resourceTags;
    if(!t||!e.resourceAlias||!ident(e.name)||!ident(e.publicIdentity)||!ident(t.name)||!Number.isInteger(t.maximum)||t.maximum<1||t.maximum>50||!Number.isInteger(t.maxLength)||t.maxLength<1||t.maxLength>128)throw Error("Invalid resource tags "+e.name);
    const table=snake(e.name),catalog="pia_tags_"+table,link="pia_tag_link_"+table;
    if(catalog.length>63||link.length>63||tables.has(catalog)||tables.has(link))throw Error("Resource tag table collision "+e.name);
    tables.add(catalog);tables.add(link);
    plans.set(e.name,{...t,catalog,link,ddl:[
      "CREATE TABLE "+catalog+" (tag VARCHAR("+t.maxLength+") COLLATE \"C\" PRIMARY KEY CHECK (tag ~ '[^[:space:]]'));",
      "CREATE TABLE "+link+" (resource_id VARCHAR(36) NOT NULL REFERENCES "+table+"("+snake(e.publicIdentity)+") ON DELETE CASCADE, tag VARCHAR("+t.maxLength+") COLLATE \"C\" NOT NULL REFERENCES "+catalog+"(tag) ON DELETE RESTRICT, position INTEGER NOT NULL CHECK (position >= 0 AND position < "+t.maximum+"), PRIMARY KEY(resource_id,tag), UNIQUE(resource_id,position));",
      "CREATE INDEX ON "+link+"(tag,resource_id);"
    ]});
  }
  return plans;
}
// One declared account-to-resource relation per resource type. The composite
// key is the single source of truth; neither membership nor count is writable.
export function resourceMembershipPlans(ir){
  const plans=new Map(),schema=[],tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const t of resourceTagPlans(ir).values()){tables.add(t.catalog);tables.add(t.link);}
  const kinds=["resourceRelate","resourceUnrelate"];
  for(const e of ir.entities.filter(e=>e.resourceMembership!==undefined)){
    const m=e.resourceMembership,a=e.resourceAlias,owner=e.fields.find(f=>f.ownerManaged),account=owner&&localAccountOwner(ir,e,owner);
    const ops=ir.operations.filter(o=>o.entity===e.name&&kinds.includes(o.behavior.kind));
    const get=ir.operations.find(o=>o.entity===e.name&&o.behavior.kind==="get");
    const reads=ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior.kind));
    const writes=ir.operations.filter(o=>o.entity===e.name&&["create","patchFields"].includes(o.behavior.kind));
    const names=[m?.member,m?.count],validName=n=>ident(n)&&!["constructor","prototype"].includes(n);
    if(!m||Object.keys(m).sort().join(",")!=="count,member,relation"||!validName(m.relation)||!names.every(validName)||new Set(names).size!==2||!account||!a||!get||reads.length!==2||writes.length!==2||writes.some(o=>o.respondWith!==get.name)||
      names.some(n=>e.fields.some(f=>f.name===n)||e.resourceTags?.name===n||reads.some(o=>o.responseMapping?.related?.name===n))||reads.some(o=>o.responseMapping?.related?.name===m.relation)||e.resourceTags?.name===m.relation||
      reads.some(o=>o.capability!=="public"||!o.responseMapping?.related?.principalField||o.responseMapping.countRelation||o.responseMapping.principalMembership||o.responseMapping.collection||o.responseMapping.through)||
      ops.length!==2||kinds.some(k=>ops.filter(o=>o.behavior.kind===k).length!==1)||ops[0].path!==ops[1].path||ops[0].capability!==ops[1].capability||
      ops.some(o=>Object.keys(o.behavior).join(",")!=="kind"||o.respondWith!==get.name||o.method!==(o.behavior.kind==="resourceRelate"?"POST":"DELETE")||!account.account.capabilities.includes(o.capability)||o.capability==="public"||![200,400,401,403,404].every(n=>o.statuses?.includes(n))||o.requestEnvelope||o.responseEnvelope||o.password||o.issueToken||o.responseMapping||o.editFields||o.precondition||
        !o.path.startsWith(get.path+"/")||! /^[A-Za-z0-9_-]+$/.test(o.path.slice(get.path.length+1))||ir.operations.some(x=>x!==o&&x.method===o.method&&x.path.split("/").length===o.path.split("/").length&&x.path.split("/").every((p,i)=>p.toLowerCase()===o.path.split("/")[i].toLowerCase()||p.startsWith("{")||o.path.split("/")[i].startsWith("{")))))
      throw Error("Invalid resource membership "+e.name);
    const table="pia_membership_"+snake(e.name)+"_"+snake(m.relation);
    if(table.length>63||tables.has(table))throw Error("Resource membership table collision "+e.name);
    tables.add(table);
    const resourceTable=snake(e.name),resourceKey=snake(e.publicIdentity),alias=snake(a.field),accountTable=snake(account.name),accountKey=snake(account.publicIdentity);
    schema.push("CREATE TABLE "+table+" (source_id VARCHAR(36) NOT NULL REFERENCES "+accountTable+"("+accountKey+") ON DELETE CASCADE, target_id VARCHAR(36) NOT NULL REFERENCES "+resourceTable+"("+resourceKey+") ON DELETE CASCADE, PRIMARY KEY(source_id,target_id));",
      "CREATE INDEX ON "+table+"(target_id,source_id);");
    plans.set(e.name,{...m,table,resourceTable,resourceKey,alias,capability:ops[0].capability});
  }
  for(const o of ir.operations.filter(o=>kinds.includes(o.behavior.kind)))if(!plans.has(o.entity))throw Error("Unbound resource membership "+o.name);
  return {plans,schema};
}
// A declared dependent collection: independent numeric identity, immutable
// parent/author FKs, closed creation DTO, no content-update route.
export function resourceChildrenPlans(ir){
  const plans=new Map(),schema=[],tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const t of resourceTagPlans(ir).values()){tables.add(t.catalog);tables.add(t.link);}
  for(const t of resourceMembershipPlans(ir).plans.values())tables.add(t.table);
  const kinds=["resourceChildCreate","resourceChildList","resourceChildDelete"],validName=n=>ident(n)&&!["constructor","prototype"].includes(n);
  for(const e of ir.entities.filter(e=>e.resourceChildren!==undefined)){
    const c=e.resourceChildren,a=e.resourceAlias,owner=e.fields.find(f=>f.ownerManaged),account=owner&&localAccountOwner(ir,e,owner);
    const ops=ir.operations.filter(o=>o.entity===e.name&&kinds.includes(o.behavior.kind)),get=ir.operations.find(o=>o.entity===e.name&&o.behavior.kind==="get");
    const create=ops.find(o=>o.behavior.kind===kinds[0]),list=ops.find(o=>o.behavior.kind===kinds[1]),remove=ops.find(o=>o.behavior.kind===kinds[2]);
    const names=[c?.relation,c?.single,c?.many,c?.identity,c?.body,c?.created,c?.updated,c?.author];
    const related=get?.responseMapping?.related;
    if(!c||Object.keys(c).sort().join(",")!=="author,body,created,identity,many,maxLength,relation,single,updated"||
      !names.every(validName)||new Set([c.single,c.many]).size!==2||new Set([c.identity,c.body,c.created,c.updated,c.author]).size!==5||
      !Number.isInteger(c.maxLength)||c.maxLength<1||c.maxLength>16000||!a||a.field===c.identity||!account||!get||!related?.principalField||
      ops.length!==3||!create||!list||!remove||create.path!==list.path||!create.path.startsWith(get.path+"/")||! /^[A-Za-z0-9_-]+$/.test(create.path.slice(get.path.length+1))||remove.path!==list.path+"/{"+c.identity+"}"||
      create.capability!==remove.capability||create.capability==="public"||!account.account.capabilities.includes(create.capability)||list.capability!=="public"||
      ops.some(o=>Object.keys(o.behavior).join(",")!=="kind"||o.method!==({resourceChildCreate:"POST",resourceChildList:"GET",resourceChildDelete:"DELETE"})[o.behavior.kind]||
       ![400,401,404].every(n=>o.statuses?.includes(n))||(o===create?[200,201].filter(n=>o.statuses?.includes(n)).length!==1:!o.statuses?.includes(o===list?200:204))||
       (o!==list&&!o.statuses.includes(403))||o.responseEnvelope||o.password||o.issueToken||o.responseMapping||o.editFields||o.precondition||o.respondWith||
       (o===create?o.requestEnvelope!==c.single:o.requestEnvelope!==undefined)||
       ir.operations.some(x=>x!==o&&x.method===o.method&&x.path.split("/").length===o.path.split("/").length&&x.path.split("/").every((p,i)=>p.toLowerCase()===o.path.split("/")[i].toLowerCase()||p.startsWith("{")||o.path.split("/")[i].startsWith("{")))))
      throw Error("Invalid resource children "+e.name);
    const table="pia_child_"+snake(e.name)+"_"+snake(c.relation);
    if(table.length>63||tables.has(table))throw Error("Resource children table collision "+e.name);
    tables.add(table);
    const resourceTable=snake(e.name),resourceKey=snake(e.publicIdentity),alias=snake(a.field),accountTable=snake(account.name),accountKey=snake(account.publicIdentity);
    schema.push("CREATE TABLE "+table+" (child_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY CHECK (child_id > 0), parent_id VARCHAR(36) NOT NULL REFERENCES "+resourceTable+"("+resourceKey+") ON DELETE CASCADE, author_id VARCHAR(36) NOT NULL REFERENCES "+accountTable+"("+accountKey+") ON DELETE CASCADE, body VARCHAR("+c.maxLength+") NOT NULL CHECK (char_length(body) >= 1), created_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('milliseconds',statement_timestamp()), updated_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('milliseconds',statement_timestamp()), CHECK (updated_at=created_at));",
      "CREATE INDEX ON "+table+"(parent_id,child_id);","CREATE INDEX ON "+table+"(author_id);");
    plans.set(e.name,{...c,table,resourceTable,resourceKey,alias,accountTable,accountKey,capability:create.capability,createStatus:create.statuses.includes(201)?201:200,related});
  }
  for(const o of ir.operations.filter(o=>kinds.includes(o.behavior.kind)))if(!plans.has(o.entity))throw Error("Unbound resource children "+o.name);
  return {plans,schema};
}
// Active vocabulary is a projection of live links, never the historical tag table.
export function resourceTagListPlans(ir){
  const plans=new Map(),tags=resourceTagPlans(ir),seen=new Set();
  for(const op of ir.operations.filter(o=>o.behavior.kind==="resourceTagList")){
    const e=ir.entities.find(x=>x.name===op.entity),t=tags.get(op.entity),field=op.behavior.field;
    const route=typeof op.path==="string"&&/^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(op.path)&&!op.path.toLowerCase().startsWith("/api/_protocolia");
    const overlap=x=>x!==op&&x.method==="GET"&&x.path.split("/").length===op.path.split("/").length&&x.path.split("/").every((v,i)=>v.startsWith("{")||v.toLowerCase()===op.path.split("/")[i].toLowerCase());
    if(!e||!t||!e.fields.some(f=>f.ownerManaged&&localAccountOwner(ir,e,f))||!route||ir.operations.some(overlap)||seen.has(e.name)||
       typeof field!=="string"||! /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)||["constructor","prototype"].includes(field)||
       Object.keys(op.behavior).sort().join(",")!=="field,kind"||op.method!=="GET"||op.capability!=="public"||!op.statuses?.includes(200)||!(op.statuses.includes(400)||op.statuses.includes(422))||
       op.request!==undefined||op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.respondWith||op.editFields||op.precondition)
      throw Error("Invalid active tag catalog "+op.name);
    seen.add(e.name);plans.set(op.name,{field,link:t.link});
  }
  return plans;
}
// A private feed is exactly a public page projected through the verified
// local actor's directional relationship to each resource author.
export function resourceFeedPlans(ir){
  const plans=new Map(),seen=new Set();
  for(const op of ir.operations.filter(o=>o.behavior.kind==="resourceFeed")){
    const e=ir.entities.find(x=>x.name===op.entity),owner=e?.fields.find(f=>f.ownerManaged),account=e&&owner&&localAccountOwner(ir,e,owner);
    const source=ir.operations.find(x=>x.name===op.behavior.field),get=ir.operations.find(x=>x.entity===e?.name&&x.behavior.kind==="get");
    const m=source?.responseMapping,alias=e?.resourceAlias?.field,base=source?.path,segment=typeof op.path==="string"?op.path.split("/").at(-1):undefined;
    const validSegment=typeof segment==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment)&&segment.length<=128;
    const overlap=x=>x!==op&&x!==get&&x.method==="GET"&&typeof x.path==="string"&&x.path.split("/").length===op.path.split("/").length&&x.path.split("/").every((v,i)=>v.startsWith("{")||v.toLowerCase()===op.path.split("/")[i].toLowerCase());
    if(!e||!alias||!account||!source||source.entity!==e.name||source.behavior.kind!=="listPage"||source.capability!=="public"||source.method!=="GET"||
       !m?.related?.principalField||m.related.reference!==owner.name||!m.sort||m.through||m.collection||m.countRelation||m.principalMembership||
       !get||get.path!==base+"/{"+alias+"}"||!validSegment||op.path!==base+"/"+segment||segment.length>(e.fields.find(f=>f.name===alias)?.maxLength??0)||seen.has(e.name)||ir.operations.some(overlap)||
       Object.keys(op.behavior).sort().join(",")!=="field,kind"||op.method!=="GET"||op.capability==="public"||!account.account.capabilities.includes(op.capability)||
       ir.operations.some(x=>x!==op&&x.capability===op.capability)||!op.statuses||![200,400,401,403].every(n=>op.statuses.includes(n))||
       op.request!==undefined||op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.respondWith||op.editFields||op.precondition)
      throw Error("Invalid contextual resource feed "+op.name);
    seen.add(e.name);plans.set(op.name,{source:source.name,entity:e.name,segment,capability:op.capability});
  }
  return plans;
}
export function compileOwnerScopes(ir){
  resourceTagListPlans(ir);
  const feeds=resourceFeedPlans(ir);
  const result=new Map(),entities=new Map(ir.entities.map(e=>[e.name,e]));
  const tagPlans=resourceTagPlans(ir),membership=resourceMembershipPlans(ir).plans,children=resourceChildrenPlans(ir).plans;
  // S25: a relation junction's reference names the related row; it is not an
  // ownership chain (the junction stays private to its own owner).
  const relationField=(entity,f)=>ir.operations.some(o=>o.entity===entity.name&&["relate","unrelate"].includes(o.behavior?.kind)&&o.behavior.field===f.name);
  // Check all FK edges, including edges starting from unprotected entities.
  for(const entity of ir.entities){
    const refs=entity.fields.filter(f=>f.reference);
    for(const f of refs){
      if(relationField(entity,f))continue;
      if(f.ownerManaged&&localAccountOwner(ir,entity,f))continue;
      const parent=entities.get(f.reference.target);
      const owner=entity.fields.find(x=>x.ownerManaged);
      const parentOwner=parent?.fields.find(x=>x.ownerManaged);
      if(!owner&&!parentOwner)continue;
      const read=ir.operations.find(o=>o.entity===parent?.name&&o.behavior.kind==="get");
      if(!owner||!parentOwner||refs.length!==1||!parent||parent===entity||
        parent.fields.some(x=>x.reference)||!ident(f.name)||f.type!=="string"||
        !f.required||f.nullable||f.unique||f.initial!==undefined||
        f.reference.onDelete!=="restrict"||f.name===entity.publicIdentity||
        !ident(parent.name)||!ident(parent.publicIdentity)||!ident(parentOwner.name)||
        !read||read.method!=="GET"||!read.capability||read.capability==="public")
        throw Error("Invalid S1d owner relation "+entity.name+"."+f.name);
    }
  }
  for(const entity of ir.entities){
    const review=assignedPlan(ir,entity);
    const owners=entity.fields.filter(f=>f.ownerManaged);
    if(!owners.length){
      if(ir.operations.some(o=>o.entity===entity.name&&o.editFields!==undefined))throw Error("Resource edit fields require owner "+entity.name);
      if(entity.resourceAlias!==undefined||entity.resourceTags!==undefined||entity.resourceMembership!==undefined||entity.resourceChildren!==undefined)throw Error("Stable resource alias requires local owner "+entity.name);
      if(entity.fields.some(f=>f.readCapability!==undefined))throw Error("Field read capability requires owner identity");
      continue;
    }
    const field=owners[0],operations=ir.operations.filter(o=>o.entity===entity.name&&!["health","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind));
    const localAccount=localAccountOwner(ir,entity,field);
    const resourceAlias=resourceAliasPlan(entity,operations,localAccount);
    const feed=[...feeds.values()].find(p=>p.entity===entity.name);
    if(feed&&resourceAlias)resourceAlias.reserved=feed.segment;
    if(!resourceAlias&&operations.some(o=>o.editFields!==undefined||o.respondWith!==undefined&&!["relate","unrelate"].includes(o.behavior.kind)))throw Error("Projected resource mutation requires stable local owner "+entity.name);
    const guarded=entity.fields.filter(f=>f.readCapability!==undefined),caps=new Set(operations.map(o=>o.capability));
    if(guarded.length>2||new Set(guarded.map(f=>f.readCapability)).size!==guarded.length||
      guarded.some(f=>!ident(f.name)||f.name===entity.publicIdentity||f.ownerManaged||
        f.type!=="string"||f.required||f.nullable||f.unique||f.reference||f.choices||
        f.initial!==undefined||f.computedSum||f.computedProduct||f.computedRoundedProduct||
        f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||
        typeof f.readCapability!=="string"||f.readCapability==="public"||
        !/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(f.readCapability)||
        caps.has(f.readCapability)||operations.some(o=>o.behavior.field===f.name)))
      throw Error("Invalid S1c field read scope "+entity.name);
    const counts=kind=>operations.filter(o=>o.behavior.kind===kind).length;
    const ownRefs=entity.fields.filter(f=>f.reference&&!relationField(entity,f)&&!(localAccount&&f===field));
    const relation=ownRefs.length?(()=>{
      const f=ownRefs[0],parent=entities.get(f.reference.target);
      if(!parent)throw Error("Invalid S1d relation parent");
      const owner=parent.fields.find(x=>x.ownerManaged);
      const read=ir.operations.find(o=>o.entity===parent.name&&o.behavior.kind==="get");
      if(!owner||!read)throw Error("Invalid S1d relation owner/read");
      return {field:f.name,parentTable:snake(parent.name),parentKey:snake(parent.publicIdentity),
        parentOwnerColumn:snake(owner.name),parentReadCapability:read.capability};
    })():undefined;
    const shared=field?.ownerScope==="writes"&&!review;
    const related=operations.some(o=>["relate","unrelate"].includes(o.behavior.kind));
    if(owners.length!==1||!ident(entity.name)||!ident(entity.publicIdentity)||
      !ident(field.name)||!field.required||field.nullable||field.unique||
      field.type!=="string"||(field.reference&&!localAccount)||field.choices||field.initial!==undefined||
      field.computedSum||field.computedProduct||field.computedRoundedProduct||
      field.computedDiscountedTotal||field.requiredWhen||field.forbidWhen||
      (field.minLength??0)>1||(field.maxLength??255)<128||
      // A relation junction (S25) has get/list, relate/unrelate and maybe a create.
      (!review&&!related&&![3,4,...(shared?[5]:[])].includes(operations.length))||["create","get","listPage"].some(k=>k==="create"&&related?counts(k)>1:counts(k)!==1)||
      counts("patchFields")>1||counts("delete")>1||
      operations.some(o=>!(review&&o.behavior.kind==="transition")&&!["create","get","listPage","patchFields","relate","unrelate",...(shared?["delete"]:[])].includes(o.behavior.kind)||
        // S26: with owner scope "writes" the reads may be public; writes never.
        (o.capability==="public"&&!(shared&&["get","listPage"].includes(o.behavior.kind)))||!o.capability||
        o.behavior.reserve||o.behavior.release||o.behavior.debitExact||o.behavior.reverseExact||
        o.behavior.reconcileExact||o.behavior.relatedSum||(!review&&o.behavior.audit))||
      ownRefs.length>1)
      throw Error("Invalid S1a owner scope "+entity.name);
    const create=operations.find(o=>o.behavior.kind==="create"),get=operations.find(o=>o.behavior.kind==="get");
    const listing=operations.find(o=>o.behavior.kind==="listPage");
    if((create&&(create.method!=="POST"||create.capability===get.capability||
      ![201,400,401,403,409].every(s=>create.statuses.includes(s))))||get.method!=="GET"||listing.method!=="GET"||
      get.capability!==listing.capability||
      // A public read has no 401/403 to declare (S26 shared reads).
      ![200,404,...(get.capability==="public"?[]:[401,403])].every(s=>get.statuses.includes(s))||
      ![200,400,...(listing.capability==="public"?[]:[401,403])].every(s=>listing.statuses.includes(s)))
      throw Error("Invalid S1a owner capability/status "+entity.name);
    const patch=operations.find(o=>o.behavior.kind==="patchFields");
    if(patch){
      const target=entity.fields.find(f=>f.name===patch.behavior.field);
      if((patch.method!=="PATCH"&&!(resourceAlias&&patch.editFields&&patch.respondWith&&patch.method==="PUT"))||patch.capability==="public"||
        patch.capability===create?.capability||patch.capability===get.capability||
        !target||target.name===field.name||target.name===entity.publicIdentity||
        target.type!=="string"||!target.required||target.nullable||target.reference||
        target.initial!==undefined||target.choices||target.pattern||
        target.computedSum||target.computedProduct||target.computedRoundedProduct||
        target.computedDiscountedTotal||target.requiredWhen||target.forbidWhen||
        patch.behavior.input!==target.name||patch.behavior.audit||
        ![200,400,401,403,404].every(code=>patch.statuses.includes(code)))
        throw Error("Invalid S1b owner field patch "+entity.name);
    }
    result.set(entity.name,{field:field.name,column:snake(field.name),...(localAccount?{localAccount:true}:{}),...(resourceAlias?{resourceAlias}:{}),...(tagPlans.has(entity.name)?{resourceTags:tagPlans.get(entity.name)}:{}),...(membership.has(entity.name)?{resourceMembership:membership.get(entity.name)}:{}),...(children.has(entity.name)?{resourceChildren:children.get(entity.name)}:{}),...(review?{review}:{}),...(relation?{relation}:{})});
  }
  return result;
}
)"];
    value="rtrim(left("+base+", "+plan.digestPrefixMax+"), '-') || '-' || encode(sha256(convert_to("+key+", 'UTF8')), 'hex')";
  }
  return ["  CHECK ("+col+" = "+value+")",...extra,...(plan.reserved?["  CHECK ("+col+" <> '"+plan.reserved+"')"]:[]),...(plan.tagEdits?["  pia_tag_revision BIGINT NOT NULL DEFAULT 0 CHECK (pia_tag_revision >= 0)"]:[])];
}
// Per-resource-type tag vocabulary and ordered many-to-many relation.
export function resourceTagPlans(ir){
  const plans=new Map(),tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const e of ir.entities.filter(e=>e.resourceTags!==undefined)){
    const t=e.resourceTags;
    if(!t||!e.resourceAlias||!ident(e.name)||!ident(e.publicIdentity)||!ident(t.name)||!Number.isInteger(t.maximum)||t.maximum<1||t.maximum>50||!Number.isInteger(t.maxLength)||t.maxLength<1||t.maxLength>128)throw Error("Invalid resource tags "+e.name);
    const table=snake(e.name),catalog="pia_tags_"+table,link="pia_tag_link_"+table;
    if(catalog.length>63||link.length>63||tables.has(catalog)||tables.has(link))throw Error("Resource tag table collision "+e.name);
    tables.add(catalog);tables.add(link);
    plans.set(e.name,{...t,catalog,link,ddl:[
      "CREATE TABLE "+catalog+" (tag VARCHAR("+t.maxLength+") COLLATE \"C\" PRIMARY KEY CHECK (tag ~ '[^[:space:]]'));",
      "CREATE TABLE "+link+" (resource_id VARCHAR(36) NOT NULL REFERENCES "+table+"("+snake(e.publicIdentity)+") ON DELETE CASCADE, tag VARCHAR("+t.maxLength+") COLLATE \"C\" NOT NULL REFERENCES "+catalog+"(tag) ON DELETE RESTRICT, position INTEGER NOT NULL CHECK (position >= 0 AND position < "+t.maximum+"), PRIMARY KEY(resource_id,tag), UNIQUE(resource_id,position));",
      "CREATE INDEX ON "+link+"(tag,resource_id);"
    ]});
  }
  return plans;
}
// One declared account-to-resource relation per resource type. The composite
// key is the single source of truth; neither membership nor count is writable.
export function resourceMembershipPlans(ir){
  const plans=new Map(),schema=[],tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const t of resourceTagPlans(ir).values()){tables.add(t.catalog);tables.add(t.link);}
  const kinds=["resourceRelate","resourceUnrelate"];
  for(const e of ir.entities.filter(e=>e.resourceMembership!==undefined)){
    const m=e.resourceMembership,a=e.resourceAlias,owner=e.fields.find(f=>f.ownerManaged),account=owner&&localAccountOwner(ir,e,owner);
    const ops=ir.operations.filter(o=>o.entity===e.name&&kinds.includes(o.behavior.kind));
    const get=ir.operations.find(o=>o.entity===e.name&&o.behavior.kind==="get");
    const reads=ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior.kind));
    const writes=ir.operations.filter(o=>o.entity===e.name&&["create","patchFields"].includes(o.behavior.kind));
    const names=[m?.member,m?.count],validName=n=>ident(n)&&!["constructor","prototype"].includes(n);
    if(!m||Object.keys(m).sort().join(",")!=="count,member,relation"||!validName(m.relation)||!names.every(validName)||new Set(names).size!==2||!account||!a||!get||reads.length!==2||writes.length!==2||writes.some(o=>o.respondWith!==get.name)||
      names.some(n=>e.fields.some(f=>f.name===n)||e.resourceTags?.name===n||reads.some(o=>o.responseMapping?.related?.name===n))||reads.some(o=>o.responseMapping?.related?.name===m.relation)||e.resourceTags?.name===m.relation||
      reads.some(o=>o.capability!=="public"||!o.responseMapping?.related?.principalField||o.responseMapping.countRelation||o.responseMapping.principalMembership||o.responseMapping.collection||o.responseMapping.through)||
      ops.length!==2||kinds.some(k=>ops.filter(o=>o.behavior.kind===k).length!==1)||ops[0].path!==ops[1].path||ops[0].capability!==ops[1].capability||
      ops.some(o=>Object.keys(o.behavior).join(",")!=="kind"||o.respondWith!==get.name||o.method!==(o.behavior.kind==="resourceRelate"?"POST":"DELETE")||!account.account.capabilities.includes(o.capability)||o.capability==="public"||![200,400,401,403,404].every(n=>o.statuses?.includes(n))||o.requestEnvelope||o.responseEnvelope||o.password||o.issueToken||o.responseMapping||o.editFields||o.precondition||
        !o.path.startsWith(get.path+"/")||! /^[A-Za-z0-9_-]+$/.test(o.path.slice(get.path.length+1))||ir.operations.some(x=>x!==o&&x.method===o.method&&x.path.split("/").length===o.path.split("/").length&&x.path.split("/").every((p,i)=>p.toLowerCase()===o.path.split("/")[i].toLowerCase()||p.startsWith("{")||o.path.split("/")[i].startsWith("{")))))
      throw Error("Invalid resource membership "+e.name);
    const table="pia_membership_"+snake(e.name)+"_"+snake(m.relation);
    if(table.length>63||tables.has(table))throw Error("Resource membership table collision "+e.name);
    tables.add(table);
    const resourceTable=snake(e.name),resourceKey=snake(e.publicIdentity),alias=snake(a.field),accountTable=snake(account.name),accountKey=snake(account.publicIdentity);
    schema.push("CREATE TABLE "+table+" (source_id VARCHAR(36) NOT NULL REFERENCES "+accountTable+"("+accountKey+") ON DELETE CASCADE, target_id VARCHAR(36) NOT NULL REFERENCES "+resourceTable+"("+resourceKey+") ON DELETE CASCADE, PRIMARY KEY(source_id,target_id));",
      "CREATE INDEX ON "+table+"(target_id,source_id);");
    plans.set(e.name,{...m,table,resourceTable,resourceKey,alias,capability:ops[0].capability});
  }
  for(const o of ir.operations.filter(o=>kinds.includes(o.behavior.kind)))if(!plans.has(o.entity))throw Error("Unbound resource membership "+o.name);
  return {plans,schema};
}
// A declared dependent collection: independent numeric identity, immutable
// parent/author FKs, closed creation DTO, no content-update route.
export function resourceChildrenPlans(ir){
  const plans=new Map(),schema=[],tables=new Set(ir.entities.map(e=>snake(e.name)));
  for(const t of resourceTagPlans(ir).values()){tables.add(t.catalog);tables.add(t.link);}
  for(const t of resourceMembershipPlans(ir).plans.values())tables.add(t.table);
  const kinds=["resourceChildCreate","resourceChildList","resourceChildDelete"],validName=n=>ident(n)&&!["constructor","prototype"].includes(n);
  for(const e of ir.entities.filter(e=>e.resourceChildren!==undefined)){
    const c=e.resourceChildren,a=e.resourceAlias,owner=e.fields.find(f=>f.ownerManaged),account=owner&&localAccountOwner(ir,e,owner);
    const ops=ir.operations.filter(o=>o.entity===e.name&&kinds.includes(o.behavior.kind)),get=ir.operations.find(o=>o.entity===e.name&&o.behavior.kind==="get");
    const create=ops.find(o=>o.behavior.kind===kinds[0]),list=ops.find(o=>o.behavior.kind===kinds[1]),remove=ops.find(o=>o.behavior.kind===kinds[2]);
    const names=[c?.relation,c?.single,c?.many,c?.identity,c?.body,c?.created,c?.updated,c?.author];
    const related=get?.responseMapping?.related;
    if(!c||Object.keys(c).sort().join(",")!=="author,body,created,identity,many,maxLength,relation,single,updated"||
      !names.every(validName)||new Set([c.single,c.many]).size!==2||new Set([c.identity,c.body,c.created,c.updated,c.author]).size!==5||
      !Number.isInteger(c.maxLength)||c.maxLength<1||c.maxLength>16000||!a||a.field===c.identity||!account||!get||!related?.principalField||
      ops.length!==3||!create||!list||!remove||create.path!==list.path||!create.path.startsWith(get.path+"/")||! /^[A-Za-z0-9_-]+$/.test(create.path.slice(get.path.length+1))||remove.path!==list.path+"/{"+c.identity+"}"||
      create.capability!==remove.capability||create.capability==="public"||!account.account.capabilities.includes(create.capability)||list.capability!=="public"||
      ops.some(o=>Object.keys(o.behavior).join(",")!=="kind"||o.method!==({resourceChildCreate:"POST",resourceChildList:"GET",resourceChildDelete:"DELETE"})[o.behavior.kind]||
       ![400,401,404].every(n=>o.statuses?.includes(n))||(o===create?[200,201].filter(n=>o.statuses?.includes(n)).length!==1:!o.statuses?.includes(o===list?200:204))||
       (o!==list&&!o.statuses.includes(403))||o.responseEnvelope||o.password||o.issueToken||o.responseMapping||o.editFields||o.precondition||o.respondWith||
       (o===create?o.requestEnvelope!==c.single:o.requestEnvelope!==undefined)||
       ir.operations.some(x=>x!==o&&x.method===o.method&&x.path.split("/").length===o.path.split("/").length&&x.path.split("/").every((p,i)=>p.toLowerCase()===o.path.split("/")[i].toLowerCase()||p.startsWith("{")||o.path.split("/")[i].startsWith("{")))))
      throw Error("Invalid resource children "+e.name);
    const table="pia_child_"+snake(e.name)+"_"+snake(c.relation);
    if(table.length>63||tables.has(table))throw Error("Resource children table collision "+e.name);
    tables.add(table);
    const resourceTable=snake(e.name),resourceKey=snake(e.publicIdentity),alias=snake(a.field),accountTable=snake(account.name),accountKey=snake(account.publicIdentity);
    schema.push("CREATE TABLE "+table+" (child_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY CHECK (child_id > 0), parent_id VARCHAR(36) NOT NULL REFERENCES "+resourceTable+"("+resourceKey+") ON DELETE CASCADE, author_id VARCHAR(36) NOT NULL REFERENCES "+accountTable+"("+accountKey+") ON DELETE CASCADE, body VARCHAR("+c.maxLength+") NOT NULL CHECK (char_length(body) >= 1), created_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('milliseconds',statement_timestamp()), updated_at TIMESTAMPTZ NOT NULL DEFAULT date_trunc('milliseconds',statement_timestamp()), CHECK (updated_at=created_at));",
      "CREATE INDEX ON "+table+"(parent_id,child_id);","CREATE INDEX ON "+table+"(author_id);");
    plans.set(e.name,{...c,table,resourceTable,resourceKey,alias,accountTable,accountKey,capability:create.capability,createStatus:create.statuses.includes(201)?201:200,related});
  }
  for(const o of ir.operations.filter(o=>kinds.includes(o.behavior.kind)))if(!plans.has(o.entity))throw Error("Unbound resource children "+o.name);
  return {plans,schema};
}
// Active vocabulary is a projection of live links, never the historical tag table.
export function resourceTagListPlans(ir){
  const plans=new Map(),tags=resourceTagPlans(ir),seen=new Set();
  for(const op of ir.operations.filter(o=>o.behavior.kind==="resourceTagList")){
    const e=ir.entities.find(x=>x.name===op.entity),t=tags.get(op.entity),field=op.behavior.field;
    const route=typeof op.path==="string"&&/^\/api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(op.path)&&!op.path.toLowerCase().startsWith("/api/_protocolia");
    const overlap=x=>x!==op&&x.method==="GET"&&x.path.split("/").length===op.path.split("/").length&&x.path.split("/").every((v,i)=>v.startsWith("{")||v.toLowerCase()===op.path.split("/")[i].toLowerCase());
    if(!e||!t||!e.fields.some(f=>f.ownerManaged&&localAccountOwner(ir,e,f))||!route||ir.operations.some(overlap)||seen.has(e.name)||
       typeof field!=="string"||! /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)||["constructor","prototype"].includes(field)||
       Object.keys(op.behavior).sort().join(",")!=="field,kind"||op.method!=="GET"||op.capability!=="public"||!op.statuses?.includes(200)||!(op.statuses.includes(400)||op.statuses.includes(422))||
       op.request!==undefined||op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.respondWith||op.editFields||op.precondition)
      throw Error("Invalid active tag catalog "+op.name);
    seen.add(e.name);plans.set(op.name,{field,link:t.link});
  }
  return plans;
}
// A private feed is exactly a public page projected through the verified
// local actor's directional relationship to each resource author.
export function resourceFeedPlans(ir){
  const plans=new Map(),seen=new Set();
  for(const op of ir.operations.filter(o=>o.behavior.kind==="resourceFeed")){
    const e=ir.entities.find(x=>x.name===op.entity),owner=e?.fields.find(f=>f.ownerManaged),account=e&&owner&&localAccountOwner(ir,e,owner);
    const source=ir.operations.find(x=>x.name===op.behavior.field),get=ir.operations.find(x=>x.entity===e?.name&&x.behavior.kind==="get");
    const m=source?.responseMapping,alias=e?.resourceAlias?.field,base=source?.path,segment=typeof op.path==="string"?op.path.split("/").at(-1):undefined;
    const validSegment=typeof segment==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(segment)&&segment.length<=128;
    const overlap=x=>x!==op&&x!==get&&x.method==="GET"&&typeof x.path==="string"&&x.path.split("/").length===op.path.split("/").length&&x.path.split("/").every((v,i)=>v.startsWith("{")||v.toLowerCase()===op.path.split("/")[i].toLowerCase());
    if(!e||!alias||!account||!source||source.entity!==e.name||source.behavior.kind!=="listPage"||source.capability!=="public"||source.method!=="GET"||
       !m?.related?.principalField||m.related.reference!==owner.name||!m.sort||m.through||m.collection||m.countRelation||m.principalMembership||
       !get||get.path!==base+"/{"+alias+"}"||!validSegment||op.path!==base+"/"+segment||segment.length>(e.fields.find(f=>f.name===alias)?.maxLength??0)||seen.has(e.name)||ir.operations.some(overlap)||
       Object.keys(op.behavior).sort().join(",")!=="field,kind"||op.method!=="GET"||op.capability==="public"||!account.account.capabilities.includes(op.capability)||
       ir.operations.some(x=>x!==op&&x.capability===op.capability)||!op.statuses||![200,400,401,403].every(n=>op.statuses.includes(n))||
       op.request!==undefined||op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.respondWith||op.editFields||op.precondition)
      throw Error("Invalid contextual resource feed "+op.name);
    seen.add(e.name);plans.set(op.name,{source:source.name,entity:e.name,segment,capability:op.capability});
  }
  return plans;
}
export function compileOwnerScopes(ir){
  resourceTagListPlans(ir);
  const feeds=resourceFeedPlans(ir);
  const result=new Map(),entities=new Map(ir.entities.map(e=>[e.name,e]));
  const tagPlans=resourceTagPlans(ir),membership=resourceMembershipPlans(ir).plans,children=resourceChildrenPlans(ir).plans;
  // S25: a relation junction's reference names the related row; it is not an
  // ownership chain (the junction stays private to its own owner).
  const relationField=(entity,f)=>ir.operations.some(o=>o.entity===entity.name&&["relate","unrelate"].includes(o.behavior?.kind)&&o.behavior.field===f.name);
  // Check all FK edges, including edges starting from unprotected entities.
  for(const entity of ir.entities){
    const refs=entity.fields.filter(f=>f.reference);
    for(const f of refs){
      if(relationField(entity,f))continue;
      if(f.ownerManaged&&localAccountOwner(ir,entity,f))continue;
      const parent=entities.get(f.reference.target);
      const owner=entity.fields.find(x=>x.ownerManaged);
      const parentOwner=parent?.fields.find(x=>x.ownerManaged);
      if(!owner&&!parentOwner)continue;
      const read=ir.operations.find(o=>o.entity===parent?.name&&o.behavior.kind==="get");
      if(!owner||!parentOwner||refs.length!==1||!parent||parent===entity||
        parent.fields.some(x=>x.reference)||!ident(f.name)||f.type!=="string"||
        !f.required||f.nullable||f.unique||f.initial!==undefined||
        f.reference.onDelete!=="restrict"||f.name===entity.publicIdentity||
        !ident(parent.name)||!ident(parent.publicIdentity)||!ident(parentOwner.name)||
        !read||read.method!=="GET"||!read.capability||read.capability==="public")
        throw Error("Invalid S1d owner relation "+entity.name+"."+f.name);
    }
  }
  for(const entity of ir.entities){
    const review=assignedPlan(ir,entity);
    const owners=entity.fields.filter(f=>f.ownerManaged);
    if(!owners.length){
      if(ir.operations.some(o=>o.entity===entity.name&&o.editFields!==undefined))throw Error("Resource edit fields require owner "+entity.name);
      if(entity.resourceAlias!==undefined||entity.resourceTags!==undefined||entity.resourceMembership!==undefined||entity.resourceChildren!==undefined)throw Error("Stable resource alias requires local owner "+entity.name);
      if(entity.fields.some(f=>f.readCapability!==undefined))throw Error("Field read capability requires owner identity");
      continue;
    }
    const field=owners[0],operations=ir.operations.filter(o=>o.entity===entity.name&&!["health","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind));
    const localAccount=localAccountOwner(ir,entity,field);
    const resourceAlias=resourceAliasPlan(entity,operations,localAccount);
    const feed=[...feeds.values()].find(p=>p.entity===entity.name);
    if(feed&&resourceAlias)resourceAlias.reserved=feed.segment;
    if(!resourceAlias&&operations.some(o=>o.editFields!==undefined||o.respondWith!==undefined&&!["relate","unrelate"].includes(o.behavior.kind)))throw Error("Projected resource mutation requires stable local owner "+entity.name);
    const guarded=entity.fields.filter(f=>f.readCapability!==undefined),caps=new Set(operations.map(o=>o.capability));
    if(guarded.length>2||new Set(guarded.map(f=>f.readCapability)).size!==guarded.length||
      guarded.some(f=>!ident(f.name)||f.name===entity.publicIdentity||f.ownerManaged||
        f.type!=="string"||f.required||f.nullable||f.unique||f.reference||f.choices||
        f.initial!==undefined||f.computedSum||f.computedProduct||f.computedRoundedProduct||
        f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||
        typeof f.readCapability!=="string"||f.readCapability==="public"||
        !/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(f.readCapability)||
        caps.has(f.readCapability)||operations.some(o=>o.behavior.field===f.name)))
      throw Error("Invalid S1c field read scope "+entity.name);
    const counts=kind=>operations.filter(o=>o.behavior.kind===kind).length;
    const ownRefs=entity.fields.filter(f=>f.reference&&!relationField(entity,f)&&!(localAccount&&f===field));
    const relation=ownRefs.length?(()=>{
      const f=ownRefs[0],parent=entities.get(f.reference.target);
      if(!parent)throw Error("Invalid S1d relation parent");
      const owner=parent.fields.find(x=>x.ownerManaged);
      const read=ir.operations.find(o=>o.entity===parent.name&&o.behavior.kind==="get");
      if(!owner||!read)throw Error("Invalid S1d relation owner/read");
      return {field:f.name,parentTable:snake(parent.name),parentKey:snake(parent.publicIdentity),
        parentOwnerColumn:snake(owner.name),parentReadCapability:read.capability};
    })():undefined;
    const shared=field?.ownerScope==="writes"&&!review;
    const related=operations.some(o=>["relate","unrelate"].includes(o.behavior.kind));
    if(owners.length!==1||!ident(entity.name)||!ident(entity.publicIdentity)||
      !ident(field.name)||!field.required||field.nullable||field.unique||
      field.type!=="string"||(field.reference&&!localAccount)||field.choices||field.initial!==undefined||
      field.computedSum||field.computedProduct||field.computedRoundedProduct||
      field.computedDiscountedTotal||field.requiredWhen||field.forbidWhen||
      (field.minLength??0)>1||(field.maxLength??255)<128||
      // A relation junction (S25) has get/list, relate/unrelate and maybe a create.
      (!review&&!related&&![3,4,...(shared?[5]:[])].includes(operations.length))||["create","get","listPage"].some(k=>k==="create"&&related?counts(k)>1:counts(k)!==1)||
      counts("patchFields")>1||counts("delete")>1||
      operations.some(o=>!(review&&o.behavior.kind==="transition")&&!["create","get","listPage","patchFields","relate","unrelate",...(shared?["delete"]:[])].includes(o.behavior.kind)||
        // S26: with owner scope "writes" the reads may be public; writes never.
        (o.capability==="public"&&!(shared&&["get","listPage"].includes(o.behavior.kind)))||!o.capability||
        o.behavior.reserve||o.behavior.release||o.behavior.debitExact||o.behavior.reverseExact||
        o.behavior.reconcileExact||o.behavior.relatedSum||(!review&&o.behavior.audit))||
      ownRefs.length>1)
      throw Error("Invalid S1a owner scope "+entity.name);
    const create=operations.find(o=>o.behavior.kind==="create"),get=operations.find(o=>o.behavior.kind==="get");
    const listing=operations.find(o=>o.behavior.kind==="listPage");
    if((create&&(create.method!=="POST"||create.capability===get.capability||
      ![201,400,401,403,409].every(s=>create.statuses.includes(s))))||get.method!=="GET"||listing.method!=="GET"||
      get.capability!==listing.capability||
      // A public read has no 401/403 to declare (S26 shared reads).
      ![200,404,...(get.capability==="public"?[]:[401,403])].every(s=>get.statuses.includes(s))||
      ![200,400,...(listing.capability==="public"?[]:[401,403])].every(s=>listing.statuses.includes(s)))
      throw Error("Invalid S1a owner capability/status "+entity.name);
    const patch=operations.find(o=>o.behavior.kind==="patchFields");
    if(patch){
      const target=entity.fields.find(f=>f.name===patch.behavior.field);
      if((patch.method!=="PATCH"&&!(resourceAlias&&patch.editFields&&patch.respondWith&&patch.method==="PUT"))||patch.capability==="public"||
        patch.capability===create?.capability||patch.capability===get.capability||
        !target||target.name===field.name||target.name===entity.publicIdentity||
        target.type!=="string"||!target.required||target.nullable||target.reference||
        target.initial!==undefined||target.choices||target.pattern||
        target.computedSum||target.computedProduct||target.computedRoundedProduct||
        target.computedDiscountedTotal||target.requiredWhen||target.forbidWhen||
        patch.behavior.input!==target.name||patch.behavior.audit||
        ![200,400,401,403,404].every(code=>patch.statuses.includes(code)))
        throw Error("Invalid S1b owner field patch "+entity.name);
    }
    result.set(entity.name,{field:field.name,column:snake(field.name),...(localAccount?{localAccount:true}:{}),...(resourceAlias?{resourceAlias}:{}),...(tagPlans.has(entity.name)?{resourceTags:tagPlans.get(entity.name)}:{}),...(membership.has(entity.name)?{resourceMembership:membership.get(entity.name)}:{}),...(children.has(entity.name)?{resourceChildren:children.get(entity.name)}:{}),...(review?{review}:{}),...(relation?{relation}:{})});
  }
  return result;
}
