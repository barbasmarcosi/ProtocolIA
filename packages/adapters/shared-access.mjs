// F2: access granted per record, to accounts and to groups, and reached
// through relations. Three declarations compose; none names an application.
//
// - A grant entity (@accessGrant(resource, principal, level)) gives a
//   principal a level on a record. The principal is an account (a reference
//   to the account entity) or a group: a reference to another record under
//   shared access whose holders (level read or more) receive the grant. The
//   level is one of read < write < admin.
// - A record named as the resource of a grant is shared: its owner
//   (@ownerIdentity("writes"), stamped from the session on create and never
//   changed) holds admin, a holder of its owner override holds admin, and
//   every other account holds the highest level any grant gives it.
// - A row with @accessVia(field) has no access of its own: its level is the
//   level on the record its field references (a shared record or another
//   such row). The reference's authority is the level needed on that record
//   to add, move, change or remove the row ("write" by default). When the row
//   also has an owner (an author), the authority is what it takes to add it,
//   and only its author changes or removes it.
//
// Effective levels are computed by one SQL function per record kind, created
// in the schema and called by both runtimes on every request, so a revoked
// grant stops working on the next request. Reads (get, list and the list's
// total) keep only rows the caller may read; a row the caller cannot read is
// answered as missing; a write needs its level after the row is locked.
// Grant rows are read under the resource's read level and written under its
// admin level; naming a group needs the authority to read it.
//
// - A grant with the option "leave" (account principals only) may also be
//   removed by its principal: leaving never needs the admin level.
// - A shared record may declare one boolean @writeLock: while it is true (on
//   the record or, in a hierarchy, on an ancestor) the record and every row
//   reached through it keep their read level but refuse writes (403), and no
//   row may be added under it; the only writes left are the edit that names
//   the lock field alone and the record's own removal. Grants are not locked.
// - A record or reached row may answer the caller's effective level in a
//   response-only property (@callerLevel), computed by the same function.
//
// All SQL identifiers come from the IR and are checked; values are bound.
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const CAP=/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/;
export const ACCESS_LEVELS=Object.freeze({read:1,write:2,admin:3});
/** The deepest a hierarchy may grow (a record at the top is at depth 1). */
export const TREE_DEPTH=32;
const safe=v=>{if(typeof v!=="string"||!NAME.test(v))throw Error("Unsafe shared access identifier "+JSON.stringify(v));return v;};
const snake=v=>safe(v).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=v=>'"'+snake(v)+'"';
export const levelFunction=entity=>"protocolia_level_"+snake(entity);
export const lockFunction=entity=>"protocolia_locked_"+snake(entity);
const fail=(e,why)=>{throw Error("Invalid shared access "+(e?.name??"?")+": "+why);};
const levelCase=(c,roles)=>roles?"CASE "+c+Object.entries(roles).map(([r,l])=>" WHEN '"+safe(r)+"' THEN "+(l==="none"?0:ACCESS_LEVELS[l])).join("")+" ELSE 0 END":
  "CASE "+c+" WHEN 'read' THEN 1 WHEN 'write' THEN 2 WHEN 'admin' THEN 3 ELSE 0 END";

