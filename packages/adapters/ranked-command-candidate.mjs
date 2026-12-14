/** Internal candidate: authored-row creation and authority binding.
 * Registered as a bounded rankedTransaction profile. Only a declared
 * operation with explicit read AND write grants is admitted.
 */
import {rankedTransactionPlan,exactMinorUnits} from "./ranked-transaction-plan.mjs";
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {bindRowCreate} from "./row-effect.mjs";
const fail=x=>{throw Error("Unsupported ranked command: "+x);};
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(",")===keys;
const q=x=>{if(!id(x))fail("identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const grant=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(x)&&x!=="public"&&!/\.(tenant|checked)$/.test(x);
const ordinary=e=>e&&!e.versioned&&!e.versionedBy&&!e.view&&!e.referenceTogether&&!e.uniqueWhen&&!e.nonOverlapping&&!e.maxCardinality;
const plain=f=>f&&f.required===true&&!f.nullable&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.ownerManaged&&!f.readCapability&&!f.assignedReviewer;
const wire=f=>f.type==="decimal"?q(f.name)+"::text":f.type==="utcDateTime"?"to_char("+q(f.name)+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')":q(f.name);
function projection(e,names=e.fields.map(f=>f.name)){
 if(!ordinary(e)||!e.fields.length||e.fields.length>32||e.fields.some(f=>!plain(f)||!id(f.name)||!["string","int32","decimal","utcDateTime"].includes(f.type)))fail("response projection");
 if(!Array.isArray(names)||!names.length||new Set(names).size!==names.length||names.some(n=>!e.fields.some(f=>f.name===n)))fail("response fields");
 return "jsonb_build_object("+names.map(n=>e.fields.find(f=>f.name===n)).flatMap(f=>["'"+f.name+"'",wire(f)]).join(",")+") AS result";
}
export function bindRankedCommand(ir,name){
 const ops=ir.operations.filter(o=>o.name===name);
 if(ops.length!==1)fail("declared command");
 const op=ops[0],b=op.behavior;
 if(!id(name)||op.method!=="POST"||!/^\/[A-Za-z0-9_/-]+$/.test(op.path)||typeof op.request!=="string"||
 !grant(op.capability)||!exact(b,"kind,spec")||b.kind!=="rankedTransaction"||
 ![200,400,401,403,404,409].every(s=>op.statuses?.includes(s)))fail("command operation");
 const spec=b.spec;
 if(!exact(spec,Object.hasOwn(spec??{},"wire")?"create,result,selection,wire":"create,result,selection")||!exact(spec.create,Object.hasOwn(spec.create??{},"serverOwned")?"entity,fields,serverOwned":"entity,fields")||!exact(spec.result,Object.hasOwn(spec.result??{},"fields")?"createdKey,fields,role,roleKey":"createdKey,role,roleKey")||
 !id(spec.result.createdKey)||!id(spec.result.roleKey)||spec.result.createdKey===spec.result.roleKey)fail("command descriptor");
 const plan=rankedTransactionPlan(ir,spec.selection),entity=n=>ir.entities.find(e=>e.name===n);
 const resultRole=plan.roles.find(r=>r.alias===spec.result.role);
 if(!resultRole||resultRole.entity!==op.entity)fail("response anchor");
 const created=entity(spec.create.entity);
 if(!ordinary(created)||plan.roles.some(r=>r.entity===created.name))fail("independent authored row");
 assertNeutralScope(ir,[created]);
 const serverOwned=spec.create.serverOwned===true;
 if(Object.hasOwn(spec.create,"serverOwned")&&!serverOwned)fail("server-owned flag");
 if(serverOwned){
  // Only the checked ranked command may author this entity. Reject any
  // ordinary endpoint or unreviewed indirect mutation family, not just POST.
  const allowed=new Set(["create","get","listPage","selectOne","windowedDistinctAggregate","health","rankedTransaction","rankedCollectionTransaction","partitionedPendingJob"]);
  if(ir.operations.some(o=>!allowed.has(o.behavior?.kind)||o.behavior?.kind==="create"&&!exact(o.behavior,"kind")||o.entity===created.name&&!["get","listPage"].includes(o.behavior?.kind)||
    o!==op&&o.behavior?.kind==="rankedTransaction"&&(o.behavior.spec?.create?.entity===created.name||o.behavior.spec?.selection?.roles?.some(r=>r.entity===created.name))||
    o.behavior?.kind==="rankedCollectionTransaction"&&(o.behavior.spec?.create?.some(r=>r.entity===created.name)||o.behavior.spec?.transaction?.sequence?.entity===created.name||o.behavior.spec?.transaction?.roots?.some(r=>r.entity===created.name)||o.behavior.spec?.transaction?.collection?.selections?.some(r=>r.entity===created.name))))fail("server-owned history authority");
 }
 const reads=new Set([...plan.requiredReads,directReadGrant(ir,created,"authored row")]);
 const writes=new Set();
 // Explicit candidate policy: require the actual ordinary writer grant of
 // every destination, not merely the new operation's capability. This is a
 // conservative prerequisite, not a grant to bypass existing CRUD policies.
 for(const n of [...new Set([...plan.updates.map(u=>u.entity),created.name])]){
  const e=entity(n);
  if(!ordinary(e))fail("write entity policy");
  if(n===created.name&&serverOwned)continue;
  const writers=ir.operations.filter(o=>o.entity===n&&o.behavior?.kind==="create");
  if(writers.length!==1||writers[0].method!=="POST"||!grant(writers[0].capability)||
     Object.keys(writers[0].behavior).join(",")!=="kind"||writers[0].responseMapping)fail("ordinary write grant "+n);
  const writer=writers[0].capability;
  if(reads.has(writer)||writer===op.capability)fail("independent command and write authority");
  writes.add(writer);
  for(const u of [...plan.updates,...plan.textUpdates].filter(x=>x.entity===n))if(u.fields.some(f=>e.uniqueTogether?.includes(f.field)||e.fields.some(x=>x.afterField===f.field||x.greaterThanField===f.field||x.requiredWhen?.field===f.field||x.forbidWhen?.field===f.field)))fail("integrity-dependent assignment");
 }
 if(reads.has(op.capability))fail("independent command authority");
 if(!Array.isArray(spec.create.fields)||spec.create.fields.length!==created.fields.length||
 new Set(spec.create.fields.map(f=>f.field)).size!==created.fields.length)fail("complete authored row");
 const bindings=[],columns=[],values=[];
 let uuid=0,clock=0;
 for(const item of spec.create.fields){
  if(!exact(item,"field,value")||!id(item.field))fail("creation field");
  const f=created.fields.find(f=>f.name===item.field),v=item.value;
  if(!plain(f)||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||f.fixedInitial||f.pattern||f.choices)fail("creation field policy");
  columns.push(q(f.name));
  if(exact(v,"kind")&&v.kind==="uuid"){
   if(f.name!==created.publicIdentity||f.type!=="string"||!f.unique||f.reference||(f.minLength??0)>36||(f.maxLength??255)<36||++uuid!==1)fail("generated identity");
   values.push("gen_random_uuid()::text");
  }else if(exact(v,"kind")&&v.kind==="transactionTime"){
   if(f.type!=="utcDateTime"||f.reference||f.unique||++clock!==1)fail("transaction timestamp");
   values.push("transaction_timestamp()");
  }else if(exact(v,"kind,role")&&v.kind==="role"){
   const role=plan.roles.find(r=>r.alias===v.role);
   if(!role||f.type!=="string"||f.reference?.target!==role.entity||f.reference.onDelete!=="restrict"||f.unique)fail("creation reference");
   const k=entity(role.entity).fields.find(x=>x.name===role.key);
   if((f.minLength??0)>(k.minLength??0)||(f.maxLength??255)<(k.maxLength??255))fail("reference bounds");
   bindings.push(v);values.push("$"+bindings.length);
  }else if(exact(v,"kind,parameter")&&v.kind==="parameter"){
   const p=plan.parameters.find(p=>p.name===v.parameter),d=f.decimal;
   if(!p||f.type!=="decimal"||!d||d.scale!==p.scale||f.unique||f.reference||
     exactMinorUnits(p.min,p.precision,p.scale)<exactMinorUnits(d.min,d.precision,d.scale)||
     exactMinorUnits(p.max,p.precision,p.scale)>exactMinorUnits(d.max,d.precision,d.scale))fail("creation amount");
   bindings.push(v);values.push("$"+bindings.length+"::numeric");
  }else fail("creation binding");
 }
 if(uuid!==1||clock!==1)fail("authored identity and time");
 const effect=bindRowCreate({resource:created.name,fields:spec.create.fields.map(f=>f.field),source:"bound-values",maxRows:1});
 const sql="INSERT INTO "+q(created.name)+" ("+columns.join(",")+") VALUES ("+values.join(",")+") RETURNING "+projection(created);
 const resultEntity=entity(resultRole.entity);
 return {...plan,profile:"ranked-command-candidate/v1",name,capability:op.capability,
  requiredReads:[...reads].sort(),requiredWrites:[...writes].sort(),
  requiredCapabilities:[...new Set([op.capability,...reads,...writes])].sort(),
  create:{entity:created.name,serverOwned,bindings,effect,nest:sql},
  result:{...spec.result,fields:spec.result.fields??resultEntity.fields.map(f=>f.name),nest:"SELECT "+projection(resultEntity,spec.result.fields)+" FROM "+q(resultEntity.name)+" WHERE "+q(resultRole.key)+" = $1"},
  pending:["wire-binding","generated-runtimes","real-database-acceptance"]};
}
