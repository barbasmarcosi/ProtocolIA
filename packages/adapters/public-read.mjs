import {assertReadResponseMappings,graphReferenceAllowed,ordinaryField,ordinaryReadOperation} from './read-response.mjs';
import {accountRelationshipPlans} from './account-relationships.mjs';
// Closed anonymous full-record or explicitly mapped read profile; no inferred public authority.
// Public is an operation classification, never a grant in a user token.
const kinds=new Set(['get','listPage']);
const pathSegment=/^[A-Za-z0-9_-]+$/;
const placeholder=/^\{[A-Za-z][A-Za-z0-9_]*\}$/;
const own=(x,k)=>Object.hasOwn(x??{},k);
function fail(reason){throw Error('Unsupported public read profile: '+reason);}
function schema(api,s){
 if(!s?.$ref)return s;
 const match=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref);
 if(!match||Object.keys(s).length!==1||!own(api.components?.schemas,match[1]))fail('unresolved schema');
 const resolved=api.components.schemas[match[1]];
 if(resolved.$ref)fail('nested schema reference');return resolved;
}
function object(api,s,keys){
 const x=schema(api,s);
 if(x?.type!=='object'||x.nullable||x.anyOf||x.oneOf||x.allOf||x.additionalProperties===true||
    Object.keys(x.properties??{}).sort().join(',')!==[...keys].sort().join(',')||
    !Array.isArray(x.required)||[...x.required].sort().join(',')!==[...keys].sort().join(','))fail('wire object shape');
 return x.properties;
}
function plainScalar(s,type){
 if(s?.type!==type||s.nullable||s.oneOf||s.anyOf||s.allOf||s.$ref||s.enum)fail('wire scalar');
}
function record(api,s,e){
 const props=object(api,s,e.fields.map(f=>f.name));
 for(const f of e.fields){
  if(f.type==='list'){
   // GEN-7: a bounded list of plain scalars (GEN-6) reads as that array.
   const list=schema(api,props[f.name]);
   if(list?.type!=='array'||list.nullable||list.oneOf||list.anyOf||list.allOf)fail('wire scalar list');
   plainScalar(schema(api,list.items),f.items.type==='int32'?'integer':'string');
  }else plainScalar(schema(api,props[f.name]),f.type==='int32'?'integer':'string');
 }
}
// GEN-7: a declared page wire (GEN-3) names the page keys; the items still are
// whole records of the entity.
function wirePage(api,s,e,p){
 const keys=[p.items,...['number','sizeField','total','pages','first','last'].map(k=>p[k]).filter(k=>k!==undefined)];
 const props=object(api,s,keys),items=schema(api,props[p.items]);
 if(items?.type!=='array'||items.nullable||items.anyOf||items.oneOf||items.allOf)fail('page items');
 record(api,items.items,e);
 for(const k of keys.filter(k=>k!==p.items))plainScalar(schema(api,props[k]),[p.first,p.last].includes(k)?'boolean':'integer');
}
// GEN-6 bounded lists of plain scalars carry no authority of their own.
function scalarList(f){
 const {items,maxItems,minItems,distinctItems,...rest}=f;
 return f.type==='list'&&items&&['string','int32'].includes(items.type)&&Object.keys(items).every(k=>['type','minLength','maxLength','min','max'].includes(k))&&
  Number.isSafeInteger(maxItems)&&f.required&&!f.nullable&&!f.unique&&!f.reference&&!f.ownerManaged&&!f.readCapability&&
  Object.keys(rest).every(k=>['name','type','required','nullable','unique','uiLabel','uiHelp','uiPlaceholder','uiSection'].includes(k));
}
function overlap(a,b){
 const x=a.split('/'),y=b.split('/');
 return x.length===y.length&&x.every((v,i)=>v.toLowerCase()===y[i].toLowerCase()||placeholder.test(v)||placeholder.test(y[i]));
}
// GEN-7: a server-generated identity and an owner override (which only lets a
// moderator write rows of others) change nothing an anonymous read returns.
function publicField(e,f){
 if(scalarList(f))return true;
 const {serverIdentity,ownerOverride,...rest}=f;
 if(serverIdentity!==undefined&&(serverIdentity!==true||f.name!==e.publicIdentity||f.type!=='int32'))return false;
 if(ownerOverride!==undefined&&!(f.ownerManaged&&f.ownerScope==='writes'))return false;
 return ordinaryField(rest);
}
export function assertPublicReadProfile(ir,api){
 const graph=assertReadResponseMappings(ir,api);
 // Account sign-up and sign-in (S26) are public by nature but are not reads; a declared key availability (GEN-1) has its own closed plan; neither is a managed password reset (UC11 S2), checked by its own plan.
 // Validate the separate closed account projection before excluding it from ordinary CRUD.
 const contextual=accountRelationshipPlans(ir,api).plans;
 const publicOps=ir.operations.filter(o=>o.capability==='public'&&o.behavior?.kind!=='health'&&o.behavior?.kind!=='login'&&o.behavior?.kind!=='keyAvailable'&&o.behavior?.kind!=='managedPasswordResetRequest'&&o.behavior?.kind!=='managedPasswordResetComplete'&&o.password===undefined&&!contextual.has(o.name)&&!graph.plans.get(o.name)?.authoredChildren&&!graph.plans.get(o.name)?.tagCatalog);
 if(!publicOps.length)return graph.plans;
 // Start with ordinary CRUD only. No alternate scope, joins, state-specific
 // authority, implicit projections, or server-written resource graphs.
 // GEN-7: that holds for every operation that writes or reads a publicly read
 // entity, or names it in its behavior; operations confined to other entities
 // (an account's administration, another entity's transitions or queries) do
 // not change what an anonymous read returns. Tenant isolation stays global.
 const publicEntities=new Set(publicOps.map(o=>o.entity));
 // GEN-7: a public row may carry the integer key of another publicly read row
 // under a restricting reference; the key discloses nothing the target's own
 // public read does not, and deleting the target stays refused.
 // F4.C (S061): with authority "write", a writer names only a target row it may
 // itself write (its owner or a holder of its override), checked by the server;
 // removing the target may then cascade to the public rows named under it.
 const publicReference=(x,f)=>f.type==='int32'&&f.reference?.target!==x.name&&publicEntities.has(f.reference?.target)&&
  ((f.reference.onDelete==='restrict'&&Object.keys(f.reference).every(k=>['target','onDelete'].includes(k)))||
   (f.reference.authority==='write'&&['restrict','cascade'].includes(f.reference.onDelete)&&
    Object.keys(f.reference).every(k=>['target','onDelete','authority'].includes(k))));
 const touches=o=>publicEntities.has(o.entity)||[...publicEntities].some(n=>JSON.stringify(o.behavior??{}).includes('"'+n+'"'));
 if(ir.operations.some(o=>typeof o.capability!=='string'||/\.(tenant|checked)$/.test(o.capability))||
    ir.operations.some(o=>touches(o)&&!ordinaryReadOperation(ir,o)))fail('mixed operation profile');
 for(const op of publicOps){
  if(op.method!=='GET'||!kinds.has(op.behavior.kind)||op.request)fail('not an ordinary GET');
  const e=ir.entities.find(e=>e.name===op.entity);
  // GEN-7: a view label is presentation only.
  if(!e||Object.keys(e).some(k=>!['name','publicIdentity','fields','view','resourceAlias','resourceTags','resourceMembership','resourceChildren',...(graph.boundedChildren.has(e.name)?['maxCardinality']:[])].includes(k))||
     e.fields.some(f=>!publicField(e,f)||((f.nullable||f.type==="utcDateTime")&&!op.responseMapping)||(f.reference&&!graphReferenceAllowed(graph,e.name,f.name,f.reference.target)&&!publicReference(e,f))))fail('nonpublic field or entity metadata');
  // A relation junction (S25) may point at a public row: it only records the
  // subject's own relation and is read under its own private grant.
  const relationField=(x,f)=>ir.operations.some(o=>o.entity===x.name&&["relate","unrelate"].includes(o.behavior?.kind)&&o.behavior.field===f.name);
  // GEN-7: a restricting reference from another entity only proves the
  // referenced row exists, which its public read already discloses; deleting a
  // referenced row stays refused. Cascading or nulling references would let a
  // public row's removal change private rows, and stay outside the profile.
  const restricting=(x,f)=>(f.reference?.onDelete==='restrict'&&(!publicEntities.has(x.name)||publicReference(x,f)))||
  (publicEntities.has(x.name)&&f.reference?.authority==='write'&&publicReference(x,f));
  if(ir.entities.some(x=>x.fields.some(f=>f.reference?.target===e.name&&!graphReferenceAllowed(graph,x.name,f.name,e.name)&&!relationField(x,f)&&!restricting(x,f))))fail('referenced public entity');
  const related=ir.operations.filter(x=>x.entity===e.name);
  if(related.filter(x=>x.behavior.kind==='get'&&x.capability==='public').length!==1||
     related.filter(x=>x.behavior.kind==='listPage'&&x.capability==='public').length!==1||
     related.some(x=>!['get','listPage','health'].includes(x.behavior.kind)&&x.capability==='public'&&!graph.plans.get(x.name)?.authoredChildren&&!graph.plans.get(x.name)?.tagCatalog))fail('read pair or writer authority');
  const segments=op.path.split('/');
  if(segments[0]!==''||segments[1]!=='api'||segments.length<3||segments[2].toLowerCase()==='_protocolia'||
     segments.slice(2).some(v=>!pathSegment.test(v)&&!placeholder.test(v))||
     segments.filter(v=>placeholder.test(v)).length!==(op.behavior.kind==='get'?1:0)||
     (op.behavior.kind==='get'&&segments.at(-1)!=='{'+(e.resourceAlias?.field??e.publicIdentity)+'}'))fail('route');
  if(ir.operations.some(x=>x!==op&&x.method==='GET'&&overlap(op.path,x.path)&&!(op.behavior.kind==='get'&&graph.plans.get(x.name)?.feed?.entity===e.name)))fail('overlapping route');
  if(api){
   const ep=api.paths?.[op.path]?.get;
   if(!ep||ep.requestBody)fail('HTTP binding');
   const result=ep.responses?.['200']?.content?.['application/json']?.schema;
   if(!result)fail('missing response');
   const params=ep.parameters??[];
   if(op.behavior.kind==='get'){
    if(params.length!==1||params[0].in!=='path'||params[0].name!==(e.resourceAlias?.field??e.publicIdentity)||params[0].required!==true)fail('identity parameter');
    if(!op.responseMapping)record(api,result,e);
   }else{
    const wp=op.wire?.page;
    const allowed=[...(wp?[wp.index,wp.size]:['limit','offset']),...(graph.plans.get(op.name)?.filters??[]).map(f=>f.parameter)];
    if(params.length!==allowed.length||params.some(p=>p.in!=='query'||!allowed.includes(p.name))||
       new Set(params.map(p=>p.name)).size!==allowed.length)fail('page parameters');
    if(wp&&!op.responseMapping)wirePage(api,result,e,wp);
    else if(!op.responseMapping){
     const props=object(api,result,['items','total','limit','offset']),items=schema(api,props.items);
     if(items?.type!=='array'||items.nullable||items.anyOf||items.oneOf||items.allOf)fail('page items');
     record(api,items.items,e);
     for(const p of ['total','limit','offset'])plainScalar(schema(api,props[p]),'integer');
    }
   }
  }
 }
 return graph.plans;
}
