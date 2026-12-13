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
function plan(ir,op){
 const b=op.behavior,sel=b?.select;
 // GET with query criteria, or a read-only POST whose JSON body holds them.
 const body=sel?.source==="body";
 if((body?op.method!=="POST"||typeof op.request!=="string":op.method!=="GET"||op.request!==undefined)||!exact(b,"kind,select")||b.kind!=="selectOne"||
    !exact(sel,body?"criteria,order,position,source":"criteria,order,position")||!POSITIONS.has(sel.position)||!exact(sel.order,"direction,field")||
    !["asc","desc"].includes(sel.order.direction)||!Array.isArray(sel.criteria)||sel.criteria.length<1||sel.criteria.length>4||
    typeof op.path!=="string"||op.path.includes("{")||
    ![200,400,401,403,404,...(sel.position==="only"?[409]:[])].every(n=>op.statuses?.includes(n)))fail("operation shape");
 const root=ir.entities.find(e=>e.name===op.entity);
 if(!root)fail("root entity");
 const parameters=[];
 for(const c of sel.criteria){
  const f=root.fields.find(x=>x.name===c?.field);
  if(!exact(c,"field,parameter")||c.parameter!==c.field||!safe(c.field)||!comparable(f)||!["string","int32"].includes(f.type)||
     parameters.some(p=>p.name===c.parameter))fail("criterion "+c?.field);
  parameters.push({name:c.parameter,type:f.type,...(f.type==="string"?{minLength:f.minLength??0,maxLength:f.maxLength??255}:{min:f.min??-2147483648,max:f.max??2147483647})});
 }
 const order=root.fields.find(x=>x.name===sel.order.field);
 if(!comparable(order)||!["string","int32","utcDateTime"].includes(order.type))fail("order");
 if(root.fields.some(f=>/^pia_selection_/.test(f.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())))fail("reserved column");
 assertNeutralScope(ir,[root]);
 // Selecting exposes root rows: it must use the grant of the root's real reads.
 if(op.capability!==directReadGrant(ir,root,"root"))fail("root grant");
 const {parts,reads,sql:envelope}=envelopeExpression(ir,op,false);
 const text=order.type==="string"?' COLLATE "C"':"";
 const window="ORDER BY s."+ident(order.name)+text+(sel.order.direction==="desc"?" DESC":" ASC")+",s."+ident(root.publicIdentity)+' COLLATE "C" ASC';
 const where=(placeholder)=>sel.criteria.map((c,i)=>"s."+ident(c.field)+" = "+placeholder(c,i)).join(" AND ");
 // One statement: candidates, their count and the chosen row share a snapshot.
 const build=placeholder=>"WITH pia_candidates AS (SELECT s.*,row_number() OVER ("+window+") AS pia_selection_row,count(*) OVER () AS pia_selection_count FROM "+
  ident(root.name)+" s WHERE "+where(placeholder)+") SELECT "+envelope+"::text AS result,s.pia_selection_count::integer AS matched FROM pia_candidates s WHERE s.pia_selection_row = "+pick[sel.position];
 return {parameters,position:sel.position,source:body?"body":"query",requiredReads:reads,
  nest:build((c,i)=>"$"+(i+1)),spring:build(c=>":"+c.parameter),edges:parts.map(p=>p.edge)};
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
  const op=ir.operations.find(o=>o.name===name),root=ir.entities.find(e=>e.name===op.entity),sel=op.behavior.select;
  const order=root.fields.find(f=>f.name===sel.order.field);
  // Criteria use the column collation (equality); the order and the identity
  // use byte order like the ranking, so the planner can use the index for both.
  const criteria=sel.criteria.map(c=>c.field);
  const columns=[...criteria.map(n=>ident(n)),...(criteria.includes(order.name)?[]:[ident(order.name)+(order.type==="string"?' COLLATE "C"':"")])];
  const list=ident(root.name)+" ("+[...columns,ident(root.publicIdentity)+' COLLATE "C"'].join(",")+")";
  if(!lists.has(list))lists.set(list,"CREATE INDEX pia_selection_"+lists.size+" ON "+list+";");
 }
 if(ir.entities.some(e=>/^pia_selection_/.test(e.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase())))fail("reserved table name");
 return [...lists.values()];
}