/** The shared access model of a contract, checked; empty when nothing is shared. */
export function sharedAccessModel(ir){
  const entities=ir.entities??[],ops=ir.operations??[];
  const byName=new Map(entities.map(e=>[e.name,e]));
  const grants=new Map(),roots=new Map(),vias=new Map();
  const keyOf=e=>e.fields.find(f=>f.name===e.publicIdentity);
  const account=entities.find(e=>e.account);
  for(const e of entities.filter(x=>x.accessGrant)){
    const g=e.accessGrant;
    const keys=Object.keys(g??{}).filter(k=>k!=="roles").sort().join();
    // F4: roles of the domain, each giving one level ("employee=write,admin=admin").
    const roles=g?.roles;
    if(roles!==undefined&&(typeof roles!=="object"||Array.isArray(roles)||!Object.keys(roles).length||Object.entries(roles).some(([r,l])=>!/^[a-z][a-z0-9_]{0,31}$/.test(r)||!ACCESS_LEVELS[l]&&l!=="none")||Object.values(roles).every(l=>l==="none")))fail(e,"grant roles");
    if(!g||!["level,principal,resource","leave,level,principal,resource"].includes(keys)||g.leave!==undefined&&g.leave!==true||![g.resource,g.principal,g.level].every(v=>typeof v==="string"&&NAME.test(v))||new Set([g.resource,g.principal,g.level]).size!==3)fail(e,"grant fields");
    const res=e.fields.find(f=>f.name===g.resource),pri=e.fields.find(f=>f.name===g.principal),lvl=e.fields.find(f=>f.name===g.level);
    if(!res?.reference||res.reference.onDelete!=="cascade"||res.reference.authority!==undefined)fail(e,"the resource must be a cascading reference with no authority");
    if(!pri?.reference||pri.reference.onDelete!=="cascade")fail(e,"the principal must be a cascading reference");
    const target=byName.get(res.reference.target),principal=byName.get(pri.reference.target);
    const treeOf=x=>x?.accessVia&&x.fields.find(f=>f.name===x.accessVia.field)?.reference?.target===x.name;
    if(!target||target===e||target.account||target.accessGrant||(target.accessVia&&!treeOf(target)))fail(e,"resource "+res.reference.target);
    const kind=principal?.account?"account":"group";
    if(!principal||principal===target||principal===e)fail(e,"principal "+pri.reference.target);
    if(kind==="account"&&(principal!==account||pri.reference.authority!==undefined))fail(e,"an account principal names the account entity with no authority");
    if(kind==="group"&&pri.reference.authority!=="read")fail(e,"naming a group needs the authority to read it");
    const levels=(lvl?.choices??[]).map(c=>c.value);
    if(!lvl||lvl.type!=="string"||!lvl.required||lvl.nullable||lvl.reference||lvl.ownerManaged||lvl.initial!==undefined||lvl.default!==undefined||
       !levels.length||(roles?levels.slice().sort().join()!==Object.keys(roles).sort().join():levels.some(v=>!ACCESS_LEVELS[v]))||new Set(levels).size!==levels.length)
      fail(e,roles?"the level is a required choice of exactly the declared roles":"the level is a required choice of read, write and admin");
    if(e.fields.some(f=>f.ownerManaged)||e.fields.length!==4||!keyOf(e)||![res,pri,lvl,keyOf(e)].every(f=>e.fields.includes(f)))fail(e,"a grant holds its identity, resource, principal and level only");
    if((e.uniqueTogether??[]).slice().sort().join()!==[g.resource,g.principal].sort().join())fail(e,"one grant per resource and principal (@uniqueTogether)");
    if(g.leave&&kind!=="account")fail(e,"only an account leaves its own grant");
    grants.set(e.name,{entity:e.name,resource:target.name,resourceField:res.name,principal:pri.name,principalKind:kind,principalTarget:principal.name,level:lvl.name,...(g.leave?{leave:true}:{}),...(roles?{roles:{...roles}}:{})});
  }
  for(const g of grants.values()){
    const e=byName.get(g.resource);
    if(!roots.has(e.name)){
      const owner=e.fields.filter(f=>f.ownerManaged);
      if(owner.length!==1||owner[0].ownerScope!=="writes"||owner[0].ownerReference||owner[0].ownerOverride?.parentOwner!==undefined)fail(e,"a shared record has one owner (@ownerIdentity(\"writes\"))");
      const ov=owner[0].ownerOverride?.capability;
      if(ov!==undefined&&(!CAP.test(ov)||ov.length>128))fail(e,"override");
      // A hierarchy: the record's own optional parent (@accessVia on it). Every
      // level held on a folder is held on every record below it.
      let tree;
      if(e.accessVia){
        const f=e.fields.find(x=>x.name===e.accessVia.field);
        if(Object.keys(e.accessVia).join()!=="field"||!f?.reference||f.reference.target!==e.name||f.required||f.unique||f.ownerManaged||f.initial!==undefined||f.default!==undefined||
           !["restrict","cascade"].includes(f.reference.onDelete)||!ACCESS_LEVELS[f.reference.authority])fail(e,"a hierarchy is an optional reference to the record's own kind with the level it needs");
        tree={field:f.name,need:f.reference.authority};
      }
      // A lock: one boolean that always has a value, written only by an edit that names it alone.
      const locks=e.fields.filter(f=>f.writeLock);
      if(locks.length>1)fail(e,"one write lock");
      const lock=locks[0];
      if(lock&&(lock.type!=="boolean"||lock.nullable||!(lock.required||lock.default!==undefined)||lock.reference||lock.unique||lock.ownerManaged||lock.initial!==undefined||lock.name===e.publicIdentity))
        fail(e,"a write lock is a boolean that always has a value");
      if(lock)for(const o of ops.filter(x=>x.entity===e.name&&(x.behavior?.field===lock.name||(x.editFields??[]).includes(lock.name))))
        if(o.behavior?.kind!=="patchFields"||o.editFields.length!==1)fail(e,"the write lock is changed alone ("+o.name+")");
      roots.set(e.name,{entity:e.name,owner:owner[0].name,...(ov?{override:ov}:{}),...(tree?{tree}:{}),...(lock?{lock:lock.name}:{}),grants:[]});
    }
    roots.get(e.name).grants.push(g);
  }
  // A group is a shared record whose own grants name accounts only, so a level never depends on itself.
  for(const g of grants.values())if(g.principalKind==="group"){
    const group=roots.get(g.principalTarget);
    if(!group||group.grants.some(x=>x.principalKind!=="account"))fail(byName.get(g.entity),"a group is a shared record granted to accounts only");
  }
  for(const e of entities.filter(x=>x.accessVia)){
    if(roots.get(e.name)?.tree)continue;
    if(e.accessGrant||roots.has(e.name)||e.account)fail(e,"a row reached through another record has no access of its own");
    const v=e.accessVia,f=e.fields.find(x=>x.name===v?.field);
    if(!v||Object.keys(v).join()!=="field"||!f?.reference||!["restrict","cascade"].includes(f.reference.onDelete))fail(e,"accessVia names a required reference");
    const owner=e.fields.filter(x=>x.ownerManaged);
    if(owner.length>1||owner[0]&&(owner[0].ownerScope!=="writes"||owner[0].ownerReference||owner[0].ownerOverride!==undefined))fail(e,"an author is one @ownerIdentity(\"writes\") field");
    const need=f.reference.authority??"write";
    if(!ACCESS_LEVELS[need])fail(e,"authority");
    vias.set(e.name,{entity:e.name,field:f.name,parent:f.reference.target,need,...(owner[0]?{author:owner[0].name}:{})});
  }
  // Every chain ends at a shared record, with no cycle.
  const rootOf=new Map();
  const resolve=(name,seen=[])=>{
    if(roots.has(name))return name;
    const v=vias.get(name);if(!v)return undefined;
    if(seen.includes(name)||seen.length>8)fail(byName.get(name),"cycle");
    return resolve(v.parent,[...seen,name]);
  };
  for(const v of vias.values()){const r=resolve(v.entity);if(!r)fail(byName.get(v.entity),"the referenced record is not under shared access");rootOf.set(v.entity,r);}
  for(const r of roots.keys())rootOf.set(r,r);
  for(const e of entities)if(e.fields.some(f=>f.writeLock)&&!roots.has(e.name))fail(e,"a write lock belongs to a shared record");
  for(const e of entities.filter(x=>x.callerLevel!==undefined))
    if(!(roots.has(e.name)||vias.has(e.name))||!NAME.test(e.callerLevel)||e.fields.some(f=>f.name===e.callerLevel))fail(e,"the caller's level is answered on a shared record or a row reached through one");
  for(const g of grants.values())rootOf.set(g.entity,g.resource);
  // Every reference that names a shared record states the level it needs.
  for(const e of entities)for(const f of e.fields){
    if(!f.reference||!rootOf.has(f.reference.target))continue;
    const grant=grants.get(e.name);
    if(grant&&(f.name===grant.resourceField||f.name===grant.principal))continue;
    if(!ACCESS_LEVELS[f.reference.authority])fail(e,"reference "+f.name+" to a shared record states the level it needs");
    if(!rootOf.has(e.name))fail(e,"a row that names a shared record is itself under shared access");
  }
  // The keys bound in SQL.
  for(const name of rootOf.keys()){
    const e=byName.get(name),k=keyOf(e);
    if(!k||!["string","int32"].includes(k.type))fail(e,"identity");
    // Reads go through the filtered get, list and query only.
    for(const o of ops.filter(x=>x.entity===name&&x.behavior?.kind!=="health")){
      if(!["create","get","listPage","queryPage","patchFields","transition","delete","batch","recompute"].includes(o.behavior?.kind))fail(e,"operation "+o.name);
      if(!o.capability||o.capability==="public")fail(e,"operation "+o.name+" needs an authenticated grant");
      if(o.wire?.parent!==undefined||o.audit||o.precondition||o.respondWith||o.responseMapping)fail(e,"operation shape "+o.name);
      if(o.behavior.kind==="patchFields"&&(o.behavior.field!==undefined||!Array.isArray(o.editFields)))fail(e,"edits name their fields (@editFields)");
    }
    // F4: lines of a document are created by the document's create alone (@createDetails).
    const creates=ops.filter(o=>o.entity===name&&o.behavior?.kind==="create"||o.behavior?.createDetails?.childEntity===name&&byName.get(o.entity)?.accessVia);
    if(creates.length!==1||ops.filter(o=>o.entity===name&&o.behavior?.kind==="get").length!==1)fail(e,"one create and one get");
  }
  // A grant's resource and principal, and a reached row's link, never move unless the new record is named with authority.
  for(const g of grants.values())for(const o of ops.filter(x=>x.entity===g.entity&&x.behavior?.kind==="patchFields"))
    if((o.editFields??[]).some(n=>n!==g.level))fail(byName.get(g.entity),"only a grant's level changes");
  for(const r of roots.values())for(const o of ops.filter(x=>x.entity===r.entity))
    if(o.behavior?.field===r.owner||(o.editFields??[]).includes(r.owner))fail(byName.get(r.entity),"the owner never changes");
  // F4: an operation's own level (@accessLevel) only raises what it needs.
  const defaultNeed=(name,kind)=>{
    if(["get","listPage","queryPage"].includes(kind))return 1;
    const g=grants.get(name),v=vias.get(name);
    if(kind==="create")return v?ACCESS_LEVELS[v.need]:undefined;
    if(g)return 3;
    if(v)return v.author?undefined:ACCESS_LEVELS[v.need];
    return kind==="delete"?3:2;
  };
  for(const o of ops.filter(x=>x.accessLevel!==undefined)){
    const e=byName.get(o.entity),need=ACCESS_LEVELS[o.accessLevel];
    if(!e||!rootOf.has(e.name)||e.account)fail(e,"@accessLevel ("+o.name+") belongs to an operation of a shared record or a row reached through one");
    if(!["create","get","listPage","queryPage","patchFields","transition","delete","recompute"].includes(o.behavior?.kind)||!need||need<2)fail(e,"@accessLevel ("+o.name+") raises a read, a create, an edit, a transition, a recomputation or a removal to write or admin");
    const base=defaultNeed(e.name,o.behavior.kind);
    if(base===undefined||need<=base)fail(e,"@accessLevel ("+o.name+") must raise the level the operation already needs");
  }
  // F4: properties answered only from a level up (@readLevel).
  for(const e of entities)for(const f of e.fields.filter(x=>x.readLevel!==undefined)){
    if(!rootOf.has(e.name)||e.account||grants.has(e.name))fail(e,"@readLevel ("+f.name+") belongs to a shared record or a row reached through one");
    if(!["write","admin"].includes(f.readLevel))fail(e,"@readLevel ("+f.name+") names write or admin");
    if(f.required||f.name===e.publicIdentity||f.reference||f.ownerManaged||f.writeLock||f.unique||f.name===e.accessVia?.field)
      fail(e,"@readLevel ("+f.name+") belongs to an optional plain property");
    const level=ACCESS_LEVELS[f.readLevel];
    // Whoever writes it may read it: an edit or a create that carries it needs its level.
    // (A create that derives it writes it as the server: it is never the caller's.)
    for(const o of ops.filter(x=>x.entity===e.name&&(x.editFields??[]).includes(f.name)||x.entity===e.name&&x.behavior?.kind==="create"&&!(x.derive??[]).some(d=>d.target===f.name))){
      const need=Math.max(o.accessLevel?ACCESS_LEVELS[o.accessLevel]:0,defaultNeed(e.name,o.behavior.kind)??0);
      if(need<level)fail(e,"writing "+f.name+" needs @accessLevel(\""+f.readLevel+"\") ("+o.name+")");
    }
    for(const o of ops.filter(x=>x.entity===e.name&&["queryPage","listPage"].includes(x.behavior?.kind))){
      const b=o.behavior,need=o.accessLevel?ACCESS_LEVELS[o.accessLevel]:1;
      const uses=(b.filters??[]).some(x=>x.field===f.name)||b.sort?.field===f.name||(b.sortable?.fields??[]).includes(f.name);
      if(uses&&need<level)fail(e,"a query on "+f.name+" needs @accessLevel(\""+f.readLevel+"\") ("+o.name+")");
    }
  }
  return {roots,vias,grants,rootOf};
}
/** Whether a record or reached row lies under a write lock. */
function lockedChain(m,name){
  const r=m.roots.get(m.rootOf.get(name));
  return !!r?.lock&&!m.grants.has(name);
}

