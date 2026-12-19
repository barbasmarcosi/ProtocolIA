import {composedEntity,sharedEntity} from "./guarded-write.mjs";
// GEN-2: typed storage shared by both generated targets.
// A persisted boolean, a literal default stored when a create omits the
// property, and a public int32 identity assigned by a PostgreSQL identity
// column. The client can never supply that identity; a reference to it carries
// the same int32 type. The identity is unique and increasing in commit order of
// its sequence draws, but never promised gapless (a rolled-back insert keeps its
// number consumed).
// GEN-3: transitions and the declared transport forms (page/size, delete
// acknowledgment, body envelopes, per-operation projections and path binding)
// compose with an integer identity; audit, preconditions and respondWith do not.
// GEN-4: declared queries (parent paths and link filters) compose with it too.
// GEN-5: so does a "writes" owner composed with guarded writes.
const PLAIN_KINDS=new Set(["create","get","listPage","queryPage","patchFields","delete","transition","batch","compute","recompute","health"]);
const projectionOnly=m=>m===undefined||(m&&typeof m==="object"&&!Array.isArray(m)&&Object.keys(m).every(k=>["envelope","fields","count"].includes(k)));
const snake=s=>s.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();

export function serverIdentity(e){
  const f=e?.fields?.find(x=>x.name===e.publicIdentity);
  return f?.serverIdentity?f:undefined;
}
/** True when the public identity is a declared string or a database-assigned int32. */
export function supportedPublicIdentity(e){
  const f=e.fields.find(x=>x.name===e.publicIdentity);
  if(!f||!f.unique||!f.required||f.nullable)return false;
  if(f.type==="string")return !f.serverIdentity;
  return f.type==="int32"&&f.serverIdentity===true&&f.default===undefined&&f.min===undefined&&f.max===undefined;
}
/**
 * Entities with a database-assigned identity, or that reference one, are limited
 * to the plain resource behaviours whose identity handling is typed; every other
 * behaviour still assumes a string key and is refused instead of guessed.
 */
export function assertTypedStorage(ir){
  const integerTargets=new Set(ir.entities.filter(e=>serverIdentity(e)).map(e=>e.name));
  for(const e of ir.entities){
    for(const f of e.fields){
      if(f.type==="boolean"&&(f.unique||f.reference||f.choices||f.initial!==undefined||f.serverTimestamp!==undefined||f.min!==undefined||f.max!==undefined||f.name===e.publicIdentity))
        throw Error("Unsupported boolean field "+e.name+"."+f.name);
      if(f.serverIdentity&&f.name!==e.publicIdentity)throw Error("Server identity must be the public identity "+e.name+"."+f.name);
      if(f.default!==undefined&&!defaultFits(f))throw Error("Invalid declared default "+e.name+"."+f.name);
      if(f.reference&&integerTargets.has(f.reference.target)!==(f.type==="int32"))
        throw Error("Reference type must match the target identity "+e.name+"."+f.name);
    }
    const typed=integerTargets.has(e.name)||e.fields.some(f=>f.reference&&integerTargets.has(f.reference.target));
    if(!typed)continue;
    // F2: rows under shared access keep their grants unique per record and principal.
    const shared=sharedEntity(ir,e);
    if(e.account||e.managedIdentity||e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren||e.versioned||e.versionedBy||
       e.uniqueTogether&&!shared||e.uniqueWhen||e.maxCardinality||e.nonOverlapping||e.referenceTogether||e.deferred||e.overdueAlert||
       e.fields.some(f=>f.ownerManaged&&!composedEntity(ir,e)&&!shared||f.assignedReviewer||f.readCapability||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal))
      throw Error("Integer identity storage supports plain entities only "+e.name);
    for(const op of ir.operations.filter(o=>o.entity===e.name)){
      const k=op.behavior?.kind;
      if(!PLAIN_KINDS.has(k)||op.audit?.length||!projectionOnly(op.responseMapping)||op.precondition||op.respondWith)
        throw Error("Integer identity storage supports create/get/listPage/queryPage/patchFields/transition/delete only "+op.name);
    }
  }
  // No other behaviour may address a typed entity: they all read a string key.
  const typedNames=ir.entities.filter(e=>integerTargets.has(e.name)||e.fields.some(f=>f.reference&&integerTargets.has(f.reference.target))).map(e=>e.name);
  for(const op of ir.operations.filter(o=>!typedNames.includes(o.entity))){
    // GEN-4: a link filter names its link entity; parent-path.mjs checks it.
    const {entity:_,...rest}=op,text=JSON.stringify({...rest,behavior:{...rest.behavior,
      ...(rest.behavior?.filters?{filters:rest.behavior.filters.map(({link,...f})=>f)}:{})}});
    for(const t of typedNames)if(text.includes('"'+t+'"'))throw Error("Behaviour "+op.name+" cannot address integer identity storage "+t);
  }
}
function defaultFits(f){
  const d=f.default;
  if(f.required)return false;
  if(f.type==="boolean")return typeof d==="boolean";
  if(f.type==="int32")return Number.isInteger(d)&&d>=-2147483648&&d<=2147483647&&(f.min===undefined||d>=f.min)&&(f.max===undefined||d<=f.max);
  if(f.type==="string")return typeof d==="string"&&d.trim()!==""&&!/[\u0000-\u001f']/.test(d)&&(f.minLength===undefined||[...d].length>=f.minLength)&&
    (f.maxLength===undefined||[...d].length<=f.maxLength)&&(!f.choices||f.choices.some(c=>c.value===d));
  return false;
}
/** SQL column type for a typed-storage field, or undefined for the existing types. */
export function typedColumnSql(f){
  if(f.serverIdentity)return "INTEGER GENERATED ALWAYS AS IDENTITY";
  if(f.type==="boolean")return "BOOLEAN";
  return undefined;
}
/** The DEFAULT clause of a declared default (literal only, validated above). */
export function defaultSql(f){
  if(f.default===undefined)return "";
  if(!defaultFits(f))throw Error("Invalid declared default "+f.name);
  return " DEFAULT "+(typeof f.default==="string"?"'"+f.default+"'":String(f.default));
}
/** Path placeholders that carry an int32 identity and must parse as one before any SQL. */
export function integerPathParameters(ir,op){
  const e=ir.entities.find(x=>x.name===op.entity);
  const names=[...String(op.path).matchAll(/\{([^}]+)\}/g)].map(m=>m[1]);
  const bound=op.wire?.pathIdentity??e?.publicIdentity;
  return serverIdentity(e)&&names.includes(bound)?[bound]:[];
}
export {snake as typedStorageSnake};
