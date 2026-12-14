/**
 * A bounded relational invariant: a required local tuple must refer to the
 * same target row selected by an existing scalar identity FK. Not a join
 * projection; it preserves the source contract's supplied values.
 */
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(x);
function snake(x){
 if(!id(x))throw Error("Unsafe compound reference identifier");
 const n=x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 if(n.length>63)throw Error("Compound reference identifier too long");
 return n;
}
const quoted=x=>'"'+snake(x)+'"';
const plain=f=>f&&f.type==="string"&&f.required===true&&f.nullable===false&&
 Number.isInteger(f.minLength)&&f.minLength>=1&&Number.isInteger(f.maxLength)&&
 f.maxLength<=120&&f.minLength<=f.maxLength&&!f.choices&&!f.pattern&&
 !f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&
 !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&
 !f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
const constraint=n=>{if(n.length>63)throw Error("Compound reference constraint name too long");return '"'+n+'"';};
export function compoundReferenceSql(ir){
 const entities=ir.entities??[],rules=entities.filter(e=>e.referenceTogether!==undefined);
 if(!rules.length)return [];
 const ops=ir.operations??[],names=new Map(entities.map(e=>[e.name,e]));
 if(names.size!==entities.length||new Set(entities.map(e=>snake(e.name))).size!==entities.length||
    entities.some(e=>e.recipientIdentity||e.overdueAlert||e.uniqueWhen||e.fields.some(f=>f.ownerManaged||f.readCapability))||
    ops.some(o=>!["create","get","listPage","delete","health","patchFields","view","reset","importRecords","exportRecords"].includes(o.behavior?.kind)||
     Object.keys(o.behavior).some(k=>!(o.behavior.kind==="patchFields"?["kind","field","input"]:o.behavior.kind==="reset"?["kind","reset"]:["kind"]).includes(k))||
     typeof o.capability!=="string"||(o.behavior.kind!=="health"&&o.capability==="public")||
     o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))
  throw Error("Unsupported mixed compound reference write/authorization profile");
 const uniques=new Map(),fks=[],locked=new Map();
 const protect=(e,fields)=>{
  const set=locked.get(e.name)??new Set();
  fields.forEach(f=>set.add(f));locked.set(e.name,set);
 };
 for(const child of rules){
  const r=child.referenceTogether;
  if(!r||Object.getPrototypeOf(r)!==Object.prototype||
     !["local,remote,target","local,mode,remote,target"].includes(Object.keys(r).sort().join(","))||
     (Object.hasOwn(r,"mode")&&r.mode!=="derive")||
     !Array.isArray(r.local)||!Array.isArray(r.remote)||r.local.length<2||
     r.local.length>4||r.local.length!==r.remote.length||!id(r.target))
   throw Error("Invalid compound reference shape");
  const target=names.get(r.target);
  if(!target||target===child||r.remote[0]!==target.publicIdentity||
     r.local.some(n=>!id(n)||n===child.publicIdentity)||r.remote.some(n=>!id(n))||
     new Set(r.local.map(snake)).size!==r.local.length||
     new Set(r.remote.map(snake)).size!==r.remote.length)
   throw Error("Invalid compound reference fields or target");
  const a=r.local.map(n=>child.fields.find(f=>f.name===n));
  const b=r.remote.map(n=>target.fields.find(f=>f.name===n));
  if(a.some((f,i)=>!plain(f&&{...f,pattern:undefined})||!plain(b[i]&&{...b[i],pattern:undefined})||f.pattern!==b[i].pattern||f.unique!==false||
       f.minLength!==b[i].minLength||f.maxLength!==b[i].maxLength)||
     a[0].reference?.target!==target.name||a[0].reference.onDelete!=="restrict"||
     b[0].unique!==true||b.some(f=>f.reference)||
     a.slice(1).some(f=>f.reference)||b.slice(1).some(f=>f.unique!==false))
    throw Error("Compound reference requires compatible required scalar fields and a checked identity FK");
  for(const e of [child,target]){
   const creates=ops.filter(o=>o.entity===e.name&&o.behavior.kind==="create");
   if(creates.length!==1||creates[0].method!=="POST"||
      ![201,400,401,403,409].every(n=>creates[0].statuses?.includes(n)))
    throw Error("Compound reference requires protected ordinary create");
  }
  if(r.mode==="derive")derivePlan(ir,child);
  protect(child,r.local);protect(target,r.remote);
  const key=target.name+":"+r.remote.join(",");
  if(!uniques.has(key)){
   const uq=constraint("uq_"+snake(target.name)+"_ref_"+uniques.size);
   uniques.set(key,"ALTER TABLE "+quoted(target.name)+" ADD CONSTRAINT "+uq+
     " UNIQUE ("+r.remote.map(quoted).join(",")+");");
  }
  fks.push("ALTER TABLE "+quoted(child.name)+" ADD CONSTRAINT "+constraint("fk_"+snake(child.name)+"_tuple")+
    " FOREIGN KEY ("+r.local.map(quoted).join(",")+") REFERENCES "+quoted(target.name)+
    " ("+r.remote.map(quoted).join(",")+") ON UPDATE RESTRICT ON DELETE RESTRICT;");
 }
 if(ops.some(o=>o.behavior.kind==="patchFields"&&(!id(o.behavior.field)||!id(o.behavior.input)||locked.get(o.entity)?.has(o.behavior.field))))
  throw Error("Compound reference fields are immutable through the initial profile");
 for(const op of ops){
  if(op.behavior.kind==="reset"&&(!Array.isArray(op.behavior.reset?.assignments)||op.behavior.reset.assignments.some(a=>locked.get(op.entity)?.has(a.field))))throw Error("Reset cannot modify compound reference fields");
  if(op.behavior.kind==="importRecords"&&(rules.some(e=>e.name===op.entity)||!ops.some(o=>o.entity===op.entity&&o.behavior.kind==="create"&&o.capability===op.capability)))throw Error("Import requires ordinary source create authority");
 }
 return [...uniques.values(),...fks];
}

