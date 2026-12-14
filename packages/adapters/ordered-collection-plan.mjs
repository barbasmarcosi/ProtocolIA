/** Candidate ordered collection of independently resolved rows. This is an
 * internal SQL plan, not an operation, permission, or transaction executor.
 * Callers must validate all input, resolve all occurrences, lock the complete
 * physical set together with other command roles, then apply each occurrence
 * in input order inside one SERIALIZABLE transaction. Never group arithmetic
 * by target: conditional transitions need the immediately preceding state.
 */
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {compileIntegerBinary,compileIntegerConditional} from "./integer-expression.mjs";
import {bindIntegerAssignment} from "./integer-effect.mjs";
import {bindRowAssignment} from "./row-effect.mjs";
const fail=x=>{throw Error("Unsupported ordered collection: "+x);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(",")===keys;
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=x=>{if(!id(x))fail("identifier");return '"'+snake(x)+'"';};
const clean=f=>f&&f.required===true&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.assignedReviewer&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
const ordinary=e=>e&&!e.versioned&&!e.versionedBy&&!e.view&&!e.referenceTogether&&!e.uniqueWhen&&!e.nonOverlapping&&!e.maxCardinality;
function identity(e){const f=e?.fields.find(x=>x.name===e.publicIdentity);if(!ordinary(e)||!clean(f)||f.type!=="string"||!f.unique||f.reference||!id(f.name))fail("identity");return f;}
function integer(f){
 if(!clean(f)||f.type!=="int32"||f.reference)fail("integer field");
 const lo=f.min??-2147483648,hi=f.max??2147483647;
 if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo< -2147483648||hi>2147483647||lo>hi)fail("integer bounds");
 return {type:"int",lo:BigInt(lo),hi:BigInt(hi)};
}
export function orderedCollectionPlan(ir,spec){
 if(!exact(spec,"effects,entity,maxRows,minRows,selectors,values")||!id(spec.entity)||
 !Number.isInteger(spec.minRows)||!Number.isInteger(spec.maxRows)||spec.minRows<1||spec.maxRows>100||spec.minRows>spec.maxRows||
 !Array.isArray(spec.selectors)||spec.selectors.length<1||spec.selectors.length>4||
 !Array.isArray(spec.values)||spec.values.length<1||spec.values.length>8||
 !Array.isArray(spec.effects)||spec.effects.length<1||spec.effects.length>8)fail("shape");
 const entity=ir.entities.find(e=>e.name===spec.entity),key=identity(entity),find=n=>entity.fields.find(f=>f.name===n);
 const names=new Set(),selectionFields=new Set(),refs=new Map(),parameters=[],numeric=new Map();
 const input=n=>{if(!id(n)||names.has(n))fail("input field");names.add(n);};
 for(const s of spec.selectors){
  if(!exact(s,"field,input")||!id(s.field)||selectionFields.has(s.field))fail("selector");
  input(s.input);selectionFields.add(s.field);
  const f=find(s.field);
  if(!clean(f)||f.type!=="string"||!f.reference||f.reference.onDelete!=="restrict")fail("required reference selector");
  const e=ir.entities.find(x=>x.name===f.reference.target),k=identity(e);
  if(e===entity||f.pattern||f.choices||k.pattern||k.choices)fail("selector policy");
  const minLength=Math.max(f.minLength??0,k.minLength??0),maxLength=Math.min(f.maxLength??255,k.maxLength??255);
  if(!Number.isInteger(minLength)||!Number.isInteger(maxLength)||minLength<1||minLength>maxLength||maxLength>255)fail("selector bounds");
  refs.set(s.field,{entity:e,key:k,field:f,input:s.input});
  parameters.push({name:s.input,type:"string",minLength,maxLength});
 }
 const selected=[...selectionFields];
 if(!(selected.length===1&&find(selected[0]).unique===true)&&
   !(Array.isArray(entity.uniqueTogether)&&entity.uniqueTogether.length===selected.length&&selected.every(n=>entity.uniqueTogether.includes(n))))fail("unproven unique target");
 for(const p of spec.values){
  if(!exact(p,"max,min,name")||!Number.isInteger(p.min)||!Number.isInteger(p.max)||p.min< -2147483648||p.max>2147483647||p.min>p.max)fail("value bounds");
  input(p.name);parameters.push({name:p.name,type:"int32",min:p.min,max:p.max});numeric.set(p.name,{type:"int",lo:BigInt(p.min),hi:BigInt(p.max),sql:"$"+(numeric.size+2)});
 }
 const entities=[entity,...[...refs.values()].map(x=>x.entity)];
 assertNeutralScope(ir,entities);
 const requiredReads=[...new Set(entities.map(e=>directReadGrant(ir,e,"ordered collection")))].sort();
 let nodes=0;
 function expression(x,depth=0){
  if(depth>8||++nodes>96||!plain(x))fail("expression complexity");
  if(exact(x,"field,op")&&x.op==="field"&&id(x.field)){
   const f=find(x.field);return {...integer(f),sql:q(f.name)};
  }
  if(exact(x,"name,op")&&x.op==="input"&&numeric.has(x.name))return numeric.get(x.name);
  if(exact(x,"op,value")&&x.op==="integer"&&Number.isInteger(x.value)&&Math.abs(x.value)<=1000000000)
   return {type:"int",lo:BigInt(x.value),hi:BigInt(x.value),sql:String(x.value)};
  if(exact(x,"a,b,op")&&["add","sub","min","max"].includes(x.op))return compileIntegerBinary(x.op,expression(x.a,depth+1),expression(x.b,depth+1));
  if(exact(x,"a,b,else,op,predicate,then")&&x.op==="if"&&["eq","ne","gte","lte"].includes(x.predicate))
   return compileIntegerConditional(x.predicate,expression(x.a,depth+1),expression(x.b,depth+1),expression(x.then,depth+1),expression(x.else,depth+1));
  fail("expression");
 }
 const destinations=new Set(),effects=[];
 for(const e of spec.effects){
  if(!exact(e,"field,value")||!id(e.field)||destinations.has(snake(e.field)))fail("effect destination");
  const f=find(e.field),target=integer(f);
  if(f.unique||f.fixedInitial||f.serverTimestamp||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||entity.uniqueTogether?.includes(f.name)||
    entity.fields.some(x=>x.afterField===f.name||x.greaterThanField===f.name||x.requiredWhen?.field===f.name||x.forbidWhen?.field===f.name))fail("effect field policy");
  destinations.add(snake(e.field));
  const v=expression(e.value),effect=bindIntegerAssignment({resource:entity.name,field:f.name,target,value:v});
  effects.push({field:f.name,sql:v.sql,effect});
 }
 const fields=effects.map(e=>e.field);
 const assignment=bindRowAssignment({resource:entity.name,fields,source:"bound-values"});
 const guard=effects.map(e=>"("+e.sql+") BETWEEN "+e.effect.invariant.min+" AND "+e.effect.invariant.max).join(" AND ");
 // Resolution returns only ordinal and physical keys; no pre-lock mutable
 // values. Repeated composite keys deliberately produce repeated ordinals.
 const joins=spec.selectors.map(s=>"s."+q(s.field)+" = (r.value->>'"+s.input+"')").join(" AND ");
 const resolved=[{entity:entity.name,key:key.name,alias:"target_key",column:"s."+q(key.name)},...spec.selectors.map((s,i)=>({entity:refs.get(s.field).entity.name,key:refs.get(s.field).key.name,alias:"ref_"+i,column:"s."+q(s.field)}))];
 const resolve="SELECT r.ordinality::integer AS ordinal,"+resolved.map(x=>x.column+" AS "+x.alias).join(",")+" FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS r(value,ordinality) JOIN "+q(entity.name)+" s ON "+joins+" ORDER BY r.ordinality";
 const grouped=new Map();
 for(const r of resolved){
  const table=q(r.entity);
  if(!grouped.has(table))grouped.set(table,{entity:r.entity,key:r.key,aliases:[],nest:"SELECT "+q(r.key)+" AS identity FROM "+table+" WHERE "+q(r.key)+" = ANY($1::text[]) ORDER BY "+q(r.key)+' COLLATE "C" FOR UPDATE'});
  grouped.get(table).aliases.push(r.alias);
 }
 const update="UPDATE "+q(entity.name)+" SET "+effects.map(e=>q(e.field)+" = "+e.sql).join(",")+" WHERE "+q(key.name)+" = $1 AND "+guard+" RETURNING "+fields.map(f=>q(f)).join(",");
 return {profile:"ordered-collection-candidate/v1",entity:entity.name,key:key.name,minRows:spec.minRows,maxRows:spec.maxRows,parameters,
 requiredReads,resolve,identityColumns:resolved.map(({column,...r})=>r),locks:[...grouped].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,x])=>x),
 update:{nest:update,inputs:[...numeric.keys()],assignment,effects:effects.map(e=>e.effect)},
 transaction:{isolation:"serializable",retry:"entire-transaction",lockOrder:"physical-table-then-identity-C",occurrenceOrder:"input-ordinal",duplicateTargets:"sequential",onMissing:"reject-transaction",onViolation:"reject-transaction"},
 pending:["wire-binding","command-authority","merge-locks-with-root-roles","authored-rows","runtime"]};
}
export function validateOrderedRows(plan,rows){
 if(!Array.isArray(rows)||rows.length<plan.minRows||rows.length>plan.maxRows)fail("row count");
 return Array.from(rows,(row)=>{
  if(!exact(row,plan.parameters.map(p=>p.name).sort().join(",")))fail("row fields");
  for(const p of plan.parameters){
   const v=row[p.name];
   if(p.type==="string"){
    if(typeof v!=="string"||v.includes("\u0000")||[...v].length<p.minLength||[...v].length>p.maxLength)fail("text value");
   }else if(!Number.isInteger(v)||v<p.min||v>p.max)fail("integer value");
  }
  return {...row};
 });
}
// Checked identity resolution is a separate step before acquiring any
// command locks. A missing or duplicated occurrence cannot be ignored.
export function orderedResolvedKeys(plan,input,rows){
 if(!Array.isArray(rows)||rows.length!==input.length)fail("unresolved occurrence");
 const aliases=plan.identityColumns.map(x=>x.alias),keys=["ordinal",...aliases].sort().join(",");
 const seen=new Set();
 for(const row of rows){
  if(!exact(row,keys)||!Number.isInteger(row.ordinal)||row.ordinal<1||row.ordinal>input.length||seen.has(row.ordinal)||
     aliases.some(a=>typeof row[a]!=="string"||!row[a]))fail("invalid resolved occurrence");
  for(const [i,p] of plan.parameters.filter(p=>p.type==="string").entries())if(row["ref_"+i]!==input[row.ordinal-1][p.name])fail("resolved reference drift");
  seen.add(row.ordinal);
 }
 const ordered=[...rows].sort((a,b)=>a.ordinal-b.ordinal);
 return {occurrences:ordered.map(r=>({ordinal:r.ordinal,identity:r.target_key,inputs:plan.update.inputs.map(n=>input[r.ordinal-1][n])})),
 locks:plan.locks.map(l=>({entity:l.entity,key:l.key,nest:l.nest,identities:[...new Set(ordered.flatMap(r=>l.aliases.map(a=>r[a])))]}))};
}

