// S22 selected root read: one row of the behavior entity chosen in a single
// PostgreSQL snapshot by equality criteria, a declared order with identity
// tie-break and a position. It reuses the S21 projection and collection.
import {assertNeutralScope,directReadGrant,envelopeExpression} from "./protected-collection.mjs";
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const fail=reason=>{throw Error("Unsupported selected read: "+reason);};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(",")===keys;
const ident=v=>{if(!safe(v))fail("identifier");return '"'+v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const POSITIONS=new Set(["first","last","lowerMedian","only"]);
// Row number of the chosen row among c matches (1-based): lowerMedian is the
// ceil(c/2)-th row, the lower middle row when c is even.
const pick={first:"1",last:"s.pia_selection_count",lowerMedian:"(s.pia_selection_count+1)/2",only:"1"};
const comparable=f=>f&&f.required===true&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.assignedReviewer;
const SELECT_KEYS=body=>body?"criteria,order,position,source":"criteria,order,position";
// One alternative: candidates by equality criteria, ranked by the declared
// order with an identity tie-break, the chosen position in one statement.
function bindRank(ir,root,sel,body){
 if(!exact(sel,SELECT_KEYS(body))||(body&&sel.source!=="body")||!POSITIONS.has(sel.position)||!exact(sel.order,"direction,field")||
    !["asc","desc"].includes(sel.order.direction)||!Array.isArray(sel.criteria)||sel.criteria.length<1||sel.criteria.length>4)fail("operation shape");
 // A criterion compares a parameter with a root field, or with a field of
 // the entity a required root reference points to ("ref.field").
 const parameters=[],joins=new Map(),targets=[];
 const columnOf=c=>{
  const parts=typeof c?.field==="string"?c.field.split("."):[];
  if(parts.length===1){const f=root.fields.find(x=>x.name===parts[0]);return {f,column:"s."+ident(parts[0]),sortable:true};}
  const ref=root.fields.find(x=>x.name===parts[0]&&x.reference),target=ir.entities.find(e=>e.name===ref?.reference?.target);
  if(parts.length!==2||!ref||!ref.required||ref.nullable||ref.reference.onDelete!=="restrict"||!target||target===root)fail("criterion path "+c?.field);
  const alias=ident("j_"+ref.name);
  joins.set(ref.name," JOIN "+ident(target.name)+" "+alias+" ON "+alias+"."+ident(target.publicIdentity)+" = s."+ident(ref.name));
  targets.push(target);
  return {f:target.fields.find(x=>x.name===parts[1]),column:alias+"."+ident(parts[1]),sortable:false};
 };
 const columns=[];
 for(const c of sel.criteria){
  if(!exact(c,"field,parameter")||!safe(c.parameter)||parameters.some(p=>p.name===c.parameter))fail("criterion "+c?.parameter);
  const {f,column,sortable}=columnOf(c);
  if(!comparable(f)||!["string","int32"].includes(f.type)||!f.name)fail("criterion "+c.field);
  columns.push({column,field:sortable?c.field:undefined});
  parameters.push({name:c.parameter,type:f.type,...(f.type==="string"?{minLength:f.minLength??0,maxLength:f.maxLength??255}:{min:f.min??-2147483648,max:f.max??2147483647})});
 }
 const order=root.fields.find(x=>x.name===sel.order.field);
 if(!comparable(order)||!["string","int32","utcDateTime"].includes(order.type))fail("order");
 const text=order.type==="string"?' COLLATE "C"':"";
 const window="ORDER BY s."+ident(order.name)+text+(sel.order.direction==="desc"?" DESC":" ASC")+",s."+ident(root.publicIdentity)+' COLLATE "C" ASC';
 const where=(placeholder)=>sel.criteria.map((c,i)=>columns[i].column+" = "+placeholder(c,i)).join(" AND ");
 // The ranked source is shared by projection and key resolution. Neither
 // the descriptor nor request supplies executable SQL.
 const candidates=placeholder=>"WITH pia_candidates AS (SELECT s.*,row_number() OVER ("+window+") AS pia_selection_row,count(*) OVER () AS pia_selection_count FROM "+
   ident(root.name)+" s"+[...joins.values()].join("")+" WHERE "+where(placeholder)+")";
 const chosen=" FROM pia_candidates s WHERE s.pia_selection_row = "+pick[sel.position];
 return {parameters,position:sel.position,targets,candidates,chosen};
}
function alternative(ir,op,root,sel,body,envelope,rooted){
 const {parameters,position,targets,candidates,chosen}=bindRank(ir,root,sel,body);
 // Preserve the existing wire projection and SQL byte-for-byte.
 const build=placeholder=>{
  const q=candidates(placeholder)+" SELECT "+envelope+"::text AS result,s.pia_selection_count::integer AS matched"+chosen;
  return rooted?"SELECT q.result,q.matched FROM ("+q+") q WHERE q.result IS NOT NULL":q;
 };
 return {parameters,position,targets,nest:build((c,i)=>"$"+(i+1)),spring:build(c=>":"+c.parameter)};
}
// Internal building block for future transactional commands, NOT an HTTP
// operation or authorization to mutate. Return the key and count, never
// project unrelated fields. Its caller must perform selection, effect writes
// and commit in ONE SERIALIZABLE transaction and retry the entire operation
// on serialization failure. No read-then-write across requests.
export function rankedIdentitySelection(ir,entityName,sel){
 const root=ir.entities.find(e=>e.name===entityName);
 const identity=root?.fields.find(f=>f.name===root.publicIdentity);
 if(!root||!comparable(identity)||identity.type!=="string"||!identity.unique||identity.reference||
    root.fields.some(f=>/^pia_selection_/.test(f.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())))fail("identity selection root");
 const {parameters,position,targets,candidates,chosen}=bindRank(ir,root,sel,sel?.source==="body");
 // Retain the existing neutral profile and direct-read authority; a future
 // atomic-command binding needs its own proven authorization composition.
 assertNeutralScope(ir,[root,...targets]);
 const requiredReads=[...new Set([root,...targets].map(e=>directReadGrant(ir,e,"identity selection")))].sort();
 const sql=placeholder=>candidates(placeholder)+" SELECT s."+ident(root.publicIdentity)+" AS identity,s.pia_selection_count AS matched"+chosen;
 return {profile:"ranked-identity/v1",entity:root.name,identity:root.publicIdentity,position,parameters,requiredReads,
  transaction:{isolation:"serializable",retry:"entire-transaction",onMissing:404,...(position==="only"?{onAmbiguous:409}:{})},
  nest:sql((c,i)=>"$"+(i+1)),spring:sql(c=>":"+c.parameter)};
}

function plan(ir,op){
 const b=op.behavior;
 // One selection, or 2–4 alternatives chosen by the parameters present (S27).
 const list=b?.alternatives!==undefined?b.alternatives:[b?.select];
 const body=list[0]?.source==="body";
 if((body?op.method!=="POST"||typeof op.request!=="string":op.method!=="GET"||op.request!==undefined)||b?.kind!=="selectOne"||
    !exact(b,b?.alternatives!==undefined?"alternatives,kind":"kind,select")||!Array.isArray(list)||list.length<1||list.length>4||
    (b.alternatives!==undefined&&list.length<2)||typeof op.path!=="string"||op.path.includes("{")||
    ![200,400,401,403,404,...(list.some(x=>x?.position==="only")?[409]:[])].every(n=>op.statuses?.includes(n)))fail("operation shape");
 const root=ir.entities.find(e=>e.name===op.entity);
 if(!root)fail("root entity");
 if(root.fields.some(f=>/^pia_selection_/.test(f.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())))fail("reserved column");
 const {edges,reads:projectionReads,rooted,sql:envelope}=envelopeExpression(ir,op,false);
 const alternatives=list.map(sel=>alternative(ir,op,root,sel,body,envelope,rooted));
 // Each parameter name compares one field in every alternative it appears in,
 // and each alternative has its own parameter set.
 const byName=new Map();
 for(const a of alternatives)for(const p of a.parameters){
  if(byName.has(p.name)&&JSON.stringify(byName.get(p.name))!==JSON.stringify(p))fail("parameter "+p.name);
  byName.set(p.name,p);
 }
 const sets=alternatives.map(a=>a.parameters.map(p=>p.name).sort().join(","));
 if(new Set(sets).size!==sets.length)fail("ambiguous alternatives");
 const targets=alternatives.flatMap(a=>a.targets);
 assertNeutralScope(ir,[root,...targets]);
 // Selecting exposes root rows: it must use the grant of the root's real reads;
 // comparing through a reference also reads the target (its real read grant).
 if(op.capability!==directReadGrant(ir,root,"root"))fail("root grant");
 const reads=[...new Set([...projectionReads,...targets.map(t=>directReadGrant(ir,t,"criterion target"))])].filter(g=>g!==op.capability).sort();
 const shared=[...byName.keys()].filter(n=>alternatives.every(a=>a.parameters.some(p=>p.name===n)));
 const plans=alternatives.map(({parameters,position,nest,spring})=>({parameters,position,nest,spring}));
 // A single selection also exposes its statement at the top level.
 return {source:body?"body":"query",requiredReads:reads,edges,shared,parameters:[...byName.values()],alternatives:plans,
  ...(plans.length===1?{position:plans[0].position,nest:plans[0].nest,spring:plans[0].spring}:{})};
}
export function selectedReadPlans(ir){
 const plans=new Map();
 for(const op of ir.operations){
  if(op.behavior?.kind!=="selectOne")continue;
  if(plans.has(op.name))fail("duplicate operation");
  plans.set(op.name,plan(ir,op));
 }
 return plans;
}
// Index each distinct (criteria, order, identity) list so the ranking reads
// only the candidates, already ordered.
export function selectedReadIndexes(ir){
 const lists=new Map();
 for(const [name] of [...selectedReadPlans(ir)].sort(([a],[b])=>a<b?-1:a>b?1:0)){
  const op=ir.operations.find(o=>o.name===name),root=ir.entities.find(e=>e.name===op.entity);
  for(const sel of op.behavior.alternatives??[op.behavior.select]){
   const order=root.fields.find(f=>f.name===sel.order.field);
   // Criteria use the column collation (equality); the order and the identity
   // use byte order like the ranking, so the planner can use the index for both.
   // A criterion through a reference is indexed by the root's reference column.
   const criteria=[...new Set(sel.criteria.map(c=>c.field.split(".")[0]))];
   const columns=[...criteria.map(n=>ident(n)),...(criteria.includes(order.name)?[]:[ident(order.name)+(order.type==="string"?' COLLATE "C"':"")])];
   const list=ident(root.name)+" ("+[...columns,ident(root.publicIdentity)+' COLLATE "C"'].join(",")+")";
   if(!lists.has(list))lists.set(list,"CREATE INDEX pia_selection_"+lists.size+" ON "+list+";");
  }
 }
 if(ir.entities.some(e=>/^pia_selection_/.test(e.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())))fail("reserved table name");
 return [...lists.values()];
}
