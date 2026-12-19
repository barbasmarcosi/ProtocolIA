import {wireMethod} from "./transport-wire.mjs";
import {composedEntity,privateComposed} from "./guarded-write.mjs";
import {createHash} from "node:crypto";
import {parentScope,linkPredicate,assertParentPaths} from "./parent-path.mjs";
import {sharedAccessModel,levelFunction} from "./shared-access.mjs";
import {referenceListPlan} from "./structured-values.mjs";

/**
 * Contract IR -> bounded, parameter-only SQL query plan.
 * This module runs at generation time. Neither identifiers nor SQL fragments
 * originate from HTTP requests. Both adapters use exactly the same plan.
 */
const safe=value=>{
  if(typeof value!=="string"||!/^[A-Za-z][A-Za-z0-9_]*$/.test(value))
    throw Error("Unsafe query identifier "+JSON.stringify(value));
  return value;
};
const YEAR_MONTH_PATTERN="^[0-9]{4}-(0[1-9]|1[0-2])$";
const snake=value=>safe(value).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const q=value=>'"'+safe(value)+'"';
const table=value=>q(snake(value));
const col=value=>q(snake(value));
// F2: operators and the field types each accepts ("isNull" binds a boolean).
const OPERATORS=Object.freeze({eq:["string","int32","utcDateTime","boolean"],ne:["string","int32","boolean"],
  gte:["int32","utcDateTime"],lte:["int32","utcDateTime"],contains:["string"],in:["string","int32"],
  isNull:["string","int32","utcDateTime","boolean"],has:["string","int32"]});
const COMPARATORS=Object.freeze({eq:"=",ne:"<>",gte:">=",lte:"<=",contains:"ILIKE",in:"IN",isNull:"ISNULL"});
const SORTABLE=["string","int32","utcDateTime","boolean","decimal"];