/** F2: a contract whose every resource is the account, a shared record, a
 * grant or a row reached through a shared record is checked resource by
 * resource by this model, so the older limits on the number of resources
 * (which guard unreviewed combinations of other profiles) do not apply to it.
 * The bound stays explicit. */
export const SHARED_RESOURCE_MAXIMUM=24;
export function sharedCoverage(ir){
  const entities=ir.entities??[];
  if(!entities.some(e=>e.accessGrant))return false;
  const m=sharedAccessModel(ir);
  return entities.length<=SHARED_RESOURCE_MAXIMUM&&entities.filter(e=>e.account).length===1&&
    entities.every(e=>e.account||m.roots.has(e.name)||m.vias.has(e.name)||m.grants.has(e.name));
}
/** Level functions, in dependency order (groups, shared records, reached rows). */
export function sharedAccessSchema(ir){
  const m=sharedAccessModel(ir),byName=new Map((ir.entities??[]).map(e=>[e.name,e]));
  const keyType=e=>e.fields.find(f=>f.name===e.publicIdentity).type==="int32"?"integer":"text";
  const fn=(name,body)=>{const e=byName.get(name),id=q(e.publicIdentity);
    return "CREATE OR REPLACE FUNCTION "+levelFunction(name)+"(subject text, bypass boolean, k "+keyType(e)+") RETURNS integer LANGUAGE sql STABLE AS $protocolia$\n"+
      "SELECT COALESCE((SELECT "+body+" FROM "+q(name)+" t WHERE t."+id+" = k), 0)\n$protocolia$;";};
  const root=r=>{
    const e=byName.get(r.entity),id=q(e.publicIdentity);
    const parts=["CASE WHEN bypass THEN 3 ELSE 0 END","CASE WHEN t."+q(r.owner)+" = subject THEN 3 ELSE 0 END",
      ...r.grants.map(g=>"COALESCE((SELECT max("+levelCase("g."+q(g.level),g.roles)+") FROM "+q(g.entity)+" g WHERE g."+q(g.resourceField)+" = t."+id+" AND "+
        (g.principalKind==="account"?"g."+q(g.principal)+" = subject":levelFunction(g.principalTarget)+"(subject, false, g."+q(g.principal)+") >= 1")+"), 0)")];
    if(!r.tree)return fn(r.entity,"GREATEST("+parts.join(", ")+")");
    // Levels are inherited down the hierarchy: the highest level held on the
    // record or on any of its ancestors (the depth is bounded when moving).
    const p=q(r.tree.field);
    return "CREATE OR REPLACE FUNCTION "+levelFunction(r.entity)+"(subject text, bypass boolean, k "+keyType(e)+") RETURNS integer LANGUAGE sql STABLE AS $protocolia$\n"+
      "WITH RECURSIVE up(id, d) AS (SELECT t."+id+", 1 FROM "+q(r.entity)+" t WHERE t."+id+" = k"+
      " UNION ALL SELECT t."+p+", u.d + 1 FROM "+q(r.entity)+" t JOIN up u ON t."+id+" = u.id WHERE t."+p+" IS NOT NULL AND u.d < "+(TREE_DEPTH+8)+")\n"+
      "SELECT COALESCE((SELECT max(GREATEST("+parts.join(", ")+")) FROM up JOIN "+q(r.entity)+" t ON t."+id+" = up.id), 0)\n$protocolia$;";
  };
  const groups=[...m.roots.values()].filter(r=>r.grants.every(g=>g.principalKind==="account"));
  const others=[...m.roots.values()].filter(r=>!groups.includes(r));
  const ordered=[];const seen=new Set();
  const visit=v=>{if(seen.has(v.entity))return;if(m.vias.has(v.parent))visit(m.vias.get(v.parent));seen.add(v.entity);ordered.push(v);};
  for(const v of m.vias.values())visit(v);
  // Locks: true when the record, one of its ancestors, or the record a row is reached through is locked.
  const lockFn=(name,body)=>{const e=byName.get(name),id=q(e.publicIdentity);
    return "CREATE OR REPLACE FUNCTION "+lockFunction(name)+"(k "+keyType(e)+") RETURNS boolean LANGUAGE sql STABLE AS $protocolia$\n"+
      "SELECT COALESCE((SELECT "+body+" FROM "+q(name)+" t WHERE t."+id+" = k), false)\n$protocolia$;";};
  const locks=[];
  for(const r of m.roots.values()){
    if(!r.lock)continue;
    const e=byName.get(r.entity),id=q(e.publicIdentity);
    if(!r.tree){locks.push(lockFn(r.entity,"t."+q(r.lock)));continue;}
    const p=q(r.tree.field);
    locks.push("CREATE OR REPLACE FUNCTION "+lockFunction(r.entity)+"(k "+keyType(e)+") RETURNS boolean LANGUAGE sql STABLE AS $protocolia$\n"+
      "WITH RECURSIVE up(id, d) AS (SELECT t."+id+", 1 FROM "+q(r.entity)+" t WHERE t."+id+" = k"+
      " UNION ALL SELECT t."+p+", u.d + 1 FROM "+q(r.entity)+" t JOIN up u ON t."+id+" = u.id WHERE t."+p+" IS NOT NULL AND u.d < "+(TREE_DEPTH+8)+")\n"+
      "SELECT COALESCE((SELECT bool_or(t."+q(r.lock)+") FROM up JOIN "+q(r.entity)+" t ON t."+id+" = up.id), false)\n$protocolia$;");
  }
  for(const v of ordered)if(lockedChain(m,v.entity))locks.push(lockFn(v.entity,lockFunction(v.parent)+"(t."+q(v.field)+")"));
  return [...groups.map(root),...others.map(root),
    ...ordered.map(v=>fn(v.entity,levelFunction(v.parent)+"(subject, bypass, t."+q(v.field)+")")),
    ...[...m.grants.values()].map(g=>fn(g.entity,levelFunction(g.resource)+"(subject, bypass, t."+q(g.resourceField)+")")),...locks];
}

