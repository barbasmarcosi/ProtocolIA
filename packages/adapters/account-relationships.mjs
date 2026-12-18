// Shared, contract-derived directional account relationship. Only the explicit
// projection is published; the login field and the immutable key stay private.
// Served HTTP verb (same as transport-wire.mjs wireMethod); inlined because this module is sealed into the Passport runtime without imports.
const wireMethod=op=>op.wire?.method??op.method;
const kinds=["accountProfile","accountRelate","accountUnrelate"];
const safe=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(s);
const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const fail=msg=>{throw Error("Account projection: "+msg);};
const placeholder=/^\{[A-Za-z][A-Za-z0-9_]*\}$/;
const overlap=(a,b)=>{
 const x=a.split("/"),y=b.split("/");
 return x.length===y.length&&x.every((v,i)=>v.toLowerCase()===y[i].toLowerCase()||placeholder.test(v)||placeholder.test(y[i]));
};
export function accountRelationshipPlans(ir,api){
 const plans=new Map(),schema=[],groups=new Map();
 const resolve=s=>s?.$ref?api?.components?.schemas?.[s.$ref.split("/").at(-1)]:s;
 for(const op of ir.operations){
  const m=op.accountProjection;
  if(!kinds.includes(op.behavior.kind)){if(m!==undefined)fail("unexpected metadata");continue;}
  const e=ir.entities.find(x=>x.name===op.entity);
  const lookup=e?.fields.find(f=>f.name===m?.lookup);
  if(!m||Object.keys(m).sort().join()!=="envelope,fields,lookup,membership,relation"||
    ![m.relation,m.lookup,m.membership,m.envelope,e?.name,e?.publicIdentity].every(safe)||
    e.account?.identityMode!=="generated"||!lookup||!lookup.required||lookup.nullable||!lookup.unique||lookup.type!=="string"||
    [e.account.login,e.publicIdentity].includes(lookup.name)||!Array.isArray(m.fields)||!m.fields.length||m.fields.length>16||
    new Set(m.fields).size!==m.fields.length||!m.fields.includes(m.lookup)||m.fields.includes(m.membership)||
    m.fields.some(n=>!safe(n)||[e.publicIdentity,e.account.login].includes(n)||!e.fields.some(f=>f.name===n&&f.type==="string"&&!f.reference&&!f.ownerManaged&&!f.readCapability))||
    Object.keys(op.behavior).length!==1||op.password||op.issueToken||op.responseMapping||op.requestEnvelope||op.responseEnvelope||
    op.method!==({accountProfile:"GET",accountRelate:"POST",accountUnrelate:"DELETE"})[op.behavior.kind]||
    (op.behavior.kind==="accountProfile"?op.capability!=="public":!e.account.capabilities.includes(op.capability))||
    !op.path.startsWith("/api/")||op.path.split("/")[2].toLowerCase()==="_protocolia"||
    op.path.split("/").slice(2).some(p=>!placeholder.test(p)&&!/^[A-Za-z0-9_-]+$/.test(p))||
    ir.operations.some(other=>other!==op&&other.method===op.method&&overlap(op.path,other.path))||
    ![200,401,404].every(status=>op.statuses?.includes(status))||!op.statuses?.some(status=>status===400||status===422)||
    [...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join()!==m.lookup)
    fail("invalid account operation "+op.name);
  if(api){
   const endpoint=api.paths?.[op.path]?.[wireMethod(op).toLowerCase()];
   const outer=resolve(endpoint?.responses?.["200"]?.content?.["application/json"]?.schema);
   const inner=resolve(outer?.properties?.[m.envelope]);
   const expected=[...m.fields,m.membership].sort().join();
   const params=endpoint?.parameters??[];
   if(endpoint?.requestBody||params.length!==1||params[0].in!=="path"||params[0].name!==m.lookup||params[0].required!==true||resolve(params[0].schema)?.type!=="string"||
      outer?.type!=="object"||Object.keys(outer.properties??{}).join()!==m.envelope||
      (outer.required??[]).join()!==m.envelope||inner?.type!=="object"||
      Object.keys(inner.properties??{}).sort().join()!==expected||[...(inner.required??[])].sort().join()!==expected||
      resolve(inner.properties[m.membership])?.type!=="boolean")fail("response shape "+op.name);
   for(const name of m.fields){
    const field=e.fields.find(f=>f.name===name),type=resolve(inner.properties[name]);
    const nullable=type?.nullable===true||Array.isArray(type?.type)&&type.type.includes("null")||type?.anyOf?.some(x=>x.type==="null");
    const string=type?.type==="string"||Array.isArray(type?.type)&&type.type.includes("string")||type?.anyOf?.some(x=>x.type==="string");
    if(!string||Boolean(nullable)!==(field.nullable||!field.required))fail("field shape "+name);
   }
  }
  const table="protocolia_account_relation_"+snake(m.relation);
  if(table.length>56||ir.entities.some(x=>snake(x.name)===table))fail("relation table/index collision");
  const signature=JSON.stringify([e.name,m.lookup,m.fields,m.membership,m.envelope]);
  const prev=groups.get(table);
  if(prev&&prev.signature!==signature)fail("inconsistent relation declarations");
  const group=prev??{signature,kinds:new Set(),ops:[],entity:e,meta:m};
  if(group.kinds.has(op.behavior.kind))fail("duplicate operation kind");
  group.kinds.add(op.behavior.kind);group.ops.push(op);groups.set(table,group);
  const accountTable=snake(e.name),keyColumn=snake(e.publicIdentity),lookupColumn=snake(m.lookup);
  const select=m.fields.map(f=>'a."'+snake(f)+'" AS "'+f+'"').join(",");
  plans.set(op.name,{table,accountTable,keyColumn,lookupColumn,lookup:m.lookup,fields:m.fields,membership:m.membership,envelope:m.envelope,select});
 }
 for(const [table,g] of groups){
  if(!kinds.every(k=>g.kinds.has(k)))fail("relation requires read, relate and unrelate");
  const target=snake(g.entity.name)+"("+snake(g.entity.publicIdentity)+")";
  schema.push("CREATE TABLE "+table+" (source_id TEXT NOT NULL REFERENCES "+target+" ON DELETE CASCADE, target_id TEXT NOT NULL REFERENCES "+target+" ON DELETE CASCADE, PRIMARY KEY(source_id,target_id));",
   "CREATE INDEX "+table+"_target ON "+table+"(target_id);");
 }
 return {plans,schema};
}
