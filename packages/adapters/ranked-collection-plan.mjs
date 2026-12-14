/** Internal bounded ordered collection of ranked selections and integer effects.
 * Not an HTTP operation or authority to execute SQL. The command binder must
 * compose root/header/detail effects, enforce grants, bind OpenAPI and run
 * all fragments inside one SERIALIZABLE transaction.
 */
import {rankedIdentitySelection} from "./selected-read.mjs";
import {bindIntegerAssignment} from "./integer-effect.mjs";
import {compileIntegerBinary} from "./integer-expression.mjs";
import {conditionalAdjustment,exactMinorUnits} from "./ranked-transaction-plan.mjs";
import {assertDecimalField} from "./exact-decimal.mjs";
import {INTEGER_EXPRESSION_LIMIT} from "./integer-expression.mjs";
import {assertNeutralScope,directReadGrant} from "./protected-collection.mjs";
import {bindRowCreate} from "./row-effect.mjs";
import {planEffectOrder} from "./effect-composition.mjs";
const fail=m=>{throw Error("Unsupported ranked collection: "+m);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const shape=(x,ks)=>plain(x)&&Object.keys(x).sort().join(",")===ks;
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const snake=x=>{if(!id(x))fail("identifier");return x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=x=>'"'+snake(x)+'"';
const lit=x=>{if(!id(x))fail("wire field");return "'"+x+"'";};
const grant=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(x)&&x!=="public"&&!/\.(tenant|checked)$/.test(x);
const int=x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647;
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const unique=(e,cols)=>cols.length===1&&field(e,cols[0])?.unique===true||
 Array.isArray(e.uniqueTogether)&&e.uniqueTogether.length===cols.length&&cols.every(n=>e.uniqueTogether.includes(n));
const clean=f=>f?.required===true&&!f.nullable&&!f.reference&&!f.unique&&!f.fixedInitial&&f.initial===undefined&&!f.serverTimestamp&&!f.pattern&&!f.choices&&
 !f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
const failSql=(code,msg)=>"RAISE EXCEPTION USING ERRCODE='"+code+"',MESSAGE='"+msg+"';";
const requireSql=(condition,code,msg)=>"IF NOT COALESCE(("+condition+"),false) THEN "+failSql(code,msg)+" END IF;";
const value=n=>"v_row->>"+lit(n);
const jvalue=n=>"v_row->"+lit(n);
function bounded(p){
 if(!id(p.name))fail("parameter name");
 if(p.type==="string"){
  if(!shape(p,"maxLength,minLength,name,type")||!Number.isInteger(p.minLength)||!Number.isInteger(p.maxLength)||p.minLength<0||p.maxLength<p.minLength||p.maxLength>255)fail("string bounds");
 }else if(p.type==="int32"){
  if(!shape(p,"max,min,name,type")||!int(p.min)||!int(p.max)||p.min>p.max)fail("integer bounds");
 }else fail("scalar type");
 return p;
}
function sameParam(a,b){
 return a.type===b.type&&(a.type==="string"?a.minLength===b.minLength&&a.maxLength===b.maxLength:a.min===b.min&&a.max===b.max);
}
function cleanEntity(e){
 return e&&!e.versioned&&!e.versionedBy&&!e.view&&!e.referenceTogether&&!e.uniqueWhen&&!e.nonOverlapping&&!e.maxCardinality&&
 !e.fields.some(f=>f.ownerManaged||f.readCapability||f.assignedReviewer||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField);
}
export function rankedCollectionPlan(ir,spec,rootParameters=[]){
 if(!shape(spec,"adjustments,maxRows,minRows,parameters,rowsField,selections")||!id(spec.rowsField)||
 !Number.isInteger(spec.minRows)||!Number.isInteger(spec.maxRows)||spec.minRows<1||spec.maxRows<spec.minRows||spec.maxRows>100||
 !Array.isArray(spec.parameters)||spec.parameters.length>8||!Array.isArray(spec.selections)||!spec.selections.length||spec.selections.length>8||
 !Array.isArray(spec.adjustments)||!spec.adjustments.length||spec.adjustments.length>16)fail("shape");
 const params=new Map(),roles=new Map(),reads=new Set(),writes=new Set(),entities=new Map(),destinations=new Set();
 function add(p){
  bounded(p);
  if(params.has(p.name)&&!sameParam(params.get(p.name),p))fail("parameter drift");
  params.set(p.name,{...p});
 }
 for(const p of spec.parameters){if(params.has(p?.name))fail("duplicate parameter");add(p);}
 const find=n=>ir.entities.find(e=>e.name===n);
 for(const s of spec.selections){
  if(!shape(s,"alias,criteria,entity")||!id(s.alias)||roles.has(s.alias)||!id(s.entity)||!Array.isArray(s.criteria)||s.criteria.length<1||s.criteria.length>4||
     s.criteria.some(c=>!shape(c,"field,parameter")||!id(c.field)||!id(c.parameter))||
     new Set(s.criteria.map(c=>c.field)).size!==s.criteria.length||new Set(s.criteria.map(c=>c.parameter)).size!==s.criteria.length)fail("selection");
  const e=find(s.entity);
  if(!e||!unique(e,s.criteria.map(c=>c.field)))fail("unproven unique selection");
  // Reuse ranked identity selection's neutral visibility checks and read grants.
  const p=rankedIdentitySelection(ir,e.name,{source:"body",criteria:s.criteria,order:{field:e.publicIdentity,direction:"asc"},position:"only"});
  p.parameters.forEach(add);p.requiredReads.forEach(g=>reads.add(g));
  const variable="v_collection_role_"+roles.size;
  roles.set(s.alias,{alias:s.alias,entity:e.name,key:p.identity,variable,plan:p});
 }
 if(params.size<1||params.size>16)fail("row field count");
 const used=new Set([...roles.values()].flatMap(r=>r.plan.parameters.map(p=>p.name)));
 const updates=[];
 for(const a of spec.adjustments){
  const conditional=Object.hasOwn(a??{},"whenBelow"),remote=Object.hasOwn(a??{},"whenDifferent"),explicitDirection=Object.hasOwn(a??{},"direction");
  const keys=["amount","field","role",...(conditional?["whenBelow"]:[]),...(remote?["whenDifferent"]:[]),...(explicitDirection?["direction"]:[])].sort().join(",");
  const one=shape(a?.amount,"one")&&a.amount.one===true;
  if(!shape(a,keys)||!roles.has(a.role)||!id(a.field)||!one&&!params.has(a.amount))fail("adjustment");
  const direction=a.direction??"sub";
  if(!["add","sub"].includes(direction)||conditional&&(direction!=="sub"||remote)||remote&&direction!=="add")fail("adjustment direction");
  const r=roles.get(a.role),e=find(r.entity),f=field(e,a.field),p=one?{type:"int32",min:1,max:1}:params.get(a.amount);
  if(!cleanEntity(e)||!clean(f)||f.name===r.key||f.type!=="int32"||!int(f.min)||!int(f.max)||f.min<0||f.min>f.max||e.uniqueTogether?.includes(f.name)||
     [...roles.values()].some(x=>x.entity===e.name&&x.plan.parameters.some(z=>spec.selections.find(y=>y.alias===x.alias).criteria.some(c=>c.parameter===z.name&&c.field===f.name)))||
     p.type!=="int32"||p.min<1||entities.has(e.name)&&entities.get(e.name)!==a.role||destinations.has(snake(e.name)+"."+snake(f.name)))fail("unsafe or overlapping integer effect");
  // Distinct fields on the same checked role can compose; reject alias
  // collisions and duplicate physical destinations. Each guarded update
  // is part of the same transaction; a later failure rolls them all back.
  entities.set(e.name,a.role);destinations.add(snake(e.name)+"."+snake(f.name));if(!one)used.add(a.amount);
  const creators=ir.operations.filter(o=>o.entity===e.name&&o.behavior?.kind==="create");
  if(creators.length!==1||creators[0].method!=="POST"||!shape(creators[0].behavior,"kind")||creators[0].responseMapping||!grant(creators[0].capability))fail("ordinary write authority");
  writes.add(creators[0].capability);
  if(conditional&&(!shape(a.whenBelow,"add,minimum")||!int(a.whenBelow.minimum)||a.whenBelow.minimum<f.min||a.whenBelow.minimum>f.max||!int(a.whenBelow.add)||a.whenBelow.add<1))fail("conditional bounds");
  const target={type:"int",lo:BigInt(f.min),hi:BigInt(f.max),sql:q(f.name)};
  let amount={type:"int",lo:BigInt(p.min),hi:BigInt(p.max),sql:one?"1":"("+value(a.amount)+")::numeric"};
  if(remote){
   const m=a.whenDifferent;
   if(!shape(m,"rootParameter,rowParameter")||!id(m.rootParameter)||!id(m.rowParameter))fail("conditional counter criteria");
   const row=params.get(m.rowParameter),root=rootParameters.find(x=>x.name===m.rootParameter);
   if(!row||!root||row.type!=="string"||!sameParam(row,root))fail("conditional counter parameter drift");
   used.add(row.name);
   amount={...amount,lo:0n,sql:"(CASE WHEN ("+value(row.name)+") = (p_input->>"+lit(root.name)+") THEN 0 ELSE "+amount.sql+" END)"};
  }
  const expression=conditional?conditionalAdjustment(target,amount,a.whenBelow,target.sql,amount.sql):compileIntegerBinary(direction,target,amount);
  const effect=bindIntegerAssignment({resource:e.name,field:f.name,target,value:expression});
  const sql="UPDATE "+q(e.name)+" SET "+q(f.name)+" = "+expression.sql+" WHERE "+q(r.key)+" = "+r.variable+
    " AND "+expression.sql+" BETWEEN "+effect.invariant.min+" AND "+effect.invariant.max+";";
  updates.push({role:a.role,effect,sql:sql+" "+requireSql("FOUND","P0409","Collection effect invariant")});
 }
 if([...params.keys()].some(n=>!used.has(n))||[...writes].some(g=>reads.has(g)))fail("unused parameter or overlapping grants");
 const entries="p_input->"+lit(spec.rowsField);
 const declarations=["v_row jsonb","v_ordinal integer","v_collection_matches bigint",...[...roles.values()].map(r=>r.variable+" text")];
 const structure=[requireSql("jsonb_typeof("+entries+") = 'array'","P0400","Invalid collection"),
  requireSql("jsonb_array_length("+entries+") BETWEEN "+spec.minRows+" AND "+spec.maxRows,"P0400","Collection bounds"),
  "FOR v_row IN SELECT value FROM jsonb_array_elements("+entries+") LOOP",
  requireSql("jsonb_typeof(v_row) = 'object'","P0400","Invalid collection row"),
  requireSql("(SELECT count(*) FROM jsonb_object_keys(v_row)) = "+params.size,"P0400","Invalid collection fields")];
 for(const p of params.values()){
  const v="("+value(p.name)+")";
  if(p.type==="string")structure.push(requireSql("jsonb_typeof("+jvalue(p.name)+") = 'string' AND char_length("+v+") BETWEEN "+p.minLength+" AND "+p.maxLength,"P0400","Invalid collection string"));
  else structure.push(requireSql("jsonb_typeof("+jvalue(p.name)+") = 'number'","P0400","Invalid collection integer"),
   requireSql(v+"::numeric = trunc("+v+"::numeric) AND "+v+"::numeric BETWEEN "+p.min+" AND "+p.max,"P0400","Collection integer bounds"));
 }
 structure.push("END LOOP;");
 const loopStart="FOR v_row,v_ordinal IN SELECT value,ordinality::integer FROM jsonb_array_elements("+entries+") WITH ORDINALITY ORDER BY ordinality LOOP";
 const resolution=[...roles.values()].flatMap(r=>{
  const args=r.plan.parameters.map(p=>"("+value(p.name)+")"+(p.type==="int32"?"::numeric::integer":""));
  const sql=r.plan.nest.replace(/\$([1-9][0-9]*)\b/g,(_,n)=>{if(!args[Number(n)-1])fail("unbound selection");return args[Number(n)-1];});
  return ["SELECT identity,matched INTO "+r.variable+",v_collection_matches FROM ("+sql+") AS chosen;",
   requireSql("FOUND AND "+r.variable+" IS NOT NULL AND v_collection_matches = 1","P0409","Collection selection unavailable")];
 });
 return {profile:"ranked-collection-candidate/v1",rowsField:spec.rowsField,minRows:spec.minRows,maxRows:spec.maxRows,
  parameters:[...params.values()],roles:[...roles.values()].map(({plan,...r})=>r),requiredReads:[...reads].sort(),requiredWrites:[...writes].sort(),
  declarations,structureSql:structure.join("\n"),loopStart,resolutionSql:resolution.join("\n"),updates,loopEnd:"END LOOP;",
  transaction:{isolation:"serializable",retry:"entire-transaction",ordering:"input-ordinality",repeatedKeys:"sequential",onFailure:"rollback-all"},
  pending:["operation-authority","wire-schema","root-effects","authored-rows","generated-runtime","native-acceptance"]};
}

/** Allocate a consecutive integer from a uniquely selected root. The old
 * counter is returned by the same guarded UPDATE that increments it.
 * No public sequence endpoint, transaction or grant is introduced here.
 */
export function rankedSequencePlan(ir,spec){
 if(!shape(spec,"criteria,entity,field")||!id(spec.entity)||!id(spec.field)||
    !Array.isArray(spec.criteria)||spec.criteria.length<1||spec.criteria.length>4||
    spec.criteria.some(c=>!shape(c,"field,parameter")||!id(c.field)||!id(c.parameter))||
    new Set(spec.criteria.map(c=>c.field)).size!==spec.criteria.length||
    new Set(spec.criteria.map(c=>c.parameter)).size!==spec.criteria.length)fail("sequence selection");
 const e=ir.entities.find(x=>x.name===spec.entity),f=field(e,spec.field);
 if(!cleanEntity(e)||!unique(e,spec.criteria.map(c=>c.field))||!clean(f)||f.type!=="int32"||
    !int(f.min)||!int(f.max)||f.min<0||f.min>=f.max||f.name===e.publicIdentity||e.uniqueTogether?.includes(f.name)||
    spec.criteria.some(c=>c.field===f.name))fail("sequence destination");
 const selected=rankedIdentitySelection(ir,e.name,{source:"body",criteria:spec.criteria,order:{field:e.publicIdentity,direction:"asc"},position:"only"});
 const params=selected.parameters.map(bounded);
 const creators=ir.operations.filter(o=>o.entity===e.name&&o.behavior?.kind==="create");
 if(creators.length!==1||creators[0].method!=="POST"||!shape(creators[0].behavior,"kind")||
    creators[0].responseMapping||!grant(creators[0].capability)||selected.requiredReads.includes(creators[0].capability))fail("sequence authority");
 const target={type:"int",lo:BigInt(f.min),hi:BigInt(f.max),sql:q(f.name)};
 const one={type:"int",lo:1n,hi:1n,sql:"1"};
 const next=compileIntegerBinary("add",target,one);
 const effect=bindIntegerAssignment({resource:e.name,field:f.name,target,value:next});
 const args=params.map(p=>"(p_input->>"+lit(p.name)+")"+(p.type==="int32"?"::numeric::integer":""));
 const lookup=selected.nest.replace(/\$([1-9][0-9]*)\b/g,(_,n)=>{if(!args[Number(n)-1])fail("unbound sequence parameter");return args[Number(n)-1];});
 const structure=[];
 for(const p of params){
  const j="p_input->"+lit(p.name),v="(p_input->>"+lit(p.name)+")";
  if(p.type==="string")structure.push(requireSql("jsonb_typeof("+j+") = 'string' AND char_length("+v+") BETWEEN "+p.minLength+" AND "+p.maxLength,"P0400","Invalid sequence criterion"));
  else structure.push(requireSql("jsonb_typeof("+j+") = 'number'","P0400","Invalid sequence criterion"),
    requireSql(v+"::numeric = trunc("+v+"::numeric) AND "+v+"::numeric BETWEEN "+p.min+" AND "+p.max,"P0400","Invalid sequence bounds"));
 }
 const sql=["SELECT identity,matched INTO v_sequence_root,v_sequence_matches FROM ("+lookup+") AS chosen;",
  requireSql("FOUND AND v_sequence_root IS NOT NULL AND v_sequence_matches = 1","P0409","Sequence root unavailable"),
  "UPDATE "+q(e.name)+" SET "+q(f.name)+" = "+next.sql+" WHERE "+q(e.publicIdentity)+" = v_sequence_root AND "+
    q(f.name)+" BETWEEN "+f.min+" AND "+(f.max-1)+" RETURNING "+q(f.name)+" - 1 INTO v_sequence;",
  requireSql("FOUND","P0409","Sequence exhausted or unavailable")].join("\n");
 return {profile:"ranked-sequence-candidate/v1",entity:e.name,key:e.publicIdentity,field:f.name,parameters:params,
  requiredReads:selected.requiredReads,requiredWrites:[creators[0].capability],effect,
  allocated:{type:"int32",min:f.min,max:f.max-1,variable:"v_sequence"},rootVariable:"v_sequence_root",
  declarations:["v_sequence_root text","v_sequence_matches bigint","v_sequence integer"],
  structureSql:structure.join("\n"),sql,transaction:{isolation:"serializable",onFailure:"rollback-all",retry:"entire-transaction"}};
}
/** Shared composition of structural validation, root allocation and ordered
 * row effects. Root and per-row writes must target different entities.
 * The returned fragments cannot run autonomously: header/detail creation
 * must be bound before exposing any operation.
 */
// Additional roots are resolved using the allocated root identity (not a
// second client-supplied district) or a restrictive FK from an earlier root.
// Only unique direct criteria and closed input fields are admitted.
function rootRolePlans(ir,sequence,spec,collection){
 if(!Array.isArray(spec)||spec.length>6)fail("root role bound");
 const roles=new Map(),parameters=new Map(sequence.parameters.map(p=>[p.name,p])),reads=new Set(),sql=[],declarations=[];
 const entity=n=>ir.entities.find(e=>e.name===n);
 const source=alias=>alias==="sequence"?{entity:sequence.entity,key:sequence.key,variable:sequence.rootVariable}:roles.get(alias);
 const identity=e=>{const f=field(e,e?.publicIdentity);if(!f||f.type!=="string"||!f.required||f.nullable||!f.unique||f.reference||!id(f.name)||!Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength))fail("root identity");return f;};
 for(const r of spec){
  const derived=Object.hasOwn(r??{},"from");
  if(!shape(r,derived?"alias,entity,from":"alias,criteria,entity")||!id(r.alias)||r.alias==="sequence"||roles.has(r.alias)||!id(r.entity))fail("root role");
  const e=entity(r.entity);
  if(!cleanEntity(e)||r.entity===sequence.entity||[...roles.values()].some(x=>x.entity===r.entity)||collection.updates.some(u=>u.effect.destination.resource===r.entity))fail("root role overlap or policy");
  assertNeutralScope(ir,[e]);reads.add(directReadGrant(ir,e,"additional root"));
  const key=identity(e),variable="v_extra_root_"+roles.size;
  declarations.push(variable+" text");
  if(derived){
   if(!shape(r.from,"field,role")||!id(r.from.field)||!source(r.from.role))fail("root reference");
   const s=source(r.from.role),f=field(entity(s.entity),r.from.field);
   if(!f||f.type!=="string"||!f.required||f.nullable||f.reference?.target!==e.name||f.reference.onDelete!=="restrict")fail("root reference");
   sql.push("SELECT t."+q(key.name)+" INTO "+variable+" FROM "+q(e.name)+" t JOIN "+q(s.entity)+" src ON src."+q(f.name)+" = t."+q(key.name)+" WHERE src."+q(s.key)+" = "+s.variable+" FOR SHARE OF t;",
    requireSql("FOUND AND "+variable+" IS NOT NULL","P0409","Root reference unavailable"));
  }else{
   if(!Array.isArray(r.criteria)||r.criteria.length<1||r.criteria.length>4||r.criteria.some(x=>!shape(x,"field,source")||!id(x.field))||new Set(r.criteria.map(x=>x.field)).size!==r.criteria.length||!unique(e,r.criteria.map(x=>x.field)))fail("root criteria");
   const aliases=r.criteria.map((x,i)=>({field:x.field,parameter:"criterion"+i}));
   const p=rankedIdentitySelection(ir,e.name,{source:"body",criteria:aliases,order:{field:key.name,direction:"asc"},position:"only"});
   p.requiredReads.forEach(g=>reads.add(g));
   const args=r.criteria.map((x,i)=>{
    const b=p.parameters[i],v=x.source;
    if(shape(v,"kind,name")&&v.kind==="input"&&id(v.name)&&v.name!==collection.rowsField){
     const param=bounded({...b,name:v.name});
     if(parameters.has(v.name)&&!sameParam(parameters.get(v.name),param))fail("root input drift");
     parameters.set(v.name,param);
     return "(p_input->>"+lit(v.name)+")"+(b.type==="int32"?"::numeric::integer":"");
    }
    if(shape(v,"kind,role")&&v.kind==="identity"&&source(v.role)){
     const s=source(v.role),f=field(e,x.field),k=identity(entity(s.entity));
     if(b.type!=="string"||f.reference?.target!==s.entity||f.reference.onDelete!=="restrict"||b.minLength>k.minLength||b.maxLength<k.maxLength)fail("root identity criterion");
     return s.variable;
    }
    fail("root criterion source");
   });
   // Lock the exact selected row; SERIALIZABLE protects the preceding lookup.
   const query=p.nest.replace(/\$([1-9][0-9]*)\b/g,(_,n)=>args[Number(n)-1]);
   sql.push("SELECT t."+q(key.name)+" INTO "+variable+" FROM "+q(e.name)+" t JOIN ("+query+") chosen ON chosen.identity = t."+q(key.name)+" WHERE chosen.matched = 1 FOR SHARE OF t;",
    requireSql("FOUND AND "+variable+" IS NOT NULL","P0409","Root selection unavailable"));
  }
  roles.set(r.alias,{alias:r.alias,entity:e.name,key:key.name,variable});
 }
 if(parameters.size>12)fail("root parameter bound");
 const structure=[];
 for(const p of parameters.values()){
  if(sequence.parameters.some(x=>x.name===p.name))continue;
  const j="p_input->"+lit(p.name),v="(p_input->>"+lit(p.name)+")";
  if(p.type==="string")structure.push(requireSql("jsonb_typeof("+j+") = 'string' AND char_length("+v+") BETWEEN "+p.minLength+" AND "+p.maxLength,"P0400","Invalid root criterion"));
  else structure.push(requireSql("jsonb_typeof("+j+") = 'number'","P0400","Invalid root criterion"),requireSql(v+"::numeric = trunc("+v+"::numeric) AND "+v+"::numeric BETWEEN "+p.min+" AND "+p.max,"P0400","Invalid root bounds"));
 }
 return {roles:[...roles.values()],parameters:[...parameters.values()],requiredReads:[...reads],sql:sql.join("\n"),declarations,structureSql:structure.join("\n")};
}
export function rankedSequenceCollectionPlan(ir,spec){
 if(!shape(spec,Object.hasOwn(spec??{},"roots")?"collection,roots,sequence":"collection,sequence"))fail("sequence collection shape");
 const sequence=rankedSequencePlan(ir,spec.sequence),collection=rankedCollectionPlan(ir,spec.collection,sequence.parameters);
 if(sequence.parameters.some(p=>p.name===collection.rowsField)||
    collection.roles.some(r=>r.entity===sequence.entity)||
    collection.updates.some(u=>u.effect.destination.resource===sequence.entity))fail("root/collection overlap");
 const extra=rootRolePlans(ir,sequence,spec.roots??[],collection);
 const reads=[...new Set([...sequence.requiredReads,...collection.requiredReads,...extra.requiredReads])].sort();
 const writes=[...new Set([...sequence.requiredWrites,...collection.requiredWrites])].sort();
 if(writes.some(g=>reads.includes(g)))fail("overlapping composition grants");
 const structure=[requireSql("jsonb_typeof(p_input) = 'object'","P0400","Invalid command object"),
  requireSql("(SELECT count(*) FROM jsonb_object_keys(p_input)) = "+(extra.parameters.length+1),"P0400","Invalid command fields"),
  sequence.structureSql,extra.structureSql,collection.structureSql].join("\n");
 return {profile:"ranked-sequence-collection-candidate/v1",sequence,collection,rootRoles:extra.roles,rootParameters:extra.parameters,requiredReads:reads,requiredWrites:writes,
  declarations:[...sequence.declarations,...extra.declarations,...collection.declarations],structureSql:structure,
  rootSql:[sequence.sql,extra.sql].filter(Boolean).join("\n"),loopStart:collection.loopStart,perRowSql:[collection.resolutionSql,...collection.updates.map(u=>u.sql)].join("\n"),loopEnd:collection.loopEnd,
  transaction:{isolation:"serializable",retry:"entire-transaction",onFailure:"rollback-all",ordering:"root-then-input-ordinality"},
  pending:["operation-authority","server-owned-header-and-detail","exact-derived-values","result-binding","generated-runtime","native-acceptance"]};
}
/** Independently compare the complete request to the checked plan.
 * Bounds must be explicitly present; permissive source models are not
 * silently upgraded. A resolver may only return already checked schemas.
 */
export function assertRankedSequenceCollectionRequest(plan,request,resolve=x=>x){
 const metadata=["description","title","example","examples"];
 const object=(raw,names)=>{
  const s=resolve(raw);
  if(!plain(s)||s.type!=="object"||!plain(s.properties)||Object.keys(s.properties).sort().join(",")!==[...names].sort().join(",")||
    !Array.isArray(s.required)||[...s.required].sort().join(",")!==[...names].sort().join(",")||
    Object.keys(s).some(k=>!["type","properties","required","additionalProperties",...metadata].includes(k))||
    s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("wire object");
  return s.properties;
 };
 const scalar=(raw,p)=>{
  const s=resolve(raw);
  if(!plain(s))fail("wire scalar");
  if(p.type==="string"){
   if(s.type!=="string"||s.minLength!==p.minLength||s.maxLength!==p.maxLength||
     Object.keys(s).some(k=>!["type","minLength","maxLength",...metadata].includes(k)))fail("wire string bounds");
  }else if(s.type!=="integer"||s.format!=="int32"||s.minimum!==p.min||s.maximum!==p.max||
    Object.keys(s).some(k=>!["type","format","minimum","maximum",...metadata].includes(k)))fail("wire integer bounds");
 };
 const root=object(request,[...plan.rootParameters.map(p=>p.name),plan.collection.rowsField]);
 for(const p of plan.rootParameters)scalar(root[p.name],p);
 const a=resolve(root[plan.collection.rowsField]);
 if(!plain(a)||a.type!=="array"||a.minItems!==plan.collection.minRows||a.maxItems!==plan.collection.maxRows||
   Object.keys(a).some(k=>!["type","items","minItems","maxItems",...metadata].includes(k)))fail("wire collection bounds");
 const row=object(a.items,plan.collection.parameters.map(p=>p.name));
 for(const p of plan.collection.parameters)scalar(row[p.name],p);
 return plan;
}

/** Bind a bounded server-authored header/detail graph over the same
 * sequence + collection transaction. Each identity is generated in the
 * transaction and can only flow to a later, proven restrictive FK.
 * This is still an internal planner, not an operation/runtime binding.
 */
export function rankedAuthoredCollectionPlan(ir,spec){
 if(!shape(spec,Object.hasOwn(spec??{},"result")?"create,result,transaction":"create,transaction")||!Array.isArray(spec.create)||spec.create.length<2||spec.create.length>8)fail("authored graph shape");
 const transaction=rankedSequenceCollectionPlan(ir,spec.transaction);
 const {sequence,collection}=transaction;
 const entity=n=>ir.entities.find(e=>e.name===n),created=new Map(),tables=new Set([sequence.entity,...transaction.rootRoles.map(r=>r.entity),...collection.roles.map(r=>r.entity)]);
 const reads=new Set(transaction.requiredReads),writes=new Set(transaction.requiredWrites),steps=[],headers=[],details=[];
 // Reuse the bounded neutral operation vocabulary of the existing ranked
 // command. A future public binder must additionally check the actual
 // command capability and complete response schema.
 const allowed=new Set(["create","get","listPage","selectOne","windowedDistinctAggregate","health","rankedTransaction","partitionedPendingJob"]);
 if(ir.operations.some(o=>!allowed.has(o.behavior?.kind)||o.behavior.kind==="create"&&!shape(o.behavior,"kind")))fail("unreviewed authored graph operation");
 const sourceIdentity=(e,sql)=>{
  const f=field(e,e.publicIdentity);
  if(!f||f.type!=="string"||!f.required||f.nullable||!f.unique||f.reference||!Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength))fail("reference source identity");
  return {entity:e.name,sql,min:f.minLength,max:f.maxLength};
 };
 const resolveRef=(v,phase,deps)=>{
  if(shape(v,"kind")&&v.kind==="root")return sourceIdentity(entity(sequence.entity),sequence.rootVariable);
  if(shape(v,"alias,kind")&&v.kind==="rootRole"){
   const r=transaction.rootRoles.find(r=>r.alias===v.alias);if(r)return sourceIdentity(entity(r.entity),r.variable);
  }
  if(shape(v,"alias,kind")&&v.kind==="created"&&created.has(v.alias)){
   const r=created.get(v.alias);
   if(phase==="header"&&r.phase!=="header")fail("header depends on per-row value");
   deps.add(v.alias);return {entity:r.entity,sql:r.variable,min:36,max:36};
  }
  if(shape(v,"alias,kind")&&v.kind==="rowRole"&&phase==="detail"){
   const r=collection.roles.find(r=>r.alias===v.alias);
   if(r)return sourceIdentity(entity(r.entity),r.variable);
  }
  fail("unproven creation reference");
 };
 // Read a proven role, never a caller-provided table/column or expression.
 const stored=(role,name,phase,type)=>{
  const r=phase==="detail"?collection.roles.find(x=>x.alias===role):undefined;
  const root=role==="sequence"?{entity:sequence.entity,key:sequence.key,variable:sequence.rootVariable}:transaction.rootRoles.find(x=>x.alias===role);
  if(r&&root)fail("ambiguous stored role");
  const selected=r??root,e=selected&&entity(selected.entity),f=field(e,name);
  if(!selected||!id(name)||!f||!f.required||f.nullable||f.reference||f.ownerManaged||f.readCapability||f.type!==type)fail("stored source");
  return {f,sql:"(SELECT "+q(f.name)+" FROM "+q(e.name)+" WHERE "+q(selected.key)+" = "+selected.variable+")"};
 };
 const textBounds=(f)=>{if(!Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength)||f.minLength<0||f.maxLength<f.minLength||f.maxLength>500)fail("stored text bounds");return f;};
 const textFits=(src,dst)=>{textBounds(src);textBounds(dst);if(src.minLength<dst.minLength||src.maxLength>dst.maxLength)fail("stored text destination");};
 const integerSource=(v,phase)=>{
  if(shape(v,"field,kind,role")&&v.kind==="stored"){
   const r=stored(v.role,v.field,phase,"int32");if(!int(r.f.min)||!int(r.f.max))fail("stored integer bounds");
   return {min:r.f.min,max:r.f.max,sql:r.sql};
  }
  if(shape(v,"kind")&&v.kind==="sequence")return {min:sequence.allocated.min,max:sequence.allocated.max,sql:sequence.allocated.variable};
  if(shape(v,"kind")&&v.kind==="ordinal"&&phase==="detail")return {min:1,max:collection.maxRows,sql:"v_ordinal"};
  if(shape(v,"kind")&&v.kind==="rowCount")return {min:collection.minRows,max:collection.maxRows,sql:"jsonb_array_length(p_input->"+lit(collection.rowsField)+")"};
  if(shape(v,"kind,rootParameter,rowParameter")&&v.kind==="allEqual"){
   const row=collection.parameters.find(p=>p.name===v.rowParameter),root=transaction.rootParameters.find(p=>p.name===v.rootParameter);
   if(!row||!root||row.type!=="string"||!sameParam(row,root))fail("locality parameter drift");
   return {min:0,max:1,sql:"(CASE WHEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_input->"+lit(collection.rowsField)+") AS r(item) WHERE (r.item->>"+lit(row.name)+") IS DISTINCT FROM (p_input->>"+lit(root.name)+")) THEN 1 ELSE 0 END)"};
  }
  if(shape(v,"kind,value")&&v.kind==="integer"&&int(v.value))return {min:v.value,max:v.value,sql:String(v.value)};
  if(shape(v,"kind,name")&&v.kind==="rowParameter"&&phase==="detail"){
   const p=collection.parameters.find(p=>p.name===v.name&&p.type==="int32");
   if(p)return {min:p.min,max:p.max,sql:"("+value(p.name)+")::numeric::integer"};
  }
  fail("unproven creation integer");
 };
 for(const item of spec.create){
  if(!shape(item,"alias,entity,fields,phase")||!id(item.alias)||!id(item.entity)||created.has(item.alias)||tables.has(item.entity)||
     !["header","detail"].includes(item.phase)||item.phase==="header"&&details.length||
     !Array.isArray(item.fields)||!item.fields.length||item.fields.length>32||
     item.fields.some(x=>!shape(x,"field,value")||!id(x.field))||
     new Set(item.fields.map(x=>x.field)).size!==item.fields.length)fail("authored row shape");
  const e=entity(item.entity);
  if(!cleanEntity(e)||!Array.isArray(e.fields)||e.fields.length>32||
     e.fields.some(f=>!id(f.name)||f.initial!==undefined||f.fixedInitial||f.serverTimestamp||f.pattern||f.choices)||
     new Set(e.fields.map(f=>snake(f.name))).size!==e.fields.length)fail("authored entity");
  if(ir.operations.some(o=>o.entity===e.name&&!["get","listPage"].includes(o.behavior?.kind)||
    o.behavior?.kind==="rankedTransaction"&&(o.behavior.spec?.create?.entity===e.name||o.behavior.spec?.selection?.roles?.some(r=>r.entity===e.name))))fail("server-owned graph authority");
  assertNeutralScope(ir,[e]);reads.add(directReadGrant(ir,e,"authored graph"));
  const supplied=new Set(item.fields.map(x=>x.field));
  if(e.fields.some(f=>f.required&&!supplied.has(f.name))||!supplied.has(e.publicIdentity))fail("incomplete authored row");
  // Optional columns are omitted, not implicitly fabricated; the eventual
  // response binder must preserve the declared optional-field convention.
  const columns=[],values=[],guards=[],deps=new Set();let uuid=0;
  for(const binding of item.fields){
   const f=field(e,binding.field),v=binding.value;
   if(!f||!f.required||f.nullable||!plain(v))fail("creation field");
   columns.push(q(f.name));
   if(shape(v,"kind")&&v.kind==="uuid"){
    if(f.name!==e.publicIdentity||f.type!=="string"||f.unique!==true||f.reference||
       !Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength)||f.minLength>36||f.maxLength<36||++uuid!==1)fail("authored UUID");
    values.push("gen_random_uuid()::text");
   }else if(f.reference){
    const r=resolveRef(v,item.phase,deps);
    if(f.type!=="string"||f.reference.onDelete!=="restrict"||f.reference.target!==r.entity||
       !Number.isInteger(f.minLength)||!Number.isInteger(f.maxLength)||f.minLength>r.min||f.maxLength<r.max)fail("authored FK bounds");
    values.push(r.sql);
   }else if(f.type==="string"&&!f.unique&&!f.reference){
    if(shape(v,"field,kind,role")&&v.kind==="stored"){
     const src=stored(v.role,v.field,item.phase,"string");textFits(src.f,f);values.push(src.sql);
    }else if(shape(v,"fields,kind,parameter,role")&&v.kind==="indexedText"&&item.phase==="detail"){
     const selector=transaction.rootParameters.find(p=>p.name===v.parameter&&p.type==="int32");
     if(!selector||!Array.isArray(v.fields)||v.fields.length<1||v.fields.length>16||selector.max-selector.min+1!==v.fields.length||new Set(v.fields).size!==v.fields.length)fail("indexed text selector");
     const sources=v.fields.map(name=>stored(v.role,name,item.phase,"string"));
     for(const src of sources)textFits(src.f,f);
     const expr="(CASE (p_input->>"+lit(selector.name)+")::integer "+sources.map((src,i)=>"WHEN "+(selector.min+i)+" THEN "+src.sql).join(" ")+" END)";
     guards.push(requireSql("char_length("+expr+") BETWEEN "+f.minLength+" AND "+f.maxLength,"P0409","Indexed text invariant"));values.push(expr);
    }else if(shape(v,"absent,kind,marker,present,sources")&&v.kind==="allContain"&&item.phase==="detail"){
     if(typeof v.marker!=="string"||!/^[A-Za-z0-9 _-]{1,40}$/.test(v.marker)||!Array.isArray(v.sources)||v.sources.length<2||v.sources.length>4||
        v.sources.some(s=>!shape(s,"field,role"))||new Set(v.sources.map(s=>s.role+"."+s.field)).size!==v.sources.length||
        ![v.present,v.absent].every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,16}$/.test(x))||v.present===v.absent)fail("text marker descriptor");
     textFits({minLength:Math.min(v.present.length,v.absent.length),maxLength:Math.max(v.present.length,v.absent.length)},f);
     const sources=v.sources.map(s=>stored(s.role,s.field,item.phase,"string"));sources.forEach(s=>textBounds(s.f));
     values.push("(CASE WHEN "+sources.map(s=>"position('"+v.marker+"' in "+s.sql+") > 0").join(" AND ")+" THEN '"+v.present+"' ELSE '"+v.absent+"' END)");
    }else fail("unsupported authored text");
   }else if(f.type==="decimal"&&!f.unique&&shape(v,"field,kind,role")&&v.kind==="stored"){
    const src=stored(v.role,v.field,item.phase,"decimal");
    try{assertDecimalField(src.f,v.role+"."+v.field);assertDecimalField(f,e.name+"."+f.name);}catch{fail("stored decimal metadata");}
    const a=src.f.decimal,b=f.decimal;
    if(a.min===undefined||a.max===undefined||b.min===undefined||b.max===undefined||a.scale!==b.scale||
       exactMinorUnits(a.min,a.precision,a.scale)<exactMinorUnits(b.min,b.precision,b.scale)||exactMinorUnits(a.max,a.precision,a.scale)>exactMinorUnits(b.max,b.precision,b.scale))fail("stored decimal bounds");
    values.push(src.sql);
   }else if(f.type==="int32"&&!f.unique){
    const n=integerSource(v,item.phase);
    if(!int(f.min)||!int(f.max)||n.min<f.min||n.max>f.max)fail("authored integer range");
    values.push(n.sql);
   }else if(f.type==="decimal"&&!f.unique&&item.phase==="detail"&&shape(v,"field,kind,parameter,role")&&v.kind==="rowProduct"){
    const r=collection.roles.find(r=>r.alias===v.role),src=r&&field(entity(r.entity),v.field),p=collection.parameters.find(p=>p.name===v.parameter&&p.type==="int32");
    // Exact catalog price times integral row quantity, without implicit
    // rounding or client-supplied price. Read in the same snapshot.
    if(!r||!id(v.field)||!clean(src)||src.type!=="decimal"||!p||p.min<0||collection.updates.some(u=>u.effect.destination.resource===r.entity&&u.effect.destination.field===src.name))fail("derived decimal source");
    try{assertDecimalField(src,r.entity+"."+src.name);assertDecimalField(f,e.name+"."+f.name);}catch{fail("derived decimal metadata");}
    const a=src.decimal,b=f.decimal;
    if(a.min===undefined||a.max===undefined||b.min===undefined||b.max===undefined||a.scale!==b.scale)fail("derived decimal scale or bounds");
    const lo=exactMinorUnits(a.min,a.precision,a.scale),hi=exactMinorUnits(a.max,a.precision,a.scale),
     dstLo=exactMinorUnits(b.min,b.precision,b.scale),dstHi=exactMinorUnits(b.max,b.precision,b.scale);
    if(lo<0n||hi*BigInt(p.max)>INTEGER_EXPRESSION_LIMIT||lo*BigInt(p.min)<dstLo||hi*BigInt(p.max)>dstHi)fail("derived decimal range");
    const expr="((SELECT "+q(src.name)+" FROM "+q(r.entity)+" WHERE "+q(r.key)+" = "+r.variable+") * ("+value(p.name)+")::numeric)";
    guards.push(requireSql(expr+" BETWEEN "+b.min+" AND "+b.max,"P0409","Derived decimal invariant"));
    values.push(expr);
   }else if(f.type==="utcDateTime"&&!f.unique&&shape(v,"kind")&&v.kind==="transactionTime"){
    values.push("transaction_timestamp()");
   }else fail("unsupported authored value");
  }
  if(uuid!==1)fail("missing authored identity");
  const variable="v_authored_"+created.size;
  const effect=bindRowCreate({resource:e.name,fields:item.fields.map(x=>x.field),source:item.phase==="header"?"bound-values":"input-rows",
    maxRows:item.phase==="header"?1:collection.maxRows});
  // Detail rows must be related to a header or prior detail in the same
  // iteration. Independent arbitrary server inserts are not admitted.
  if(item.phase==="detail"&&!deps.size)fail("unrelated authored detail");
  const sql=[...guards,"INSERT INTO "+q(e.name)+" ("+columns.join(",")+") VALUES ("+values.join(",")+") RETURNING "+q(e.publicIdentity)+" INTO "+variable+";"].join("\n");
  const out={alias:item.alias,entity:e.name,phase:item.phase,variable,effect,after:[...deps],sql:sql+" "+requireSql("FOUND AND "+variable+" IS NOT NULL","P0409","Authored row missing")};
  created.set(item.alias,out);tables.add(e.name);steps.push({id:item.alias,effect,after:[...deps]});
  (item.phase==="header"?headers:details).push(out);
 }
 if(!headers.length||!details.length||[...reads].some(g=>writes.has(g)))fail("incomplete graph or overlapping grants");
 const schedule=planEffectOrder(steps);
 const order=parts=>schedule.steps.flatMap(s=>parts.filter(p=>p.alias===s.id)).map(p=>p.sql).join("\n");
 const result=spec.result===undefined?null:authoredCollectionResult(ir,spec,transaction,created);
 return {profile:"ranked-authored-collection-candidate/v1",transaction,requiredReads:[...reads].sort(),requiredWrites:[...writes].sort(),
  serverOwnedEntities:[...created.values()].map(r=>r.entity),created:[...created.values()],schedule,
  declarations:[...transaction.declarations,...[...created.values()].map(r=>r.variable+" text"),...(result?.declarations??[])],
  structureSql:transaction.structureSql,rootSql:transaction.rootSql,headerSql:order(headers),loopStart:transaction.loopStart,
  perRowSql:[transaction.perRowSql,order(details)].join("\n"),loopEnd:transaction.loopEnd,
  ...(result?{result,resultSql:result.sql}:{}),
  pending:["operation-authority",...(!result?["exact-aggregate-and-adjusted-total"]:[]),"response-schema-binding","generated-runtime","native-acceptance"]};
}