export function buildQueryPlan(ir,operation){
 const entity=ir.entities.find(e=>e.name===operation.entity);
 const b=operation.behavior;
 if(!entity||b?.kind!=="queryPage"||operation.method!=="GET"||
    !Array.isArray(operation.statuses)||![200,400].every(x=>operation.statuses.includes(x))||
    (/[{}]/.test(operation.path)&&!operation.wire?.parent&&!b.filters?.some(f=>f.path))||b.audit||b.reserve||b.release||b.field||b.input||
    !Array.isArray(b.filters)||b.filters.length<(operation.wire?.parent?0:1)||b.filters.length>10||
    (b.sortable!==undefined&&(!b.sortable||!Array.isArray(b.sortable.fields)||!b.sortable.fields.length||b.sortable.fields.length>8))||
    !b.sort||!["asc","desc"].includes(b.sort.direction)||
    !/^[A-Za-z][A-Za-z0-9_]*$/.test(b.sort.field)||
    operation.capability==="public")
   throw Error("Invalid queryPage operation "+operation.name);
 const sort=entity.fields.find(f=>f.name===b.sort.field);
 if(!sort)throw Error("Unknown query sort field");
 const requiredRead=new Set();
 assertParentPaths(ir,[operation]);
 let scope;
 const parent=parentScope(ir,operation);
 if(parent){
  for(const c of parent.requiredRead)requiredRead.add(c);
  scope={name:parent.parameter,type:parent.type,minLength:parent.minLength,maxLength:parent.maxLength,
    min:parent.min,max:parent.max,pattern:parent.pattern,resolve:parent.resolve,predicate:parent.predicate};
 }
 // F2: under shared access, the page and its total hold only rows the caller may read.
 const shared=sharedAccessModel(ir).rootOf.has(entity.name);
 // GEN-5: a "writes" owner shares its reads, so a composed owned entity may be queried.
 if(entity.fields.some(f=>f.readCapability||f.ownerManaged&&!shared&&(!composedEntity(ir,entity)||privateComposed(ir,entity))))throw Error("Unsafe scoped query root");
 const same=new Set(),viaMap=new Map(),filters=[],indexes=new Map();
 for(const filter of b.filters){
  if(!filter||!safe(filter.parameter)||same.has(filter.parameter)||
     ["limit","offset",operation.wire?.page?.index,operation.wire?.page?.size,b.sortable?.parameter].includes(filter.parameter)||!Object.hasOwn(OPERATORS,filter.operator)||
     !OPERATORS[filter.operator].includes(filter.type)||(filter.group!==undefined&&(filter.link!==undefined||filter.path!==undefined||!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(filter.group))))
   throw Error("Unsafe/duplicate query filter parameter");
  same.add(filter.parameter);
  if(filter.link!==undefined||filter.path!==undefined){
   // GEN-4: rows related through a link entity; on the path, the named row
   // is resolved first (404) and its identity is the bound value.
   const link=linkPredicate(ir,operation,filter);
   for(const c of link.requiredRead)requiredRead.add(c);
   if(filter.path)scope={name:filter.parameter,type:link.type,minLength:link.minLength,maxLength:link.maxLength,
     min:link.min,max:link.max,pattern:link.pattern,resolve:link.resolve,predicate:link.predicate};
   else{
    const linkEntity=ir.entities.find(x=>x.name===filter.link.entity);
    const other=ir.entities.find(x=>x.name===linkEntity.fields.find(x=>x.name===filter.link.target).reference.target);
    const f=other.fields.find(x=>x.name===filter.field);
    filters.push({name:filter.parameter,type:f.type,predicate:link.predicate,
      minLength:f.minLength??null,maxLength:f.maxLength??null,min:f.min??null,max:f.max??null,pattern:f.pattern??null});
   }
   continue;
  }
  // F2: "has" keeps the rows whose reference list names the bound item.
  if(filter.operator==="has"){
   const f=entity.fields.find(x=>x.name===filter.field);
   if(!f?.referenceList||f.type!=="list"||filter.via!==undefined||filter.group!==undefined||filter.type!==f.items.type)
    throw Error("Invalid reference list filter "+filter.parameter);
   const p=referenceListPlan(ir,entity,f);
   if(p.readCapability)requiredRead.add(p.readCapability);
   const target=ir.entities.find(x=>x.name===f.referenceList.target),key=target.fields.find(x=>x.name===f.referenceList.key);
   const compared=p.targetKey===p.targetIdentity?"l."+p.targetColumn:"g."+p.targetKey;
   const join=p.targetKey===p.targetIdentity?"":" INNER JOIN "+p.targetTable+" g ON g."+p.targetIdentity+" = l."+p.targetColumn;
   filters.push({name:filter.parameter,type:key.type,
     predicate:"EXISTS (SELECT 1 FROM "+p.table+" l"+join+" WHERE l."+p.ownerColumn+" = t0."+col(entity.publicIdentity)+" AND "+compared+" = ?)",
     minLength:key.minLength??null,maxLength:key.maxLength??null,min:key.min??null,max:key.max??null,pattern:key.pattern??null});
   continue;
  }
  let owner=entity,alias="t0";
  if(filter.via!==undefined){
   const fk=entity.fields.find(x=>x.name===filter.via);
   owner=ir.entities.find(x=>x.name===fk?.reference?.target);
   if(!owner||!fk?.reference||fk.reference.onDelete!=="restrict"||!fk.required||fk.nullable)
    throw Error("Invalid one-hop query reference "+filter.via);
   const reads=ir.operations.filter(o=>o.entity===owner.name&&o.behavior.kind==="get");
   if(reads.length!==1||reads[0].method!=="GET"||!reads[0].capability||
      // A protected keyed collection projects the same grant-protected row.
      reads[0].capability==="public"||(reads[0].responseMapping&&reads[0].responseMapping.collections===undefined&&reads[0].responseMapping.aggregates===undefined)||
      owner.fields.some(f=>f.ownerManaged||f.readCapability))
     throw Error("Unproven query reference authority");
   requiredRead.add(reads[0].capability);
   alias="j_"+snake(filter.via);
   viaMap.set(filter.via,{alias,target:owner.name,sourceColumn:fk.name,targetKey:owner.publicIdentity});
  }
  const f=owner.fields.find(x=>x.name===filter.field);
  if(!f||f.type!==filter.type||!OPERATORS[filter.operator].includes(f.type)||(filter.operator==="isNull"&&f.required&&!f.nullable))
   throw Error("Filter type/operator differs from referenced field "+filter.field);
  if(f.pattern!==undefined&&(f.pattern!==YEAR_MONTH_PATTERN||f.type!=="string"))
   throw Error("Unsupported query pattern for "+owner.name+"."+f.name);
  const expression=alias+"."+col(f.name);
  const isNull=filter.operator==="isNull";
  filters.push({name:filter.parameter,expression,
    comparator:COMPARATORS[filter.operator],type:isNull?"boolean":f.type,
    minLength:isNull?null:f.minLength??null,maxLength:isNull?null:f.maxLength??null,min:isNull?null:f.min??null,max:isNull?null:f.max??null,
    pattern:isNull?null:f.pattern??null,
    ...(!isNull&&Array.isArray(f.choices)&&f.choices.length?{choices:f.choices.map(c=>c.value)}:{}),
    ...(filter.group!==undefined?{group:filter.group}:{}),
    ...(filter.default!==undefined?{default:filter.default}:{})});
  const indexKey=owner.name+"."+f.name;
  if(f.name!==owner.publicIdentity&&!["contains","isNull","ne"].includes(filter.operator)&&f.type!=="boolean")indexes.set(indexKey,{entity:owner.name,field:f.name});
 }
 // F2: a group joins two or more filters with OR; a lone member would be an AND.
 const groups=new Map();for(const f of filters)if(f.group)groups.set(f.group,(groups.get(f.group)??0)+1);
 if([...groups.values()].some(n=>n<2))throw Error("Query filter group with a single filter");
 // GEN-4: the scoping reference and the link entity's columns are indexed too.
 if(parent)indexes.set(entity.name+"."+parent.field,{entity:entity.name,field:parent.field});
 for(const filter of b.filters.filter(f=>f.link)){
  indexes.set(filter.link.entity+"."+filter.link.source,{entity:filter.link.entity,field:filter.link.source});
  indexes.set(filter.link.entity+"."+filter.link.target,{entity:filter.link.entity,field:filter.link.target});
 }
 const joins=[...viaMap.values()].map(v=>" INNER JOIN "+table(v.target)+" "+v.alias+
   " ON t0."+col(v.sourceColumn)+" = "+v.alias+"."+col(v.targetKey));
 // GEN-6/F2: a reference list has no column; its keys are read from its link table, in list order.
 const listed=f=>{const p=referenceListPlan(ir,entity,f);return "(SELECT COALESCE(json_agg(g."+p.targetKey+" ORDER BY l."+p.positionColumn+"),'[]'::json) FROM "+p.table+" l JOIN "+p.targetTable+
   " g ON g."+p.targetIdentity+" = l."+p.targetColumn+" WHERE l."+p.ownerColumn+" = t0."+col(entity.publicIdentity)+")";};
 const projection="SELECT "+entity.fields.map(f=>(f.referenceList?listed(f):"t0."+col(f.name))+' AS "'+safe(f.name)+'"').join(",");
 const source=" FROM "+table(entity.name)+" t0"+joins.join("");
 const order=" ORDER BY t0."+col(sort.name)+" "+b.sort.direction.toUpperCase()+" NULLS LAST"+
   (sort.name===entity.publicIdentity?"":",t0."+col(entity.publicIdentity)+" ASC");
 // F2: the caller may choose the order among declared fields; the identity breaks ties.
 let sortable;
 if(b.sortable){
  if(!safe(b.sortable.parameter)||["limit","offset",operation.wire?.page?.index,operation.wire?.page?.size].includes(b.sortable.parameter)||
     !Array.isArray(b.sortable.fields)||b.sortable.fields.length<1||b.sortable.fields.length>8||
     new Set(b.sortable.fields).size!==b.sortable.fields.length)throw Error("Unsafe query sort parameter");
  const choices={};
  for(const name of b.sortable.fields){
   const f=entity.fields.find(x=>x.name===safe(name));
   if(!f||!SORTABLE.includes(f.type)||f.readCapability||f.ownerManaged)throw Error("Unsortable query field "+name);
   choices[name]="t0."+col(f.name);
  }
  sortable={name:b.sortable.parameter,fields:choices,tie:"t0."+col(entity.publicIdentity)+" ASC",max:3};
 }
 const ddl=[...indexes.values()].map(entry=>{
   const digest=createHash("sha256").update(entry.entity+"."+entry.field).digest("hex").slice(0,12);
   return "CREATE INDEX IF NOT EXISTS idx_pia_"+digest+" ON "+
     table(entry.entity)+" ("+col(entry.field)+");";
 });
 const access=shared?{function:levelFunction(entity.name),column:"t0."+col(entity.publicIdentity)}:undefined;
 return {projection,source,order,filters,ddl,requiredRead:[...requiredRead].sort(),...(scope?{scope}:{}),
   ...(sortable?{sortable}:{}),...(access?{access}:{})};
}

