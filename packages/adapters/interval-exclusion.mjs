/**
 * Portable semantic binding for a partitioned non-overlap invariant.
 * PostgreSQL exclusion arbitrates concurrent inserts; no check-then-write race.
 * This initial profile deliberately excludes alternate writers and scoped auth.
 */
const name=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(n);
const snake=n=>{if(!name(n))throw Error("Unsafe interval identifier");return n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const plain=f=>f&&f.required===true&&f.nullable===false&&f.unique===false&&
 !f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&
 !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&
 !f.requiredWhen&&!f.forbidWhen&&!f.afterField;
const bound=f=>Number.isInteger(f.min)&&Number.isInteger(f.max)&&
 f.min>=-2147483648&&f.max<=2147483647&&f.min<=f.max;
export function intervalExclusionSql(ir){
 const entities=ir.entities??[],rules=entities.filter(e=>e.nonOverlapping!==undefined);
 if(!rules.length)return [];
 const ops=ir.operations??[];
 if(entities.some(e=>e.recipientIdentity||e.overdueAlert||e.fields.some(f=>f.ownerManaged||f.readCapability))||
    ops.some(o=>!["create","get","listPage","delete","health"].includes(o.behavior?.kind)||
      Object.keys(o.behavior).length!==1||typeof o.capability!=="string"||
      (o.behavior.kind!=="health"&&o.capability==="public")||
      o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))
   throw Error("Unsupported mixed interval write/authorization profile");
 const sql=["CREATE EXTENSION IF NOT EXISTS btree_gist;"];
 for(const entity of rules){
  const rule=entity.nonOverlapping,fields=entity.fields;
  if(!rule||Object.getPrototypeOf(rule)!==Object.prototype||
     Object.keys(rule).sort().join(",")!=="endExclusive,partition,start"||
     !Array.isArray(rule.partition)||rule.partition.length<1||rule.partition.length>2)
    throw Error("Invalid interval shape");
  const names=[...rule.partition,rule.start,rule.endExclusive];
  if(names.some(n=>!name(n)||n===entity.publicIdentity)||
     new Set(names.map(snake)).size!==names.length)throw Error("Invalid interval fields");
  const find=n=>fields.find(f=>f.name===n);
  const keys=rule.partition.map(find),start=find(rule.start),end=find(rule.endExclusive);
  if(keys.some(f=>!plain(f)||f.type!=="string"||f.greaterThanField||
     (!f.choices&&(!Number.isInteger(f.minLength)||f.minLength<1||!Number.isInteger(f.maxLength)||f.maxLength>120||f.minLength>f.maxLength)))||
     !plain(start)||!plain(end)||start.type!=="int32"||end.type!=="int32"||
     !bound(start)||!bound(end)||start.reference||end.reference||start.greaterThanField||
     end.greaterThanField!==start.name||entity.uniqueWhen)
    throw Error("Interval requires non-null persisted partition keys and bounded ordered integer endpoints");
  const creates=ops.filter(o=>o.entity===entity.name&&o.behavior.kind==="create");
  if(creates.length!==1||creates[0].method!=="POST"||
     ![201,400,401,403,409].every(n=>creates[0].statuses?.includes(n)))
    throw Error("Interval requires one protected create with conflict response");
  const table=snake(entity.name),constraint="ex_"+table+"_interval";
  if(constraint.length>63)throw Error("Interval constraint identifier too long");
  sql.push("ALTER TABLE "+table+" ADD CONSTRAINT "+constraint+
    " EXCLUDE USING gist ("+rule.partition.map(n=>snake(n)+" WITH =").join(",")+
    ",int4range("+snake(start.name)+","+snake(end.name)+",'[)') WITH &&);");
 }
 return sql;
}