// Merge root-role and collection locks before touching a row. Accept only
// identities from already-bound plans; derive the lock SQL again from IR.
// The executor must verify that each query returns the exact requested set.
export function mergeOrderedLockGroups(ir,groups){
 if(!Array.isArray(groups)||groups.length<1||groups.length>128)fail("lock groups");
 const merged=new Map();
 for(const g of groups){
  if(!plain(g)||!id(g.entity)||!id(g.key)||!Array.isArray(g.identities)||!g.identities.length||g.identities.length>808)fail("lock group shape");
  const e=ir.entities.find(x=>x.name===g.entity),k=identity(e);
  if(g.key!==k.name)fail("lock identity");
  const table=q(e.name);
  if(!merged.has(table))merged.set(table,{entity:e.name,key:k.name,ids:new Set()});
  const entry=merged.get(table);
  if(entry.entity!==e.name||entry.key!==k.name)fail("physical table alias");
  for(const v of g.identities){
   if(typeof v!=="string"||v.includes("\u0000")||[...v].length<(k.minLength??1)||[...v].length>(k.maxLength??255))fail("lock key bounds");
   entry.ids.add(v);
  }
  if(entry.ids.size>808)fail("lock group bound");
 }
 return [...merged].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([table,g])=>({entity:g.entity,key:g.key,identities:[...g.ids],
 nest:"SELECT "+q(g.key)+" AS identity FROM "+table+" WHERE "+q(g.key)+" = ANY($1::text[]) ORDER BY "+q(g.key)+' COLLATE "C" FOR UPDATE'}));
}
