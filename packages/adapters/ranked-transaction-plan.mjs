/** Candidate internal plan for independently selected transaction roles.
 * This is not a public command grammar and cannot authorize or execute a
 * mutation. The eventual command binder must prove the write grants and bind
 * the wire model, history creation, rollback and serializable retry.
 */
import {rankedIdentitySelection} from "./selected-read.mjs";
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {integerBinaryRange,compileIntegerBinary,compileIntegerConditional} from "./integer-expression.mjs";
import {bindIntegerAssignment} from "./integer-effect.mjs";
import {bindRowAssignment} from "./row-effect.mjs";
import {planEffectOrder} from "./effect-composition.mjs";
const fail=x=>{throw Error("Unsupported ranked transaction: "+x);};
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===keys;
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=x=>{if(!id(x))fail("identifier");return '"'+snake(x)+'"';};
// Conditions on patterned fields admit only finite literal alternatives.
// Do not execute arbitrary regexes from a supplied IR.
const literalPatternContains=(pattern,value)=>{
 const match=typeof pattern==="string"&&/^\^\(([A-Za-z0-9_-]{1,32}(?:\|[A-Za-z0-9_-]{1,32}){1,15})\)\$/.exec(pattern);
 return !!match&&match[1].split("|").includes(value);
};
const plain=f=>f&&f.required===true&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.assignedReviewer&&
 !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
const identity=e=>{const f=e?.fields.find(x=>x.name===e.publicIdentity);if(!plain(f)||f.type!=="string"||!f.unique||f.reference||!id(f.name))fail("identity");return f;};
const unique=(e,fields)=>fields.length===1&&e.fields.some(f=>f.name===fields[0]&&f.unique===true)||
 Array.isArray(e.uniqueTogether)&&e.uniqueTogether.length===fields.length&&fields.every(f=>e.uniqueTogether.includes(f));
