import {composedEntity,privateComposed} from "./guarded-write.mjs";
// GEN-4: parent-scoped addresses and link filters shared by both generators.
//
// - wire.parent: the first path parameter of a create, get, edit, transition,
//   delete or queryPage names the parent row through a required restrict
//   reference of the entity, by the parent's identity (a queryPage may use
//   another unique required field of it). The runtime resolves the parent first (404 when it
//   does not exist), then a list is scoped to it, a keyed operation answers 404
//   for a row of another parent and a create takes the reference from the path
//   (never from the body).
// - a queryPage filter with "link" keeps the rows related to the named row of
//   another entity through a link entity with one required restrict reference
//   to each. On the path the named row must exist (404).
//
// The membership check runs before the operation, so the address must be
// stable: the reference is written only by the create and identities are
// never reused (database-assigned, or no delete). The caller needs the read
// grant of the parent (and of the link and its target). All SQL identifiers
// come from the IR; values are bound parameters.
const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const KINDS=new Set(["create","get","patchFields","transition","delete","queryPage"]);
const KEYED=new Set(["get","patchFields","transition","delete"]);
const safe=v=>{if(typeof v!=="string"||!/^[A-Za-z][A-Za-z0-9_]*$/.test(v))throw Error("Unsafe parent path identifier "+JSON.stringify(v));return v;};
const snake=v=>safe(v).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const table=v=>'"'+snake(v)+'"',col=v=>'"'+snake(v)+'"';
const restrict=f=>!!f?.reference&&f.reference.onDelete==="restrict"&&f.required===true&&!f.nullable;
// GEN-5: a "writes"-owned entity with guarded writes is addressed the same way.
let composedOf=()=>false;
const plainEntity=e=>!!e&&!e.account&&!e.resourceAlias&&!e.fields.some(f=>f.readCapability||f.ownerManaged&&!composedOf(e));
const keyField=(e,name)=>{const f=e?.fields.find(x=>x.name===name);
  return f&&(f.name===e.publicIdentity||f.unique&&f.required)&&!f.nullable&&["string","int32"].includes(f.type)?f:undefined;};
const reads=(ir,name)=>(ir.operations??[]).filter(o=>o.entity===name&&o.behavior?.kind==="get");
const editsField=(o,field)=>o.behavior?.kind!=="create"&&(o.behavior?.field===field||Array.isArray(o.editFields)&&o.editFields.includes(field)||Array.isArray(o.behavior?.fields)&&o.behavior.fields.includes(field)||o.behavior?.kind==="reassignReference");
const bounds=f=>({type:f.type,minLength:f.minLength??null,maxLength:f.maxLength??null,min:f.min??null,max:f.max??null,pattern:f.pattern??null});
const readGrant=(ir,name)=>{const r=reads(ir,name);if(r.length!==1||!r[0].capability)throw Error("Unproven parent read authority "+name);return r[0].capability==="public"?[]:[r[0].capability];};
const placeholders=path=>[...String(path).matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);

