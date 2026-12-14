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
// Wire form of a scalar column: decimals as exact text, timestamps in the
// engine's canonical UTC form, everything else as stored.
const wire=(f,column)=>f?.type==="decimal"?"("+column+")::text":
 f?.type==="utcDateTime"?"to_char("+column+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')":column;
// Keys listed in `omit` are optional properties of the published model: they
// are left out when null (S27) instead of being sent as JSON null.
const keyed=(pairs,omit=new Set())=>{
 const kept=pairs.filter(([k])=>!omit.has(k)),dropped=pairs.filter(([k])=>omit.has(k));
 const build=list=>"jsonb_build_object("+list.flatMap(([k,v])=>[jsonKey(k),v]).join(",")+")";
 return dropped.length?"("+build(kept)+" || jsonb_strip_nulls("+build(dropped)+"))":build(kept);
};
const object=(fields,alias,entity)=>"jsonb_build_object("+fields.flatMap(n=>[jsonKey(n),wire(entity?.fields.find(f=>f.name===n),alias+"."+ident(n))]).join(",")+")";
// Field metadata that never changes who may see a row. Unknown keys fail
// closed so a future visibility policy cannot be bypassed by a collection.
const NEUTRAL_FIELD_KEYS=new Set(["name","type","required","nullable","unique","min","max","decimal","minLength","maxLength","pattern","choices",
 "requiredWhen","forbidWhen","afterField","greaterThanField","reference","initial","fixedInitial","serverTimestamp","computedSum","computedProduct",
 "computedRoundedProduct","computedDiscountedTotal","uiLabel","uiHelp","uiControl","uiSection","uiPlaceholder"]);