/** Result over only the freshly authored header and its dependent rows.
 * Calculate a bounded exact sum from committed-to-be data, not the request.
 * Optional rates are fractional values (0..1) from checked root roles;
 * nonnegative totals use explicit half-up rounding to the result scale.
 */
function authoredCollectionResult(ir,spec,transaction,created){
 const r=spec.result;
 if(!shape(r,"detail,header,total")||
    !shape(r.header,"alias,fields,key")||!shape(r.detail,"alias,fields,key,order,parent")||
    !shape(r.total,Object.hasOwn(r.total??{},"adjustment")?"adjustment,field,key,max,min,precision,scale":"field,key,max,min,precision,scale")||
    ![r.header.key,r.detail.key,r.total.key,r.detail.order,r.detail.parent,r.total.field].every(id)||
    new Set([r.header.key,r.detail.key,r.total.key]).size!==3)fail("result shape");
 const h=created.get(r.header.alias),d=created.get(r.detail.alias),he=ir.entities.find(e=>e.name===h?.entity),de=ir.entities.find(e=>e.name===d?.entity);
 if(h?.phase!=="header"||d?.phase!=="detail"||!he||!de)fail("result phases");
 const child=spec.create.find(x=>x.alias===d.alias),parent=field(de,r.detail.parent),ordinal=field(de,r.detail.order);
 const bound=n=>child.fields.find(x=>x.field===n)?.value;
 if(!parent||parent.reference?.target!==he.name||parent.reference.onDelete!=="restrict"||
    !shape(bound(parent.name),"alias,kind")||bound(parent.name).kind!=="created"||bound(parent.name).alias!==h.alias||
    !ordinal||ordinal.type!=="int32"||!shape(bound(ordinal.name),"kind")||bound(ordinal.name).kind!=="ordinal"||
    !unique(de,[parent.name,ordinal.name]))fail("result child relation");
 const decimal=(f,label)=>{
  if(!clean(f)||f.type!=="decimal"||f.decimal?.min===undefined||f.decimal?.max===undefined)fail("result decimal field");
  try{assertDecimalField(f,label);}catch{fail("result decimal metadata");}
  const x=f.decimal;
  if(x.precision>24)fail("result decimal precision");
  return {...x,lo:exactMinorUnits(x.min,x.precision,x.scale),hi:exactMinorUnits(x.max,x.precision,x.scale)};
 };
 const line=field(de,r.total.field),a=decimal(line,de.name+"."+r.total.field),out=decimal({type:"decimal",required:true,decimal:{precision:r.total.precision,scale:r.total.scale,min:r.total.min,max:r.total.max}},"total");
 if(a.lo<0n||out.lo<0n||a.scale!==out.scale||!child.fields.some(x=>x.field===line.name))fail("sum scale or source");
 let lo=a.lo*BigInt(transaction.collection.minRows),hi=a.hi*BigInt(transaction.collection.maxRows),expr="v_result_sum";
 if(hi>INTEGER_EXPRESSION_LIMIT)fail("sum intermediate bound");
 if(r.total.adjustment!==undefined){
  const ad=r.total.adjustment;
  if(!shape(ad,"discount,taxes")||!Array.isArray(ad.taxes)||ad.taxes.length<1||ad.taxes.length>4)fail("adjusted total shape");
  const rates=[ad.discount,...ad.taxes];
  if(rates.some(x=>!shape(x,"field,role")||!id(x.field)||!id(x.role))||new Set(rates.map(x=>x.role+"."+x.field)).size!==rates.length)fail("adjustment rates");
  const get=x=>{
   const root=x.role==="sequence"?{entity:transaction.sequence.entity,key:transaction.sequence.key,variable:transaction.sequence.rootVariable}:transaction.rootRoles.find(y=>y.alias===x.role);
   const e=ir.entities.find(y=>y.name===root?.entity);
   const f=field(e,x.field);if(!root||!f)fail("adjustment root");
   const b=decimal(f,e.name+"."+f.name),factor=10n**BigInt(b.scale);
   if(b.lo<0n||b.hi>factor||b.scale>8||root.entity===transaction.sequence.entity&&f.name===transaction.sequence.field)fail("fractional rate bounds");
   return {...b,factor,sql:"(SELECT "+q(f.name)+" FROM "+q(e.name)+" WHERE "+q(root.key)+" = "+root.variable+")"};
  };
  const [discount,...taxes]=rates.map(get),scale=Math.max(...[discount,...taxes].map(x=>x.scale)),factor=10n**BigInt(scale);
  const normalized=x=>({lo:x.lo*(factor/x.factor),hi:x.hi*(factor/x.factor)});
  const disc=normalized(discount),tax=taxes.map(normalized);
  const lower=lo*(factor-disc.hi)*(factor+tax.reduce((n,x)=>n+x.lo,0n)),upper=hi*(factor-disc.lo)*(factor+tax.reduce((n,x)=>n+x.hi,0n)),div=factor*factor;
  if(upper>INTEGER_EXPRESSION_LIMIT)fail("adjusted total intermediate bound");
  // All operands are nonnegative. PostgreSQL round(numeric, scale) is
  // therefore equivalent to half-up at the requested scale.
  lo=(lower+div/2n)/div;hi=(upper+div/2n)/div;
  expr="round(v_result_sum * (1 - "+discount.sql+") * (1 + "+taxes.map(x=>x.sql).join(" + ")+"),"+out.scale+")";
 }
 if(lo<out.lo||hi>out.hi)fail("result total range");
 const projection=(e,names,alias)=>{
  if(!Array.isArray(names)||!names.length||names.length>32||new Set(names).size!==names.length||!names.every(id))fail("result fields");
  const required=[],optional=[];
  for(const n of names){
   const f=field(e,n);
   if(!f||!["string","int32","decimal","utcDateTime"].includes(f.type)||f.ownerManaged||f.readCapability)fail("result field policy");
   if(f.type==="decimal"){try{assertDecimalField(f,e.name+"."+f.name);}catch{fail("projection decimal");}}
   const col=alias+"."+q(n),v=f.type==="decimal"?col+"::text":f.type==="utcDateTime"?"to_char("+col+" AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')":col;
   (f.required&&!f.nullable?required:optional).push(lit(n),v);
  }
  const build=xs=>"jsonb_build_object("+xs.join(",")+")";
  return {sql:build(required)+(optional.length?" || jsonb_strip_nulls("+build(optional)+")":""),fields:names.map(n=>field(e,n))};
 };
 const hp=projection(he,r.header.fields,"h"),dp=projection(de,r.detail.fields,"d");
 const sql=[
  "SELECT "+hp.sql+" INTO v_result_header FROM "+q(he.name)+" h WHERE h."+q(he.publicIdentity)+" = "+h.variable+";",
  requireSql("FOUND AND v_result_header IS NOT NULL","P0409","Result header missing"),
  "SELECT jsonb_agg("+dp.sql+" ORDER BY d."+q(ordinal.name)+"),sum(d."+q(line.name)+"),count(*) INTO v_result_lines,v_result_sum,v_result_count FROM "+q(de.name)+" d WHERE d."+q(parent.name)+" = "+h.variable+";",
  requireSql("v_result_count = jsonb_array_length(p_input->"+lit(transaction.collection.rowsField)+") AND v_result_sum IS NOT NULL","P0409","Result detail count"),
  "v_result_total := "+expr+";",
  requireSql("v_result_total BETWEEN "+out.min+" AND "+out.max,"P0409","Result total bounds"),
  "v_result := jsonb_build_object("+lit(r.header.key)+",v_result_header,"+lit(r.detail.key)+",v_result_lines,"+lit(r.total.key)+",v_result_total::numeric("+out.precision+","+out.scale+")::text);"
 ].join("\n");
 return {declarations:["v_result_header jsonb","v_result_lines jsonb","v_result_sum numeric","v_result_count bigint","v_result_total numeric","v_result jsonb"],sql,
  response:{[r.header.key]:{type:"object",fields:hp.fields},[r.detail.key]:{type:"array",minItems:transaction.collection.minRows,maxItems:transaction.collection.maxRows,fields:dp.fields},[r.total.key]:{type:"decimal",precision:out.precision,scale:out.scale,min:out.min,max:out.max}},
  totalRange:{minMinorUnits:lo.toString(),maxMinorUnits:hi.toString()}};
}
