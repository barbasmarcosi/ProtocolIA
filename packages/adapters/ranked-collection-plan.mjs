/** Internal bounded ordered collection of ranked selections and integer effects.
 * Not an HTTP operation or authority to execute SQL. The command binder must
 * compose root/header/detail effects, enforce grants, bind OpenAPI and run
 * all fragments inside one SERIALIZABLE transaction.
 */
import {rankedIdentitySelection} from "./selected-read.mjs";
import {bindIntegerAssignment} from "./integer-effect.mjs";
import {compileIntegerBinary} from "./integer-expression.mjs";
import {conditionalAdjustment} from "./ranked-transaction-plan.mjs";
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
export function rankedCollectionPlan(ir,spec){
 if(!shape(spec,"adjustments,maxRows,minRows,parameters,rowsField,selections")||!id(spec.rowsField)||
 !Number.isInteger(spec.minRows)||!Number.isInteger(spec.maxRows)||spec.minRows<1||spec.maxRows<spec.minRows||spec.maxRows>100||
 !Array.isArray(spec.parameters)||spec.parameters.length>8||!Array.isArray(spec.selections)||!spec.selections.length||spec.selections.length>8||
 !Array.isArray(spec.adjustments)||!spec.adjustments.length||spec.adjustments.length>16)fail("shape");
 const params=new Map(),roles=new Map(),reads=new Set(),writes=new Set(),entities=new Set();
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
  const conditional=Object.hasOwn(a??{},"whenBelow");
  if(!shape(a,conditional?"amount,field,role,whenBelow":"amount,field,role")||!roles.has(a.role)||!id(a.field)||!params.has(a.amount))fail("adjustment");
  const r=roles.get(a.role),e=find(r.entity),f=field(e,a.field),p=params.get(a.amount);
  if(!cleanEntity(e)||!clean(f)||f.name===r.key||f.type!=="int32"||!int(f.min)||!int(f.max)||f.min<0||f.min>f.max||e.uniqueTogether?.includes(f.name)||
     [...roles.values()].some(x=>x.entity===e.name&&x.plan.parameters.some(z=>spec.selections.find(y=>y.alias===x.alias).criteria.some(c=>c.parameter===z.name&&c.field===f.name)))||
     p.type!=="int32"||p.min<1||entities.has(e.name))fail("unsafe or overlapping integer effect");
  // One adjustment per physical entity per iteration. Repeated keys in
  // different iterations are intentionally sequential, not deduplicated.
  entities.add(e.name);used.add(a.amount);
  const creators=ir.operations.filter(o=>o.entity===e.name&&o.behavior?.kind==="create");
  if(creators.length!==1||creators[0].method!=="POST"||!shape(creators[0].behavior,"kind")||creators[0].responseMapping||!grant(creators[0].capability))fail("ordinary write authority");
  writes.add(creators[0].capability);
  if(conditional&&(!shape(a.whenBelow,"add,minimum")||!int(a.whenBelow.minimum)||a.whenBelow.minimum<f.min||a.whenBelow.minimum>f.max||!int(a.whenBelow.add)||a.whenBelow.add<1))fail("conditional bounds");
  const target={type:"int",lo:BigInt(f.min),hi:BigInt(f.max),sql:q(f.name)};
  const amount={type:"int",lo:BigInt(p.min),hi:BigInt(p.max),sql:"("+value(a.amount)+")::numeric"};
  const expression=conditional?conditionalAdjustment(target,amount,a.whenBelow,target.sql,amount.sql):compileIntegerBinary("sub",target,amount);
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