// Entity metadata limited to integrity invariants and presentation.
const NEUTRAL_ENTITY_KEYS=new Set(["name","publicIdentity","fields","maxCardinality","uniqueTogether","uniqueWhen","nonOverlapping","referenceTogether","view","versioned","versionedBy"]);
const neutral=e=>e&&Object.keys(e).every(k=>NEUTRAL_ENTITY_KEYS.has(k))&&Array.isArray(e.fields)&&e.fields.every(f=>f&&Object.keys(f).every(k=>NEUTRAL_FIELD_KEYS.has(k)));
const identity=e=>e.fields.find(f=>f.name===e.publicIdentity&&f.type==="string"&&f.required&&!f.nullable&&f.unique===true&&!f.reference);
// Projected values are plain required scalars; references, decimals, dates and
// optional values belong to later projection profiles.
const plain=f=>f&&(["string","int32","utcDateTime"].includes(f.type)||f.type==="decimal"&&Number.isInteger(f.decimal?.scale))&&f.required&&!f.nullable&&!f.reference&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
// Nested leaves may be optional (JSON null) but never computed. A child's own
// reference value is a column its direct GET already returns under the same grant.
// Decimals are exact strings with the column's scale (never JSON numbers).
const leaf=f=>f&&(["string","int32","utcDateTime"].includes(f.type)||f.type==="decimal"&&Number.isInteger(f.decimal?.scale))&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
const projected=(e,fields,max)=>Array.isArray(fields)&&fields.length>0&&fields.length<=max&&new Set(fields).size===fields.length&&fields.every(n=>safe(n)&&plain(e.fields.find(f=>f.name===n)));
// Operations whose result exposes stored rows of their entity.
const ROW_READS=new Set(["get","listPage","queryPage","selectOne","view","windowedDistinctAggregate"]);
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
 // A read is a GET, or a selection whose criteria come from a POST body.
 const readMethod=o=>o.method==="GET"||o.method==="POST"&&(o.behavior?.kind==="windowedDistinctAggregate"||o.behavior?.kind==="selectOne"&&(o.behavior.alternatives??[o.behavior.select]).every(x=>x?.source==="body"));
 if(!direct.length||all.some(o=>!readMethod(o)||!grant(o.capability)||o.capability!==direct[0].capability)||
    direct.some(o=>o.responseMapping!==undefined&&o.responseMapping.collections===undefined&&o.responseMapping.aggregates===undefined)||
    all.some(o=>o.behavior.kind==="view"&&o.capability!==direct[0].capability))fail(label+" read authority");
 return direct[0].capability;
}
// Root projection expression over alias s; fields are plain required scalars.
export function rootProjection(ir,op,extraKeys){
 const m=op.responseMapping,root=ir.entities.find(e=>e.name===op.entity);
 if(!m||!exact(m,["envelope","fields",...extraKeys].sort().join(","))||!safe(m.envelope)||!root||!identity(root)||!projected(root,m.fields,32))fail("root projection");
 return {root,envelope:m.envelope,expression:object(m.fields,"s",root)};
}
// A child field path: "field" on the child, or "ref.field" through one
// required forward reference of the child (never back to the root). The wire
// key is the last segment.
function childPath(ir,child,root,path,via,alias="t"){
 const parts=typeof path==="string"?path.split("."):[];
 if(parts.length<1||parts.length>2||!parts.every(safe))fail("field path "+path);
 const text=(f,e)=>wire(f,e);
 if(parts.length===1){const f=child.fields.find(x=>x.name===parts[0]);if(!leaf(f))fail("field "+path);return {key:parts[0],field:f,expression:text(f,alias+"."+ident(f.name)),column:alias+"."+ident(f.name)};}
 const ref=child.fields.find(x=>x.name===parts[0]&&x.reference),target=ir.entities.find(e=>e.name===ref?.reference?.target);
 if(!ref||ref.name===via||!target||target===root||!ref.required||ref.nullable||ref.reference.onDelete!=="restrict"||!identity(target))fail("reference path "+path);
 const f=target.fields.find(x=>x.name===parts[1]);
 if(!leaf(f))fail("field "+path);
 const join=ident((alias==="t"?"g_":alias+"_g_")+ref.name),column=join+"."+ident(f.name);
 return {key:parts[1],field:f,ref,target,join,expression:text(f,column),column};
}
// FROM clause for one child scope with a LEFT JOIN per referenced target.
function childFrom(child,fk,root,paths,alias="t",parent="s"){
 const joins=[...new Map(paths.filter(x=>x.ref).map(x=>[x.ref.name,x])).values()]
  .map(x=>" JOIN "+ident(x.target.name)+" "+x.join+" ON "+x.join+"."+ident(x.target.publicIdentity)+" = "+alias+"."+ident(x.ref.name));
 return " FROM "+ident(child.name)+" "+alias+joins.join("")+" WHERE "+alias+"."+ident(fk.name)+" = "+parent+"."+ident(root.publicIdentity);
}
// Reverse FK from child to root bounded by a database maximum.
function boundedScope(child,root,reference,unbounded=false){
 const fk=child.fields.find(f=>f.name===reference),rule=child.maxCardinality;
 if(!fk||fk.type!=="string"||!fk.required||fk.nullable||fk.unique!==false||fk.reference?.target!==root.name||fk.reference.onDelete!=="restrict")fail("relation or cardinality");
 // Without a declared maximum a scope may only be read in explicit "all" mode.
 if(rule?.scope===fk.name&&exact(rule,"maximum,scope")&&Number.isInteger(rule.maximum)&&rule.maximum>=1)return {fk,maximum:rule.maximum};
 if(unbounded)return {fk,maximum:undefined};
 fail("relation or cardinality");
}
const grants=(ir,child,paths)=>[...new Set([directReadGrant(ir,child,"child"),...paths.filter(x=>x.target).map(x=>directReadGrant(ir,x.target,"related"))])].sort();
// One ordered child collection of the root row aliased s: bounded by the
// child's declared maximum (at most 50) or explicitly unbounded ("all").
export function collectionPart(ir,op,root,bind,c,parent="s",taken=op.responseMapping.fields,omit=new Set()){
 const child=ir.entities.find(e=>e.name===c?.child);
 const keys=["child","fields","name","order","reference",...(c&&Object.hasOwn(c,"mode")?["mode"]:[]),...(c&&Object.hasOwn(c,"relatedReads")?["relatedReads"]:[]),...(bind?[]:["requiredRead"])].sort().join(",");
 if(!exact(c,keys)||!exact(c.order,"direction,field")||!["asc","desc"].includes(c.order.direction)||!safe(c.name)||(c.mode!==undefined&&c.mode!=="all")||
    !safe(c.child)||!safe(c.reference)||!safe(c.order.field)||!child||root===child||!identity(child)||
    !Array.isArray(c.fields)||c.fields.length<1||c.fields.length>16||new Set(c.fields).size!==c.fields.length||taken.includes(c.name)||
    c.order.field===child.publicIdentity)fail("shape or ordering");
 const {fk,maximum}=boundedScope(child,root,c.reference,c.mode==="all");
 if(c.mode==="all"?maximum!==undefined:maximum>50)fail("relation or cardinality");
 const paths=c.fields.map(n=>childPath(ir,child,root,n,fk.name));
 if(new Set(paths.map(x=>x.key)).size!==paths.length)fail("duplicate wire key");
 // The scope reference may be published: it only repeats the parent's key,
 // which external models (S27) often carry in every row.
 // The order field is a required own field of the child; it need not be projected.
 const order=child.fields.find(f=>f.name===c.order.field);
 // Ordering by the scope reference is constant within a root: a misdeclaration.
 if(!order||!leaf(order)||!order.required||order.nullable||order.name===fk.name)fail("shape or ordering");
 assertNeutralScope(ir,[root,child,...paths.filter(x=>x.target).map(x=>x.target)]);
 if(ir.operations.some(o=>o.entity===child.name&&(o.responseMapping?.collections!==undefined||o.responseMapping?.collection!==undefined)))fail("child read authority");
 // The child grant (and each referenced target's) is derived from real reads.
 const reads=grants(ir,child,paths),requiredRead=directReadGrant(ir,child,"child"),related=reads.filter(g=>g!==requiredRead);
 if(!bind&&(c.requiredRead!==requiredRead||JSON.stringify(c.relatedReads??[])!==JSON.stringify(related)))fail("child grant drift");
 // Byte order keeps text ordering identical across database locales.
 const text=order.type==="string"?' COLLATE "C"':"";
 const sort="t."+ident(order.name)+text+(c.order.direction==="desc"?" DESC":" ASC")+",t."+ident(child.publicIdentity)+' COLLATE "C" ASC';
 if([...omit].some(k=>!paths.some(x=>x.key===k&&(!x.field.required||x.field.nullable))))fail("omitted key "+c.name);
 const item=keyed(paths.map(x=>[x.key,x.expression]),omit);
 const nested="(SELECT COALESCE(jsonb_agg("+item+" ORDER BY "+sort+"),'[]'::jsonb)"+childFrom(child,fk,root,paths,"t",parent)+")";
 return {requiredRead,related,reads,name:c.name,nested,maximum,edge:{source:child.name,field:fk.name,target:root.name},child:child.name,
  index:{entity:child.name,columns:[fk.name,order.name,child.publicIdentity],text:[false,order.type==="string",true]}};
}
// Every protected collection of an operation, in IR order (sorted by name).
export function collectionParts(ir,op,root,bind){
 const list=op.responseMapping?.collections;
 if(list===undefined)return [];
 if(!Array.isArray(list)||list.length<1||list.length>4||new Set(list.map(c=>c?.name)).size!==list.length)fail("collections");
 const sorted=[...list].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 if(sorted.some((c,i)=>c!==list[i]))fail("collection order");
 return list.map(c=>collectionPart(ir,op,root,bind,c));
}
// One child row chosen by order (first or last, identity tie-break) as a
// nested object, or null when the root has none; it may carry its own
// collections. Same statement, same snapshot.
export function nestedPart(ir,op,root,bind,n){
 const child=ir.entities.find(e=>e.name===n?.child);
 const keys=["child","fields","name","order","position","reference",...(n&&Object.hasOwn(n,"collections")?["collections"]:[]),...(n&&Object.hasOwn(n,"aggregates")?["aggregates"]:[]),...(n&&Object.hasOwn(n,"relatedReads")?["relatedReads"]:[]),...(bind?[]:["requiredRead"])].sort().join(",");
 if(!exact(n,keys)||!safe(n.name)||!safe(n.child)||!safe(n.reference)||!exact(n.order,"direction,field")||!["asc","desc"].includes(n.order.direction)||
    !["first","last"].includes(n.position)||!child||child===root||!identity(child)||op.responseMapping.fields.includes(n.name)||
    !Array.isArray(n.fields)||n.fields.length<1||n.fields.length>16||new Set(n.fields).size!==n.fields.length)fail("nested "+n?.name);
 const fk=child.fields.find(f=>f.name===n.reference);
 if(!fk||fk.type!=="string"||!fk.required||fk.nullable||fk.reference?.target!==root.name||fk.reference.onDelete!=="restrict")fail("nested relation "+n.name);
 const paths=n.fields.map(f=>childPath(ir,child,root,f,fk.name,"n"));
 if(new Set(paths.map(x=>x.key)).size!==paths.length)fail("nested keys "+n.name);
 const omitted=prefix=>new Set((op.responseMapping.omitWhenNull??[]).filter(k=>k.startsWith(prefix)&&!k.slice(prefix.length).includes(".")).map(k=>k.slice(prefix.length)));
 const own=omitted(n.name+".");
 if([...own].some(k=>!paths.some(x=>x.key===k&&(!x.field.required||x.field.nullable))))fail("omitted key "+n.name);
 const order=child.fields.find(f=>f.name===n.order.field);
 if(!order||!leaf(order)||!order.required||order.nullable||order.name===fk.name)fail("nested order "+n.name);
 assertNeutralScope(ir,[root,child,...paths.filter(x=>x.target).map(x=>x.target)]);
 const ownReads=grants(ir,child,paths),requiredRead=directReadGrant(ir,child,"child"),related=ownReads.filter(g=>g!==requiredRead);
 if(!bind&&(n.requiredRead!==requiredRead||JSON.stringify(n.relatedReads??[])!==JSON.stringify(related)))fail("nested grant drift");
 const list=n.collections??[];
 if(!Array.isArray(list)||list.length>4||new Set(list.map(c=>c?.name)).size!==list.length||
    list.some((c,i)=>i>0&&!(list[i-1].name<c.name)))fail("nested collections "+n.name);
 const inner=list.map(c=>collectionPart(ir,op,child,bind,c,"n",paths.map(x=>x.key),omitted(n.name+"."+c.name+".")));
 const totals=n.aggregates===undefined?[]:aggregateParts(ir,op,child,bind,n.aggregates,"n",[...paths.map(x=>x.key),...inner.map(c=>c.name)]);
 // "last" is the first row in the reversed order, identity tie-break included.
 const last=n.position==="last",dir=d=>(d==="desc")!==last?" DESC":" ASC";
 const text=order.type==="string"?' COLLATE "C"':"";
 const sort="n."+ident(order.name)+text+dir(n.order.direction)+",n."+ident(child.publicIdentity)+' COLLATE "C"'+(last?" DESC":" ASC");
 const body=keyed([...paths.map(x=>[x.key,x.expression]),...inner.map(c=>[c.name,c.nested]),...totals.map(a=>[a.name,a.sql])],own);
 const sql="(SELECT "+body+childFrom(child,fk,root,paths,"n","s")+" ORDER BY "+sort+" LIMIT 1)";
 return {name:n.name,sql,requiredRead,related,reads:[...new Set([...ownReads,...inner.flatMap(c=>c.reads),...totals.flatMap(a=>a.reads)])].sort(),inner,totals,
  edges:[{source:child.name,field:fk.name,target:root.name},...inner.map(c=>c.edge)],
  indexes:[{entity:child.name,columns:[fk.name,order.name,child.publicIdentity],text:[false,order.type==="string",true]},...inner.map(c=>c.index),...totals.map(a=>a.index)]};
}
export function nestedParts(ir,op,root,bind){
 const list=op.responseMapping?.nested;
 if(list===undefined)return [];
 if(!Array.isArray(list)||list.length<1||list.length>4||new Set(list.map(x=>x?.name)).size!==list.length||list.some((x,i)=>i>0&&!(list[i-1].name<x.name)))fail("nested list");
 return list.map(x=>nestedPart(ir,op,root,bind,x));
}
const FUNCTIONS=new Set(["count","countDistinct","sum","sumDistinct"]);
const MAX_SAFE=9007199254740991n;
// Aggregates are independent correlated subqueries, so two relations are never
// joined together and no row is multiplied. Empty scopes yield 0 / "0.00".
export function aggregateParts(ir,op,root,bind,list=op.responseMapping.aggregates,parent="s",taken){
 if(list===undefined)return [];
 if(!Array.isArray(list)||list.length<1||list.length>8)fail("aggregates");
 const names=new Set(taken??[...op.responseMapping.fields,...(op.responseMapping.collections??[]).map(c=>c.name),...(op.responseMapping.nested??[]).map(x=>x.name)].filter(Boolean));
 return list.map(a=>{
  const keys=["child","function","name","reference",...(a&&Object.hasOwn(a,"field")?["field"]:[]),...(bind?[]:["requiredReads"])].sort().join(",");
  const child=ir.entities.find(e=>e.name===a?.child);
  if(!exact(a,keys)||!safe(a.name)||names.has(a.name)||!FUNCTIONS.has(a.function)||!safe(a.child)||!safe(a.reference)||!child||child===root||
     (a.function==="count")!==(a.field===undefined))fail("aggregate "+a?.name);
  names.add(a.name);
  const {fk,maximum}=boundedScope(child,root,a.reference,true);
  const path=a.field===undefined?undefined:childPath(ir,child,root,a.field,fk.name);
  assertNeutralScope(ir,[root,child,...(path?.target?[path.target]:[])]);
  const reads=grants(ir,child,path?[path]:[]);
  if(!bind&&JSON.stringify(a.requiredReads)!==JSON.stringify(reads))fail("aggregate grant drift");
  const from=childFrom(child,fk,root,path?[path]:[],"t",parent);
  let sql,wire;
  if(a.function==="count"){sql="(SELECT count(*)::integer"+from+")";wire="integer";}
  else if(a.function==="countDistinct"){sql="(SELECT count(DISTINCT "+path.column+")::integer"+from+")";wire="integer";}
  else{
   // sum adds every child row; through a reference it counts each target once
   // per root only when the child declares (scope, reference) unique, else the
   // result is ambiguous. sumDistinct adds each distinct referenced target once
   // (by its identity, never by value), whatever the child rows.
   if(a.function==="sum"&&path.ref&&!(child.uniqueTogether?.length===2&&child.uniqueTogether.includes(fk.name)&&child.uniqueTogether.includes(path.ref.name)))fail("sum through a non-unique reference");
   if(a.function==="sumDistinct"&&!path.ref)fail("sumDistinct needs a reference path");
   if(path.field.type==="decimal"){
    // Exact decimal: numeric has no overflow at these sizes; the result keeps
    // the field's scale and travels as a string ("0.00" for an empty scope).
    const scale=path.field.decimal.scale;
    if(!Number.isInteger(scale)||scale<0||scale>18)fail("decimal scale");
    const total=v=>"round(COALESCE(SUM("+v+"),0),"+scale+")::text";
    if(a.function==="sum")sql="(SELECT "+total(path.column)+from+")";
    else sql="(SELECT "+total("d.v")+" FROM (SELECT DISTINCT "+ident("g_"+path.ref.name)+"."+ident(path.target.publicIdentity)+" AS k,"+path.column+" AS v"+from+") d)";
    wire="string";
   }else{
   if(path.field.type!=="int32")fail("sum of "+path.field.type);
   // Exact JSON integers: the declared maximum, or for a scope without one the
   // documented assumption of fewer than 2^31 rows per scope.
   const rows=BigInt(maximum??2147483648);
   const bound=rows*BigInt(Math.max(Math.abs(path.field.min??2147483648),Math.abs(path.field.max??2147483647)));
   if(bound>MAX_SAFE)fail("integer sum may exceed the exact JSON range");
   if(a.function==="sum")sql="(SELECT COALESCE(SUM("+path.expression+"),0)::bigint"+from+")";
   else{
    const target=ident("g_"+path.ref.name)+"."+ident(path.target.publicIdentity);
    sql="(SELECT COALESCE(SUM(d.v),0)::bigint FROM (SELECT DISTINCT "+target+" AS k,"+path.expression+" AS v"+from+") d)";
   }
   wire="integer";
   }
  }
  return {name:a.name,sql,wire,reads,index:{entity:child.name,columns:[fk.name],text:[false]}};
 });
}
// Envelope expression: root projection, collections and aggregates.
export function envelopeExpression(ir,op,bind){
 const m=op.responseMapping;
 const {root,envelope,expression}=rootProjection(ir,op,[...(m?.collections!==undefined?["collections"]:[]),...(m?.aggregates!==undefined?["aggregates"]:[]),...(m?.nested!==undefined?["nested"]:[]),
  ...(m?.root!==undefined?["root"]:[]),...(m?.omitWhenNull!==undefined?["omitWhenNull"]:[])]);
 const omit=m.omitWhenNull;
 if(omit!==undefined&&(!Array.isArray(omit)||!omit.length||omit.some(k=>typeof k!=="string"||!k.split(".").every(safe))||new Set(omit).size!==omit.length||
    omit.some((k,i)=>i>0&&!(omit[i-1]<k))||omit.some(k=>!(m.nested??[]).some(n=>k.startsWith(n.name+".")))))fail("omitted keys");
 const parts=collectionParts(ir,op,root,bind);
 const nested=nestedParts(ir,op,root,bind);
 const aggregates=aggregateParts(ir,op,root,bind);
 const top=[...m.fields,...parts.map(p=>p.name),...nested.map(x=>x.name),...aggregates.map(a=>a.name)];
 if(new Set(top).size!==top.length)fail("duplicate response key");
 const extra=[...parts.flatMap(p=>[jsonKey(p.name),p.nested]),...nested.flatMap(x=>[jsonKey(x.name),x.sql]),...aggregates.flatMap(a=>[jsonKey(a.name),a.sql])];
 const body=extra.length?expression+" || jsonb_build_object("+extra.join(",")+")":expression;
 // Every grant the response depends on, checked before any SQL.
 const reads=[...new Set([...parts.flatMap(p=>p.reads),...nested.flatMap(x=>x.reads),...aggregates.flatMap(a=>a.reads)])].sort();
 const edges=[...parts.map(p=>p.edge),...nested.flatMap(x=>x.edges)];
 if(m.root!==undefined){
  // S27: the nested row is the response: its leaves under its name, its
  // collections and aggregates beside it; NULL (no row) becomes 404.
  const host=nested.find(x=>x.name===m.root);
  if(!safe(m.root)||!host||nested.length!==1||parts.length||aggregates.length||m.fields.length!==1||m.fields[0]!==root.publicIdentity)fail("read root");
  const lifted=[...host.inner.map(c=>c.name),...host.totals.map(a=>a.name)];
  if(lifted.includes(m.root))fail("read root key");
  const sql="(SELECT CASE WHEN pia_root.r IS NULL THEN NULL ELSE jsonb_build_object("+[jsonKey(m.root),"pia_root.r"+lifted.map(k=>" - "+jsonKey(k)).join(""),
   ...lifted.flatMap(k=>[jsonKey(k),"pia_root.r -> "+jsonKey(k)])].join(",")+") END FROM (SELECT "+host.sql+" AS r) pia_root)";
  return {root,parts,nested,aggregates,reads,edges,rooted:true,sql};
 }
 return {root,parts,nested,aggregates,reads,edges,sql:"jsonb_build_object("+jsonKey(envelope)+","+body+")"};
}
function profile(ir,op,bind){
 const {root,parts,nested,aggregates,reads,edges,rooted,sql:envelope}=envelopeExpression(ir,op,bind);
 if(!parts.length&&!aggregates.length&&!nested.length)fail("shape or ordering");
 if(op.method!=="GET"||!["get","view"].includes(op.behavior?.kind)||!exact(op.behavior,"kind")||op.request!==undefined||!grant(op.capability)||
    ![200,400,401,403,404].every(n=>op.statuses?.includes(n))||typeof op.path!=="string"||[...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join(",")!==root.publicIdentity)fail("keyed protected operation");
 const sql="SELECT "+envelope+"::text AS result FROM "+ident(root.name)+" s WHERE s."+ident(root.publicIdentity)+" = ";
 // A rooted view without its nested row has nothing to publish: no row (404).
 const wrap=key=>rooted?"SELECT q.result FROM ("+sql+key+") q WHERE q.result IS NOT NULL":sql+key;
 return {requiredReads:reads,nest:wrap("$1"),spring:wrap(":key"),edges,children:edges.map(e=>e.source)};
}
export function protectedCollectionPlans(ir){
 const plans=new Map();
 for(const op of ir.operations){
  const m=op.responseMapping;
  // A selected root (selectOne) is planned by selected-read.mjs; a public
  // collection keeps the S13 public profile.
  if(op.behavior?.kind==="selectOne"||(m?.collections===undefined&&m?.aggregates===undefined&&m?.nested===undefined))continue;
  if(plans.has(op.name))fail("duplicate operation");
  plans.set(op.name,profile(ir,op,false));
 }
 return plans;
}
// The compiler derives every grant; contracts never supply an authority string.
export function bindProtectedCollections(ir){
 for(const op of ir.operations){
  const m=op.responseMapping;
  if(m?.collections===undefined&&m?.aggregates===undefined&&m?.nested===undefined)continue;
  const root=ir.entities.find(e=>e.name===op.entity);
  if(!root)fail("root projection");
  for(const n of m.nested??[]){
   delete n.relatedReads;
   for(const c of n.collections??[])delete c.relatedReads;
   const child=ir.entities.find(e=>e.name===n.child);
   const part=nestedPart(ir,op,root,true,n);
   n.requiredRead=part.requiredRead;if(part.related.length)n.relatedReads=part.related;
   (n.collections??[]).forEach((c,i)=>{c.requiredRead=part.inner[i].requiredRead;if(part.inner[i].related.length)c.relatedReads=part.inner[i].related;});
   (n.aggregates??[]).forEach((a,i)=>{a.requiredReads=part.totals[i].reads;});
   void child;
  }
  for(const c of m.collections??[]){
   delete c.relatedReads;
   const part=collectionPart(ir,op,root,true,c);
   c.requiredRead=part.requiredRead;
   if(part.related.length)c.relatedReads=part.related;
  }
  if(m.aggregates!==undefined){
   const parts=aggregateParts(ir,op,root,true);
   m.aggregates.forEach((a,i)=>{a.requiredReads=parts[i].reads;});
  }
 }
 return protectedCollectionPlans(ir);
}
// Indexes for every protected child scope: (scope, order, identity) for
// collections, (scope) for aggregate-only scopes. Deterministic names.
export function collectionIndexes(ir){
 const specs=new Map();
 for(const op of ir.operations){
  const m=op.responseMapping;
  if(op.capability==="public"||(m?.collections===undefined&&m?.aggregates===undefined&&m?.nested===undefined))continue;
  const root=ir.entities.find(e=>e.name===op.entity);
  for(const x of [...collectionParts(ir,op,root,false),...aggregateParts(ir,op,root,false),...nestedParts(ir,op,root,false).flatMap(n=>n.indexes.map(index=>({index})))]){
   const key=x.index.entity+":"+x.index.columns.join(",")+":"+x.index.text.join(",");
   if(!specs.has(key))specs.set(key,x.index);
  }
 }
 const covered=[...specs.values()];
 // An aggregate scope already led by a collection index needs no other index.
 const needed=covered.filter(i=>!(i.columns.length===1&&covered.some(o=>o!==i&&o.entity===i.entity&&o.columns[0]===i.columns[0])));
 return needed.sort((a,b)=>{const x=a.entity+a.columns.join(),y=b.entity+b.columns.join();return x<y?-1:x>y?1:0;})
  .map((i,n)=>"CREATE INDEX pia_scope_"+n+" ON "+ident(i.entity)+" ("+i.columns.map((c,k)=>ident(c)+(i.text[k]?' COLLATE "C"':"")).join(",")+");");
}
