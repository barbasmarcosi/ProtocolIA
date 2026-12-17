// GEN-1: declared roles of a generated local account and their administration.
// A session's grants come from the account's stored role on every request, so
// a role change or removal takes effect at once. The role is never accepted
// from sign-up or self-edit input; it starts at the declared initial role and
// changes only through an operation guarded by an administrative grant that the
// initial role does not hold, or through the operator's bootstrap at startup.
const safe=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(s)&&!["constructor","prototype","__proto__"].includes(s);
const roleName=s=>typeof s==="string"&&/^[a-z][a-z0-9_-]{0,63}$/.test(s);
const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const quote=s=>"'"+s.replace(/'/g,"''")+"'";
export function accountRolePlan(ir){
 const e=(ir.entities??[]).find(x=>x.account?.roles!==undefined);
 if(!e)return null;
 const fail=why=>{throw Error("Account roles: "+why+" ("+e.name+")");};
 if(ir.entities.filter(x=>x.account?.roles!==undefined).length!==1)fail("one account declares roles");
 const a=e.account,r=a.roles;
 if(a.identityMode!=="generated"||e.managedIdentity)fail("roles require a generated local account");
 if(!r||typeof r!=="object"||Object.keys(r).some(k=>!["field","initial","grants","bootstrap"].includes(k))||!safe(r.field)||!roleName(r.initial)||!r.grants||typeof r.grants!=="object"||Array.isArray(r.grants))fail("closed descriptor");
 const f=e.fields.find(x=>x.name===r.field);
 if(!f||f.type!=="string"||!f.required||f.nullable||f.unique||!f.choices?.length||f.ownerManaged||f.reference||f.initial!==undefined||f.readCapability||f.name===e.publicIdentity||f.name===a.login||f.pattern!==undefined)
  fail("the role field must be a required, non-unique string enumeration");
 const roles=f.choices.map(c=>c.value);
 if(roles.some(v=>!roleName(v))||Object.keys(r.grants).sort().join()!==[...roles].sort().join()||!roles.includes(r.initial))fail("every role, and only declared roles, maps to grants");
 if(r.bootstrap!==undefined&&(!roles.includes(r.bootstrap)||r.bootstrap===r.initial))fail("the bootstrap role is a declared role other than the initial one");
 const union=new Set();
 for(const v of roles){const g=r.grants[v];
  if(!Array.isArray(g)||!g.length||g.length>32||new Set(g).size!==g.length||g.some(c=>!a.capabilities.includes(c)))fail("role "+v+" grants declared account capabilities");
  for(const c of g)union.add(c);}
 if([...union].sort().join()!==[...a.capabilities].sort().join())fail("every account capability belongs to a role");
 const columns={table:snake(e.name),column:snake(f.name),idColumn:snake(e.publicIdentity),loginColumn:snake(a.login)};
 if(Object.values(columns).some(c=>c.length>63))fail("identifier too long");
 return {entity:e.name,field:f.name,...columns,initial:r.initial,...(r.bootstrap?{bootstrap:r.bootstrap}:{}),grants:Object.fromEntries(roles.map(v=>[v,[...r.grants[v]].sort()]))};
}
// Owners that are plain account identities (no reference) cannot use a
// foreign key, so removed identities are kept as tombstones: a record cannot be
// written for one, and a removal is refused while the account owns records.
export function plainOwnerTables(ir){
 const account=ir.entities.find(x=>x.account?.identityMode==="generated"&&!x.managedIdentity);
 if(!account)return [];
 return ir.entities.filter(x=>x!==account&&x.fields.some(f=>f.ownerManaged&&!f.reference)).map(x=>({entity:x.name,table:snake(x.name),column:snake(x.fields.find(f=>f.ownerManaged&&!f.reference).name)}));
}
export function referencedOwnerTables(ir,accountName){
 return ir.entities.flatMap(x=>x.fields.filter(f=>f.reference?.target===accountName).map(f=>({entity:x.name,table:snake(x.name),column:snake(f.name)})));
}
export function accountAdminPlans(ir){
 const plans=new Map(),role=accountRolePlan(ir);
 for(const op of (ir.operations??[]).filter(o=>["accountRole","accountDelete"].includes(o.behavior?.kind))){
  const fail=why=>{throw Error("Account administration: "+why+" ("+op.name+")");};
  const e=ir.entities.find(x=>x.name===op.entity),a=e?.account,b=op.behavior,deleting=b.kind==="accountDelete";
  if(!a||a.identityMode!=="generated"||e.managedIdentity)fail("requires a generated local account");
  if(!role&&!deleting)fail("role changes require declared roles");
  const key=e.fields.find(f=>f.name===b.field);
  if(!key||!safe(b.field)||key.type!=="string"||!key.required||key.nullable||!key.unique||key.name===e.publicIdentity||key.name===role?.field||key.readCapability||key.ownerManaged)
   fail("the path key must be a unique public string of the account, never its private identity");
  const holes=[...op.path.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]);
  if(!/^\/api\/[A-Za-z0-9_{}\/-]+$/.test(op.path)||op.path.toLowerCase().startsWith("/api/_protocolia")||holes.length!==1||holes[0]!==b.field)fail("route /api/... with exactly {"+b.field+"}");
  if(op.method!==(deleting?"DELETE":"PUT"))fail(deleting?"DELETE":"PUT");
  if(typeof op.capability!=="string"||op.capability==="public"||!a.capabilities.includes(op.capability)||(role&&role.grants[role.initial].includes(op.capability)))
   fail("an administrative account grant that the initial role does not hold");
  const ack=op.accountReply?.acknowledgment;
  if(op.accountReply&&(!ack||op.accountReply.fields))fail("only a constant acknowledgment may answer");
  const status=ack?200:204;
  if(!op.statuses?.includes(status)||op.statuses.includes(ack?204:200)||![401,403,404].every(s=>op.statuses.includes(s)))fail("declares "+status+", 401, 403 and 404");
  if(op.request!==undefined&&!deleting&&b.input===undefined)fail("unexpected request model");
  if(op.responseMapping||op.requestEnvelope||op.responseEnvelope||op.password||op.issueToken||op.loginLookup||op.precondition||op.editFields||op.respondWith)fail("closed operation");
  const plan={kind:b.kind,keyParameter:b.field,keyColumn:snake(b.field),table:snake(e.name),idColumn:snake(e.publicIdentity),status,...(ack?{acknowledgment:ack}:{})};
  if(deleting){
   if(Object.keys(b).sort().join()!=="field,kind"||op.assignRole!==undefined)fail("closed descriptor");
   if(!op.statuses.includes(409))fail("declares 409 for an account that still owns records");
   plan.owned=[...plainOwnerTables(ir),...referencedOwnerTables(ir,e.name)];
  }else{
   const fixed=op.assignRole;
   if(fixed!==undefined?(b.input!==undefined||!role.grants[fixed]):(!safe(b.input)||Object.keys(b).sort().join()!=="field,input,kind"))fail("either a fixed declared role or one role input");
   if(fixed===undefined&&!op.statuses.some(s=>s===400||s===422))fail("declares 400 for an invalid role");
   Object.assign(plan,{roleColumn:role.column,roles:Object.keys(role.grants).sort(),...(fixed!==undefined?{value:fixed}:{input:b.input})});
  }
  plans.set(op.name,plan);
 }
 return plans;
}
export function accountRoleSql(ir){
 const role=accountRolePlan(ir),admin=accountAdminPlans(ir),out=[];
 if(role)out.push("ALTER TABLE public."+role.table+" ALTER COLUMN "+role.column+" SET DEFAULT "+quote(role.initial)+";");
 if([...admin.values()].some(p=>p.kind==="accountDelete")){
  out.push("CREATE TABLE protocolia_account_removed (account_id TEXT PRIMARY KEY, removed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);");
  for(const t of plainOwnerTables(ir)){
   const fn="pia_owner_live_"+t.table;
   if(fn.length>63)throw Error("Account administration: table name too long for owner guard");
   out.push("CREATE FUNCTION public."+fn+"() RETURNS trigger LANGUAGE plpgsql AS $pia$\nBEGIN\n"+
    " PERFORM pg_advisory_xact_lock_shared(hashtextextended('protocolia_account:'||NEW."+t.column+",0));\n"+
    " IF EXISTS (SELECT 1 FROM public.protocolia_account_removed WHERE account_id=NEW."+t.column+") THEN\n"+
    "  RAISE EXCEPTION 'account removed' USING ERRCODE='23503';\n END IF;\n RETURN NEW;\nEND;\n$pia$;",
    "CREATE TRIGGER "+fn+" BEFORE INSERT OR UPDATE OF "+t.column+" ON public."+t.table+" FOR EACH ROW EXECUTE FUNCTION public."+fn+"();");
  }
 }
 return out;
}
// One statement set per runtime: lock the actor and the target in a stable
// order, re-read the actor's role inside the transaction (two administrators
// cannot demote each other at once), refuse acting on oneself, then change.
export function accountAdminSql(ir,plan,p){
 const role=accountRolePlan(ir);
 const lock="SELECT "+plan.idColumn+" AS id"+(role?","+role.column+" AS role":"")+" FROM public."+plan.table+" WHERE "+plan.idColumn+"="+p.actor+" OR "+plan.keyColumn+"="+p.key+" ORDER BY "+plan.idColumn+" FOR UPDATE";
 const target="SELECT "+plan.idColumn+" AS id FROM public."+plan.table+" WHERE "+plan.keyColumn+"="+p.key;
 const sql={lock,target};
 if(plan.kind==="accountRole")sql.change="UPDATE public."+plan.table+" SET "+plan.roleColumn+"="+p.value+" WHERE "+plan.idColumn+"="+p.target;
 else{
  sql.owned=plan.owned.length?"SELECT "+plan.owned.map(t=>"EXISTS (SELECT 1 FROM public."+t.table+" WHERE "+t.column+"="+p.target+")").join(" OR ")+" AS owned":"SELECT false AS owned";
  sql.guard="SELECT pg_advisory_xact_lock(hashtextextended('protocolia_account:'||"+p.target+",0))";
  sql.tombstone="INSERT INTO protocolia_account_removed(account_id) VALUES ("+p.target+")";
  sql.remove="DELETE FROM public."+plan.table+" WHERE "+plan.idColumn+"="+p.target;
 }
 return sql;
}