/** The runtime plan of one entity, or undefined when it is not under shared access. */
export function sharedAccessPlan(ir,name){
  const m=sharedAccessModel(ir);
  if(!m.rootOf.has(name))return undefined;
  const e=(ir.entities??[]).find(x=>x.name===name),root=m.roots.get(m.rootOf.get(name));
  const v=m.vias.get(name),g=m.grants.get(name);
  const need=v?ACCESS_LEVELS[v.need]:g?3:undefined;
  const plan={function:levelFunction(name),
    ...(root.override?{override:root.override}:{}),
    // Level needed to change and to remove a row (after its lock).
    write:g?3:v?(v.author?1:need):2,remove:g?3:v?(v.author?1:need):3,
    ...(v?.author?{author:snake(v.author)}:{}),
    // F2: rows under a write lock; the lock field of the record itself, written alone.
    ...(lockedChain(m,name)?{locked:lockFunction(name)}:{}),
    ...(root.entity===name&&root.lock?{lockField:root.lock}:{}),
    ...(g?.leave?{leave:snake(g.principal)}:{}),
    ...(e.callerLevel!==undefined?{callerLevel:e.callerLevel}:{}),
    // F4: properties removed from an answer when the caller's level on the row is below theirs.
    hidden:Object.fromEntries(e.fields.filter(f=>f.readLevel).map(f=>[f.name,ACCESS_LEVELS[f.readLevel]])),
    // Records named by a create or an edit, checked in the same transaction.
    named:[]};
  if(root.entity===name&&root.tree){
    // Moving a record in its hierarchy: moves are serialized per kind (lock
    // taken before any row lock), then the new parent must not be the record
    // or one of its descendants (1) and the moved subtree must stay within
    // the depth bound (2). :key is null on create.
    const id=q(e.publicIdentity),p=q(root.tree.field),t=q(name),kt=e.fields.find(f=>f.name===e.publicIdentity).type==="int32"?"integer":"text";
    plan.tree={field:root.tree.field,column:snake(root.tree.field),
      lock:"SELECT 1 AS \"x\" FROM (SELECT pg_advisory_xact_lock(hashtext('protocolia_tree_"+snake(name)+"'))) a",
      move:"WITH RECURSIVE up(id, d) AS (SELECT t."+id+", 1 FROM "+t+" t WHERE t."+id+" = CAST(:value AS "+kt+")"+
        " UNION ALL SELECT t."+p+", u.d + 1 FROM "+t+" t JOIN up u ON t."+id+" = u.id WHERE t."+p+" IS NOT NULL AND u.d < "+(TREE_DEPTH+8)+"),"+
        " down(id, d) AS (SELECT t."+id+", 0 FROM "+t+" t WHERE t."+id+" = CAST(:key AS "+kt+")"+
        " UNION ALL SELECT t."+id+", w.d + 1 FROM "+t+" t JOIN down w ON t."+p+" = w.id WHERE w.d < "+(TREE_DEPTH+8)+")"+
        " SELECT CASE WHEN EXISTS (SELECT 1 FROM up WHERE up.id = CAST(:key AS "+kt+")) THEN 1"+
        " WHEN COALESCE((SELECT max(d) FROM up), 0) + 1 + COALESCE((SELECT max(d) FROM down), 0) > "+TREE_DEPTH+" THEN 2 ELSE 0 END AS \"c\""};
  }
  const key=t=>{const te=(ir.entities??[]).find(x=>x.name===t);return {table:snake(t),key:snake(te.publicIdentity),type:te.fields.find(f=>f.name===te.publicIdentity).type};};
  for(const f of e.fields){
    if(!f.reference||!m.rootOf.has(f.reference.target))continue;
    let level;
    if(g&&f.name===g.resourceField)level=3;
    else if(g&&f.name===g.principal)level=g.principalKind==="group"?1:undefined;
    else level=ACCESS_LEVELS[f.reference.authority];
    if(level===undefined)continue;
    const t=key(f.reference.target),tr=m.roots.get(m.rootOf.get(f.reference.target));
    plan.named.push({field:f.name,column:snake(f.name),need:level,
      lock:"SELECT "+levelFunction(f.reference.target)+"(:subject, :bypass, t."+q(t.key)+') AS "l"'+
        // Adding or moving a row under a locked record is refused (403).
        (level>=2&&lockedChain(m,f.reference.target)?", "+lockFunction(f.reference.target)+"(t."+q(t.key)+') AS "k"':"")+
        " FROM "+q(f.reference.target)+" t WHERE t."+q(t.key)+" = :value FOR SHARE",
      ...(tr.override?{override:tr.override}:{})});
  }
  return plan;
}
/** F4: the level each operation with @accessLevel needs, keyed by operation:
 * {level, field?}, where field is the reference a created row is reached through. */
