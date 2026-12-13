// S25 document reset: one PostgreSQL function locks the root row, removes
// every child row of the declared scopes (in a fixed order) and assigns the
// declared constants to the root, in one transaction. The reset requires the
// grants of the real child deletes and of the root's creation, so it never
// grants an authority the contract does not already give.
import {assertNeutralScope} from "./protected-collection.mjs";
const id=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(v);
const fail=reason=>{throw Error("Unsupported document reset: "+reason);};
const exact=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).sort().join(",")===keys;
const snake=v=>{if(!id(v))fail("identifier");return v.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=v=>'"'+snake(v)+'"';
const literal=v=>"'"+v.replaceAll("'","''")+"'";
const grant=v=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(v)&&v!=="public"&&!/\.(tenant|checked)$/.test(v);

function constant(field,value){
 if(typeof value!=="string"||value.length>1000)fail("value of "+field?.name);
 if(!field||field.reference||field.ownerManaged||field.readCapability||field.computedSum||field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal||field.serverTimestamp!==undefined)fail("assigned field "+field?.name);
 if(field.type==="string"){
  const n=[...value].length;
  if(n<(field.minLength??0)||n>(field.maxLength??255)||value.includes("\u0000")||(field.pattern&&!new RegExp(field.pattern).test(value))||
     (field.choices?.length&&!field.choices.some(c=>c.value===value)))fail("value of "+field.name+" violates the field");
  return literal(value);
 }
 if(field.type==="int32"){
  if(!/^-?[0-9]{1,10}$/.test(value))fail("integer value of "+field.name);
  const n=Number(value);
  if(n<(field.min??-2147483648)||n>(field.max??2147483647))fail("value of "+field.name+" violates the field");
  return String(n);
 }
 fail("assigned field type "+field.type);
}

function plan(ir,op,index){
 const b=op.behavior,r=b?.reset,root=ir.entities.find(e=>e.name===op.entity);
 if(!root||op.method!=="POST"||op.request!==undefined||!exact(b,"kind,reset")||!exact(r,"assignments,scopes")||
    !Array.isArray(r.scopes)||r.scopes.length<1||r.scopes.length>8||!Array.isArray(r.assignments)||r.assignments.length>16||
    typeof op.path!=="string"||[...op.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join(",")!==root.publicIdentity||
    ![200,401,403,404].every(s=>op.statuses?.includes(s)))fail("operation shape "+op.name);
 // The returned document is the root's scalar row (plus its revision).
 if(root.fields.some(f=>!["string","int32"].includes(f.type)))fail("root fields of "+root.name);
 const creates=ir.operations.filter(o=>o.entity===root.name&&o.behavior?.kind==="create");
 if(creates.length!==1||!grant(op.capability)||op.capability!==creates[0].capability)fail("root write grant");
 const scopes=[],children=new Set();
 for(const s of r.scopes){
  const child=ir.entities.find(e=>e.name===s?.child),fk=child?.fields.find(f=>f.name===s?.reference);
  if(!exact(s,"child,reference")||!child||child===root||children.has(child.name)||!fk||!fk.required||fk.nullable||
     fk.reference?.target!==root.name||fk.reference.onDelete!=="restrict")fail("scope "+s?.child);
  if(ir.entities.some(e=>e.fields.some(f=>f.reference?.target===child.name)))fail("referenced child "+child.name);
  const deletes=ir.operations.filter(o=>o.entity===child.name&&o.behavior?.kind==="delete");
  if(deletes.length!==1||!grant(deletes[0].capability))fail("child delete grant of "+child.name);
  children.add(child.name);scopes.push({child,fk,grant:deletes[0].capability});
 }
 assertNeutralScope(ir,[root,...scopes.map(s=>s.child)]);
 const assigned=new Set(),sets=[];
 for(const a of r.assignments){
  const f=root.fields.find(x=>x.name===a?.field);
  // State fields move only through their transitions; unique fields would collide.
  if(!exact(a,"field,value")||assigned.has(a.field)||f?.name===root.publicIdentity||f?.unique||
     ir.operations.some(o=>o.entity===root.name&&o.behavior?.kind==="transition"&&o.behavior.field===a.field))fail("assignment "+a?.field);
  assigned.add(a.field);sets.push(q(f.name)+"="+constant(f,a.value));
 }
 const fn="pia_reset_"+index,key=q(root.publicIdentity),table=q(root.name);
 const versioned=root.versioned===true;
 const row="jsonb_build_object("+[...root.fields.map(f=>"'"+f.name+"',"+q(f.name)),...(versioned?["'documentVersion',document_version"]:[])].join(",")+")";
 // Lock order: the root first, then each scope sorted by child name.
 const ordered=[...scopes].sort((a,b)=>a.child.name<b.child.name?-1:1);
 const sql="CREATE FUNCTION public."+fn+"(document_key text) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $pia$ DECLARE result jsonb; BEGIN "+
  "PERFORM 1 FROM "+table+" WHERE "+key+" = document_key FOR UPDATE; "+
  "IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='PZ404',MESSAGE='Document not found'; END IF; "+
  ordered.map(s=>"DELETE FROM "+q(s.child.name)+" WHERE "+q(s.fk.name)+" = document_key; ").join("")+
  // Touch the root even without assignments so versioned roots check and bump.
  "UPDATE "+table+" SET "+(sets.length?sets.join(","):key+"="+key)+" WHERE "+key+" = document_key RETURNING "+row+" INTO result; "+
  "RETURN result; END; $pia$;";
 return {functionName:fn,sql,requiredWrites:[...new Set([op.capability,...scopes.map(s=>s.grant)])].sort()};
}

export function resetPlans(ir){
 const plans=new Map();
 const ops=(ir.operations??[]).filter(o=>o.behavior?.kind==="reset").sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 for(const [i,op] of ops.entries())plans.set(op.name,plan(ir,op,i));
 return plans;
}
export function resetSql(ir){return [...resetPlans(ir).values()].map(p=>p.sql);}
