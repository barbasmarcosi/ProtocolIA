// Generic planner, IR and OpenAPI binding for protected window counts.
// All names, paths, threshold and window originate in a reviewed finite IR.
import {assertNeutralScope,directReadGrant} from './protected-collection.mjs';
function build(ir,op,spec,assertNeutralScope,directReadGrant){
 const fail=reason=>{throw Error("Unsupported windowed distinct aggregate: "+reason);};
 const safe=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(x)&&!["constructor","prototype","__proto__"].includes(x);
 const exact=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).sort().join(",")===keys;
 const id=x=>{if(!safe(x))fail("identifier");return '"'+x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
 const col=(a,f)=>a+"."+id(f);
 const field=(e,n)=>e?.fields.find(f=>f.name===n);
 const entity=n=>ir.entities.find(e=>e.name===n);
 const plain=f=>f&&f.required===true&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.assignedReviewer;
 const identity=e=>{const f=field(e,e?.publicIdentity);if(!plain(f)||f.type!=="string"||!f.unique||f.reference||!safe(f.name))fail("identity");return f;};
 const integer=f=>plain(f)&&f.type==="int32"&&!f.reference;
 const ref=(f,e)=>plain(f)&&f.type==="string"&&f.reference?.target===e?.name&&f.reference.onDelete==="restrict";
 const unique=(e,names)=>Array.isArray(e.uniqueTogether)&&e.uniqueTogether.length===names.length&&names.every(n=>e.uniqueTogether.includes(n));
 if(!exact(spec,"anchor,criteria,detail,lookup,result,rootScope,sequence,threshold,window")||!safe(spec.result)||
  !Number.isInteger(spec.window)||spec.window<1||spec.window>1000||
  !exact(spec.sequence,"entity,number,rootRef")||!exact(spec.detail,"entity,key,sequenceRef")||
  !exact(spec.lookup,"entity,key,measure,scope")||!exact(spec.threshold,"max,min,parameter")||
  !safe(spec.threshold.parameter)||!Number.isInteger(spec.threshold.min)||!Number.isInteger(spec.threshold.max)||
  spec.threshold.min< -2147483648||spec.threshold.max>2147483647||spec.threshold.min>spec.threshold.max||
  !Array.isArray(spec.criteria)||spec.criteria.length<2||spec.criteria.length>4)fail("shape");
 if(op.method!=="POST"||typeof op.request!=="string"||typeof op.path!=="string"||op.path.includes("{")||
  ![200,400,401,403,404,409].every(n=>op.statuses?.includes(n)))fail("operation shape");
 const root=entity(op.entity),sequence=entity(spec.sequence.entity),detail=entity(spec.detail.entity),lookup=entity(spec.lookup.entity);
 if(![root,sequence,detail,lookup].every(Boolean)||new Set([root,sequence,detail,lookup]).size!==4)fail("graph");
 const rootId=identity(root),seqId=identity(sequence),lookupId=identity(lookup);identity(detail);
 const scope=field(root,spec.rootScope),scopeEntity=entity(scope?.reference?.target);
 const detailKey=field(detail,spec.detail.key),keyEntity=entity(detailKey?.reference?.target);
 if(!scopeEntity||!keyEntity||new Set([root,sequence,detail,lookup,scopeEntity,keyEntity]).size!==6||
  !ref(scope,scopeEntity)||!ref(detailKey,keyEntity)||!ref(field(sequence,spec.sequence.rootRef),root)||
  !ref(field(detail,spec.detail.sequenceRef),sequence)||!ref(field(lookup,spec.lookup.scope),scopeEntity)||
  !ref(field(lookup,spec.lookup.key),keyEntity)||spec.lookup.scope===spec.lookup.key||
  !integer(field(root,spec.anchor))||!integer(field(sequence,spec.sequence.number))||!integer(field(lookup,spec.lookup.measure))||
  !unique(sequence,[spec.sequence.rootRef,spec.sequence.number])||!unique(lookup,[spec.lookup.scope,spec.lookup.key]))fail("reference or uniqueness");
 identity(scopeEntity);identity(keyEntity);
 const params=[],fields=[];
 for(const c of spec.criteria){
  if(!exact(c,"field,parameter")||!safe(c.parameter)||!safe(c.field)||params.some(p=>p.name===c.parameter)||fields.includes(c.field)||c.parameter===spec.threshold.parameter)fail("criteria");
  const f=field(root,c.field);
  if(!plain(f)||!["string","int32"].includes(f.type)||f.pattern||f.choices)fail("criterion field");
  fields.push(c.field);params.push({name:c.parameter,type:f.type,...(f.type==="string"?{minLength:f.minLength??0,maxLength:f.maxLength??255}:{min:f.min??-2147483648,max:f.max??2147483647})});
 }
 if(!unique(root,fields)||!fields.includes(spec.rootScope))fail("root uniqueness or scope");
 params.push({name:spec.threshold.parameter,type:"int32",min:spec.threshold.min,max:spec.threshold.max});
 const graph=[root,sequence,detail,lookup,scopeEntity,keyEntity];
 assertNeutralScope(ir,graph);
 const rootGrant=directReadGrant(ir,root,"window root");
 if(op.capability!==rootGrant)fail("root grant");
 const requiredReads=[...new Set(graph.map(e=>directReadGrant(ir,e,"window "+e.name)))].filter(g=>g!==rootGrant).sort();
 const buildSql=placeholder=>{
  const anchor=col("s",spec.anchor)+"::bigint",seq=col("o",spec.sequence.number)+"::bigint";
  const items="SELECT DISTINCT "+col("d",spec.detail.key)+" AS item_key FROM "+id(sequence.name)+" o JOIN "+id(detail.name)+" d ON "+col("d",spec.detail.sequenceRef)+" = "+col("o",seqId.name)+" WHERE "+col("o",spec.sequence.rootRef)+" = "+col("s",rootId.name)+" AND "+seq+" >= "+anchor+" - "+spec.window+" AND "+seq+" < "+anchor;
  const missing="count(*) FILTER (WHERE "+col("k",lookupId.name)+" IS NULL)",low="count(*) FILTER (WHERE "+col("k",spec.lookup.measure)+" < "+placeholder(params.length-1)+")";
  const aggregate="SELECT "+missing+"::integer AS missing_count,"+low+"::integer AS qualifying_count FROM ("+items+") i LEFT JOIN "+id(lookup.name)+" k ON "+col("k",spec.lookup.key)+" = i.item_key AND "+col("k",spec.lookup.scope)+" = "+col("s",spec.rootScope);
  return "SELECT CASE WHEN a.missing_count = 0 THEN jsonb_build_object('"+spec.result+"',a.qualifying_count)::text ELSE NULL END AS result,a.missing_count FROM "+id(root.name)+" s CROSS JOIN LATERAL ("+aggregate+") a WHERE "+spec.criteria.map((c,i)=>col("s",c.field)+" = "+placeholder(i)).join(" AND ");
 };
 return {profile:"windowed-distinct-aggregate/v1",parameters:params,requiredReads,nest:buildSql(i=>"$"+(i+1)),spring:buildSql(i=>":"+params[i].name),result:spec.result,
  // The runtime must distinguish zero roots (404) from missing lookup rows
  // (409); a null result is never accepted as a successful count.
  missingRootStatus:404,missingLookupStatus:409};
}
export function windowedDistinctAggregatePlan(ir,op,spec){return build(ir,op,spec,assertNeutralScope,directReadGrant);}