/** Verify the official TypeSpec/OpenAPI query surface against compiled allowlisted IR. */
export function assertQueryOpenApi(spec,operation){
 const endpoint=spec?.paths?.[operation.path]?.[wireMethod(operation).toLowerCase()];
 if(!endpoint||endpoint.requestBody)throw Error("Unresolved query OpenAPI operation");
 const ref=value=>value?.$ref?value.$ref.split("/").slice(1).reduce((x,k)=>x?.[k],spec):value;
 const entries=(endpoint.parameters??[]).map(ref);
 const fields=operation.behavior.filters.filter(f=>!f.path);
 // GEN-4: the parent or link key travels on the path, typed like its key.
 const pathKeys=[...(operation.wire?.parent?[operation.wire.parent.parameter]:[]),...operation.behavior.filters.filter(f=>f.path).map(f=>f.parameter)];
 const inPath=entries.filter(p=>p?.in==="path");
 if(inPath.length!==pathKeys.length||inPath.some(p=>!pathKeys.includes(p.name)||p.required!==true||!["string","integer"].includes(ref(p.schema)?.type)))
   throw Error("Path parameters differ from canonical IR");
 const paging=operation.wire?.page?[operation.wire.page.index,operation.wire.page.size]:["limit","offset"];
 const allowed=new Set([...paging,...fields.map(x=>x.parameter),...(operation.behavior.sortable?[operation.behavior.sortable.parameter]:[])]);
 const actual=entries.filter(p=>p?.in==="query");
 if(actual.length!==allowed.size||actual.some(p=>!allowed.has(p.name))||
    new Set(actual.map(p=>p.name)).size!==actual.length)
   throw Error("Query parameters differ from canonical IR");
 for(const filter of fields){
   const param=actual.find(p=>p.name===filter.parameter);
   const schema=ref(param?.schema);
   const list=filter.operator==="in";
   const value=list?ref(schema?.items):schema;
   const type=filter.operator==="isNull"?"boolean":filter.type;
   if(!param||param.required===true||!schema||!value||(list?schema.type!=="array"||param.explode!==false:schema.type==="array")||
      (type==="utcDateTime"&&!(value.type==="string"&&value.format==="date-time"))||
      (type==="int32"&&value.type!=="integer")||
      (type==="string"&&value.type!=="string")||
      (type==="boolean"&&value.type!=="boolean"))
     throw Error("Unbound or incompatible OpenAPI query filter "+filter.parameter);
 }
 if(operation.behavior.sortable){
   const param=actual.find(p=>p.name===operation.behavior.sortable.parameter);
   if(!param||param.required===true||ref(param.schema)?.type!=="string")throw Error("Unbound OpenAPI query sort "+operation.behavior.sortable.parameter);
 }
}
