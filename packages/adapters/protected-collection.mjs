// S21 profile: one protected keyed root projection with a bounded reverse FK.
// It composes with any other operation of the contract; only policies that
// change row visibility of the root, the child or their referenced entities
// are refused, because a plain grant pair cannot express them.
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const grant=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(v)&&v!=="public"&&!/\.(tenant|checked)$/.test(v);
const fail=reason=>{throw Error("Unsupported protected collection: "+reason);};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(",")===keys;
const ident=v=>{if(!safe(v))fail("identifier");return '"'+v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const jsonKey=v=>{if(!safe(v))fail("wire key");return "'"+v+"'";};
const object=(fields,alias)=>"jsonb_build_object("+fields.flatMap(n=>[jsonKey(n),alias+"."+ident(n)]).join(",")+")";
// Field metadata that never changes who may see a row. Unknown keys fail
// closed so a future visibility policy cannot be bypassed by a collection.
const NEUTRAL_FIELD_KEYS=new Set(["name","type","required","nullable","unique","min","max","decimal","minLength","maxLength","pattern","choices",
 "requiredWhen","forbidWhen","afterField","greaterThanField","reference","initial","fixedInitial","serverTimestamp","computedSum","computedProduct",
 "computedRoundedProduct","computedDiscountedTotal","uiLabel","uiHelp","uiControl","uiSection","uiPlaceholder"]);
// Entity metadata limited to integrity invariants and presentation.
const NEUTRAL_ENTITY_KEYS=new Set(["name","publicIdentity","fields","maxCardinality","uniqueTogether","uniqueWhen","nonOverlapping","referenceTogether","view"]);
const neutral=e=>e&&Object.keys(e).every(k=>NEUTRAL_ENTITY_KEYS.has(k))&&Array.isArray(e.fields)&&e.fields.every(f=>f&&Object.keys(f).every(k=>NEUTRAL_FIELD_KEYS.has(k)));
const identity=e=>e.fields.find(f=>f.name===e.publicIdentity&&f.type==="string"&&f.required&&!f.nullable&&f.unique===true&&!f.reference);
// Projected values are plain required scalars; references, decimals, dates and
// optional values belong to later projection profiles.
const plain=f=>f&&["string","int32"].includes(f.type)&&f.required&&!f.nullable&&!f.reference&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
const projected=(e,fields,max)=>Array.isArray(fields)&&fields.length>0&&fields.length<=max&&new Set(fields).size===fields.length&&fields.every(n=>safe(n)&&plain(e.fields.find(f=>f.name===n)));
// Operations whose result exposes stored rows of their entity.
const ROW_READS=new Set(["get","listPage","queryPage","selectOne"]);
// Every entity reachable through references must be visibility neutral:
// ownership can be inherited through a reference (owner relation).
function reachable(ir,start){
 const seen=new Set(),todo=[...start];
 while(todo.length){
  const e=todo.pop();if(!e||seen.has(e))continue;seen.add(e);
  for(const f of e.fields??[])if(f.reference)todo.push(ir.entities.find(x=>x.name===f.reference.target)??null);
 }
 return seen;
}
// Visibility shared by every protected root projection: the given entities and
// all entities reachable from them must be neutral, with no tenant routing on
// them and no contextual (atomic command) authority in the contract.
export function assertNeutralScope(ir,entities){
 if([...reachable(ir,entities)].some(e=>!neutral(e)))fail("row, owner or field visibility policy");
 const names=entities.map(e=>e.name);
 if(ir.operations.some(o=>names.includes(o.entity)&&typeof o.capability==="string"&&/\.(tenant|checked)$/.test(o.capability))||
    ir.operations.some(o=>o.behavior?.atomicCommand!==undefined||["atomicCommand","atomicHistory"].includes(o.behavior?.kind)))fail("tenant or contextual authority");
}
// Grant of real direct reads (get/listPage) of an entity; every row-exposing
// read must use it, and direct reads carry no projection of their own.
export function directReadGrant(ir,e,label){
 const all=ir.operations.filter(o=>o.entity===e.name&&ROW_READS.has(o.behavior?.kind));
 const direct=all.filter(o=>["get","listPage"].includes(o.behavior.kind));
 if(!direct.length||all.some(o=>o.method!=="GET"||!grant(o.capability)||o.capability!==direct[0].capability)||
    direct.some(o=>o.responseMapping!==undefined&&o.responseMapping.collection?.order===undefined))fail(label+" read authority");
 return direct[0].capability;
}
// Root projection expression over alias s; fields are plain required scalars.
export function rootProjection(ir,op,extraKeys){
 const m=op.responseMapping,root=ir.entities.find(e=>e.name===op.entity);
 if(!m||!exact(m,["envelope","fields",...extraKeys].sort().join(","))||!safe(m.envelope)||!root||!identity(root)||!projected(root,m.fields,32))fail("root projection");
 return {root,envelope:m.envelope,expression:object(m.fields,"s")};
}
// Bounded ordered child collection of the root row aliased s.
export function collectionPart(ir,op,root,bind){
 const m=op.responseMapping,c=m.collection,child=ir.entities.find(e=>e.name===c?.child);
 if(!exact(c,bind?"child,fields,name,order,reference":"child,fields,name,order,reference,requiredRead")||
    !exact(c.order,"direction,field")||!["asc","desc"].includes(c.order.direction)||!safe(c.name)||
    !safe(c.child)||!safe(c.reference)||!safe(c.order.field)||!child||root===child||
    !identity(child)||!projected(child,c.fields,16)||m.fields.includes(c.name)||
    !c.fields.includes(c.order.field)||c.order.field===child.publicIdentity)fail("shape or ordering");
 const fk=child.fields.find(f=>f.name===c.reference),rule=child.maxCardinality;
 if(!fk||fk.type!=="string"||!fk.required||fk.nullable||fk.unique!==false||fk.reference?.target!==root.name||fk.reference.onDelete!=="restrict"||
    !exact(rule,"maximum,scope")||rule.scope!==fk.name||!Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>50)fail("relation or cardinality");
 assertNeutralScope(ir,[root,child]);
 if(ir.operations.some(o=>o.entity===child.name&&o.responseMapping?.collection!==undefined))fail("child read authority");
 // The child grant is derived from real child reads and must be unambiguous.
 const requiredRead=directReadGrant(ir,child,"child");
 if(!bind&&c.requiredRead!==requiredRead)fail("child grant drift");
 // Byte order keeps text ordering identical across database locales.
 const text=child.fields.find(f=>f.name===c.order.field).type==="string"?' COLLATE "C"':"";
 const sort="t."+ident(c.order.field)+text+(c.order.direction==="desc"?" DESC":" ASC")+",t."+ident(child.publicIdentity)+' COLLATE "C" ASC';
 const nested="(SELECT COALESCE(jsonb_agg("+object(c.fields,"t")+" ORDER BY "+sort+"),'[]'::jsonb) FROM "+ident(child.name)+" t WHERE t."+ident(fk.name)+" = s."+ident(root.publicIdentity)+")";
 return {requiredRead,name:c.name,nested,edge:{source:child.name,field:fk.name,target:root.name},child:child.name};
}
// Envelope expression: root projection, plus the collection when declared.
export function envelopeExpression(ir,op,bind){
 const withCollection=op.responseMapping?.collection!==undefined;
 const {root,envelope,expression}=rootProjection(ir,op,withCollection?["collection"]:[]);
 const part=withCollection?collectionPart(ir,op,root,bind):undefined;
 const body=part?expression+" || jsonb_build_object("+jsonKey(part.name)+","+part.nested+")":expression;
 return {root,part,sql:"jsonb_build_object("+jsonKey(envelope)+","+body+")"};
}
function profile(ir,op,bind){
 const {root,part,sql:envelope}=envelopeExpression(ir,op,bind);
 if(!part)fail("shape or ordering");
 if(op.method!=="GET"||op.behavior?.kind!=="get"||!exact(op.behavior,"kind")||op.request!==undefined||!grant(op.capability)||
    ![200,400,401,403,404].every(n=>op.statuses?.includes(n))||!op.path?.endsWith("/{"+root.publicIdentity+"}"))fail("keyed protected operation");
 const sql="SELECT "+envelope+"::text AS result FROM "+ident(root.name)+" s WHERE s."+ident(root.publicIdentity)+" = ";
 return {requiredRead:part.requiredRead,nest:sql+"$1",spring:sql+":key",edge:part.edge,child:part.child};
}
export function protectedCollectionPlans(ir){
 const plans=new Map();
 for(const op of ir.operations){
  const c=op.responseMapping?.collection;
  // A selected root (selectOne) is planned by selected-read.mjs.
  if(c===undefined||op.behavior?.kind==="selectOne"||(op.capability==="public"&&!Object.hasOwn(c??{},"order")&&!Object.hasOwn(c??{},"requiredRead")))continue;
  if(plans.has(op.name))fail("duplicate operation");
  plans.set(op.name,profile(ir,op,false));
 }
 return plans;
}
// The compiler derives the grant; contracts never supply an authority string.
export function bindProtectedCollections(ir){
 for(const op of ir.operations){
  const c=op.responseMapping?.collection;
  if(c?.order===undefined)continue;
  const root=ir.entities.find(e=>e.name===op.entity);
  if(!root)fail("root projection");
  c.requiredRead=collectionPart(ir,op,root,true).requiredRead;
 }
 return protectedCollectionPlans(ir);
}
