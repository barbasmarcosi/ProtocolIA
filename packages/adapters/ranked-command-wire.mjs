/** Checked closed wire mapping for the internal ranked command. No domain
 * names are inferred and no executable SQL is accepted from the wire.
 */
import {bindRankedCommand} from "./ranked-command-candidate.mjs";
const fail=x=>{throw Error("Unsupported ranked command wire: "+x);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,ks)=>plain(x)&&Object.keys(x).sort().join(",")===[...ks].sort().join(",");
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const path=x=>Array.isArray(x)&&x.length>=1&&x.length<=2&&x.every(id);
const key=x=>x.join(".");
const node=()=>({children:new Map()});
function insert(tree,at,leaf){
 if(!path(at))fail("input path");
 let t=tree;
 for(const part of at){
  if(t.leaf)fail("path prefix collision");
  if(!t.children.has(part))t.children.set(part,node());
  t=t.children.get(part);
 }
 if(t.leaf||t.children.size)fail("path collision");
 t.leaf=leaf;
}
export function rankedWirePlan(ir,name){
 const p=bindRankedCommand(ir,name),op=ir.operations.find(o=>o.name===name),w=op.behavior.spec.wire;
 const roots=p.roles.filter(r=>r.alternatives),amounts=p.parameters;
 if(!exact(w,["roles","amounts"])||!exact(w.roles,roots.map(r=>r.alias))||!exact(w.amounts,amounts.map(a=>a.name)))fail("mapping roles");
 const tree=node(),roleBindings=[];
 for(const r of roots){
  const byName=new Map();
  for(const a of r.alternatives)for(const x of a.parameters)byName.set(x.name,x);
  const m=w.roles[r.alias];
  if(!exact(m,[...byName.keys()]))fail("mapping parameters");
  const bindings=[];
  for(const [n,param] of byName){
   const required=r.alternatives.every(a=>a.parameters.some(x=>x.name===n));
   insert(tree,m[n],{param,required});bindings.push({name:n,path:m[n]});
  }
  roleBindings.push({alias:r.alias,bindings});
 }
 const amountBindings=amounts.map(a=>{insert(tree,w.amounts[a.name],{param:{type:"decimal"},required:true});return {name:a.name,path:w.amounts[a.name]};});
 const shape=t=>t.leaf?{...t.leaf}:{children:Object.fromEntries([...t.children].map(([n,v])=>[n,shape(v)]))};
 const resultEntity=ir.entities.find(e=>e.name===op.entity),createdEntity=ir.entities.find(e=>e.name===p.create.entity);
 return {plan:p,request:shape(tree),roleBindings,amountBindings,response:{
  [p.result.roleKey]:resultEntity.fields.filter(f=>p.result.fields.includes(f.name)),
  [p.result.createdKey]:createdEntity.fields
 }};
}
function scalar(v,p){
 if(!plain(v)||Object.keys(v).some(k=>!["type","format","description","title","example","examples","minimum","maximum","minLength","maxLength"].includes(k)))fail("scalar schema");
 const type=p.type==="int32"?"integer":"string";
 if(v.type!==type||(p.type==="int32"?v.format!=="int32":p.type==="utcDateTime"?v.format!=="date-time":p.type==="decimal"?v.format!==undefined&&v.format!=="decimal":v.format!==undefined))fail("scalar type");
 for(const [k,n] of [["minimum","min"],["maximum","max"],["minLength","minLength"],["maxLength","maxLength"]]){
  if(Object.hasOwn(v,k)&&(p[n]===undefined||v[k]!==p[n]))fail("scalar bound");
 }
}
export function assertRankedWireSchemas(w,request,response,resolve=x=>x){
 function object(raw,names,required){
  const v=resolve(raw);
  if(!plain(v)||v.type!=="object"||!exact(v.properties,names)||!Array.isArray(v.required)||v.required.length!==required.length||
    [...v.required].sort().join(",")!==[...required].sort().join(",")||
    Object.keys(v).some(k=>!["type","properties","required","description","title","additionalProperties"].includes(k))||
    (v.additionalProperties!==undefined&&v.additionalProperties!==false))fail("object shape");
  return v.properties;
 }
 function walk(t,raw){
  if(t.param){scalar(resolve(raw),t.param);return;}
  const entries=Object.entries(t.children),props=object(raw,entries.map(([n])=>n),entries.filter(([,v])=>!v.param||v.required).map(([n])=>n));
  for(const [n,v] of entries)walk(v,props[n]);
 }
 walk(w.request,request);
 const props=object(response,Object.keys(w.response),Object.keys(w.response));
 for(const [n,fields] of Object.entries(w.response)){
  const f=object(props[n],fields.map(x=>x.name),fields.map(x=>x.name));
  for(const field of fields)scalar(resolve(f[field.name]),field);
 }
 return w;
}
export function bindRankedCommandWire(ir,name,api){
 const w=rankedWirePlan(ir,name),op=ir.operations.find(o=>o.name===name),ep=api.paths?.[op.path]?.post;
 const deref=v=>{
  if(!v?.$ref)return v;
  const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(v.$ref),target=m&&api.components?.schemas?.[m[1]];
  if(!target||target.$ref||!exact(v,["$ref"]))fail("schema reference");return target;
 };
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||!exact(ep.responses,op.statuses.map(String)))fail("HTTP contract");
 return assertRankedWireSchemas(w,ep.requestBody.content?.["application/json"]?.schema,ep.responses["200"]?.content?.["application/json"]?.schema,deref);
}
export function normalizeRankedWire(w,input){
 const data=new Map();
 function walk(t,v,at){
  if(t.param){data.set(key(at),v);return;}
  if(!plain(v)||Object.keys(v).some(n=>!Object.hasOwn(t.children,n)))fail("unknown input property");
  for(const [n,c] of Object.entries(t.children)){
   if(!Object.hasOwn(v,n)){if(!c.param||c.required)fail("missing input property");continue;}
   walk(c,v[n],[...at,n]);
  }
 }
 walk(w.request,input,[]);
 const collect=bindings=>Object.fromEntries(bindings.filter(b=>data.has(key(b.path))).map(b=>[b.name,data.get(key(b.path))]));
 return {roles:Object.fromEntries(w.roleBindings.map(r=>[r.alias,collect(r.bindings)])),amounts:collect(w.amountBindings)};
}
