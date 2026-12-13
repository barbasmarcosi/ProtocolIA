// Closed S21 profile: one protected keyed root projection with bounded reverse FK.
import {ordinaryField} from "./read-response.mjs";
const safe=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
const grant=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(v)&&v!=="public"&&!/\.(tenant|checked)$/.test(v);
const fail=reason=>{throw Error("Unsupported protected collection: "+reason);};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(",")===keys;
const ident=v=>{if(!safe(v))fail("identifier");return '"'+v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const jsonKey=v=>{if(!safe(v))fail("wire key");return "'"+v+"'";};
const object=(fields,alias)=>"jsonb_build_object("+fields.flatMap(n=>[jsonKey(n),alias+"."+ident(n)]).join(",")+")";
const ordinary=e=>e&&Object.keys(e).every(k=>["name","publicIdentity","fields","maxCardinality"].includes(k))&&Array.isArray(e.fields)&&e.fields.every(f=>ordinaryField(f)&&f.required&&!f.nullable&&["string","int32"].includes(f.type));
const identity=e=>e.fields.find(f=>f.name===e.publicIdentity&&f.type==="string"&&f.required&&!f.nullable&&f.unique===true&&!f.reference);
const projected=(e,fields,max)=>Array.isArray(fields)&&fields.length>0&&fields.length<=max&&new Set(fields).size===fields.length&&fields.every(n=>safe(n)&&e.fields.some(f=>f.name===n&&!f.reference));
function profile(ir,op,bind){
 const m=op.responseMapping,c=m.collection;
 const root=ir.entities.find(e=>e.name===op.entity),child=ir.entities.find(e=>e.name===c?.child);
 if(!exact(m,"collection,envelope,fields")||!exact(c,bind?"child,fields,name,order,reference":"child,fields,name,order,reference,requiredRead")||
    !exact(c.order,"direction,field")||!["asc","desc"].includes(c.order.direction)||!safe(c.name)||!safe(m.envelope)||
    !safe(c.child)||!safe(c.reference)||!safe(c.order.field)||!ordinary(root)||!ordinary(child)||root===child||
    !identity(root)||!identity(child)||root.maxCardinality!==undefined||root.fields.some(f=>f.reference)||
    !projected(root,m.fields,32)||!projected(child,c.fields,16)||m.fields.includes(c.name)||
    !c.fields.includes(c.order.field)||c.order.field===child.publicIdentity)fail("shape or ordering");
 const fk=child.fields.find(f=>f.name===c.reference),rule=child.maxCardinality;
 if(!fk||fk.type!=="string"||fk.unique!==false||fk.reference?.target!==root.name||fk.reference.onDelete!=="restrict"||
    child.fields.filter(f=>f.reference).length!==1||!exact(rule,"maximum,scope")||rule.scope!==fk.name||
    !Number.isInteger(rule.maximum)||rule.maximum<1||rule.maximum>50||
    ir.entities.some(e=>e.fields.some(f=>f.reference?.target===child.name||f.reference?.target===root.name&&(e!==child||f!==fk))))fail("relation or cardinality");
 if(op.method!=="GET"||op.behavior?.kind!=="get"||op.request!==undefined||!grant(op.capability)||
    ![200,400,401,403,404].every(n=>op.statuses?.includes(n))||!op.path?.endsWith("/{"+root.publicIdentity+"}"))fail("keyed protected operation");
 // Restrict this first profile to ordinary unscoped CRUD. Child projection
 // cannot bypass row, owner, tenant, field or contextual policies.
 if(ir.operations.some(o=>!exact(o.behavior,"kind")||!["get","listPage","create","delete","health"].includes(o.behavior.kind)||
    (o.behavior.kind==="health"?o.capability!=="public":!grant(o.capability))))fail("mixed operation authority");
 const reads=e=>ir.operations.filter(o=>o.entity===e.name&&["get","listPage"].includes(o.behavior.kind));
 const rootReads=reads(root),childReads=reads(child);
 const pair=ops=>ops.length===2&&new Set(ops.map(o=>o.behavior.kind)).size===2&&ops.every(o=>o.method==="GET"&&grant(o.capability)&&o.request===undefined);
 if(!pair(rootReads)||!rootReads.includes(op)||rootReads.some(o=>o.capability!==op.capability||o!==op&&o.responseMapping!==undefined)||
    !pair(childReads)||childReads.some(o=>o.responseMapping!==undefined||o.capability!==childReads[0].capability)||
    childReads[0].capability===op.capability)fail("read authority pair");
 const requiredRead=childReads[0].capability;
 if(!bind&&c.requiredRead!==requiredRead)fail("child grant drift");
 const sort="t."+ident(c.order.field)+(c.order.direction==="desc"?" DESC":" ASC")+",t."+ident(child.publicIdentity)+' COLLATE "C" ASC';
 const nested="(SELECT COALESCE(jsonb_agg("+object(c.fields,"t")+" ORDER BY "+sort+"),'[]'::jsonb) FROM "+ident(child.name)+" t WHERE t."+ident(fk.name)+" = s."+ident(root.publicIdentity)+")";
 const sql="SELECT jsonb_build_object("+jsonKey(m.envelope)+","+object(m.fields,"s")+" || jsonb_build_object("+jsonKey(c.name)+","+nested+"))::text AS result FROM "+ident(root.name)+" s WHERE s."+ident(root.publicIdentity)+" = ";
 return {requiredRead,nest:sql+"$1",spring:sql+":key",edge:{source:child.name,field:fk.name,target:root.name},child:child.name};
}
export function protectedCollectionPlans(ir){
 const plans=new Map();
 for(const op of ir.operations){
  const c=op.responseMapping?.collection;
  if(c===undefined||(op.capability==="public"&&!Object.hasOwn(c??{},"order")&&!Object.hasOwn(c??{},"requiredRead")))continue;
  if(plans.has(op.name))fail("duplicate operation");
  plans.set(op.name,profile(ir,op,false));
 }
 return plans;
}
// The compiler derives the grant; contracts never supply an authority string.
export function bindProtectedCollections(ir){
 for(const op of ir.operations){
  const c=op.responseMapping?.collection;
  if(c?.order!==undefined)c.requiredRead=profile(ir,op,true).requiredRead;
 }
 return protectedCollectionPlans(ir);
}