export function accessLevels(ir){
  const m=sharedAccessModel(ir),out=new Map();
  for(const o of (ir.operations??[]).filter(x=>x.accessLevel!==undefined)){
    const v=m.vias.get(o.entity);
    out.set(o.name,{level:ACCESS_LEVELS[o.accessLevel],...(o.behavior.kind==="create"?{field:v.field}:{})});
  }
  return out;
}
/** Plans of every entity under shared access, keyed by entity. */
export function sharedAccessPlans(ir){
  const m=sharedAccessModel(ir);
  return new Map([...m.rootOf.keys()].map(n=>[n,sharedAccessPlan(ir,n)]));
}
/** References that delete with their record (checked by the model): "Entity.field". */
export function cascadeReferences(ir){
  const m=sharedAccessModel(ir),out=new Set();
  for(const e of ir.entities??[])if(m.rootOf.has(e.name))for(const f of e.fields)if(f.reference?.onDelete==="cascade")out.add(e.name+"."+f.name);
  // F4.C (S061): a row that names its target under authority "write" was named
  // by someone allowed to write the target, so removing the target may remove it.
  for(const e of ir.entities??[])for(const f of e.fields)if(f.reference?.onDelete==="cascade"&&f.reference.authority==="write"&&!m.rootOf.has(e.name))out.add(e.name+"."+f.name);
  for(const e of ir.entities??[])for(const f of e.fields)if(f.reference?.onDelete==="cascade"&&!out.has(e.name+"."+f.name))
    throw Error("Unsupported FK "+e.name+"."+f.name+": onDelete=cascade only between rows under shared access");
  return out;
}
/** F4: optional references of rows under shared access (absent or null): "Entity.field". */
export function optionalReferences(ir){
  const m=sharedAccessModel(ir),out=new Set();
  for(const e of ir.entities??[])if(m.vias.has(e.name))for(const f of e.fields)
    if(f.reference&&!f.required&&f.nullable&&f.name!==e.accessVia?.field&&f.reference.target!==e.name)out.add(e.name+"."+f.name);
  return out;
}
/** Hierarchy references (a record's own optional parent, checked by the model): "Entity.field". */
export function hierarchyReferences(ir){
  const m=sharedAccessModel(ir);
  return new Set([...m.roots.values()].filter(r=>r.tree).map(r=>r.entity+"."+r.tree.field));
}