export function windowedDistinctAggregatePlans(ir,api){
 const plans=new Map();
 for(const op of ir.operations){
  if(op.behavior?.kind!=="windowedDistinctAggregate"){
   if(op.behavior?.windowedDistinctAggregate!==undefined)throw Error("Orphan windowed aggregate descriptor");
   continue;
  }
  const descriptor=op.behavior.windowedDistinctAggregate;
  if(!descriptor||Object.keys(descriptor).sort().join(",")!=="profile,spec"||descriptor.profile!=="windowed-distinct-aggregate/v1"||
     Object.keys(op.behavior).sort().join(",")!=="kind,windowedDistinctAggregate"||op.responseMapping!==undefined||plans.has(op.name))
   throw Error("Invalid windowed aggregate IR binding");
  const plan=windowedDistinctAggregatePlan(ir,op,descriptor.spec);
  if(api!==undefined)assertWindowWire(api,op,plan,descriptor.spec);
  plans.set(op.name,plan);
 }
 return plans;
}

// Only local, plain OpenAPI schemas; no remote refs, unions or unknown constraints.
function assertWindowWire(api,op,plan,spec){
 const fail=()=>{throw Error("Invalid windowed aggregate OpenAPI wire: "+op.name);};
 const resolve=s=>{
  if(!s?.$ref)return s;
  const m=/^#\/components\/schemas\/([A-Za-z0-9_.-]+)$/.exec(s.$ref);
  if(!m||Object.keys(s).length!==1)fail();
  const target=api.components?.schemas?.[m[1]];
  if(!target||target.$ref)fail();return target;
 };
 const keys=(a,b)=>Array.isArray(a)&&a.length===b.length&&[...a].sort().join(",")===[...b].sort().join(",");
 const object=(s,names)=>{
  const v=resolve(s);
  if(!v||v.type!=="object"||!keys(Object.keys(v.properties??{}),names)||!keys(v.required,names)||
   Object.keys(v).some(k=>!["type","properties","required","description","title","additionalProperties"].includes(k))||
   (v.additionalProperties!==undefined&&v.additionalProperties!==false))fail();
  return v.properties;
 };
 const scalar=(s,p,strict=false)=>{
  const v=resolve(s),integer=p.type==="int32";
  const bounds=integer?["minimum","maximum"]:["minLength","maxLength"];
  const allowed=["type","format","description","title","example","examples",...bounds];
  if(!v||v.type!==(integer?"integer":"string")||(integer?v.format!=="int32":v.format!==undefined)||Object.keys(v).some(k=>!allowed.includes(k)))fail();
  const expected=integer?[p.min,p.max]:[p.minLength,p.maxLength];
  for(let i=0;i<2;i++)if((strict||Object.hasOwn(v,bounds[i]))&&v[bounds[i]]!==expected[i])fail();
 };
 const ep=api.paths?.[op.path]?.post;
 if(!ep||ep.parameters?.length||ep.requestBody?.required!==true||!keys(Object.keys(ep.responses??{}),op.statuses.map(String)))fail();
 const body=object(ep.requestBody.content?.["application/json"]?.schema,plan.parameters.map(p=>p.name));
 for(const p of plan.parameters)scalar(body[p.name],p,p.name===spec.threshold.parameter);
 const result=object(ep.responses["200"].content?.["application/json"]?.schema,[plan.result]);
 scalar(result[plan.result],{type:"int32"},true);
}
// Share the existing runtime's parameter validation and read authorization.
// This adapter is not a selection by rank: the discriminator is explicit and
// a missing lookup must fail, not be interpreted as a legitimate zero.
export function protectedWindowRuntimePlans(ir,api){
 return new Map([...windowedDistinctAggregatePlans(ir,api)].map(([name,p])=>[name,{
  alternatives:[{nest:p.nest,spring:p.spring,parameters:p.parameters,position:"windowed"}],source:"body",requiredReads:p.requiredReads
 }]));
}