/** Bound source authority, identifiers and target fields; never caller SQL. */
function derivePlan(ir,child){
 const r=child.referenceTogether,target=ir.entities.find(e=>e.name===r.target);
 if(!target||target.referenceTogether?.mode==="derive")throw Error("Chained derived reference unsupported");
 const reads=ir.operations.filter(o=>o.entity===target.name&&["get","listPage"].includes(o.behavior.kind));
 if(reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||
    new Set(reads.map(o=>o.capability)).size!==1||reads[0].capability==="public")
  throw Error("Derived reference requires one explicit target read authority");
 const childReads=ir.operations.filter(o=>o.entity===child.name&&["get","listPage"].includes(o.behavior.kind));
 if(childReads.length!==2||new Set(childReads.map(o=>o.behavior.kind)).size!==2||
    childReads.some(o=>o.capability!==reads[0].capability))
  throw Error("Derived reference result must preserve target read authority");
 return {key:r.local[0],table:snake(target.name),identity:snake(r.remote[0]),
   readCapability:reads[0].capability,fields:r.local.slice(1),
   columns:r.remote.slice(1).map(snake)};
}
export function derivedReferencePlans(ir,api){
 const plans=new Map();
 const resolve=x=>{
  if(x?.$ref){
   const m=/^#\/components\/schemas\/([A-Za-z][A-Za-z0-9_]*)$/.exec(x.$ref);
   if(!m)throw Error("Unsupported derived reference wire");
   return api.components?.schemas?.[m[1]];
  }
  return x;
 };
 for(const child of ir.entities.filter(e=>e.referenceTogether?.mode==="derive")){
  const plan=derivePlan(ir,child);
  const op=ir.operations.find(o=>o.entity===child.name&&o.behavior.kind==="create");
  const body=api.paths?.[op.path]?.post?.requestBody;
  const dto=resolve(body?.content?.["application/json"]?.schema);
  const key=child.fields.find(f=>f.name===plan.key),prop=resolve(dto?.properties?.[plan.key]);
  if(!body?.required||dto?.type!=="object"||!dto.properties||!Array.isArray(dto.required)||
     plan.fields.some(n=>Object.hasOwn(dto.properties,n)||dto.required.includes(n))||
     dto.allOf||dto.anyOf||dto.oneOf||!dto.required.includes(plan.key)||
     prop?.type!=="string"||prop.minLength!==key.minLength||prop.maxLength!==key.maxLength)
   throw Error("Derived reference request wire mismatch");
  plans.set(child.name,plan);
 }
 return plans;
}