/** A queryPage scoped by a parent or a link on its path (an entity may declare several). */
export function scopedQuery(op){
  return op?.behavior?.kind==="queryPage"&&(op.wire?.parent!==undefined||(op.behavior.filters??[]).some(f=>f.path===true));
}
/** Runtime plan of an operation's parent path, or undefined. SQL uses :parent and :id. */
export function parentScope(ir,op){
  // GEN-7: a private row is never a parent or a link target: its reads are its owner's only.
  composedOf=e=>composedEntity(ir,e)&&!privateComposed(ir,e);
  const scope=op.wire?.parent;if(scope===undefined)return undefined;
  const e=ir.entities.find(x=>x.name===op.entity),kind=op.behavior?.kind;
  const fk=e?.fields.find(x=>x.name===scope.field),parent=ir.entities.find(x=>x.name===fk?.reference?.target);
  const key=keyField(parent,scope.key),identity=e?.fields.find(x=>x.name===e.publicIdentity);
  const names=placeholders(op.path);
  if(!scope||typeof scope!=="object"||Object.keys(scope).some(k=>!["parameter","field","key"].includes(k))||
     !NAME.test(scope.parameter??"")||!KINDS.has(kind)||!plainEntity(e)||!restrict(fk)||fk.name===e.publicIdentity||
     !plainEntity(parent)||parent.name===e.name||!key||key.name!==parent.publicIdentity&&kind!=="queryPage"||
     names[0]!==scope.parameter||names.length!==(KEYED.has(kind)?2:1)||
     (KEYED.has(kind)&&names[1]!==(op.wire?.pathIdentity??e.publicIdentity))||
     (ir.operations??[]).some(o=>o.entity===e.name&&editsField(o,fk.name))||
     !identity?.serverIdentity&&(ir.operations??[]).some(o=>o.entity===e.name&&o.behavior?.kind==="delete"))
    throw Error("Invalid parent path binding "+op.name);
  const parentKey=parent.fields.find(x=>x.name===parent.publicIdentity);
  return {parameter:scope.parameter,field:fk.name,column:snake(fk.name),...bounds(key),
    requiredRead:readGrant(ir,parent.name),
    resolve:"SELECT p."+col(parentKey.name)+' AS "k" FROM '+table(parent.name)+" p WHERE p."+col(key.name)+" = :parent",
    ...(KEYED.has(kind)?{member:"SELECT 1 FROM "+table(e.name)+" c WHERE c."+col(e.publicIdentity)+" = :id AND c."+col(fk.name)+" = :parent"}:{}),
    ...(kind==="queryPage"?{predicate:"t0."+col(fk.name)+" = ?"}:{})};
}
/** A link filter of a queryPage: its SQL predicate (? = the bound value) and, on the path, the target resolution. */
export function linkPredicate(ir,op,filter){
  composedOf=e=>composedEntity(ir,e)&&!privateComposed(ir,e);
  const e=ir.entities.find(x=>x.name===op.entity),link=ir.entities.find(x=>x.name===filter.link?.entity);
  const source=link?.fields.find(x=>x.name===filter.link?.source),target=link?.fields.find(x=>x.name===filter.link?.target);
  const other=ir.entities.find(x=>x.name===target?.reference?.target),key=keyField(other,filter.field);
  if(!filter.link||typeof filter.link!=="object"||Object.keys(filter.link).some(k=>!["entity","source","target"].includes(k))||
     op.behavior?.kind!=="queryPage"||filter.operator!=="eq"||!plainEntity(e)||!plainEntity(link)||link.name===e.name||
     !restrict(source)||source.reference.target!==e.name||!restrict(target)||target===source||!plainEntity(other)||
     !key||key.type!==filter.type||(filter.path!==undefined&&filter.path!==true)||
     filter.via!==undefined)
    throw Error("Invalid link filter "+op.name+"."+filter.parameter);
  const otherKey=other.fields.find(x=>x.name===other.publicIdentity);
  const requiredRead=[...readGrant(ir,link.name),...readGrant(ir,other.name)];
  const exists=(compared,join)=>"EXISTS (SELECT 1 FROM "+table(link.name)+" l"+join+" WHERE l."+col(source.name)+" = t0."+col(e.publicIdentity)+" AND "+compared+" = ?)";
  if(filter.path)return {...bounds(key),requiredRead,
    resolve:"SELECT g."+col(otherKey.name)+' AS "k" FROM '+table(other.name)+" g WHERE g."+col(key.name)+" = :parent",
    predicate:exists("l."+col(target.name),"")};
  return {requiredRead,predicate:key.name===otherKey.name?exists("l."+col(target.name),""):
    exists("g."+col(key.name)," INNER JOIN "+table(other.name)+" g ON l."+col(target.name)+" = g."+col(otherKey.name))};
}
/** Re-validate every declared parent path and link filter of the IR (tampered IR is refused). */
export function assertParentPaths(ir,operations=ir.operations??[]){
  for(const op of operations){
    if(op.wire?.parent!==undefined)parentScope(ir,op);
    const links=(op.behavior?.filters??[]).filter(f=>f.link!==undefined||f.path!==undefined);
    for(const f of links)linkPredicate(ir,op,f);
    const onPath=links.filter(f=>f.path);
    if(op.behavior?.kind==="queryPage"&&(onPath.length+(op.wire?.parent?1:0)>1||
       placeholders(op.path).join(",")!==[...(op.wire?.parent?[op.wire.parent.parameter]:[]),...onPath.map(f=>f.parameter)].join(",")))
      throw Error("Invalid queryPage path "+op.name);
  }
}

// What a generated screen needs to address an operation under its parent:
// the path parameter, the parent entity and, for a child with a foreign key,
// that field (whose value fills the parameter). Only a parent named by its
// public identity is navigable from the screen; other keyed reads (e.g. by a
// unique slug) stay API reads. Validates through parentScope/linkPredicate.
export function uiParent(ir,op){
  const e=ir.entities.find(x=>x.name===op.entity);
  if(op.wire?.parent){
    const scope=parentScope(ir,op),fk=e.fields.find(f=>f.name===scope.field);
    const parent=ir.entities.find(x=>x.name===fk.reference.target);
    return op.wire.parent.key===parent.publicIdentity?
      {parameter:scope.parameter,field:scope.field,entity:parent.name,child:e.name}:null;
  }
  if(op.behavior?.kind!=="queryPage")return null;
  const filter=(op.behavior.filters??[]).find(f=>f.path&&f.link);
  if(!filter)return null;
  linkPredicate(ir,op,filter);
  const link=ir.entities.find(x=>x.name===filter.link.entity);
  const parent=ir.entities.find(x=>x.name===link.fields.find(f=>f.name===filter.link.target).reference.target);
  return filter.field===parent.publicIdentity?{parameter:filter.parameter,entity:parent.name,child:e.name,link:link.name}:null;
}
// The scoped reads a screen may list under a parent.
export function uiScopedQueries(ir,entity,ops,entry){
  return ops.filter(op=>op.entity===entity.name&&scopedQuery(op)).flatMap(op=>{
    const parent=uiParent(ir,op);return parent?[{...entry(op),name:op.name,parent}]:[];
  });
}