// Exact decimal transport -> minor units. Reject rounding, exponent notation,
// overprecision and unsafe Number values. The existing integer effect range
// analysis is reused, rather than introducing a second arithmetic engine.
export function exactMinorUnits(value,precision,scale){
 if(!Number.isInteger(precision)||precision<1||precision>24||!Number.isInteger(scale)||scale<0||scale>precision||
 typeof value!=="string"||value.length>precision+scale+3||! /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value))fail("exact decimal");
 const negative=value.startsWith("-"),[whole,fraction=""]=value.replace(/^-/,"").split(".");
 if((whole==="0"?0:whole.length)>precision-scale||fraction.length>scale)fail("decimal precision");
 const n=BigInt(whole+fraction.padEnd(scale,"0"));
 return negative?-n:n;
}
function decimalBounds(f){
 if(!plain(f)||f.reference||f.unique||f.fixedInitial||f.serverTimestamp||f.requiredWhen||f.forbidWhen||f.greaterThanField||f.afterField)fail("effect destination");
 if(f.type==="int32"){
  const min=f.min??-2147483648,max=f.max??2147483647;
  if(!Number.isInteger(min)||!Number.isInteger(max)||min< -2147483648||max>2147483647||min>max)fail("int32 bounds");
  return {precision:10,scale:0,lo:BigInt(min),hi:BigInt(max)};
 }
 const d=f.decimal;
 if(f.type!=="decimal"||!d||d.min===undefined||d.max===undefined)fail("bounded exact decimal");
 const lo=exactMinorUnits(d.min,d.precision,d.scale),hi=exactMinorUnits(d.max,d.precision,d.scale);
 if(lo>hi)fail("decimal bounds");
 return {precision:d.precision,scale:d.scale,lo,hi};
}
// Closed opt-in adjustment: if the post-decrement value falls below a
// declared floor, add a fixed positive offset. Both branches share the
// existing exact integer expression kernel and final transactional guard.
// SQL operands are planner-owned column/parameter expressions.
export function conditionalAdjustment(target,amount,whenBelow,sqlField,sqlAmount){
 const current={type:"int",lo:target.lo,hi:target.hi,sql:sqlField};
 const delta={type:"int",lo:amount.lo,hi:amount.hi,sql:sqlAmount};
 const constant=n=>({type:"int",lo:BigInt(n),hi:BigInt(n),sql:String(n)});
 const remaining=compileIntegerBinary("sub",current,delta);
 return compileIntegerConditional("gte",remaining,constant(whenBelow.minimum),
  remaining,compileIntegerBinary("add",remaining,constant(whenBelow.add)));
}
export function rankedTransactionPlan(ir,spec){
 if(!exact(spec,Object.hasOwn(spec??{},"textEffects")?"effects,parameters,roles,textEffects":"effects,parameters,roles")||!Array.isArray(spec.roles)||spec.roles.length<2||spec.roles.length>8||
 !Array.isArray(spec.parameters)||spec.parameters.length>8||!Array.isArray(spec.effects)||spec.effects.length<1||spec.effects.length>24)fail("shape");
 const roles=new Map(),params=new Map(),reads=new Set(),writes=new Map();
 const find=n=>ir.entities.find(e=>e.name===n);
 const field=(e,n)=>e.fields.find(f=>f.name===n);
 for(const r of spec.roles){
  const selected=Object.hasOwn(r??{},"alternatives");
  if(!exact(r,selected?"alias,alternatives,entity":"alias,entity,from")||!id(r.alias)||roles.has(r.alias)||!id(r.entity))fail("role");
  const e=find(r.entity),key=identity(e);
  assertNeutralScope(ir,[e]);
  reads.add(directReadGrant(ir,e,"transaction role"));
  if(selected){
   if(!Array.isArray(r.alternatives)||!r.alternatives.length||r.alternatives.length>4)fail("alternatives");
   const alternatives=r.alternatives.map(s=>{
    if(s.source!=="body"||!["only","lowerMedian"].includes(s.position))fail("position");
    if(s.position==="only"){
     // A single selected row is not proved by rank alone. Check uniqueness
     // in the actual root or a compound root/reference criterion.
     const names=s.criteria.map(c=>c.field);
     const local=names.filter(n=>!n.includes("."));
     const refs=[...new Set(names.filter(n=>n.includes(".")).map(n=>n.split(".")[0]))];
     for(const name of refs){
      const rf=field(e,name),target=find(rf?.reference?.target);
      const cols=names.filter(n=>n.startsWith(name+".")).map(n=>n.slice(name.length+1));
      if(!target||!unique(target,cols))fail("nonunique referenced criteria");
     }
     if(!unique(e,[...local,...refs]))fail("nonunique root criteria");
    }
    const plan=rankedIdentitySelection(ir,e.name,s);
    for(const p of plan.parameters){
     const k=r.alias+"."+p.name;
     if(params.has(k)&&JSON.stringify(params.get(k))!==JSON.stringify(p))fail("parameter drift");
     params.set(k,p);
    }
    for(const cap of plan.requiredReads)reads.add(cap);
    return plan;
   });
   const sets=alternatives.map(a=>a.parameters.map(p=>p.name).sort().join(","));
   if(new Set(sets).size!==sets.length)fail("ambiguous alternatives");
   roles.set(r.alias,{alias:r.alias,entity:e,key,alternatives});
  }else{
   if(!exact(r.from,"field,role")||!roles.has(r.from.role)||!id(r.from.field))fail("reference source");
   const source=roles.get(r.from.role),f=field(source.entity,r.from.field);
   if(!plain(f)||f.type!=="string"||f.reference?.target!==e.name||f.reference.onDelete!=="restrict")fail("unproven role reference");
   roles.set(r.alias,{alias:r.alias,entity:e,key,from:r.from,
    resolveSql:{nest:"SELECT "+q(f.name)+" AS identity FROM "+q(source.entity.name)+" WHERE "+q(source.key.name)+" = $1",
      spring:"SELECT "+q(f.name)+" AS identity FROM "+q(source.entity.name)+" WHERE "+q(source.key.name)+" = :identity"}});
  }
 }
 if([...roles.values()].filter(r=>r.alternatives).length<2)fail("independent role roots");
 const amounts=new Map();
 for(const p of spec.parameters){
  if(!exact(p,"max,min,name,precision,scale")||!id(p.name)||amounts.has(p.name))fail("amount parameter");
  const lo=exactMinorUnits(p.min,p.precision,p.scale),hi=exactMinorUnits(p.max,p.precision,p.scale);
  if(lo<=0n||lo>hi)fail("positive bounded amount");
  amounts.set(p.name,{...p,lo,hi});
 }
 const destinations=new Set();
 for(const e of spec.effects){
  if(!exact(e,Object.hasOwn(e??{},"whenBelow")?"amount,direction,field,role,whenBelow":"amount,direction,field,role")||!roles.has(e.role)||!id(e.field)||!["add","sub"].includes(e.direction))fail("effect");
  const role=roles.get(e.role),f=field(role.entity,e.field),target=decimalBounds(f);
  // A physical field may be written only once, even if two roles can resolve
  // to the same row. No alias-based bypass of the conflict rule.
  const key=snake(role.entity.name)+"."+snake(e.field);
  if(destinations.has(key))fail("overlapping physical effect");
  destinations.add(key);
  let amount;
  if(exact(e.amount,"parameter")&&amounts.has(e.amount.parameter))amount=amounts.get(e.amount.parameter);
  else if(exact(e.amount,"one")&&e.amount.one===true)amount={scale:0,lo:1n,hi:1n};
  else fail("effect amount");
  if(target.scale!==amount.scale)fail("scale mismatch");
  const conditional=Object.hasOwn(e,"whenBelow");
  if(conditional&&(!exact(e.whenBelow,"add,minimum")||e.direction!=="sub"||f.type!=="int32"||
    target.scale!==0||!Number.isInteger(e.whenBelow.minimum)||!Number.isInteger(e.whenBelow.add)||
    e.whenBelow.minimum<0||e.whenBelow.minimum>2147483647||e.whenBelow.add<1||e.whenBelow.add>2147483647||
    BigInt(e.whenBelow.minimum)<target.lo||BigInt(e.whenBelow.minimum)>target.hi))fail("conditional integer adjustment");
  const value=conditional?conditionalAdjustment(target,amount,e.whenBelow,q(e.field),"$2"):
    integerBinaryRange(e.direction,{type:"int",lo:target.lo,hi:target.hi},{type:"int",lo:amount.lo,hi:amount.hi});
  const effect=bindIntegerAssignment({resource:role.entity.name,field:e.field,target:{type:"int",lo:target.lo,hi:target.hi},value});
  const a=writes.get(e.role)??[];
  a.push({field:e.field,scale:target.scale,amount:e.amount,direction:e.direction,effect,
    ...(conditional?{whenBelow:{...e.whenBelow},target:{lo:target.lo.toString(),hi:target.hi.toString()},amountBounds:{lo:amount.lo.toString(),hi:amount.hi.toString()}}:{})});
  writes.set(e.role,a);
 }
 // Conditional bounded prepend: fields from already locked roles and exact
 // amounts only. No expression language, user SQL, or implicit string coercion.
 const textEffects=spec.textEffects??[];
 if(!Array.isArray(textEffects)||textEffects.length>4)fail("text effects");
 const textDestinations=new Set();
 for(const e of textEffects){
  if(!exact(e,"field,maxLength,parts,role,when")||!roles.has(e.role)||!writes.has(e.role)||!id(e.field)||
     !Array.isArray(e.parts)||e.parts.length<1||e.parts.length>8||
     !exact(e.when,"equals,field")||!id(e.when.field)||typeof e.when.equals!=="string"||! /^[A-Za-z0-9_-]{1,32}$/.test(e.when.equals))fail("conditional text shape");
  const role=roles.get(e.role),f=field(role.entity,e.field),cond=field(role.entity,e.when.field);
  const dest=snake(role.entity.name)+"."+snake(e.field);
  if(destinations.has(dest)||textDestinations.has(dest)||!plain(f)||f.type!=="string"||f.reference||f.unique||f.choices||f.pattern||f.fixedInitial||f.serverTimestamp||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||
    !Number.isInteger(e.maxLength)||e.maxLength<1||e.maxLength>500||f.maxLength!==e.maxLength||(f.minLength??0)>1||
    !plain(cond)||cond.type!=="string"||cond.reference||cond.name===f.name||
    e.when.equals.length<(cond.minLength??0)||e.when.equals.length>(cond.maxLength??255)||
    cond.choices&&!cond.choices.some(x=>x.value===e.when.equals)||
    cond.pattern!==undefined&&!literalPatternContains(cond.pattern,e.when.equals)||
    destinations.has(snake(role.entity.name)+"."+snake(cond.name)))fail("conditional text field");
  textDestinations.add(dest);
 }
 const textUpdates=textEffects.map(e=>{
  const role=roles.get(e.role),condition=field(role.entity,e.when.field);
  if(textDestinations.has(snake(role.entity.name)+"."+snake(condition.name)))fail("mutable text condition");
  const bindings=[{role:e.role}],parts=[];
  for(const part of e.parts){
   if(exact(part,"field,role")&&roles.has(part.role)&&id(part.field)){
    const source=roles.get(part.role),f=field(source.entity,part.field),key=snake(source.entity.name)+"."+snake(part.field);
    if(!plain(f)||!["string","int32"].includes(f.type)||f.reference||destinations.has(key)||textDestinations.has(key))fail("mutable or unsupported text source");
    bindings.push({role:part.role});
    parts.push("(SELECT "+q(f.name)+"::text FROM "+q(source.entity.name)+" WHERE "+q(source.key.name)+" = $"+bindings.length+")");
   }else if(exact(part,"parameter")&&amounts.has(part.parameter)){
    const a=amounts.get(part.parameter);bindings.push({parameter:part.parameter});
    parts.push("CAST($"+bindings.length+" AS numeric("+a.precision+","+a.scale+"))::text");
   }else fail("text source");
  }
  const col=q(e.field),conditionColumn=q(e.when.field);
  // Strict concatenation: a missing source cannot be silently skipped.
  const prefix=parts.join(" || ' ' || ")+" || ' | '";
  const sql="UPDATE "+q(role.entity.name)+" SET "+col+" = CASE WHEN "+conditionColumn+" = '"+e.when.equals+"' THEN left("+prefix+" || "+col+","+e.maxLength+") ELSE "+col+" END WHERE "+q(role.key.name)+" = $1 RETURNING "+col;
  return {role:e.role,entity:role.entity.name,fields:[{field:e.field}],bindings,nest:sql,effect:bindRowAssignment({resource:role.entity.name,fields:[e.field],source:"bound-values"})};
 });
 const writePlan=planEffectOrder([...writes].map(([alias,fields])=>({id:alias,after:[],effect:bindRowAssignment({resource:roles.get(alias).entity.name,fields:fields.map(f=>f.field),source:"bound-values"})})));
 // One lock query per physical table, using a caller-provided array of the
 // resolved keys. PostgreSQL, not JS locale collation, orders identities.
 const locks=new Map();
 for(const r of roles.values()){
  const table=q(r.entity.name);
  if(!locks.has(table))locks.set(table,{entity:r.entity.name,roles:[],key:r.key.name,
   nest:"SELECT "+q(r.key.name)+" AS identity FROM "+table+" WHERE "+q(r.key.name)+" = ANY($1::text[]) ORDER BY "+q(r.key.name)+' COLLATE "C" FOR UPDATE',
   spring:"SELECT "+q(r.key.name)+" AS identity FROM "+table+" WHERE "+q(r.key.name)+" = ANY(CAST(:keys AS text[])) ORDER BY "+q(r.key.name)+' COLLATE "C" FOR UPDATE'});
  locks.get(table).roles.push(r.alias);
 }
 const updates=writePlan.steps.map(step=>{
  const role=roles.get(step.id),fields=writes.get(step.id);
  const build=placeholder=>{
   const values=fields.map((f,i)=>{
    const col=q(f.field),arg=placeholder(i+1);
    const bounds=x=>({lo:BigInt(x.lo),hi:BigInt(x.hi)});
    const expr=f.whenBelow?conditionalAdjustment(bounds(f.target),bounds(f.amountBounds),f.whenBelow,col,arg).sql:
      col+" "+(f.direction==="add"?"+":"-")+" "+arg+"::numeric";
    return {column:col,expr,scale:f.scale,range:f.effect.invariant};
   });
   const guard=values.map(v=>{const factor="1000000000000000000000000".slice(0,v.scale+1);return "("+v.expr+") * "+factor+" BETWEEN "+v.range.min+" AND "+v.range.max;}).join(" AND ");
   return "UPDATE "+q(role.entity.name)+" SET "+values.map(v=>v.column+" = "+v.expr).join(",")+" WHERE "+q(role.key.name)+" = "+placeholder(0)+" AND "+guard+" RETURNING "+values.map(v=>v.column+"::text AS "+v.column).join(",");
  };
  return {role:step.id,entity:role.entity.name,fields, nest:build(i=>"$"+(i+1)),spring:build(i=>i===0?":identity":":delta"+i)};
 });
 return {profile:"ranked-transaction-candidate/v1",roles:[...roles.values()].map(({entity,key,...r})=>({...r,entity:entity.name,key:key.name})),
  requiredReads:[...reads].sort(),parameters:[...amounts.values()].map(({lo,hi,...p})=>p),
  locks:[...locks].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,v])=>v),updates,textUpdates,
  transaction:{isolation:"serializable",retry:"entire-transaction",lockOrder:"physical-table-then-identity-C",zeroUpdatedRows:409,rollback:"all-effects"},
  // No execution authority is issued by this planner.
  pending:["command-write-authority","wire-binding","authored-row-create","runtime-transaction"]};
}
