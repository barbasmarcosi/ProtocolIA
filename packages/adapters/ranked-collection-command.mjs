/** Checked command boundary and SQL lowering for authored collection plans.
 * Candidate only: compiler registration and adapter dispatch are separate.
 * Caller must enforce actual authenticated grants, SERIALIZABLE transaction,
 * rollback and bounded retry on explicit serialization/deadlock failures.
 */
import {rankedAuthoredCollectionPlan,assertRankedSequenceCollectionRequest} from "./ranked-collection-plan.mjs";
const fail=x=>{throw Error("Unsupported authored collection command: "+x);};
const plain=x=>x&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).sort().join(",")===[...keys].sort().join(",");
const id=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
const grant=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(x)&&x!=="public"&&!/\.(tenant|checked)$/.test(x);
const metadata=["description","title","example","examples"];
function responseSchema(plan,raw,resolve){
 const object=(v,fields,required)=>{
  const s=resolve(v);
  if(!plain(s)||s.type!=="object"||!exact(s.properties,fields)||!Array.isArray(s.required)||
    s.required.length!==required.length||[...s.required].sort().join(",")!==[...required].sort().join(",")||
    Object.keys(s).some(k=>!["type","properties","required","additionalProperties",...metadata].includes(k))||
    s.additionalProperties!==undefined&&s.additionalProperties!==false)fail("response object");
  return s.properties;
 };
 const scalar=(v,f)=>{
  const s=resolve(v),type=f.type==="int32"?"integer":"string";
  if(!plain(s)||s.type!==type||
    (f.type==="int32"?s.format!=="int32":f.type==="utcDateTime"?s.format!=="date-time":f.type==="decimal"?s.format!==undefined&&s.format!=="decimal":s.format!==undefined)||
    Object.keys(s).some(k=>!["type","format","minimum","maximum","minLength","maxLength",...metadata].includes(k)))fail("response scalar");
  for(const [k,n] of [["minimum","min"],["maximum","max"],["minLength","minLength"],["maxLength","maxLength"]])
   if(Object.hasOwn(s,k)&&s[k]!==f[n])fail("response scalar bounds");
 };
 const fields=(raw,fs)=>{
  if(fs.some(f=>f.required&&f.nullable))fail("required nullable response unsupported");
  const props=object(raw,fs.map(f=>f.name),fs.filter(f=>f.required).map(f=>f.name));
  for(const f of fs)scalar(props[f.name],f);
 };
 const names=Object.keys(plan.result.response),props=object(raw,names,names);
 for(const [key,v] of Object.entries(plan.result.response)){
  if(v.type==="object")fields(props[key],v.fields);
  else if(v.type==="array"){
   const s=resolve(props[key]);
   if(!plain(s)||s.type!=="array"||s.minItems!==undefined&&s.minItems!==v.minItems||s.maxItems!==undefined&&s.maxItems!==v.maxItems||
     Object.keys(s).some(k=>!["type","items","minItems","maxItems",...metadata].includes(k)))fail("response collection");
   fields(s.items,v.fields);
  }else scalar(props[key],v);
 }
}
export function bindRankedCollectionCommand(ir,name){
 const ops=ir.operations.filter(o=>o.name===name),op=ops[0];
 if(ops.length!==1||!id(name)||op.method!=="POST"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(op.path)||op.path.startsWith("/api/_protocolia")||op.path.startsWith("/api/auth")||
    typeof op.request!=="string"||!grant(op.capability)||!exact(op.behavior,["kind","spec"])||op.behavior.kind!=="rankedCollectionTransaction"||
    !Array.isArray(op.statuses)||[...op.statuses].sort((a,b)=>a-b).join(",")!=="200,400,401,403,409"||op.responseMapping!==undefined)fail("operation");
 // Only this operation is removed from the neutral graph check. Any other
 // unreviewed command remains visible and fails the underlying graph binder.
 const plan=rankedAuthoredCollectionPlan({...ir,operations:ir.operations.filter(o=>o!==op)},op.behavior.spec);
 if(!plan.result||plan.created.find(x=>x.alias===op.behavior.spec.result.header.alias)?.entity!==op.entity||
    [...plan.requiredReads,...plan.requiredWrites].includes(op.capability))fail("command authority or response anchor");
 return plan;
}
export function assertRankedCollectionSchemas(plan,request,response,resolve=x=>x){
 assertRankedSequenceCollectionRequest(plan.transaction,request,resolve);
 responseSchema(plan,response,resolve);
 return plan;
}
export function rankedAuthoredCollectionSql(ir,name,api){
 const plan=bindRankedCollectionCommand(ir,name),op=ir.operations.find(o=>o.name===name);
 const ep=api.paths?.[op.path]?.post;
 const resolve=v=>{
  if(!v?.$ref)return v;
  const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(v.$ref),s=m&&api.components?.schemas?.[m[1]];
  if(!s||s.$ref||!exact(v,["$ref"]))fail("schema reference");return s;
 };
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||!exact(ep.responses,op.statuses.map(String)))fail("HTTP schema");
 assertRankedCollectionSchemas(plan,ep.requestBody.content?.["application/json"]?.schema,ep.responses["200"]?.content?.["application/json"]?.schema,resolve);
 const fn="pia_ranked_collection_"+name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
 if(fn.length>63||!/^pia_ranked_collection_[a-z0-9_]+$/.test(fn))fail("function name");
 const q='public."'+fn+'"';
 const body=["IF current_setting('transaction_isolation') <> 'serializable' THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Serializable transaction required'; END IF;",
  plan.structureSql,plan.rootSql,plan.headerSql,plan.loopStart,plan.perRowSql,plan.loopEnd,plan.resultSql,"RETURN v_result;"].join("\n");
 const ddl="CREATE FUNCTION "+q+"(p_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public AS $pia_collection$\nDECLARE\n"+plan.declarations.join(";\n")+";\nBEGIN\n"+body+"\nEND;\n$pia_collection$;\nREVOKE ALL ON FUNCTION "+q+"(jsonb) FROM PUBLIC;";
 return {functionName:fn,ddl,commandCapability:op.capability,requiredCapabilities:[...new Set([op.capability,...plan.requiredReads,...plan.requiredWrites])].sort(),
  serverOwnedEntities:plan.serverOwnedEntities,
  coveredEntities:[...new Set([plan.transaction.sequence.entity,...plan.transaction.rootRoles.map(r=>r.entity),...plan.transaction.collection.roles.map(r=>r.entity),...plan.serverOwnedEntities])].sort(),
  isolation:"serializable",retry:{sqlstates:["40001","40P01"],maxAttempts:3,unknownCommit:"do-not-retry"},
  errors:{P0400:400,P0409:409},nest:"SELECT "+q+"($1::jsonb) AS result",spring:"SELECT "+q+"(CAST(:input AS jsonb)) AS result"};
}
