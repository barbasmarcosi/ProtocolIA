import {
  emitFile, getEncode, getMinLength, getMaxLength, getMinItems, getMaxItems, getMinValue,
  getMaxValue, getPattern, navigateProgram, resolvePath,
  type EmitContext, type Model, type ModelProperty, type Operation, type Type,
  type Program,
} from "@typespec/compiler";
import { getHttpOperation } from "@typespec/http";
import { getOpenAPI3 } from "@typespec/openapi3";
import {checkTarget} from "../../adapters/capability-check.mjs";
import {compileExactTable,INTEGER_WIRE_PATTERN,INTEGER_WIRE_MAX} from "../../adapters/exact-table.mjs";
import {bindAtomicCommand,validateAtomicCommandBindings,COMMAND_ID_PATTERN,COMMAND_INTEGER_PATTERN} from "../../adapters/atomic-command.mjs";
import {compileOwnerScopes} from "../../adapters/owner-scope.mjs";
import {sharedAccessModel} from "../../adapters/shared-access.mjs";
import {derivationModel,unitScale} from "../../adapters/derivation.mjs";
import {inverseLinkPlans} from "../../adapters/inverse-link.mjs";
import {stampedFieldPlans} from "../../adapters/stamped-field.mjs";
import {batchPlans} from "../../adapters/batch-write.mjs";
import {publicationUiManifest} from "../../adapters/publication-ui.mjs";
import {accountRelationshipPlans} from "../../adapters/account-relationships.mjs";
import {accountLoginWire} from "../../adapters/account-login-wire.mjs";
import {bindManagedIdentity,assertManagedIdentityLoginSchema} from "../../adapters/managed-identity-plan.mjs";
import {bindManagedContextualPolicy,managedContextualWireResponses,MANAGED_CONTEXTUAL_FAMILIES} from "../../adapters/managed-contextual-policy.mjs";
import {bindManagedTransactionLog,assertManagedTransactionLogSchema} from "../../adapters/managed-transaction-log.mjs";
import { intervalExclusionSql } from "../../adapters/interval-exclusion.mjs";
import { cardinalitySql } from "../../adapters/cardinality.mjs";
import { bindProtectedCollections } from "../../adapters/protected-collection.mjs";
import { selectedReadPlans } from "../../adapters/selected-read.mjs";
import { windowedDistinctAggregatePlans } from "../../adapters/windowed-distinct-aggregate.mjs";
import { rankedWirePlan,assertRankedWireSchemas } from "../../adapters/ranked-command-wire.mjs";
import { bindRankedCollectionCommand,assertRankedCollectionSchemas } from "../../adapters/ranked-collection-command.mjs";
import { bindPartitionedPendingJob,assertPartitionedPendingJobSchemas } from "../../adapters/partitioned-pending-job.mjs";
import { deferredPlans } from "../../adapters/deferred-jobs.mjs";
import { versionedDocuments } from "../../adapters/versioning.mjs";
import { resetPlans } from "../../adapters/document-reset.mjs";
import { batchIncrementPlans } from "../../adapters/batch-increment.mjs";
import { relatedDecrementPlans } from "../../adapters/related-collection-candidate.mjs";
import { ownedCollectionPlans } from "../../adapters/owned-collection-mutation-candidate.mjs";
import { compoundReferenceSql } from "../../adapters/compound-reference.mjs";
import { supportsDomainPattern } from "../../adapters/domain-pattern.mjs";
import { readDomainDecorator } from "@protocolia/domain";
import type { IrDocument, IrEntity, IrField, IrOperation } from "@protocolia/domain/ir";
type IrComputeField=NonNullable<IrOperation["behavior"]["extension"]>["input"][number];
import { emitJdl, emitJhipsterApplicationJdl, planJhipster } from "@protocolia/jhipster";

const metadata = (p: Program, name: string, target: Type) =>
  readDomainDecorator(p, name, target);
type Kind = IrOperation["behavior"]["kind"];
const supported: readonly string[] =
  ["accountRole","accountDelete","keyAvailable","importRecords","exportRecords","relate","unrelate","login","managedProvision","managedLogout","managedPasswordChange","managedPasswordResetRequest","managedPasswordResetComplete","managedContextRead","managedContextTransition","managedContextCreate","managedContextList","managedTransactionLog","managedContextEdit","managedContextReassign","managedContextProfile","managedContextUpsert","managedCatalogCreate","managedCatalogView","managedCatalogList","managedCatalogEdit","managedCatalogDelete","managedRecordCreate","managedRecordView","managedRecordList","managedRecordEdit","managedRecordDelete","managedAdminView","managedAdminList","managedAdminUpdate","managedAdminDelete","currentAccount","updateAccount","accountProfile","accountRelate","accountUnrelate","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed","reset","view","selectOne","windowedDistinctAggregate","rankedTransaction","rankedCollectionTransaction","partitionedPendingJob","atomicCommand","atomicHistory","exactTablePreview","completedOrderDurationPage","placeGroupedDocument","groupedStockPage","receiveFrozenOrder","commitPricedDocument","lookupExactAdjustment","adjustExact","create","get","listPage","auditPage","inboxPage","ackNotification","queryPage","sumRelated","sumDetails","reconcileExact","replaceDetails","patchFields","patchTogether","atomicIncrement","atomicBatchIncrement","atomicRelatedDecrement","ownedCollectionDelete","ownedCollectionReplace","transition","reassignReference","delete","batch","compute","recompute","health"];
// GEN-7: the refusal a runtime raises by default for each declared status.
const DEFAULT_REFUSAL_CAUSE:Record<number,string>={400:"validation",401:"unauthenticated",403:"forbidden",404:"missing",409:"conflict",422:"validation"};
const REFUSAL_CAUSES=new Set(["unauthenticated","forbidden","owner","missing","validation","conflict"]);
// A shaped refusal body: each property is a role (status, reason, message,
// path, timestamp, issues) or a literal constant; no body answers empty.
function refusalShape(p:Program,status:number,cause:string,body:Type|undefined):{name:string;role?:"status"|"reason"|"message"|"path"|"timestamp"|"issues";value?:string|number|boolean}[]|string{
  if(!REFUSAL_CAUSES.has(cause))return "unknown refusal cause "+cause;
  // A cause is answered with its own status unless the contract moves an owner
  // or validation refusal to another refusal status.
  if(DEFAULT_REFUSAL_CAUSE[status]!==cause&&!(cause==="owner"&&[401,403,404].includes(status))&&!(cause==="validation"&&[400,422].includes(status)))
    return "refusal "+cause+" cannot be answered with HTTP "+status;
  if(body===undefined)return [];
  if(body.kind!=="Model"||body.indexer||body.properties.size===0||body.properties.size>12)return "a shaped body is a model of 1..12 properties";
  const fields:{name:string;role?:"status"|"reason"|"message"|"path"|"timestamp"|"issues";value?:string|number|boolean}[]=[];
  const roles=new Set<string>();
  for(const [name,prop] of body.properties){
    if(!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(name)||prop.optional)return "property "+name+" must be a required plain name";
    const role=metadata(p,"errorField",prop)?.role as string|undefined,t=prop.type;
    if(role!==undefined){
      const scalar=t.kind==="Scalar"?t.name:undefined;
      const ok=role==="status"?scalar==="int32":role==="timestamp"?scalar==="utcDateTime"||scalar==="string":
        ["reason","message","path"].includes(role)?scalar==="string":
        role==="issues"?t.kind==="Model"&&t.name==="Array"&&t.indexer?.value?.kind==="Scalar"&&t.indexer.value.name==="string"&&cause==="validation":false;
      if(!ok||roles.has(role))return "property "+name+" has an invalid or repeated role "+role;
      roles.add(role);fields.push({name,role:role as "status"});continue;
    }
    if(t.kind==="String"||t.kind==="Boolean")fields.push({name,value:t.value});
    else if(t.kind==="Number"&&Number.isSafeInteger(t.value))fields.push({name,value:t.value});
    else return "property "+name+" is neither a role nor a literal constant";
  }
  return fields;
}

const modelOfType=(t:Type|undefined):Model|undefined=>t?.kind==="Model"&&!t.indexer?t:undefined;
// GEN-3: a declared request envelope ({"<name>":{...}}) is a closed wire
// wrapper; every request check applies to the payload inside it. A malformed
// envelope yields no payload, so the checks that need one fail closed.
const declaredInput=(p:Program,o:Operation):Type|undefined=>{
  const outer=o.parameters.properties.get("input")?.type,name=readDomainDecorator(p,"requestEnvelope",o)?.name;
  if(name===undefined)return outer;
  const m=modelOfType(outer),only=m&&m.properties.size===1?m.properties.get(String(name)):undefined;
  return only&&!only.optional&&modelOfType(only.type)?only.type:undefined;
};
// GEN-1: "role=grant,grant;role=grant" is parsed here and validated by the
// account role plan; a malformed list yields an empty grant set (rejected).
// F2: "a:b,c:c" names each kind's inverse; inverse-link.mjs checks the whole.
function inverseLinkOf(meta: Record<string,unknown>):{source:string;target:string;kind:string;pairs:Record<string,string>}{
  const pairs:Record<string,string>={};
  for(const part of String(meta.pairs??"").split(",")){
    const [a,b,...rest]=part.split(":").map(x=>x.trim());
    if(!a||!b||rest.length||(Object.hasOwn(pairs,a)&&pairs[a]!==b)||(Object.hasOwn(pairs,b)&&pairs[b]!==a))return {source:String(meta.source),target:String(meta.target),kind:String(meta.kind),pairs:{}};
    pairs[a]=b;pairs[b]=a;
  }
  return {source:String(meta.source),target:String(meta.target),kind:String(meta.kind),pairs};
}
function accountRolesOf(meta: Record<string,unknown>):{field:string;initial:string;grants:Record<string,string[]>;bootstrap?:string}{
  const grants:Record<string,string[]>=Object.create(null);
  for(const part of String(meta.grants).split(";")){
    const [name,list,...rest]=part.split("=");
    if(rest.length||name===undefined||list===undefined){grants[String(part)]=[];continue;}
    grants[name.trim()]=list.split(",").map(v=>v.trim()).filter(Boolean);
  }
  return {field:String(meta.field),initial:String(meta.initial),grants:{...grants},...(meta.bootstrap!==undefined?{bootstrap:String(meta.bootstrap)}:{})};
}
function typeOfField(prop: ModelProperty): { type: IrField["type"]; nullable: boolean; choices?: Array<{value:string;label:string}> } | null {
  let t: Type = prop.type;
  let nullable = false;
  if (t.kind === "Union") {
    const choices = [...t.variants.values()].map((x) => x.type);
    const values = choices.filter((x) => x.kind !== "Intrinsic" || x.name !== "null");
    nullable = values.length !== choices.length;
    if (!nullable || values.length !== 1) return null;
    t = values[0];
  }
  if(t.kind==="Enum"){
    // Only string enums with explicit, portable values are currently executable.
    const choices=[...t.members.values()].map(member=>({
      value:member.value,label:member.name.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ")
    }));
    if(choices.length<2||choices.length>16||choices.some(x=>typeof x.value!=="string"||
      !/^[a-z][a-z0-9_-]{0,63}$/.test(x.value)||!x.label||
      x.label.length>90)||new Set(choices.map(x=>x.value)).size!==choices.length)return null;
    return {type:"string",nullable,choices:choices as Array<{value:string;label:string}>};
  }
  if (t.kind !== "Scalar") return null;
  const names: Record<string, IrField["type"]> = {
    string: "string", int32: "int32", utcDateTime: "utcDateTime", decimal: "decimal", boolean: "boolean",
  };
  return names[t.name] ? { type: names[t.name], nullable } : null;
}

// No Number conversion is allowed for semantic decimal comparisons, including contract bounds.
function decimalUnits(s:string,scale:number): bigint | undefined {
  if(!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(s))return undefined;
  const negative=s.startsWith("-");
  const [whole,fraction=""]=(negative?s.slice(1):s).split(".");
  if(fraction.length>scale)return undefined;
  return BigInt((negative?"-":"")+whole+fraction.padEnd(scale,"0"));
}

// GEN-2: a TypeSpec property default is a literal value; any other form is not executable.
function declaredDefault(prop: ModelProperty): boolean | number | string | undefined {
  const v=(prop as unknown as {defaultValue?:{valueKind?:string;value?:unknown}}).defaultValue;
  if(!v)return undefined;
  if(v.valueKind==="BooleanValue"&&typeof v.value==="boolean")return v.value;
  if(v.valueKind==="StringValue"&&typeof v.value==="string")return v.value;
  if(v.valueKind==="EnumValue"){const m=(v.value as {value?:unknown})?.value;if(typeof m==="string")return m;}
  if(v.valueKind==="NumericValue"){const n=(v.value as {asNumber?:()=>number|null})?.asNumber?.();if(typeof n==="number")return n;}
  return Number.NaN;
}
function field(p: Program, prop: ModelProperty): IrField | null {
  const parsed = typeOfField(prop);
  if (!parsed) return null;
  const spec=metadata(p,"exactDecimal",prop);
  return {
    name: prop.name, type: parsed.type, required: !prop.optional,
    ...(metadata(p,"assignedReviewer",prop)?{assignedReviewer:true as const}:{}),
    ...(metadata(p,"ownerOverride",prop)?{ownerOverride:{capability:String(metadata(p,"ownerOverride",prop)!.capability),...(metadata(p,"ownerOverride",prop)!.parentOwner!==undefined?{parentOwner:String(metadata(p,"ownerOverride",prop)!.parentOwner) as "delete"}:{})}}:{}),
    ...(metadata(p,"ownerIdentity",prop)?{ownerManaged:true,...(metadata(p,"ownerIdentity",prop)?.scope!==undefined?{ownerScope:String(metadata(p,"ownerIdentity",prop)?.scope) as "writes"}:{})}:{}),
    ...(metadata(p,"readCapability",prop)?{readCapability:String(metadata(p,"readCapability",prop)?.capability)}:{}),
    nullable: parsed.nullable, unique: !!metadata(p,"unique",prop),
    ...(metadata(p,"serverIdentity",prop)?{serverIdentity:true as const}:{}),
    ...(declaredDefault(prop)!==undefined?{default:declaredDefault(prop)}:{}),
    ...(metadata(p,"writeLock",prop)?{writeLock:true as const}:{}),
    ...(metadata(p,"readLevel",prop)?{readLevel:String(metadata(p,"readLevel",prop)!.level) as "write"|"admin"}:{}),
    ...(prop.type.kind==="Enum"&&metadata(p,"unitScale",prop.type)?(()=>{try{const scale=unitScale(String(metadata(p,"unitScale",prop.type)!.spec));
      return JSON.stringify(Object.keys(scale).sort())===JSON.stringify((parsed.choices??[]).map(c=>c.value).sort())?{unitScale:scale}:{};}catch{return {};}})():{}),
    ...(metadata(p,"stampedWhen",prop)?{stampedWhen:String(metadata(p,"stampedWhen",prop)!.field)}:{}),
    ...(metadata(p,"serverTimestamp",prop)?{serverTimestamp:(metadata(p,"serverTimestamp",prop)?.mode==="create"?true:metadata(p,"serverTimestamp",prop)?.mode) as true|"update"}:{}),
    ...(parsed.choices?{choices:parsed.choices}:{}),
    ...(spec?{decimal:{precision:Number(spec.precision),scale:Number(spec.scale),
      ...(spec.min!==undefined?{min:String(spec.min)}:{}),
      ...(spec.max!==undefined?{max:String(spec.max)}:{})}}:{}),
    ...(metadata(p,"afterField",prop)?{afterField:String(metadata(p,"afterField",prop)?.field)}:{}),
    ...(metadata(p,"greaterThanField",prop)?{greaterThanField:String(metadata(p,"greaterThanField",prop)?.field)}:{}),
    ...(metadata(p,"requiredWhen",prop)?{requiredWhen:{
      field:String(metadata(p,"requiredWhen",prop)?.field),
      equals:String(metadata(p,"requiredWhen",prop)?.equals)
    }}:{}),
    ...(metadata(p,"forbidWhen",prop)?{forbidWhen:{
      field:String(metadata(p,"forbidWhen",prop)?.field),
      equals:String(metadata(p,"forbidWhen",prop)?.equals)
    }}:{}),
    ...(metadata(p,"uiLabel",prop) ? {uiLabel:String(metadata(p,"uiLabel",prop)?.label)} : {}),
    ...(metadata(p,"uiHelp",prop) ? {uiHelp:String(metadata(p,"uiHelp",prop)?.help)} : {}),
    ...(metadata(p,"uiControl",prop) ? {uiControl:String(metadata(p,"uiControl",prop)?.control) as "month"|"textarea"|"clockMinute"|"clockInclusiveEnd"} : {}),
    ...(metadata(p,"uiSection",prop) ? {uiSection:String(metadata(p,"uiSection",prop)?.section)} : {}),
    ...(metadata(p,"uiPlaceholder",prop) ? {uiPlaceholder:String(metadata(p,"uiPlaceholder",prop)?.placeholder)} : {}),
    ...(metadata(p,"fixedInitial",prop) ? {initial:String(metadata(p,"fixedInitial",prop)?.value),fixedInitial:true} :
      metadata(p,"initial",prop) ? {initial:String(metadata(p,"initial",prop)?.value)} : {}),
    ...(metadata(p,"computedSum",prop) ? {computedSum:String(metadata(p,"computedSum",prop)?.fields).split(",").map(s=>s.trim())} : {}),
    ...(metadata(p,"computedProduct",prop) ? {computedProduct:[
      String(metadata(p,"computedProduct",prop)?.left),
      String(metadata(p,"computedProduct",prop)?.right)
    ] as [string,string]} : {}),
    ...(metadata(p,"computedRoundedProduct",prop) ? {computedRoundedProduct:{
      left:String(metadata(p,"computedRoundedProduct",prop)?.left),
      right:String(metadata(p,"computedRoundedProduct",prop)?.right),
      mode:String(metadata(p,"computedRoundedProduct",prop)?.mode) as "half_up"
    }} : {}),
    ...(metadata(p,"computedDiscountedTotal",prop) ? {computedDiscountedTotal:{
      price:String(metadata(p,"computedDiscountedTotal",prop)?.price),
      quantity:String(metadata(p,"computedDiscountedTotal",prop)?.quantity),
      discount:String(metadata(p,"computedDiscountedTotal",prop)?.discount),
      mode:String(metadata(p,"computedDiscountedTotal",prop)?.mode) as "half_up"
    }} : {}),
    ...(metadata(p,"reference",prop) ? {reference:{
      target:String(metadata(p,"reference",prop)?.entity),
      onDelete:String(metadata(p,"reference",prop)?.onDelete) as "restrict"|"cascade",
      ...(metadata(p,"reference",prop)?.authority!==undefined?{authority:String(metadata(p,"reference",prop)?.authority) as "read"|"write"|"admin"}:{})
    }} : {}),
    ...(getMinLength(p,prop) !== undefined ? {minLength:getMinLength(p,prop)} : {}),
    ...(getMaxLength(p,prop) !== undefined ? {maxLength:getMaxLength(p,prop)} : {}),
    ...(getPattern(p,prop) !== undefined ? {pattern:getPattern(p,prop)} : {}),
    ...(parsed.type!=="decimal"&&getMinValue(p,prop) !== undefined ? {min:getMinValue(p,prop)} : {}),
    ...(parsed.type!=="decimal"&&getMaxValue(p,prop) !== undefined ? {max:getMaxValue(p,prop)} : {}),
  };
}

// GEN-6: a stored value takes no field-level domain decorator except list
// uniqueness, a reference list and display hints.
// F2/F4: grant options: "leave" (an account removes its own grant) and
// "role=level" pairs naming the domain's roles, each giving read, write or admin.
function grantOptions(options:string):{leave?:true;roles?:Record<string,"read"|"write"|"admin"|"none">}|undefined{
  const out:{leave?:true;roles?:Record<string,"read"|"write"|"admin"|"none">}={};
  for(const token of options.split(",").map(x=>x.trim())){
    // F4: a role may give no access at all ("former=none"): kept, not removed.
    const pair=/^([a-z][a-z0-9_]{0,31})=(read|write|admin|none)$/.exec(token);
    if(token==="leave"&&!out.leave)out.leave=true;
    else if(pair&&!out.roles?.[pair[1]])out.roles={...(out.roles??{}),[pair[1]]:pair[2] as "read"|"write"|"admin"|"none"};
    else return undefined;
  }
  return out;
}
const VALUE_DECORATORS=new Set(["distinctItems","referenceList","principalAccess","uiLabel","uiHelp","uiSection"]);
function structuredFieldPlain(p:Program,prop:ModelProperty,f:IrField):boolean{
  const domain=[...prop.decorators].filter(d=>d.definition?.namespace?.name==="Domain").map(d=>d.definition!.name.replace(/^@/,""));
  return prop.defaultValue===undefined&&domain.every(n=>VALUE_DECORATORS.has(n))&&!f.unique&&!f.reference&&
    (f.type==="list"||!readDomainDecorator(p,"distinctItems",prop));
}
// GEN-6: structured values. An entity property typed as a plain model (no
// @entity) is an embedded value: its own scalar properties, or another plain
// model, at most three levels deep. A property typed as a list (T[]) holds
// string or int32 items with a declared maximum count. Both are values owned by
// the row; an entity is never embedded (it is a relation, declared with
// @reference or @referenceList). Every bound here is checked again by the
// generated targets before a write.
const VALUE_DEPTH=3,VALUE_FIELDS=16,LIST_ITEMS_MAX=100;
type ValueField=NonNullable<IrField["shape"]>[number];
type ValueItem=NonNullable<IrField["items"]>;
function nullableOf(t:Type):{t:Type;nullable:boolean}|null{
  if(t.kind!=="Union")return {t,nullable:false};
  const variants=[...t.variants.values()].map(v=>v.type);
  const values=variants.filter(v=>v.kind!=="Intrinsic"||v.name!=="null");
  return values.length===1?{t:values[0],nullable:values.length!==variants.length}:null;
}
const STD_SCALARS=new Set(["string","int32","boolean"]);
// A declared scalar (scalar Name extends string) carries its own bounds.
function scalarBase(t:Type):{name:string;chain:Type[]}|null{
  const chain:Type[]=[];let cur:Type|undefined=t;
  while(cur&&cur.kind==="Scalar"){chain.push(cur);if(STD_SCALARS.has(cur.name)&&cur.namespace?.name==="TypeSpec")return {name:cur.name,chain};cur=cur.baseScalar;}
  return null;
}
function bounds(p:Program,targets:Type[],type:string,error:(m:string)=>void){
  const pick=<T,>(get:(t:Type)=>T|undefined)=>{for(const t of targets){const v=get(t);if(v!==undefined)return v;}return undefined;};
  const minLength=pick(t=>getMinLength(p,t as ModelProperty)),maxLength=pick(t=>getMaxLength(p,t as ModelProperty));
  const pattern=pick(t=>getPattern(p,t as ModelProperty)),min=pick(t=>getMinValue(p,t as ModelProperty)),max=pick(t=>getMaxValue(p,t as ModelProperty));
  if(type!=="string"&&(minLength!==undefined||maxLength!==undefined||pattern!==undefined))error("length or pattern on a non-string value");
  if(type!=="int32"&&(min!==undefined||max!==undefined))error("numeric bounds on a non-int32 value");
  if(type==="string"&&(maxLength===undefined||maxLength<1||maxLength>2000||(minLength??0)>maxLength))error("a string value needs @maxLength 1..2000");
  if(type==="int32"&&min!==undefined&&max!==undefined&&min>max)error("min greater than max");
  return {...(minLength!==undefined?{minLength}:{}),...(maxLength!==undefined?{maxLength}:{}),...(pattern!==undefined?{pattern}:{}),
    ...(min!==undefined?{min}:{}),...(max!==undefined?{max}:{})};
}
function enumChoices(t:Type):Array<{value:string;label:string}>|null|undefined{
  if(t.kind!=="Enum")return undefined;
  const choices=[...t.members.values()].map(m=>({value:m.value,label:m.name.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/_/g," ")}));
  if(choices.length<2||choices.length>16||choices.some(x=>typeof x.value!=="string"||!/^[a-z][a-z0-9_-]{0,63}$/.test(x.value))||
     new Set(choices.map(x=>x.value)).size!==choices.length)return null;
  return choices as Array<{value:string;label:string}>;
}
function valueShape(p:Program,m:Model,depth:number,error:(m:string)=>void,seen:Set<Model>):ValueField[]{
  if(readDomainDecorator(p,"entity",m))return error("entity "+m.name+" cannot be embedded; use @reference or @referenceList"),[];
  if(depth>VALUE_DEPTH)return error("embedded values nest at most "+VALUE_DEPTH+" levels"),[];
  if(seen.has(m))return error("recursive embedded value "+m.name),[];
  if(m.baseModel||m.properties.size<1||m.properties.size>VALUE_FIELDS)return error("embedded value "+m.name+" needs 1.."+VALUE_FIELDS+" own properties"),[];
  const out:ValueField[]=[];
  for(const prop of m.properties.values()){
    const where=(x:string)=>error(m.name+"."+prop.name+": "+x);
    if(!/^[A-Za-z][A-Za-z0-9]{0,62}$/.test(prop.name)){where("invalid property name");continue;}
    if(prop.defaultValue!==undefined||[...prop.decorators].some(d=>d.definition?.namespace?.name==="Domain")){where("no defaults or domain decorators inside an embedded value");continue;}
    const u=nullableOf(prop.type);if(!u){where("unsupported union");continue;}
    const base={name:prop.name,required:!prop.optional,nullable:u.nullable};
    if(u.t.kind==="Model"&&!u.t.indexer){out.push({...base,type:"object",shape:valueShape(p,u.t,depth+1,error,new Set([...seen,m]))});continue;}
    const choices=enumChoices(u.t);
    if(choices===null){where("enum values must be 2..16 lower-case strings");continue;}
    if(choices){out.push({...base,type:"string",choices});continue;}
    const sc=scalarBase(u.t);
    if(!sc){where("embedded values hold string, int32, boolean, enum or another plain model");continue;}
    const type=sc.name as "string"|"int32"|"boolean";
    out.push({...base,type,...bounds(p,[prop,...sc.chain],type,where)});
  }
  return out;
}
function structuredField(p:Program,prop:ModelProperty,error:(m:string)=>void):IrField|null{
  const u=nullableOf(prop.type);
  if(!u||u.t.kind!=="Model")return null;
  const common={name:prop.name,required:!prop.optional,nullable:u.nullable,unique:false};
  if(!u.t.indexer)return {...common,type:"object",shape:valueShape(p,u.t,1,error,new Set())};
  if(u.t.indexer.key.name!=="integer")return null;
  const raw=u.t.indexer.value,where=(x:string)=>error(prop.name+": "+x);
  const maxItems=getMaxItems(p,prop),minItems=getMinItems(p,prop);
  if(maxItems===undefined||maxItems<1||maxItems>LIST_ITEMS_MAX||(minItems??0)>maxItems)where("a list needs @maxItems 1.."+LIST_ITEMS_MAX+" not below @minItems");
  let items:ValueItem|undefined;
  const choices=enumChoices(raw);
  if(choices===null)where("enum values must be 2..16 lower-case strings");
  else if(choices)items={type:"string",choices};
  else{
    const sc=scalarBase(raw);
    if(!sc||sc.name==="boolean")where("list items are string, int32 or a string enum");
    else items={type:sc.name as "string"|"int32",...bounds(p,sc.chain,sc.name,where)};
  }
  const ref=readDomainDecorator(p,"referenceList",prop);
  // F2: the accounts a reference list names must reach the row that owns it.
  const level=readDomainDecorator(p,"principalAccess",prop)?.level;
  const principal=level===undefined?undefined:["read","write","admin"].includes(String(level))?String(level) as "read"|"write"|"admin":undefined;
  if(level!==undefined&&(!principal||!ref))where("@principalAccess names read, write or admin on a @referenceList");
  return {...common,type:"list",items:items??{type:"string",maxLength:1},
    ...(minItems!==undefined?{minItems}:{}),...(maxItems!==undefined?{maxItems}:{}),
    ...(readDomainDecorator(p,"distinctItems",prop)?{distinctItems:true as const}:{}),
    ...(ref?{referenceList:{target:String(ref.entity),key:String(ref.key),mode:String(ref.mode) as "existing"|"create"}}:{}),
    ...(principal?{principalAccess:principal}:{})};
}

// F1: declared HTTP binding. A behaviour keeps one canonical form (create:
// POST + 201; a replacement edit: PUT; a partial edit: PATCH), and a contract
// may serve it with another verb or success status from this closed table:
// - create: PUT instead of POST, and/or 200 instead of 201;
// - patchFields/patchTogether: POST, read as PUT when its body requires every
//   property and as PATCH when every property is optional.
// The compiler checks the canonical form, so guards, authorization, storage
// and error responses are those of the canonical behaviour; only the verb and
// the success status on the wire change.
type Binding={declared:string;canonical:string;success?:200};
function declaredBinding(kind:string,http:{verb:string;responses:{statusCodes:unknown}[];parameters:{body?:{type:Type}}}):Binding|undefined{
  const codes=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number");
  if(kind==="create"){
    const success200=!codes.includes(201)&&codes.includes(200);
    if(http.verb==="put"||(http.verb==="post"&&success200))
      return {declared:http.verb,canonical:"post",...(success200?{success:200 as const}:{})};
  }
  if((kind==="patchFields"||kind==="patchTogether")&&http.verb==="post"){
    const t=http.parameters.body?.type,props=t?.kind==="Model"?[...t.properties.values()]:[];
    if(props.length&&(props.every(x=>!x.optional)||props.every(x=>x.optional)))
      return {declared:"post",canonical:props.every(x=>!x.optional)?"put":"patch"};
  }
  return undefined;
}
function report(p: Program, code: string, message: string, target: Type) {
  p.reportDiagnostic({code:"protocolia-" + code, severity:"error", message, target});
}

// PostgreSQL reserved key words (SQL Key Words appendix, "reserved" in PostgreSQL), which a table or column may not use unquoted.
const SQL_RESERVED=new Set(("all analyse analyze and any array as asc asymmetric both case cast check collate column constraint create "+
 "current_catalog current_date current_role current_time current_timestamp current_user default deferrable desc distinct do else end "+
 "except false fetch for foreign from grant group having in initially intersect into lateral leading limit localtime localtimestamp "+
 "not null offset on only or order placing primary references returning select session_user some symmetric system_user table then to "+
 "trailing true union unique user using variadic when where window with").split(" "));

export function compileDomain(p: Program): IrDocument | undefined {
  const models: Model[] = [];
  const ops: Operation[] = [];
  navigateProgram(p, {
    model(m) { if (metadata(p,"entity",m)) models.push(m); },
    operation(op) { ops.push(op); },
  });
  let invalid = false;
  const reject = (code: string, message: string, target: Type) => {
    invalid=true; report(p,code,message,target);
  };
  const bindings=new Map<string,Binding>();
  if (!models.length) return reject("empty","No @entity models found",p.getGlobalNamespaceType()), undefined;

  const namespaces = new Set(models.map((m)=>m.namespace));
  const entities: IrEntity[] = [];
  for (const m of models) {
    // An entity's table is its snake_case name, emitted unquoted by every target. A reserved word
    // there compiles and generates but stops the app at its first migration, so refuse it here.
    const table=m.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
    if (SQL_RESERVED.has(table))
      reject("reserved-entity-name",m.name+" maps to the reserved SQL table name "+table+"; choose another entity name",m);
    const fields: IrField[] = [];
    const publicKeys: string[] = [];
    let callerLevel:string|undefined;
    for (const prop of m.properties.values()) {
      const errors:string[]=[];
      // F2: the caller's level is answered, never stored (shared-access.mjs checks the record).
      if(metadata(p,"callerLevel",prop)){
        const parsed=field(p,prop);
        if(callerLevel!==undefined||!parsed||parsed.type!=="string"||!parsed.required||parsed.nullable||
           (parsed.choices??[]).map(c=>c.value).sort().join()!=="admin,read,write"||Object.keys(parsed).some(k=>!["name","type","required","nullable","unique","choices"].includes(k))||parsed.unique)
          reject("invalid-caller-level",m.name+"."+prop.name+" must be one required \"read\" | \"write\" | \"admin\" property with no other role",prop);
        callerLevel=prop.name;continue;
      }
      const value = field(p,prop)??structuredField(p,prop,x=>errors.push(x));
      if (!value) {
        reject("unsupported-field","Unsupported field type on " + m.name + "." + prop.name,prop);
        continue;
      }
      if(errors.length){
        reject("invalid-structured-value",m.name+"."+errors.join("; "),prop);
        continue;
      }
      if((value.type==="object"||value.type==="list")&&!structuredFieldPlain(p,prop,value))
        reject("invalid-structured-value",m.name+"."+prop.name+" is a stored value: no identity, uniqueness, reference, owner, default, derivation, condition or UI control decorators",prop);
      if(value.type!=="list"&&(readDomainDecorator(p,"distinctItems",prop)||readDomainDecorator(p,"referenceList",prop)))
        reject("invalid-structured-value",m.name+"."+prop.name+" @distinctItems and @referenceList apply to list values",prop);
      // A column named by a PostgreSQL reserved word cannot be created unquoted; refuse it here
      // instead of emitting a schema that fails when the generated app starts.
      if (SQL_RESERVED.has(prop.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()))
        reject("reserved-field-name",m.name+"."+prop.name+" is a reserved SQL word; choose another field name",prop);
      if (metadata(p,"publicIdentity",prop)) publicKeys.push(prop.name);
      if(value.computedDiscountedTotal!==undefined&&value.type!=="decimal")
        reject("invalid-computed-discounted-total",m.name+"."+prop.name+" total must be exact decimal",prop);
      if(value.computedRoundedProduct!==undefined&&value.type!=="decimal")
        reject("invalid-computed-rounded-product",m.name+"."+prop.name+" target must be exact decimal",prop);
      if(value.computedProduct!==undefined&&value.type!=="decimal")
        reject("invalid-computed-product",m.name+"."+prop.name+" target must be exact decimal",prop);
      if(value.type==="decimal"){
        const d=value.decimal,encoding=getEncode(p,prop);
        const valid=!!d&&Number.isInteger(d.precision)&&d.precision>=1&&d.precision<=38&&
          Number.isInteger(d.scale)&&d.scale>=0&&d.scale<=d.precision&&
          (d.min===undefined||decimalUnits(d.min,d.scale)!==undefined)&&
          (d.max===undefined||decimalUnits(d.max,d.scale)!==undefined)&&
          (d.min===undefined||d.min.split(".")[0].replace(/^-/,"").replace(/^0+/,"").length<=d.precision-d.scale)&&
          (d.max===undefined||d.max.split(".")[0].replace(/^-/,"").replace(/^0+/,"").length<=d.precision-d.scale)&&
          (d.min===undefined||d.max===undefined||decimalUnits(d.min,d.scale)!<=decimalUnits(d.max,d.scale)!)&&
          d.precision-d.scale>=0;
        if(!valid||encoding?.type.name!=="string"||encoding.encoding!==undefined||
           d!.precision-d!.scale<0||getMinValue(p,prop)!==undefined||getMaxValue(p,prop)!==undefined||
           value.unique||value.reference||value.initial||value.computedSum||value.choices||value.requiredWhen||value.forbidWhen||
           value.minLength!==undefined||value.maxLength!==undefined||value.pattern!==undefined||
           metadata(p,"publicIdentity",prop))
          reject("invalid-exact-decimal",m.name+"."+prop.name+
            " requires decimal with @encode(string), @exactDecimal(precision,scale,min?,max?) and valid exact bounds",prop);
      }else if(value.decimal||metadata(p,"exactDecimal",prop))
        reject("invalid-exact-decimal",m.name+"."+prop.name+" @exactDecimal requires TypeSpec decimal",prop);
      // GEN-2: persisted booleans are plain values; no ordering, identity, uniqueness or derivation.
      if(value.type==="boolean"&&(value.unique||value.reference||value.choices||value.initial!==undefined||value.fixedInitial||
         value.serverTimestamp!==undefined||value.computedSum||value.requiredWhen||value.forbidWhen||value.afterField||value.greaterThanField||
         value.ownerManaged||value.assignedReviewer||value.uiControl!==undefined||getMinValue(p,prop)!==undefined||getMaxValue(p,prop)!==undefined||
         metadata(p,"publicIdentity",prop)))
        reject("invalid-boolean-field",m.name+"."+prop.name+" boolean supports only required/optional, nullable, a literal default and display hints",prop);
      if(value.serverIdentity&&(!metadata(p,"publicIdentity",prop)||value.type!=="int32"||!value.required||value.nullable||
         value.default!==undefined||value.reference||value.ownerManaged||value.initial!==undefined||value.computedSum||
         getMinValue(p,prop)!==undefined||getMaxValue(p,prop)!==undefined||metadata(p,"account",m)||metadata(p,"resourceAlias",m)||
         metadata(p,"managedIdentity",m)))
        reject("invalid-server-identity",m.name+"."+prop.name+" @serverIdentity requires the required, non-null, unbounded int32 @publicIdentity of a plain entity",prop);
      if(value.default!==undefined){
        const d=value.default,minV=getMinValue(p,prop),maxV=getMaxValue(p,prop),minL=getMinLength(p,prop),maxL=getMaxLength(p,prop),pattern=getPattern(p,prop);
        const fits=value.type==="boolean"?typeof d==="boolean":
          value.type==="int32"?typeof d==="number"&&Number.isInteger(d)&&d>=-2147483648&&d<=2147483647&&(minV===undefined||d>=minV)&&(maxV===undefined||d<=maxV):
          value.type==="string"?typeof d==="string"&&d.trim()!==""&&!/[\u0000-\u001f']/.test(d)&&(minL===undefined||[...d].length>=minL)&&(maxL===undefined||[...d].length<=maxL)&&
            (pattern===undefined||new RegExp(pattern).test(d))&&(!value.choices||value.choices.some(c=>c.value===d)):false;
        if(!fits||value.required||metadata(p,"publicIdentity",prop)||value.unique||value.reference||value.initial!==undefined||
           value.fixedInitial||value.serverTimestamp!==undefined||value.computedSum||value.requiredWhen||value.forbidWhen||value.ownerManaged)
          reject("invalid-default",m.name+"."+prop.name+" default must be a literal of the field type that satisfies its constraints, on an optional non-identity field",prop);
      }
      if(value.uiLabel!==undefined&&(value.uiLabel.trim()!==value.uiLabel||
         !value.uiLabel.length||value.uiLabel.length>90||/[\r\n<>]/.test(value.uiLabel)))
        reject("invalid-ui-label",m.name+"."+prop.name+" uiLabel must be a single-line 1..90 character display caption",prop);
      if(value.uiHelp!==undefined&&(value.uiHelp.trim()!==value.uiHelp||
         !value.uiHelp.length||value.uiHelp.length>240||/[\r\n<>]/.test(value.uiHelp)))
        reject("invalid-ui-help",m.name+"."+prop.name+" uiHelp must be a single-line 1..240 character description",prop);
      if(value.choices!==undefined&&(
        value.type!=="string"||value.unique||value.reference||value.computedSum||
        metadata(p,"publicIdentity",prop)||value.pattern!==undefined||
        value.choices.some(x=>x.value.length<(value.minLength??1)||
          x.value.length>(value.maxLength??255))||
        (value.initial!==undefined&&!value.choices.some(x=>x.value===value.initial))))
        reject("invalid-enum-field",m.name+"."+prop.name+
          " string enum must have distinct safe bounded values, no identity/reference, and declared initial value",prop);
      if(value.pattern!==undefined&&!supportsDomainPattern(value))
        reject("unsupported-pattern",m.name+"."+prop.name+
          " requires a bounded portable ASCII full-match pattern with explicit matching length bounds",prop);
      if(value.uiSection!==undefined&&(value.uiSection.trim()!==value.uiSection||
         value.uiSection.length<1||value.uiSection.length>64||/[\r\n<>]/.test(value.uiSection)||
         value.initial!==undefined||value.computedSum!==undefined))
        reject("invalid-ui-section",m.name+"."+prop.name+
          " section must be a trimmed, single-line 1..64 character title on an editable field",prop);
      if(value.uiPlaceholder!==undefined&&(value.uiPlaceholder.trim()!==value.uiPlaceholder||
         value.uiPlaceholder.length<1||value.uiPlaceholder.length>90||/[\r\n<>]/.test(value.uiPlaceholder)||
         !["string","decimal","int32"].includes(value.type)||
         value.reference!==undefined||value.choices!==undefined||
         value.initial!==undefined||value.computedSum!==undefined||
         value.uiControl==="month"))
        reject("invalid-ui-placeholder",m.name+"."+prop.name+
          " placeholder requires a short, plain example on a simple editable field",prop);
      if(value.uiControl!==undefined&&!((value.uiControl==="month"&&
         value.type==="string"&&value.minLength===7&&value.maxLength===7)||
        ((value.uiControl==="clockMinute"||value.uiControl==="clockInclusiveEnd")&&value.type==="int32"&&
         Number.isInteger(value.min)&&Number.isInteger(value.max)&&value.min!>=(value.uiControl==="clockInclusiveEnd"?1:0)&&
         value.max!<=(value.uiControl==="clockInclusiveEnd"?1440:1439)&&value.min!<=value.max!&&
         value.reference===undefined&&value.initial===undefined&&value.computedSum===undefined&&
         !metadata(p,"publicIdentity",prop)&&
         (value.uiControl!=="clockInclusiveEnd"||!!value.greaterThanField))||
        (value.uiControl==="textarea"&&value.type==="string"&&
         value.maxLength!==undefined&&value.maxLength>=1&&value.maxLength<=2000&&
         value.reference===undefined&&value.choices===undefined&&value.pattern===undefined&&
         value.initial===undefined&&value.computedSum===undefined&&
         !metadata(p,"publicIdentity",prop))))
        reject("invalid-ui-control",m.name+"."+prop.name+
          " uiControl requires a bounded YYYY-MM input, <=2000 character plain textarea, or bounded minute-of-day integer",prop);
      if (value.initial !== undefined &&
          (value.type !== "string" || !value.required || value.nullable ||
           value.unique || value.reference || !/^[a-z][a-z0-9_-]{0,63}$/.test(value.initial) ||
           value.initial.length < (value.minLength ?? 1) ||
           value.initial.length > (value.maxLength ?? 255))) {
        reject("invalid-initial",m.name+"."+prop.name+" requires a valid required string state field",prop);
      }
      fields.push(value);
    }
    // Declarative strict UTC chronology; disallow identity/reference/computed fields.
    for(const end of fields.filter(f=>f.afterField!==undefined)){
      const source=fields.find(f=>f.name===end.afterField);
      if(!source||!end.afterField||!/^[A-Za-z][A-Za-z0-9_]*$/.test(end.afterField)||
        source===end||source.type!=="utcDateTime"||!source.required||source.nullable||
        source.afterField||end.type!=="utcDateTime"||end.nullable||
        end.unique||end.reference||end.initial||end.computedSum||end.requiredWhen||
        end.choices||end.decimal||metadata(p,"publicIdentity",
          m.properties.get(end.name)!))
        reject("invalid-after-field",m.name+"."+end.name+
          " must be a UTC date-time after a required, nonnullable sibling UTC date-time",m);
    }
    // Strict comparison remains typed and fail-closed, never an expression string.
    for(const greater of fields.filter(f=>f.greaterThanField!==undefined)){
      const source=fields.find(f=>f.name===greater.greaterThanField);
      if(!greater.greaterThanField||!/^[A-Za-z][A-Za-z0-9_]*$/.test(greater.greaterThanField)||
        // S27: an optional pair compares only when both values are present.
        !source||source===greater||(!source.required&&greater.required)||source.nullable||
        source.greaterThanField||source.computedSum||source.reference||
        !((source.type==="int32"&&greater.type==="int32")||
          (source.type==="decimal"&&greater.type==="decimal"&&source.decimal&&greater.decimal))||
        greater.nullable||greater.unique||greater.reference||
        greater.initial!==undefined||greater.computedSum||greater.requiredWhen||
        metadata(p,"publicIdentity",m.properties.get(greater.name)!))
        reject("invalid-greater-than-field",m.name+"."+greater.name+
          " must be an int32 or exact decimal strictly greater than a required sibling of the same type",m);
    }
    // A multiplication is exact only when the output scale and precision are
    // statically sufficient. PostgreSQL computes the value, not React/JS floats.
    for(const result of fields.filter(f=>f.computedProduct!==undefined)){
      const operands=result.computedProduct!;
      const left=fields.find(f=>f.name===operands[0]);
      const right=fields.find(f=>f.name===operands[1]);
      const a=left?.decimal,b=right?.decimal,c=result.decimal;
      if(operands.length!==2||operands.some(x=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(x))||
        !left||!right||left===right||left===result||right===result||
        left.type!=="decimal"||right.type!=="decimal"||result.type!=="decimal"||
        !left.required||!right.required||left.nullable||right.nullable||
        !result.required||result.nullable||result.unique||result.reference||
        result.initial!==undefined||result.computedSum||result.computedRoundedProduct||result.computedDiscountedTotal||result.requiredWhen||
        result.afterField||result.greaterThanField||
        left.computedProduct||right.computedProduct||left.computedRoundedProduct||
        right.computedRoundedProduct||left.computedDiscountedTotal||right.computedDiscountedTotal||
        left.computedSum||right.computedSum||
        left.reference||right.reference||left.greaterThanField||right.greaterThanField||
        !a||!b||!c||a.min!=="0"||b.min!=="0"||c.min!=="0"||
        a.precision+b.precision>38||c.precision!==a.precision+b.precision||
        c.scale!==a.scale+b.scale||
        metadata(p,"publicIdentity",m.properties.get(result.name)!))
        reject("invalid-computed-product",m.name+"."+result.name+
          " must multiply distinct required nonnegative decimals, with output precision "+
          "and scale equal to the sums of operand metadata (max 38)",m);
    }
    // Half-up matches PostgreSQL round(numeric,scale) for nonnegative operands.
    // One extra integer digit makes a carry on rounding provably safe.
    for(const result of fields.filter(f=>f.computedRoundedProduct!==undefined)){
      const spec=result.computedRoundedProduct!;
      const left=fields.find(f=>f.name===spec.left);
      const right=fields.find(f=>f.name===spec.right);
      const a=left?.decimal,b=right?.decimal,c=result.decimal;
      const integerDigits=a&&b?a.precision-a.scale+b.precision-b.scale+1:undefined;
      if(![spec.left,spec.right].every(s=>/^[A-Za-z][A-Za-z0-9_]*$/.test(s))||
        spec.mode!=="half_up"||!left||!right||left===right||left===result||right===result||
        left.type!=="decimal"||right.type!=="decimal"||result.type!=="decimal"||
        !left.required||!right.required||left.nullable||right.nullable||
        !result.required||result.nullable||result.unique||result.reference||
        result.initial!==undefined||result.computedSum||result.computedProduct||result.computedDiscountedTotal||
        result.requiredWhen||result.afterField||result.greaterThanField||
        left.computedRoundedProduct||right.computedRoundedProduct||
        left.computedDiscountedTotal||right.computedDiscountedTotal||
        left.computedProduct||right.computedProduct||left.computedSum||right.computedSum||
        left.reference||right.reference||left.greaterThanField||right.greaterThanField||
        !a||!b||!c||a.min!=="0"||b.min!=="0"||c.min!=="0"||
        c.max!==undefined||c.scale>=a.scale+b.scale||
        c.precision!==integerDigits!+c.scale||c.precision>38||
        metadata(p,"publicIdentity",m.properties.get(result.name)!))
        reject("invalid-computed-rounded-product",m.name+"."+result.name+
          " requires distinct required nonnegative decimal fields, explicit half_up mode, "+
          "scale reduction and output precision with a carry digit (max 38)",m);
    }
    // B2.3: a single generated PostgreSQL column, never a generated-on-generated dependency.
    for(const total of fields.filter(f=>f.computedDiscountedTotal!==undefined)){
      const rule=total.computedDiscountedTotal!;
      const names=[rule.price,rule.quantity,rule.discount];
      const values=names.map(name=>fields.find(f=>f.name===name));
      const [price,quantity,discount]=values;
      const a=price?.decimal,b=quantity?.decimal,d=discount?.decimal,out=total.decimal;
      const digits=a&&b?a.precision-a.scale+b.precision-b.scale+1:undefined;
      const invalidInput=(f:IrField|undefined)=>!f||f.type!=="decimal"||
        !f.required||f.nullable||f.reference||f.computedSum||f.computedProduct||
        f.computedRoundedProduct||f.computedDiscountedTotal||f.afterField||
        f.greaterThanField||f.requiredWhen;
      if(!names.every(n=>/^[A-Za-z][A-Za-z0-9_]*$/.test(n))||
        new Set(names).size!==3||rule.mode!=="half_up"||names.includes(total.name)||
        values.some(invalidInput)||!a||!b||!d||!out||
        a.min!=="0"||b.min!=="0"||d.min!=="0"||d.max!=="100"||
        total.type!=="decimal"||!total.required||total.nullable||total.unique||
        total.reference||total.initial!==undefined||total.computedSum||
        total.computedProduct||total.computedRoundedProduct||
        total.requiredWhen||total.afterField||total.greaterThanField||
        out.min!=="0"||out.max!==undefined||
        out.scale>=a.scale+b.scale+d.scale+2||
        out.precision!==digits!+out.scale||out.precision>38||
        metadata(p,"publicIdentity",m.properties.get(total.name)!))
        reject("invalid-computed-discounted-total",m.name+"."+total.name+
          " requires three distinct required decimal sources, 0..100 percent, "+
          "explicit half_up and carry-safe target precision up to 38",m);
    }
    // Conditional requirements are narrowly scoped, typed constraints, not arbitrary expressions.
    for(const conditionField of fields.filter(x=>x.requiredWhen!==undefined)){
      const {field:sourceName,equals}=conditionField.requiredWhen!;
      const source=fields.find(x=>x.name===sourceName);
      if(conditionField.type!=="string"||conditionField.required||
        conditionField.nullable||conditionField.unique||conditionField.reference||
        conditionField.computedSum||conditionField.initial!==undefined||
        conditionField.choices!==undefined||conditionField.name===sourceName||
        !/^[A-Za-z][A-Za-z0-9_]*$/.test(sourceName)||
        !source||source.type!=="string"||source.nullable||source.initial!==undefined||
        !source.choices?.some(x=>x.value===equals)){
        reject("invalid-required-when",m.name+"."+conditionField.name+
          " requires an optional nonnullable string field and a sibling string enum with declared value",m);
      }
    }
    // Only a declared sibling enum equality may make a field forbidden.
    for(const target of fields.filter(x=>x.forbidWhen!==undefined)){
      const {field:sourceName,equals}=target.forbidWhen!;
      const source=fields.find(x=>x.name===sourceName);
      if(target.type!=="string"||target.required||target.nullable||target.unique||
        target.reference||target.initial!==undefined||target.computedSum||
        !/^[A-Za-z][A-Za-z0-9_]*$/.test(sourceName)||target.name===sourceName||
        !source||source.type!=="string"||source.nullable||source.initial!==undefined||
        !source.choices?.some(x=>x.value===equals)||
        (target.requiredWhen?.field===sourceName&&target.requiredWhen.equals===equals))
        reject("invalid-forbid-when",m.name+"."+target.name+
          " needs an optional nonnullable string, sibling enum and noncontradictory rule",m);
    }
    for(const f of fields.filter(x=>x.computedSum!==undefined)) {
      const parts=f.computedSum!;
      const sources=parts.map(n=>fields.find(x=>x.name===n));
      const max=sources.reduce((n,x)=>n+(x?.max??0),0);
      if(f.name===publicKeys[0]||f.type!=="int32"||!f.required||f.nullable||f.unique||
        f.reference||f.initial!==undefined||parts.length<2||parts.length>8||
        new Set(parts).size!==parts.length||parts.some(n=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(n))||
        sources.some(x=>!x||x===f||x.type!=="int32"||!x.required||x.nullable||
          x.computedSum||x.min===undefined||x.min<0||!Number.isInteger(x.max))||
        max>2147483647||!Number.isSafeInteger(max)||
        (f.min!==undefined&&f.min>0)||(f.max!==undefined&&f.max<max))
        reject("invalid-computed-sum",m.name+"."+f.name+" must sum 2..8 distinct, bounded, nonnegative required int32 fields; total fits int32",m);
    }
    if (publicKeys.length !== 1) {
      reject("identity",m.name+" must declare exactly one @publicIdentity",m);
      continue;
    }
    const identity = fields.find((x) => x.name === publicKeys[0]);
    if (!identity || !identity.unique || !identity.required || identity.nullable) {
      reject("identity",m.name+" public key must be unique, non-null and required",m);
      continue;
    }
    const together=metadata(p,"uniqueTogether",m);
    let uniqueTogether: string[]|undefined;
    if(together){
      const raw=together.fields;
      const parts=typeof raw==="string"?raw.split(",").map(x=>x.trim()):[];
      const selected=parts.map(name=>fields.find(f=>f.name===name));
      if(parts.length<2||parts.length>4||
         parts.some(name=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(name))||
         new Set(parts).size!==parts.length||
         selected.some(f=>!f||!f.required||f.nullable||f.unique||
           f.name===publicKeys[0]||f.computedSum||f.computedProduct||
           f.computedRoundedProduct||f.computedDiscountedTotal||
           f.initial!==undefined||f.requiredWhen||f.forbidWhen||
           f.readCapability)){
        reject("invalid-unique-together",m.name+
          " @uniqueTogether requires 2..4 distinct, required, non-null, independent persisted fields",m);
      }else uniqueTogether=parts;
    }
    const conditionalUnique=metadata(p,"uniqueWhen",m);
    let uniqueWhen:IrEntity["uniqueWhen"]|undefined;
    if(conditionalUnique){
      const raw=conditionalUnique.fields;
      const parts=typeof raw==="string"?raw.split(",").map(x=>x.trim()):[];
      const stateField=String(conditionalUnique.stateField??"");
      const activeState=String(conditionalUnique.activeState??"");
      const state=fields.find(f=>f.name===stateField);
      const selected=parts.map(name=>fields.find(f=>f.name===name));
      if(metadata(p,"uniqueTogether",m)||parts.length<2||parts.length>4||
         parts.some(name=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(name))||
         new Set(parts).size!==parts.length||
         !/^[A-Za-z][A-Za-z0-9_]*$/.test(stateField)||
         !/^[a-z][a-z0-9_-]{0,63}$/.test(activeState)||
         !state||state.name===publicKeys[0]||state.unique||state.type!=="string"||
         !state.required||state.nullable||!state.initial||state.initial===activeState||
         state.reference||state.ownerManaged||state.computedSum||
         selected.some(f=>!f||!f.required||f.nullable||f.unique||
           f.name===publicKeys[0]||f.name===stateField||f.initial!==undefined||
           f.computedSum||f.computedProduct||f.computedRoundedProduct||
           f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||
           f.readCapability||f.ownerManaged)){
        reject("invalid-unique-when",m.name+
          " @uniqueWhen requires 2..4 distinct required non-null columns, a separate initial finite-state field and one safe active state",m);
      }else uniqueWhen={fields:parts,stateField,activeState};
    }
    const alert=metadata(p,"overdueAlert",m);
    if(alert){
      const due=fields.find(f=>f.name===alert.dueField);
      const state=fields.find(f=>f.name===alert.stateField);
      const recipient=fields.find(f=>f.name===alert.recipientField);
      const terminal=String(alert.terminalState??"");
      if(!due||due.type!=="utcDateTime"||!state||state.type!=="string"||
          !state.required||state.nullable||!state.initial||!recipient?.reference||
          recipient.type!=="string"||!recipient.required||recipient.nullable||
          recipient.reference.target===m.name||
          !/^[a-z][a-z0-9_-]{0,63}$/.test(terminal)||
          alert.channel!=="inbox"||due.name===state.name||due.name===recipient.name||
          state.name===recipient.name){
        reject("invalid-overdue-alert",m.name+" requires a UTC due field, finite-state field, terminal state, required recipient FK and inbox channel",m);
      }
    }
    const owners=fields.filter(x=>x.ownerManaged);
    const sensitive=fields.filter(x=>x.readCapability!==undefined);
    if(sensitive.length>2||sensitive.some(f=>!owners.length||f.name===identity.name||f.ownerManaged||
      f.type!=="string"||f.required||f.nullable||f.reference||f.unique||f.initial!==undefined||
      f.choices||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||
      f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||
      f.readCapability==="public"||
      !/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(f.readCapability??"")))
      reject("invalid-field-read-capability",m.name+" must use optional non-null scalar strings for sensitive owner fields",m);
    if(owners.length>1||owners.some(f=>f.name===identity.name||f.type!=="string"||!f.required||
      f.nullable||f.unique||(f.reference&&f.ownerScope!=="writes")||f.initial!==undefined||f.choices||f.computedSum||
      f.requiredWhen||f.forbidWhen||f.greaterThanField||f.pattern||
      (f.minLength??0)>1||(f.maxLength??255)<128))
      reject("invalid-owner-identity",m.name+" requires one dedicated required string owner field with maxLength >= 128",m);
    const interval=metadata(p,"nonOverlapping",m);
    const cardinality=metadata(p,"maxCardinality",m);
    const versionedMeta=metadata(p,"versioned",m),versionedByMeta=metadata(p,"versionedBy",m);
    const compound=metadata(p,"referenceTogether",m),aliasMeta=metadata(p,"resourceAlias",m);
    if(aliasMeta?.mode!==undefined&&aliasMeta.mode!=="digestSuffix")reject("invalid-resource-alias",m.name+" unknown resource alias mode",m);
    if(aliasMeta?.ownerDenial!==undefined&&aliasMeta.ownerDenial!=="forbidden")reject("invalid-resource-alias",m.name+" unknown owner denial mode",m);
    if(compound?.mode!==undefined&&compound.mode!=="derive")reject("invalid-reference-together",m.name+" unknown reference mode",m);
    entities.push({
      name:m.name,publicIdentity:identity.name,fields,
      ...(aliasMeta?{resourceAlias:{field:String(aliasMeta.field),source:String(aliasMeta.source),...(aliasMeta.mode==="digestSuffix"?{mode:"digestSuffix" as const}:{}),...(aliasMeta.ownerDenial==="forbidden"?{ownerDenial:"forbidden" as const}:{})}}:{}),
      ...(metadata(p,"resourceTags",m)?{resourceTags:{name:String(metadata(p,"resourceTags",m)!.name),maximum:Number(metadata(p,"resourceTags",m)!.maximum),maxLength:Number(metadata(p,"resourceTags",m)!.maxLength)}}:{}),
      ...(metadata(p,"resourceMembership",m)?{resourceMembership:{relation:String(metadata(p,"resourceMembership",m)!.relation),member:String(metadata(p,"resourceMembership",m)!.member),count:String(metadata(p,"resourceMembership",m)!.count)}}:{}),
      ...(metadata(p,"accessGrant",m)?{accessGrant:{resource:String(metadata(p,"accessGrant",m)!.resource),principal:String(metadata(p,"accessGrant",m)!.principal),level:String(metadata(p,"accessGrant",m)!.level),
        ...(metadata(p,"accessGrant",m)!.options!==undefined?(grantOptions(String(metadata(p,"accessGrant",m)!.options))??(reject("invalid-shared-access",m.name+" unknown grant option",m),{})):{})}}:{}),
      ...(callerLevel!==undefined?{callerLevel}:{}),
      ...(metadata(p,"accessVia",m)?{accessVia:{field:String(metadata(p,"accessVia",m)!.field)}}:{}),
      ...(metadata(p,"inverseLink",m)?{inverseLink:inverseLinkOf(metadata(p,"inverseLink",m)!)}:{}),
      ...(metadata(p,"resourceChildren",m)?{resourceChildren:{relation:String(metadata(p,"resourceChildren",m)!.relation),single:String(metadata(p,"resourceChildren",m)!.single),many:String(metadata(p,"resourceChildren",m)!.many),identity:String(metadata(p,"resourceChildren",m)!.identity),body:String(metadata(p,"resourceChildren",m)!.body),maxLength:Number(metadata(p,"resourceChildren",m)!.maxLength),created:String(metadata(p,"resourceChildren",m)!.created),updated:String(metadata(p,"resourceChildren",m)!.updated),author:String(metadata(p,"resourceChildren",m)!.author)}}:{}),
      ...(versionedMeta?{versioned:true as const}:{}),
      ...(versionedByMeta?{versionedBy:String(versionedByMeta.reference)}:{}),
      ...(cardinality?{maxCardinality:{maximum:Number(cardinality.maximum),...(cardinality.scope===undefined?{}:{scope:String(cardinality.scope)})}}:{}),
      ...(compound?{referenceTogether:{local:String(compound.local).split(",").map(v=>v.trim()),target:String(compound.entity),remote:String(compound.remote).split(",").map(v=>v.trim()),...(compound.mode===undefined?{}:{mode:compound.mode as "derive"})}}:{}),
      ...(interval?{nonOverlapping:{partition:String(interval.partition).split(",").map(v=>v.trim()),start:String(interval.start),endExclusive:String(interval.endExclusive),...(interval.group===undefined?{}:{group:String(interval.group)}),...(interval.members===undefined?{}:{members:String(interval.members)}),...(interval.absentMember===undefined?{}:{absentMember:String(interval.absentMember)})}}:{}),
      ...(uniqueTogether?{uniqueTogether}:{}),
      ...(uniqueWhen?{uniqueWhen}:{}),
      ...(metadata(p,"recipientIdentity",m)?{recipientIdentity:true}:{}),
      ...(metadata(p,"view",m)?.label !== undefined ? {view:String(metadata(p,"view",m)?.label)} : {}),
      ...(metadata(p,"deferred",m)?{deferred:{operation:String(metadata(p,"deferred",m)!.operation),key:String(metadata(p,"deferred",m)!.key),
        state:String(metadata(p,"deferred",m)!.state),attempts:String(metadata(p,"deferred",m)!.attempts),outcome:String(metadata(p,"deferred",m)!.outcome),
        maxAttempts:metadata(p,"deferred",m)!.maxAttempts===undefined?3:Number(metadata(p,"deferred",m)!.maxAttempts)}}:{}),
      ...(metadata(p,"account",m)?{account:{login:String(metadata(p,"account",m)!.login),
        capabilities:String(metadata(p,"account",m)!.capabilities).split(",").map(v=>v.trim()).filter(Boolean).sort(),
        scheme:(metadata(p,"account",m)!.scheme===undefined?"Bearer":String(metadata(p,"account",m)!.scheme)) as "Bearer"|"Token",...(metadata(p,"account",m)!.identityMode===undefined?{}:{identityMode:String(metadata(p,"account",m)!.identityMode) as "generated"}),
        ...(metadata(p,"accountRoles",m)?{roles:accountRolesOf(metadata(p,"accountRoles",m)!)}:{})}}:{}),
      ...(alert ? {overdueAlert:{
        dueField:String(alert.dueField),stateField:String(alert.stateField),
        terminalState:String(alert.terminalState),recipientField:String(alert.recipientField),
        channel:"inbox" as const
      }} : {}),
    });
  }
  for (const entity of entities) {
    for (const f of entity.fields) {
      if (!f.reference) continue;
      const target = entities.find(x=>x.name===f.reference?.target);
      const key = target?.fields.find(x=>x.name===target.publicIdentity);
      // GEN-2: a typed reference carries the target identity's own type (string, or int32 with no extra bounds).
      const integer=f.type==="int32"&&key?.type==="int32"&&f.min===undefined&&f.max===undefined&&!f.serverIdentity&&f.default===undefined;
      // F2: the one self-reference allowed is a hierarchy under shared access
      // (@accessVia on the record's own optional parent); shared-access.mjs checks it.
      const tree=target?.name===entity.name&&entity.accessVia?.field===f.name;
      // F4: a row under shared access may name another record optionally (absent or null), never through its own link.
      const optional=!!entity.accessVia&&entity.accessVia.field!==f.name&&target?.name!==entity.name&&f.nullable&&!f.required;
      if (!target || !key || (target.name===entity.name&&!tree) || (f.type!=="string"&&!integer) ||
          (!tree&&!optional&&(f.nullable || !f.required)) || !["restrict","cascade"].includes(f.reference.onDelete) ||
          (key.type!=="string"&&!integer) ||
          (f.maxLength!==undefined && key.maxLength!==undefined && f.maxLength < key.maxLength)) {
        reject("invalid-reference",entity.name+"."+f.name+
          " must reference another entity's public string or int32 identity, with its type, onDelete restrict or cascade and sufficient length",
          models.find(m=>m.name===entity.name)!);
      }
      // F2: write authority over the named row is decided by the target's own
      // write policy, so the target must have one (a row owner that writes it).
      const targetOwner=target?.fields.find(x=>x.ownerManaged);
      // F2: towards a record under shared access the level is decided by its grants.
      // F4: a grant row too (its level is the level on the record it grants).
      const sharedTarget=!!target&&(entities.some(x=>x.accessGrant?.resource!==undefined&&x.fields.find(g=>g.name===x.accessGrant!.resource)?.reference?.target===target.name)||!!target.accessVia||!!target.accessGrant);
      if(f.reference.authority!==undefined&&!(sharedTarget&&["read","write","admin"].includes(f.reference.authority))&&(f.reference.authority!=="write"||!targetOwner||targetOwner.ownerScope!=="writes"||
         !entity.fields.some(x=>x.ownerManaged))){
        reject("invalid-reference-authority",entity.name+"."+f.name+
          " reference authority must be \"write\" between rows each written by their owner (@ownerIdentity(\"writes\")),"+
          " or \"read\", \"write\" or \"admin\" towards a record under shared access (@accessGrant, @accessVia)",
          models.find(m=>m.name===entity.name)!);
      }
    }
  }
  // S1d.2a: only a direct owner-to-owner child FK may cross private records.
  // Unowned-to-owned, owned-to-unowned, chains and multiple FKs remain forbidden.
  // GEN-5: the reference named by a @parentPath (a child addressed under its
  // parent) is explicit; it links under the parent's read grant, not its owner.
  const parentPathFields=new Set<string>();
  for(const op of ops.filter(x=>namespaces.has(x.namespace))){
    const b=metadata(p,"behavior",op);
    for(const prop of op.parameters.properties.values()){const m=metadata(p,"parentPath",prop);if(b&&m)parentPathFields.add(String(b.entity)+"."+String(m.field??""));}
  }
  for(const entity of entities){
    // F2: references of grants and of rows reached through a relation are
    // decided by the shared access model, checked as a whole below.
    if(entity.accessGrant||entity.accessVia)continue;
    const refs=entity.fields.filter(f=>f.reference);
    for(const f of refs){
      const target=entities.find(x=>x.name===f.reference?.target);
      const own=entity.fields.some(x=>x.ownerManaged),parentOwn=target?.fields.some(x=>x.ownerManaged);
      if(!own&&!parentOwn)continue;
      // An owner reference may bind directly to the immutable local account.
      // The full operation/grant profile is validated after operation lowering.
      if(f.ownerManaged&&f.ownerScope==="writes"&&target?.account?.identityMode==="generated"&&refs.length===1)continue;
      // GEN-5: a row whose owner controls only its changes (scope "writes") may
      // name an unowned row, or (as a child under its @parentPath) a row of
      // another "writes" owner, through a plain required restrict reference.
      // Writing it needs the target's read grant, checked before the write.
      const ownerField=entity.fields.find(x=>x.ownerManaged),targetOwner=target?.fields.find(x=>x.ownerManaged);
      if(own&&ownerField?.ownerScope==="writes"&&!ownerField.reference&&target&&!target.account&&target.name!==entity.name&&
         (!targetOwner||targetOwner.ownerScope==="writes"&&!targetOwner.reference&&parentPathFields.has(entity.name+"."+f.name))&&
         !f.ownerManaged&&f.name!==entity.publicIdentity&&!f.unique&&f.initial===undefined&&f.required&&!f.nullable&&f.reference?.onDelete==="restrict")continue;
      if(!own||!parentOwn||refs.length!==1||target!.fields.some(x=>x.reference)||
        f.ownerManaged||f.name===entity.publicIdentity||f.unique||f.initial!==undefined)
        reject("owner-cross-entity",entity.name+" supports only one required owner-scoped FK to a root owner-scoped parent",models.find(m=>m.name===entity.name)!);
    }
  }
  const operations: IrOperation[] = [];
  const rankedModels=new Map<string,{input:Model;output:Model;source:Operation;kind:"rankedTransaction"|"rankedCollectionTransaction"|"partitionedPendingJob"}>();
  const relevant = ops.filter((x)=> namespaces.has(x.namespace));
  const declared = new Map(entities.map((x)=>[x.name,x]));
  const sourceOperations=new Map<string,Operation>();
  const batchChanges=new Map<string,Type|undefined>();
  for (const op of relevant) {
    sourceOperations.set(op.name,op);
    const behavior = metadata(p,"behavior",op);
    const cap = metadata(p,"capability",op);
    if (!behavior || typeof behavior.kind !== "string") {
      reject("missing-behavior",op.name+" has no @behavior",op);continue;
    }
    if (!cap || typeof cap.name !== "string") {
      reject("missing-capability",op.name+" has no @capability",op);continue;
    }
    const kind = behavior.kind;
    const entity = declared.get(String(behavior.entity));
    if (!supported.includes(kind) || !entity) {
      reject("unsupported-behavior",op.name+" references unknown entity/behavior",op);continue;
    }
    const signUp=kind==="create"&&!!entity?.account&&(!!metadata(p,"issueToken",op)||entity.account.identityMode==="generated");
    if (cap.name === "public" && !["get","listPage","auditPage","health","login","managedPasswordResetRequest","managedPasswordResetComplete","accountProfile","resourceChildList","resourceTagList","keyAvailable"].includes(kind) && !signUp) {
      reject("public-write",op.name+" cannot expose mutation as public",op);continue;
    }
    // GEN-3: both runtimes serve contract operations only under /api/ (the
    // /api/_protocolia/ prefix is reserved for the platform) and health at
    // GET /health. Any other route would be silently unserved on one target.
    {
      const [routeOp]=getHttpOperation(p,op);
      const route=routeOp?.path??"";
      const served=kind==="health"?route==="/health"&&routeOp?.verb==="get":
        /^\/api\/[A-Za-z0-9_{}\-][A-Za-z0-9_{}\-\/]*$/.test(route)&&!/^\/api\/_protocolia(\/|$)/.test(route)&&!route.includes("//");
      if(!served){reject("unserved-route",op.name+" route "+JSON.stringify(route)+" is not served: operations use /api/... (not /api/_protocolia/) and health uses GET /health",op);continue;}
    }
    // GEN-3: page roles belong to the declared page/size transport of a listPage or queryPage only.
    if(!["listPage","queryPage"].includes(kind)){
      const [routeOp]=getHttpOperation(p,op);
      const okBody=modelOfType(routeOp?.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type);
      if([...op.parameters.properties.values(),...(okBody?okBody.properties.values():[])].some(x=>metadata(p,"pageRole",x))){
        reject("invalid-page-wire",op.name+" declares page roles but is not a listPage or queryPage",op);continue;
      }
    }
    // GEN-3: a declared body envelope is a closed one-property wrapper around
    // the payload of an operation that has one; any other use is refused.
    {
      const reqEnv=metadata(p,"requestEnvelope",op)?.name,resEnv=metadata(p,"responseEnvelope",op)?.name;
      if(reqEnv!==undefined||resEnv!==undefined){
        const [h]=getHttpOperation(p,op);
        const ident=(v:unknown)=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
        const closed=(t:Type|undefined,name:unknown)=>{
          const m=modelOfType(t),only=m&&m.properties.size===1?m.properties.get(String(name)):undefined;
          return !!only&&!only.optional&&!!modelOfType(only.type);
        };
        const success=h?.responses.find(r=>r.statusCodes===200||r.statusCodes===201)?.responses[0]?.body?.type;
        const requestKinds=["create","patchFields","patchTogether","login","updateAccount","resourceChildCreate"];
        const responseKinds=["create","get","patchFields","patchTogether","transition","login","currentAccount","updateAccount","resourceChildCreate"];
        if((reqEnv!==undefined&&(!requestKinds.includes(kind)||!ident(reqEnv)||!closed(h?.parameters.body?.type,reqEnv)))||
           (resEnv!==undefined&&(!responseKinds.includes(kind)||!ident(resEnv)||!closed(success,resEnv)))){
          reject("invalid-envelope",op.name+" body envelopes must name the one required object property that wraps the request or success payload of a create, get, edit or transition",op);continue;
        }
      }
    }
    const readMeta=metadata(p,"readResponse",op),relatedMeta=metadata(p,"readRelated",op),collectionMeta=metadata(p,"readCollection",op),throughMeta=metadata(p,"readThrough",op),countMeta=metadata(p,"readCount",op),principalMeta=metadata(p,"readPrincipalMembership",op);
    const aggregateMeta=metadata(p,"readAggregate",op) as unknown as {name:string;function:string;child:string;reference:string;field?:string}[]|undefined;
    const nestedMeta=metadata(p,"readNested",op) as unknown as Record<string,string>[]|undefined;
    if((relatedMeta||collectionMeta||throughMeta||countMeta||principalMeta||aggregateMeta||nestedMeta)&&!readMeta){reject("orphan-read-related",op.name+" @readRelated requires @readResponse",op);continue;}
    let responseMapping:IrOperation["responseMapping"];
    const nestedCollectionMetas:Record<string,unknown>[]=[];
    const protectedProjection=cap.name!=="public"&&(kind==="selectOne"||kind==="view"||!!aggregateMeta||!!nestedMeta||
      (Array.isArray(collectionMeta)?collectionMeta:collectionMeta?[collectionMeta]:[]).some((c:Record<string,unknown>)=>c.orderField!==undefined));
    if(readMeta){
      const safe=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype"].includes(v);
      const fields=typeof readMeta.fields==="string"?readMeta.fields.split(","):[];
      const envelope=readMeta.envelope,count=readMeta.count;
      // GEN-3: a create, edit or transition may declare a closed scalar
      // projection of the written row as its own success body.
      const mutationProjection=["create","patchFields","patchTogether","transition"].includes(kind);
      if(mutationProjection&&(relatedMeta||collectionMeta||throughMeta||countMeta||principalMeta||aggregateMeta||nestedMeta||
         metadata(p,"responseEnvelope",op)||metadata(p,"respondWith",op)||entity.account||entity.resourceAlias||
         fields.some(n=>!entity.fields.some(f=>f.name===n&&f.type==="boolean"&&f.required&&!f.nullable&&!f.readCapability)&&
           !entity.fields.some(f=>f.name===n&&["string","int32"].includes(f.type)&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.reference)))){
        reject("invalid-read-response",op.name+" may project only required scalar fields of the written row, without another envelope or related reads",op);continue;
      }
      const booleanLeaf=(n:string)=>entity.fields.some(f=>f.name===n&&f.type==="boolean"&&f.required&&!f.nullable&&!f.readCapability&&!f.ownerManaged);
      if(!["get","listPage","selectOne","view",...(mutationProjection?[kind]:[])].includes(kind)||!safe(envelope)||fields.length<1||fields.length>32||
         new Set(fields).size!==fields.length||fields.some(n=>!safe(n)||!booleanLeaf(n)&&!entity.fields.some(f=>f.name===n&&f.required&&(!f.nullable||f.type==="string"&&!f.unique&&cap.name==="public")&&!f.ownerManaged&&!f.readCapability&&!f.reference&&(["string","int32"].includes(f.type)||f.type==="utcDateTime"&&!f.nullable&&!f.unique&&cap.name==="public"||
           // Protected projections planned by the S21–S23 profile also publish exact timestamps and decimals.
           protectedProjection&&!f.nullable&&(f.type==="utcDateTime"||f.type==="decimal"))))||
         (kind!=="listPage"?count!==undefined:!safe(count)||count===envelope)){
        reject("invalid-read-response",op.name+" requires a closed scalar GET projection and distinct page count binding",op);continue;
      }
      responseMapping={envelope,fields,...(typeof count==="string"?{count}:{})};
      if(relatedMeta){
        const name=relatedMeta.name,reference=relatedMeta.reference,principalField=relatedMeta.principalField;
        const relatedFields=typeof relatedMeta.fields==="string"?relatedMeta.fields.split(","):[];
        const fk=entity.fields.find(f=>f.name===reference);
        const target=entities.find(e=>e.name===fk?.reference?.target);
        if(cap.name!=="public"||!safe(name)||!safe(reference)||fields.includes(name)||!fk||!fk.required||fk.nullable||
           (principalField!==undefined&&(!safe(principalField)||relatedFields.includes(principalField)))||
           fk.reference?.onDelete!=="restrict"||!target||target===entity||relatedFields.length<1||relatedFields.length>16||
           new Set(relatedFields).size!==relatedFields.length||relatedFields.some(n=>!safe(n)||!target.fields.some(f=>f.name===n&&!f.ownerManaged&&!f.readCapability&&!f.reference&&(target.account?.identityMode==="generated"&&typeof principalField==="string"?f.type==="string"&&n!==target.publicIdentity&&n!==target.account.login:f.required&&(!f.nullable||f.type==="string"&&!f.unique&&cap.name==="public")&&(["string","int32"].includes(f.type)||f.type==="utcDateTime"&&!f.nullable&&!f.unique&&cap.name==="public"))))){
          reject("invalid-read-related",op.name+" requires explicit public one-hop restricted reference projection",op);continue;
        }
        responseMapping.related={name,reference,fields:relatedFields,...(typeof principalField==="string"?{principalField}:{})};
      }
      if(collectionMeta){
        // Public projections keep one unordered S13 collection; protected
        // projections may declare several ordered ones (S21/S23b).
        // "<nested>.<collection>" names belong to a nested selected row (see below).
        const allMetas=(Array.isArray(collectionMeta)?collectionMeta:[collectionMeta]) as Record<string,unknown>[];
        const metas=allMetas.filter(x=>!String(x.name).includes("."));
        nestedCollectionMetas.push(...allMetas.filter(x=>String(x.name).includes(".")));
        const protectedList:NonNullable<NonNullable<IrOperation["responseMapping"]>["collections"]>=[];
        let invalid=false;
        for(const meta of metas){
          const name=meta.name,child=meta.child,reference=meta.reference,orderField=meta.orderField,direction=meta.direction,mode=meta.mode;
          const protectedRead=cap.name!=="public"&&(kind==="get"||kind==="selectOne"||kind==="view")&&safe(orderField)&&(direction==="asc"||direction==="desc");
          const unbounded=protectedRead&&mode==="all";
          const selected=typeof meta.fields==="string"?meta.fields.split(","):[];
          const target=entities.find(e=>e.name===child),fk=target?.fields.find(f=>f.name===reference);
          if((metas.length>1&&!protectedRead)||(mode!==undefined&&!unbounded)||
             relatedMeta||(!protectedRead&&(cap.name!=="public"||orderField!==undefined||direction!==undefined))||!safe(name)||!safe(child)||!safe(reference)||fields.includes(name as string)||
             !target||target===entity||!fk||!fk.required||fk.nullable||fk.reference?.target!==entity.name||fk.reference.onDelete!=="restrict"||
             (unbounded?target.maxCardinality?.scope===reference:
               target.maxCardinality?.scope!==reference||!Number.isInteger(target.maxCardinality.maximum)||target.maxCardinality.maximum<1||target.maxCardinality.maximum>50)||
             selected.length<1||selected.length>16||new Set(selected).size!==selected.length||
             (protectedRead?selected.some(n=>{const parts=n.split(".");return parts.length>2||!parts.every(safe);}):
              selected.some(n=>!safe(n)||!target.fields.some(f=>f.name===n&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.reference&&["string","int32"].includes(f.type))))){
            invalid=true;break;
          }
          if(protectedRead)protectedList.push({name:name as string,child:child as string,reference:reference as string,fields:selected,order:{field:orderField as string,direction:direction as "asc"|"desc"},...(unbounded?{mode:"all" as const}:{})});
          else responseMapping.collection={name:name as string,child:child as string,reference:reference as string,fields:selected};
        }
        if(invalid||(metas.length===0&&!nestedMeta)||new Set(protectedList.map(c=>c.name)).size!==protectedList.length||protectedList.length>4){
          reject("invalid-read-collection",op.name+" needs bounded (or explicitly unbounded protected) reverse FK collections with declared child fields",op);continue;
        }
        if(protectedList.length)responseMapping.collections=protectedList.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
      }
      // "<nested>.<aggregate>" names belong to a nested selected row.
      const nestedAggregateMetas=(Array.isArray(aggregateMeta)?aggregateMeta:[]).filter(x=>String(x?.name).includes("."));
      if(nestedMeta||nestedCollectionMetas.length||nestedAggregateMetas.length){
        // Shape only; relations, visibility and grants are checked by the adapter.
        const list=Array.isArray(nestedMeta)?nestedMeta:[];
        const okName=(v:unknown)=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v);
        const nested=list.map(x=>({name:x.name,child:x.child,reference:x.reference,fields:String(x.fields).split(","),
          order:{field:x.orderField,direction:x.direction as "asc"|"desc"},position:x.position as "first"|"last",
          collections:[] as NonNullable<NonNullable<IrOperation["responseMapping"]>["collections"]>}));
        let bad=cap.name==="public"||!["get","selectOne","view"].includes(kind)||list.length<1||list.length>4||new Set(list.map(x=>x.name)).size!==list.length||
          list.some(x=>![x.name,x.child,x.reference,x.orderField].every(okName)||!["asc","desc"].includes(x.direction)||!["first","last"].includes(x.position)||
            String(x.fields).split(",").some(f=>{const parts=f.split(".");return parts.length>2||!parts.every(okName);}));
        for(const c of nestedCollectionMetas){
          const [owner,name]=String(c.name).split(".");
          const host=nested.find(x=>x.name===owner);
          if(!host||!okName(name)||![c.child,c.reference,c.orderField].every(okName)||!["asc","desc"].includes(String(c.direction))||(c.mode!==undefined&&c.mode!=="all")){bad=true;break;}
          host.collections.push({name,child:String(c.child),reference:String(c.reference),fields:String(c.fields).split(","),order:{field:String(c.orderField),direction:c.direction as "asc"|"desc"},...(c.mode==="all"?{mode:"all" as const}:{})});
        }
        const nestedAggregates=new Map<string,{name:string;function:"count"|"countDistinct"|"sum"|"sumDistinct";child:string;reference:string;field?:string}[]>();
        for(const a of nestedAggregateMetas){
          const [owner,name]=String(a.name).split(".");
          if(!nested.some(x=>x.name===owner)||!okName(name)||!["count","countDistinct","sum","sumDistinct"].includes(String(a.function))||![a.child,a.reference].every(okName)||
             (a.field!==undefined&&(typeof a.field!=="string"||a.field.split(".").length>2||!a.field.split(".").every(okName)))){bad=true;break;}
          nestedAggregates.set(owner,[...(nestedAggregates.get(owner)??[]),{name,function:a.function as "count"|"countDistinct"|"sum"|"sumDistinct",child:a.child,reference:a.reference,...(a.field!==undefined?{field:a.field}:{})}]);
        }
        if(bad){reject("invalid-read-nested",op.name+" requires protected nested rows with an order, a position first/last and named nested collections",op);continue;}
        responseMapping.nested=nested.sort((a,b)=>a.name<b.name?-1:1).map(x=>({...x,collections:x.collections.sort((a,b)=>a.name<b.name?-1:1)}))
          .map(({collections,...x})=>collections.length?{...x,collections}:x)
          .map(x=>nestedAggregates.has(x.name)?{...x,aggregates:nestedAggregates.get(x.name)!.sort((a,b)=>a.name<b.name?-1:1)}:x);
      }
      if(aggregateMeta&&(Array.isArray(aggregateMeta)?aggregateMeta:[]).some(x=>!String(x?.name).includes("."))){
        const list=(Array.isArray(aggregateMeta)?aggregateMeta:[]).filter(x=>!String(x?.name).includes("."));
        if(cap.name==="public"||!["get","selectOne","view"].includes(kind)||list.length<1||list.length>8||
           list.some(x=>!safe(x?.name)||!["count","countDistinct","sum","sumDistinct"].includes(String(x?.function))||!safe(x?.child)||!safe(x?.reference)||
             (x.field!==undefined&&(typeof x.field!=="string"||x.field.split(".").length>2||!x.field.split(".").every(safe))))||
           new Set(list.map(x=>x.name)).size!==list.length){
          reject("invalid-read-aggregate",op.name+" requires protected, distinctly named count/countDistinct/sum aggregates over child scopes",op);continue;
        }
        // Sorted by name: decorator application order is not source order.
        responseMapping.aggregates=[...list].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)
          .map(x=>({name:x.name,function:x.function as "count"|"countDistinct"|"sum"|"sumDistinct",child:x.child,reference:x.reference,...(x.field!==undefined?{field:x.field}:{})}));
      }
      // S27: a nested read may be the response root; the selected row then
      // only anchors the read (its identity), and optional properties of the
      // published models are omitted when null instead of sent as null.
      const rootMeta=metadata(p,"readRoot",op);
      if(rootMeta){
        const host=responseMapping.nested?.find(x=>x.name===rootMeta.name);
        if(cap.name==="public"||!["selectOne","view"].includes(kind)||!host||responseMapping.nested!.length!==1||
           responseMapping.collections!==undefined||responseMapping.aggregates!==undefined||relatedMeta||throughMeta||countMeta||principalMeta||
           responseMapping.fields.length!==1||responseMapping.fields[0]!==entity.publicIdentity){
          reject("invalid-read-root",op.name+" @readRoot requires a protected selection or view whose only published read is that nested row, anchored by the identity",op);continue;
        }
        responseMapping.root=String(rootMeta.name);
      }
      {
        const [httpOp]=getHttpOperation(p,op);
        const success=httpOp.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type;
        const modelOf=(t:Type|undefined):Model|undefined=>{
          if(t?.kind==="Model"&&!t.indexer)return t;
          if(t?.kind==="Union"){const v=[...t.variants.values()].map(x=>x.type).filter(x=>!(x.kind==="Intrinsic"&&x.name==="null"));return v.length===1?modelOf(v[0]):undefined;}
          return undefined;
        };
        const itemOf=(t:Type|undefined)=>t?.kind==="Model"&&t.indexer?modelOf(t.indexer.value):undefined;
        const optional=(m:Model|undefined,prefix:string)=>m?[...m.properties.values()].filter(x=>x.optional).map(x=>prefix+x.name):[];
        const top=modelOf(success),omit:string[]=[];
        for(const n of responseMapping.nested??[]){
          const own=responseMapping.root===n.name?top?.properties.get(n.name)?.type:top?.properties.get(responseMapping.envelope)?.type;
          const holder=responseMapping.root===n.name?top:modelOf(own);
          const object=responseMapping.root===n.name?modelOf(own):modelOf(holder?.properties.get(n.name)?.type);
          omit.push(...optional(object,n.name+"."));
          for(const c of n.collections??[])
            omit.push(...optional(itemOf((responseMapping.root===n.name?top:object)?.properties.get(c.name)?.type),n.name+"."+c.name+"."));
        }
        if(omit.length)responseMapping.omitWhenNull=omit.sort();
      }
      if(throughMeta){
        const {name,link,sourceReference,targetReference,mode}=throughMeta;
        const selected=typeof throughMeta.fields==="string"?throughMeta.fields.split(","):[];
        const junction=entities.find(e=>e.name===link),source=junction?.fields.find(f=>f.name===sourceReference),dest=junction?.fields.find(f=>f.name===targetReference);
        const target=entities.find(e=>e.name===dest?.reference?.target);
        if(collectionMeta||cap.name!=="public"||!safe(name)||!safe(link)||!safe(sourceReference)||!safe(targetReference)||
           (relatedMeta&&(!responseMapping.related||responseMapping.related.name===name||entity.fields.find(f=>f.name===responseMapping!.related!.reference)?.reference?.target===target?.name))||
           (mode!==undefined&&((mode!=="scalar"&&mode!=="scalarAll")||selected.length!==1))||
           sourceReference===targetReference||fields.includes(name)||!junction||!source||!dest||!target||target===entity||
           source.reference?.target!==entity.name||source.reference.onDelete!=="restrict"||dest.reference?.onDelete!=="restrict"||
           !source.required||source.nullable||!dest.required||dest.nullable||
           (mode==="scalarAll"?
             junction.maxCardinality!==undefined||junction.uniqueTogether?.[0]!==sourceReference:
             junction.maxCardinality?.scope!==sourceReference||junction.maxCardinality.maximum<1||junction.maxCardinality.maximum>50)||
           junction.uniqueTogether?.length!==2||!junction.uniqueTogether.includes(sourceReference)||!junction.uniqueTogether.includes(targetReference)||
           selected.length<1||selected.length>16||new Set(selected).size!==selected.length||
           selected.some(n=>!safe(n)||!target.fields.some(f=>f.name===n&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.reference&&["string","int32"].includes(f.type)))){
          reject("invalid-read-through",op.name+" requires a unique junction, matching cardinality mode and published destination fields",op);continue;
        }
        responseMapping.through={name,link,sourceReference,targetReference,fields:selected,...(mode==="scalar"||mode==="scalarAll"?{mode}: {})};
      }
      if(countMeta){
        const {name,link,sourceReference,targetReference}=countMeta;
        const junction=entities.find(e=>e.name===link),source=junction?.fields.find(f=>f.name===sourceReference),dest=junction?.fields.find(f=>f.name===targetReference);
        const target=entities.find(e=>e.name===dest?.reference?.target);
        if(cap.name!=="public"||!safe(name)||!safe(link)||!safe(sourceReference)||!safe(targetReference)||fields.includes(name)||
           [responseMapping.related?.name,responseMapping.collection?.name,...(responseMapping.collections??[]).map(c=>c.name),responseMapping.through?.name].includes(name)||
           [responseMapping.collection?.child,responseMapping.through?.link].includes(link)||
           !junction||!source||!dest||!target||target===entity||sourceReference===targetReference||
           !source.required||source.nullable||!dest.required||dest.nullable||source.reference?.target!==entity.name||
           source.reference.onDelete!=="restrict"||dest.reference?.onDelete!=="restrict"||
           junction.uniqueTogether?.length!==2||!junction.uniqueTogether.includes(sourceReference)||!junction.uniqueTogether.includes(targetReference)||
           !junction.maxCardinality||junction.maxCardinality.scope!==sourceReference||!Number.isInteger(junction.maxCardinality.maximum)||junction.maxCardinality.maximum<1||junction.maxCardinality.maximum>1000000){
          reject("invalid-read-count",op.name+" requires explicit protected unique bounded junction count",op);continue;
        }
        responseMapping.countRelation={name,link,sourceReference,targetReference};
      }
      if(principalMeta){
        const {name,issuer}=principalMeta;
        if(!responseMapping.countRelation||cap.name!=="public"||!safe(name)||typeof issuer!=="string"||
           issuer.length>300||!/^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[A-Za-z0-9_.~/-]*)?$/.test(issuer)||
           fields.includes(name)||[responseMapping.related?.name,responseMapping.collection?.name,responseMapping.through?.name,responseMapping.countRelation.name].includes(name)){
          reject("invalid-principal-membership",op.name+" requires explicit fixed HTTPS JWT issuer and counted relation",op);continue;
        }
        responseMapping.principalMembership={name,issuer};
      }
    }
    // Document reset: child scopes and root constants, planned by document-reset.mjs.
    if(kind==="reset"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const scopes=(metadata(p,"resetScope",op) as unknown as {child:string;reference:string}[]|undefined)??[];
      const assignments=(metadata(p,"resetField",op) as unknown as {field:string;value:string}[]|undefined)??[];
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const ifMatch=(entity.versioned||entity.versionedBy!==undefined)&&http.parameters.parameters.some(x=>x.type==="header"&&String(x.name).toLowerCase()==="if-match"&&!x.param.optional);
      const allowed=1+(ifMatch?1:0);
      if(diagnostics.length||http.verb!=="post"||http.parameters.body!==undefined||responseMapping||cap.name==="public"||
         Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||
         keys.length!==1||keys[0]!==entity.publicIdentity||op.parameters.properties.size!==allowed||!scopes.length){
        reject("invalid-reset",op.name+" requires a protected bodyless POST by identity with at least one @resetScope",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,...(ifMatch?{precondition:"ifMatch" as const}:{}),
        behavior:{kind:"reset",reset:{scopes:[...scopes].sort((a,b)=>a.child<b.child?-1:1),assignments:[...assignments].sort((a,b)=>a.field<b.field?-1:1)}},
        capability:cap.name,statuses});continue;
    }
    // A keyed protected projection read, distinct from the entity's own GET.
    // S27: delimited text import (each line an ordinary create, invalid lines
    // skipped and counted) and export (lines per child section of one row).
    if(kind==="importRecords"||kind==="exportRecords"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const okName=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v);
      const fail=(why:string)=>{reject("invalid-text-records",op.name+" "+why,op);};
      // A source inclusive end minute maps to an exclusive internal bound.
      // Only a declared, ordered integer endpoint in the one-day range
      // can use this conversion. The original hhmm codec is unchanged.
      const validCodec=(codec:string|undefined,f?:IrField)=>codec===undefined||
        (codec==="hhmm"&&f?.type==="int32")||
        (codec==="hhmmInclusiveEnd"&&f?.type==="int32"&&!!f.greaterThanField&&
          Number.isInteger(f.min)&&Number.isInteger(f.max)&&f.min!>=1&&f.max!<=1440);
      const codecOf=(spec:string,field?:IrField)=>{const parts=spec.split(":"),[n,c]=parts;return {name:n,codec:c,ok:parts.length<=2&&okName(n)&&validCodec(c,field)};};
      if(diagnostics.length||cap.name==="public"){fail("requires a protected operation");continue;}
      if(kind==="importRecords"){
        const meta=metadata(p,"textRecords",op);
        const body=http.parameters.body?.type.kind==="Model"?http.parameters.body.type:undefined;
        const success=http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type;
        const result=success?.kind==="Model"?success:undefined;
        const bodyProps=body?[...body.properties.values()]:[];
        const resultProps=result?[...result.properties.values()]:[];
        const list=resultProps.find(x=>x.type.kind==="Model"&&!!x.type.indexer),count=resultProps.find(x=>typeOfField(x)?.type==="int32");
        const specs=String(meta?.fields??"").split(",").map(x=>x.trim()).filter(Boolean);
        const fields=specs.map(x=>codecOf(x,entity.fields.find(f=>f.name===x.split(":")[0])));
        const tail=meta?.tailWhen!==undefined?String(meta.tailWhen).split("="):undefined;
        const idFrom=meta?.identityFrom!==undefined?String(meta.identityFrom).split(",").map(x=>x.trim()):undefined;
        const byName=(n:string)=>entity.fields.find(f=>f.name===n);
        let firstTail=fields.length;
        while(firstTail>0&&byName(fields[firstTail-1].name)&&!byName(fields[firstTail-1].name)!.required)firstTail--;
        const creates=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="create"&&metadata(p,"behavior",o)?.entity===entity.name);
        const bad=!meta||http.verb!=="post"||http.path.includes("{")||bodyProps.length!==1||typeOfField(bodyProps[0])?.type!=="string"||bodyProps[0].optional||
          resultProps.length!==2||!list||!count||creates.length!==1||![200,400,401,403].every(x=>statuses.includes(x))||
          fields.length<1||fields.length>32||fields.some(f=>!f.ok||!byName(f.name)||byName(f.name)!.ownerManaged)||
          new Set(fields.map(f=>f.name)).size!==fields.length||
          (idFrom?(fields.some(f=>f.name===entity.publicIdentity)||idFrom.some(n=>!fields.slice(0,firstTail).some(f=>f.name===n))):!fields.some(f=>f.name===entity.publicIdentity))||
          entity.fields.some(f=>f.required&&f.initial===undefined&&!f.serverTimestamp&&!f.ownerManaged&&f.name!==entity.publicIdentity&&!fields.some(x=>x.name===f.name))||
          (tail!==undefined&&(tail.length!==2||firstTail===fields.length||!fields.slice(0,firstTail).some(f=>f.name===tail[0])||byName(tail[0])?.type!=="string"));
        if(bad){fail("requires a POST of one text property answered by the created rows and a skipped count, @textRecords naming every required field once (the identity directly or through identityFrom), optional trailing fields only, and one create of the entity");continue;}
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,
          textRecords:{fields:fields.map(f=>({name:f.name,...(f.codec?{codec:f.codec as "hhmm"|"hhmmInclusiveEnd"}:{})})),...(tail?{tailWhen:{field:tail[0],equals:tail[1]}}:{}),
            ...(idFrom?{identityFrom:idFrom}:{}),list:list.name,skipped:count.name,request:bodyProps[0].name}});continue;
      }
      const sections=(metadata(p,"textExport",op) as unknown as Record<string,string>[]|undefined)??[];
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const success=http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type;
      const parsed=sections.map(sec=>{
        const child=entities.find(e=>e.name===sec.child),fk=child?.fields.find(f=>f.name===sec.reference);
        const fields=String(sec.fields).split(",").map(x=>x.trim()).map(spec=>{
          const segments=spec.split(":"),[path,codec]=segments,parts=path.split(".");
          const ref=parts.length===2?child?.fields.find(f=>f.name===parts[0]&&f.reference):undefined;
          const leaf=parts.length===1?child?.fields.find(f=>f.name===parts[0]):entities.find(e=>e.name===ref?.reference?.target)?.fields.find(f=>f.name===parts[1]);
          return {path,codec,ok:segments.length<=2&&parts.length<=2&&parts.every(okName)&&!!leaf&&!leaf.ownerManaged&&!leaf.readCapability&&validCodec(codec,leaf)};
        });
        return {child,fk,fields,sec};
      });
      const bad=http.verb!=="get"||keys.length!==1||keys[0]!==entity.publicIdentity||!(success?.kind==="Scalar"&&success.name==="string")||
        ![200,401,403,404].every(x=>statuses.includes(x))||parsed.length<1||parsed.length>4||
        parsed.some(x=>!x.child||!x.fk||x.fk.reference?.target!==entity.name||!x.fk.required||x.fk.nullable||x.fields.length<1||x.fields.length>16||x.fields.some(f=>!f.ok));
      if(bad){fail("requires a GET by the row's identity answering text, with 1–4 @textExport sections of children referencing it");continue;}
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind},capability:cap.name,statuses,
        textExport:parsed.reverse().map(x=>({child:x.child!.name,reference:x.fk!.name,fields:x.fields.map(f=>({path:f.path,...(f.codec?{codec:f.codec as "hhmm"|"hhmmInclusiveEnd"}:{})}))}))});continue;
    }
    // S25: relate/unrelate the signed-in subject to the row named in the path:
    // an idempotent insert or delete of the subject's junction row.
    if(kind==="relate"||kind==="unrelate"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const owner=entity.fields.filter(f=>f.ownerManaged),refs=entity.fields.filter(f=>f.reference&&!f.ownerManaged);
      const id=entity.fields.find(f=>f.name===entity.publicIdentity);
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const fk=refs[0],target=fk?entities.find(e=>e.name===fk.reference!.target):undefined;
      const bad=diagnostics.length>0||owner.length!==1||refs.length!==1||!fk.required||fk.nullable||!target||keys.length!==1||keys[0]!==target.publicIdentity||
        !id||id.type!=="string"||(id.maxLength??255)<40||id.pattern!==undefined||id.choices!==undefined||
        !entity.uniqueTogether?.length||!(entity.uniqueTogether.length===2&&entity.uniqueTogether.includes(owner[0].name)&&entity.uniqueTogether.includes(fk.name))||
        entity.fields.some(f=>f!==id&&f!==owner[0]&&f!==fk&&(f.required||f.serverTimestamp!==undefined))||
        cap.name==="public"||http.parameters.body!==undefined||op.parameters.properties.size!==1||
        (kind==="relate"?http.verb!=="post":http.verb!=="delete")||![200,401,403,404].every(x=>statuses.includes(x));
      if(bad){reject("invalid-relation",op.name+" requires a junction with one owner, one required reference to the row named by the only path key, a unique (owner, reference) pair and a string identity of at least 40 characters; POST to relate, DELETE to unrelate, 200/401/403/404",op);continue;}
      operations.push({name:op.name,entity:entity.name,method:kind==="relate"?"POST":"DELETE",path:http.path,behavior:{kind,field:fk.name},capability:cap.name,statuses});continue;
    }
    // S26: sign in with the account's login field and password, and read the
    // signed-in account. Both answer with the account row (and a new token).
    if(kind==="resourceFeed"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const field=behavior.field,params=op.parameters.properties;
      const bounded=(name:string,min:number,max:number)=>{const f=params.get(name);return !!f&&f.optional&&typeOfField(f)?.type==="int32"&&getMinValue(p,f)===min&&getMaxValue(p,f)===max;};
      if(diagnostics.length||!entity.resourceAlias||typeof field!=="string"||! /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)||behavior.input!==undefined||cap.name==="public"||http.verb!=="get"||http.parameters.body!==undefined||params.size!==2||!bounded("limit",1,50)||!bounded("offset",0,1000000)||!statuses.some(n=>n===400||n===422)||![200,401,403].every(n=>statuses.includes(n))){
        reject("invalid-resource-feed",op.name+" requires an authenticated bounded page of the named public resource list",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind,field},capability:cap.name,statuses});continue;
    }
    if(kind==="resourceTagList"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const field=behavior.field;
      if(diagnostics.length||!entity.resourceTags||typeof field!=="string"||! /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)||behavior.input!==undefined||cap.name!=="public"||http.verb!=="get"||http.parameters.body!==undefined||op.parameters.properties.size!==0||!statuses.includes(200)||!(statuses.includes(400)||statuses.includes(422))){
        reject("invalid-resource-tag-list",op.name+" requires a bodyless public GET of an explicitly named active tag envelope",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind,field},capability:cap.name,statuses});continue;
    }
    // GEN-1: administration of another local account by its unique public key.
    if(kind==="accountRole"||kind==="accountDelete"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const deleting=kind==="accountDelete",field=behavior.field,fixed=metadata(p,"assignRole",op)?.value,roles=entity.account?.roles;
      const roleField=roles?entity.fields.find(f=>f.name===roles.field):undefined;
      const input=deleting||fixed!==undefined?undefined:(behavior.input??roles?.field);
      const body=modelOfType(http.parameters.body?.type),prop=input!==undefined&&body?.properties.size===1?body.properties.get(String(input)):undefined;
      const propType=prop?typeOfField(prop):undefined;
      const success=http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type,reply=modelOfType(success);
      const literals=reply?[...reply.properties.values()]:[];
      const ack=literals.length>0&&literals.length<=8&&literals.every(x=>!x.optional&&["String","Boolean","Number"].includes(x.type.kind))?Object.fromEntries(literals.map(x=>[x.name,(x.type as unknown as {value:string|number|boolean}).value])):undefined;
      const sameChoices=!!propType?.choices&&!!roleField?.choices&&propType.choices.map(c=>c.value).sort().join()===roleField.choices.map(c=>c.value).sort().join();
      const bad=diagnostics.length||!entity.account||typeof field!=="string"||op.parameters.properties.size!==(input===undefined?1:2)||
        (deleting?fixed!==undefined||behavior.input!==undefined||http.parameters.body!==undefined:!roles||(fixed!==undefined?http.parameters.body!==undefined||behavior.input!==undefined||typeof fixed!=="string"||!roles.grants[fixed]:!prop||prop.optional||!sameChoices||propType?.nullable))||
        (success!==undefined&&!ack)||!!metadata(p,"responseEnvelope",op)||!!metadata(p,"requestEnvelope",op);
      if(bad){reject("invalid-account-administration",op.name+" must name another account by a unique public key and either remove it or assign a declared role (fixed, or one role input), answering 204 or a constant acknowledgment",op);continue;}
      operations.push({name:op.name,entity:entity.name,method:http.verb.toUpperCase(),path:http.path,behavior:{kind,field:String(field),...(input!==undefined?{input:String(input)}:{})},capability:cap.name,statuses,
        ...(fixed!==undefined?{assignRole:String(fixed)}:{}),...(ack?{accountReply:{acknowledgment:ack}}:{})});continue;
    }
    // GEN-1: explicit, granted availability of one unique client-supplied key.
    if(kind==="keyAvailable"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const field=behavior.field,input=behavior.input??behavior.field,ident=(v:unknown)=>typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v);
      const f=ident(field)?entity.fields.find(x=>x.name===field):undefined,param=ident(input)?op.parameters.properties.get(String(input)):undefined;
      const success=http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type;
      const answer=success?.kind==="Model"&&!success.indexer&&success.properties.size===1?[...success.properties.values()][0]:undefined;
      const bool=!!answer&&!answer.optional&&answer.type.kind==="Scalar"&&answer.type.name==="boolean";
      if(diagnostics.length||!f||f.type!=="string"||!f.unique||f.ownerManaged||f.reference||f.readCapability||f.choices||f.name===entity.publicIdentity||entity.fields.some(x=>x.ownerManaged)||entity.managedIdentity||
         !param||param.optional||typeOfField(param)?.type!=="string"||typeOfField(param)?.nullable||op.parameters.properties.size!==1||!http.parameters.parameters.every(x=>x.type==="query")||http.parameters.parameters.length!==1||
         http.verb!=="get"||http.parameters.body!==undefined||!statuses.includes(200)||!(statuses.includes(400)||statuses.includes(422))||!bool||answer!.name===input||!!metadata(p,"responseEnvelope",op)||!!metadata(p,"requestEnvelope",op)){
        reject("invalid-key-availability",op.name+" requires a GET with one required string query parameter answering one required boolean about a unique client-supplied string of a non-owner-scoped entity",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind,field:String(field),input:String(input)},capability:cap.name,statuses,keyAvailability:{response:answer!.name}});continue;
    }
    if(kind==="resourceChildCreate"||kind==="resourceChildList"||kind==="resourceChildDelete"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const cfg=entity.resourceChildren,alias=entity.resourceAlias?.field,creating=kind==="resourceChildCreate",listing=kind==="resourceChildList",deleting=kind==="resourceChildDelete";
      const method=creating?"POST":listing?"GET":"DELETE",key=alias?op.parameters.properties.get(alias):undefined,id=cfg?op.parameters.properties.get(cfg.identity):undefined;
      const outer=http.parameters.body?.type,envelope=creating&&cfg&&outer?.kind==="Model"?outer.properties.get(cfg.single):undefined;
      const dto=envelope?.type.kind==="Model"?envelope.type:undefined,value=cfg&&dto?dto.properties.get(cfg.body):undefined;
      const bodyOk=creating?!!cfg&&outer?.kind==="Model"&&outer.properties.size===1&&!!envelope&&!envelope.optional&&!!dto&&dto.properties.size===1&&!!value&&!value.optional&&typeOfField(value)?.type==="string"&&!typeOfField(value)?.nullable&&!typeOfField(value)?.choices&&getMinLength(p,value)===1&&getMaxLength(p,value)===cfg.maxLength&&getPattern(p,value)===undefined:http.parameters.body===undefined;
      if(diagnostics.length||!cfg||!alias||!key||key.optional||typeOfField(key)?.type!=="string"||!bodyOk||op.parameters.properties.size!==(creating||deleting?2:1)||
        (deleting&&(!id||id.optional||typeOfField(id)?.type!=="int32"))||http.verb.toUpperCase()!==method||listing!==(cap.name==="public")||(creating?[200,201].filter(n=>statuses.includes(n)).length!==1:!statuses.includes(listing?200:204))||
        !statuses.some(n=>n===400||n===422)||![401,404].every(n=>statuses.includes(n))||(!listing&&!statuses.includes(403))||[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join()!==(deleting?alias+","+cfg.identity:alias)){
        reject("invalid-resource-children",op.name+" requires a closed authored dependent collection, alias and independent integer child identity",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method,path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(kind==="resourceRelate"||kind==="resourceUnrelate"){
      const [http,diagnostics]=getHttpOperation(p,op),statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const method=kind==="resourceRelate"?"POST":"DELETE",alias=entity.resourceAlias?.field,param=alias?op.parameters.properties.get(alias):undefined;
      if(diagnostics.length||!entity.resourceMembership||!alias||!param||param.optional||typeOfField(param)?.type!=="string"||op.parameters.properties.size!==1||http.parameters.body!==undefined||http.verb.toUpperCase()!==method||cap.name==="public"||!statuses.some(n=>n===400||n===422)||![200,401,403,404].every(x=>statuses.includes(x))||[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join()!==alias){
        reject("invalid-resource-membership",op.name+" needs a bodyless alias-keyed account membership mutation",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method,path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(kind==="accountProfile"||kind==="accountRelate"||kind==="accountUnrelate"){
      const meta=metadata(p,"accountProjection",op);
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const method=kind==="accountProfile"?"GET":kind==="accountRelate"?"POST":"DELETE";
      const lookup=String(meta?.lookup??""),keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const fields=String(meta?.fields??"").split(",").map(x=>x.trim());
      const param=op.parameters.properties.get(lookup);
      if(!meta||diagnostics.length||entity.account?.identityMode!=="generated"||keys.length!==1||keys[0]!==lookup||
         op.parameters.properties.size!==1||!param||param.optional||typeOfField(param)?.type!=="string"||
         http.verb.toUpperCase()!==method||http.parameters.body!==undefined||
         (kind==="accountProfile"?cap.name!=="public":!entity.account.capabilities.includes(cap.name))||
         ![200,401,404].every(x=>statuses.includes(x))||!statuses.some(x=>x===400||x===422)){
        reject("invalid-account-projection",op.name+" requires one unique public account alias and a declared directional relation projection",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method,path:http.path,behavior:{kind},capability:cap.name,statuses,
        accountProjection:{relation:String(meta.relation),lookup,fields,membership:String(meta.membership),envelope:String(meta.envelope)}});continue;
    }
    if(metadata(p,"accountProjection",op)){reject("invalid-account-projection",op.name+" projection metadata requires an account projection operation",op);continue;}
    if(kind==="updateAccount"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      if(diagnostics.length||entity.account?.identityMode!=="generated"||!entity.account.capabilities.includes(cap.name)||
         http.path.includes("{")||http.verb!=="put"||http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||
         ![200,401,409].every(x=>statuses.includes(x))||!statuses.some(x=>x===400||x===422)){
        reject("invalid-account-update",op.name+" requires a generated immutable account identity, body-only PUT, account capability and 200/401/409/400 or 422",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"PUT",path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(([["managedContextualProfile","managedContextProfile"],["managedContextualUpsert","managedContextUpsert"]] as const).some(([k,kn])=>metadata(p,k,op)!==undefined&&kind!==kn)){
      reject("invalid-account-operation",op.name+" account profile metadata requires matching behavior",op);continue;
    }
    if(kind==="managedContextProfile"||kind==="managedContextUpsert"){
      const [http,diagnostics]=getHttpOperation(p,op),upsert=kind==="managedContextUpsert",key=upsert?"managedContextualUpsert":"managedContextualProfile";
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=metadata(p,key,op)?.specs;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit","managedContextualReassign",upsert?"managedContextualProfile":"managedContextualUpsert"].some(k=>metadata(p,k as "managedContextualRead",op)!==undefined)||
           diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!==(upsert?"200,400,401,403,404,409":"200,400,401,403,404")||!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed account profile operation");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,[key]:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    // Administered catalogs: one closed POST per family on a resource owned by no account.
    const catalogKinds:Record<string,{statuses:string,success:number,body:boolean}>={
      managedCatalogCreate:{statuses:"201,400,401,403,409",success:201,body:true},managedCatalogView:{statuses:"200,400,401,403,404",success:200,body:true},
      managedCatalogList:{statuses:"200,400,401,403",success:200,body:true},managedCatalogEdit:{statuses:"200,400,401,403,404,409",success:200,body:true},
      managedCatalogDelete:{statuses:"204,400,401,403,404,409",success:204,body:false}};
    if(metadata(p,"managedCatalog",op)!==undefined&&!catalogKinds[kind]){reject("invalid-account-operation",op.name+" catalog metadata requires a catalog behavior",op);continue;}
    if(catalogKinds[kind]){
      const [http,diagnostics]=getHttpOperation(p,op),c=catalogKinds[kind];
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=metadata(p,"managedCatalog",op)?.specs;
        const success=http.responses.find(r=>r.statusCodes===c.success)?.responses[0]?.body;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit","managedContextualReassign","managedContextualProfile","managedContextualUpsert","managedRecord"].some(k=>metadata(p,k,op)!==undefined)||
           diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||statuses.join(",")!==c.statuses||
           (c.body?!success:!!success)||Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed catalog operation");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:kind as Kind},capability:cap.name,statuses,managedCatalog:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    // Authored records: one closed POST per family on a resource one account writes about another.
    const recordKinds:Record<string,{statuses:string,success:number,body?:false}>={
      managedRecordCreate:{statuses:"201,400,401,403,409",success:201},managedRecordView:{statuses:"200,400,401,403,404",success:200},
      managedRecordList:{statuses:"200,400,401,403",success:200},managedRecordEdit:{statuses:"200,400,401,403,404,409",success:200},
      managedRecordDelete:{statuses:"204,400,401,403,404,409",success:204,body:false}};
    if(metadata(p,"managedRecord",op)!==undefined&&!recordKinds[kind]){reject("invalid-account-operation",op.name+" record metadata requires a record behavior",op);continue;}
    if(recordKinds[kind]){
      const [http,diagnostics]=getHttpOperation(p,op),c=recordKinds[kind];
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=metadata(p,"managedRecord",op)?.specs;
        const success=http.responses.find(r=>r.statusCodes===c.success)?.responses[0]?.body;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit","managedContextualReassign","managedContextualProfile","managedContextualUpsert","managedCatalog"].some(k=>metadata(p,k,op)!==undefined)||
           diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||statuses.join(",")!==c.statuses||
           (c.body===false?!!success:!success)||Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed record operation");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:kind as Kind},capability:cap.name,statuses,managedRecord:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const reassignMeta=metadata(p,"managedContextualReassign",op);
    if(reassignMeta!==undefined&&kind!=="managedContextReassign"){reject("invalid-account-operation",op.name+" contextual reassignment metadata requires matching behavior",op);continue;}
    if(kind==="managedContextReassign"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=reassignMeta?.specs;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit"].some(k=>metadata(p,k,op)!==undefined)||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="204,400,401,403,404,409"||http.responses.find(r=>r.statusCodes===204)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed contextual reassignment");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualReassign:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const editMeta=metadata(p,"managedContextualEdit",op);
    if(editMeta!==undefined&&kind!=="managedContextEdit"){reject("invalid-account-operation",op.name+" contextual edit metadata requires matching behavior",op);continue;}
    if(kind==="managedContextEdit"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=editMeta?.specs;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList"].some(k=>metadata(p,k,op)!==undefined)||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="200,400,401,403,404,409"||!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed contextual edit");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualEdit:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const listMeta=metadata(p,"managedContextualList",op);
    if(listMeta!==undefined&&kind!=="managedContextList"){reject("invalid-account-operation",op.name+" contextual list metadata requires matching behavior",op);continue;}
    if(kind==="managedContextList"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=listMeta?.specs;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate"].some(k=>metadata(p,k as "managedContextualRead",op)!==undefined)||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="200,400,401,403"||!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed contextual list");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualList:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const createMeta=metadata(p,"managedContextualCreate",op);
    if(createMeta!==undefined&&kind!=="managedContextCreate"){reject("invalid-account-operation",op.name+" contextual create metadata requires matching behavior",op);continue;}
    if(kind==="managedContextCreate"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=createMeta?.specs;
        if(metadata(p,"managedContextualRead",op)!==undefined||metadata(p,"managedContextualTransition",op)!==undefined||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="201,400,401,403,409"||!http.responses.find(r=>r.statusCodes===201)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed contextual creation");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualCreate:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const transitionMeta=metadata(p,"managedContextualTransition",op);
    if(transitionMeta!==undefined&&kind!=="managedContextTransition"){reject("invalid-account-operation",op.name+" contextual transition metadata requires matching behavior",op);continue;}
    if(kind==="managedContextTransition"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=transitionMeta?.specs;
        if(metadata(p,"managedContextualRead",op)!==undefined||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="204,400,401,403,404,409"||http.responses.find(r=>r.statusCodes===204)?.responses.some(r=>r.body!==undefined)||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed protected body-only transition");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualTransition:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    const contextualMeta=metadata(p,"managedContextualRead",op);
    if(contextualMeta!==undefined&&kind!=="managedContextRead"){reject("invalid-account-operation",op.name+" contextual metadata requires matching behavior",op);continue;}
    if(kind==="managedContextRead"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=contextualMeta?.specs;
        if(diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||
           statuses.join(",")!=="200,400,401,403,404"||!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed protected body-only read");
        const spec=JSON.parse(specs[0]);
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedContextualRead:spec});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    if(kind==="managedAdminView"||kind==="managedAdminList"||kind==="managedAdminUpdate"||kind==="managedAdminDelete"){
      const [http,diagnostics]=getHttpOperation(p,op),read=kind==="managedAdminView"||kind==="managedAdminList";
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const expected=kind==="managedAdminList"?"200,400,401,403":kind==="managedAdminView"?"200,400,401,403,404":"204,400,401,403,404,409";
      if(diagnostics.length||!entity.account||!metadata(p,"managedIdentity",models.find(m=>m.name===entity.name)!)||http.verb!=="post"||http.path.includes("{")||http.parameters.parameters.length||cap.name==="public"||
         !entity.account.capabilities.includes(cap.name)||Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||
         statuses.join(",")!==expected||http.parameters.body?.bodyKind!=="single"||
         (read?!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body:http.responses.find(r=>r.statusCodes===204)?.responses.some(r=>r.body!==undefined))){
        reject("invalid-account-operation",op.name+" requires a closed protected managed administration operation",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    const logMeta=metadata(p,"managedTransactionLog",op);
    if(logMeta!==undefined&&kind!=="managedTransactionLog"){reject("invalid-account-operation",op.name+" transaction log metadata requires matching behavior",op);continue;}
    if(kind==="managedTransactionLog"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      try{
        const specs=logMeta?.specs;
        if(["managedContextualRead","managedContextualTransition","managedContextualCreate","managedContextualList","managedContextualEdit","managedContextualReassign"].some(k=>metadata(p,k,op)!==undefined)||diagnostics.length||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string"||
           !entity.account||!metadata(p,"managedIdentity",models.find(m=>m.name===entity.name)!)||http.verb!=="post"||http.path.includes("{")||
           http.parameters.parameters.length||http.parameters.body?.bodyKind!=="single"||cap.name==="public"||!entity.account.capabilities.includes(cap.name)||
           statuses.join(",")!=="200,400,401,403"||!http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k)))throw Error("closed transaction log read");
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses,managedTransactionLog:JSON.parse(specs[0])});continue;
      }catch(error){reject("invalid-account-operation",op.name+" "+String(error),op);continue;}
    }
    // UC11 S2: the two public halves of a password reset, bound and checked by the managed identity plan.
    if(kind==="managedPasswordResetRequest"||kind==="managedPasswordResetComplete"){
      const [http,diagnostics]=getHttpOperation(p,op),request=kind==="managedPasswordResetRequest";
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      if(diagnostics.length||!entity.account||!metadata(p,"managedIdentity",models.find(m=>m.name===entity.name)!)||http.verb!=="post"||http.path.includes("{")||http.parameters.parameters.length||cap.name!=="public"||
         Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||
         statuses.join(",")!==(request?"204,400,404,409":"204,400,401,410")||
         http.parameters.body?.bodyKind!=="single"||http.responses.find(r=>r.statusCodes===204)?.responses.some(r=>r.body!==undefined)){
        reject("invalid-account-operation",op.name+" requires a declared public managed password reset",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(kind==="managedProvision"||kind==="managedLogout"||kind==="managedPasswordChange"){
      const [http,diagnostics]=getHttpOperation(p,op),provision=kind==="managedProvision",withBody=kind!=="managedLogout";
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      if(diagnostics.length||!entity.account||!metadata(p,"managedIdentity",models.find(m=>m.name===entity.name)!)||http.verb!=="post"||http.path.includes("{")||http.parameters.parameters.length||cap.name==="public"||
         !entity.account.capabilities.includes(cap.name)||Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||
         statuses.join(",")!==(provision?"204,400,401,403,409":"204,400,401,403")||
         (withBody?http.parameters.body?.bodyKind!=="single":http.parameters.body!==undefined)||http.responses.find(r=>r.statusCodes===204)?.responses.some(r=>r.body!==undefined)){
        reject("invalid-account-operation",op.name+" requires a declared protected managed operation",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(kind==="login"||kind==="currentAccount"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const login=kind==="login";
      const bad=diagnostics.length>0||!entity.account||http.path.includes("{")||http.parameters.parameters.length>0||
        (login?http.verb!=="post"||http.parameters.body?.bodyKind!=="single"||cap.name!=="public"||![200,401].every(x=>statuses.includes(x))||!statuses.some(x=>x===400||x===422):
          http.verb!=="get"||http.parameters.body!==undefined||!entity.account.capabilities.includes(cap.name)||![200,401].every(x=>statuses.includes(x)));
      if(bad){reject("invalid-account-operation",op.name+(login?" requires a public POST with a login body and 200/401 plus 400 or declared 422":" requires a GET without parameters, one of the account capabilities and 200/401"),op);continue;}
      operations.push({name:op.name,entity:entity.name,method:login?"POST":"GET",path:http.path,behavior:{kind},capability:cap.name,statuses});continue;
    }
    if(kind==="view"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(diagnostics.length||http.verb!=="get"||http.parameters.body!==undefined||cap.name==="public"||!responseMapping||responseMapping.count!==undefined||
         (responseMapping.collections===undefined&&responseMapping.aggregates===undefined&&responseMapping.nested===undefined)||
         Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||
         keys.length!==1||keys[0]!==entity.publicIdentity||op.parameters.properties.size!==1||
         ![200,400,401,403,404].every(x=>statuses.includes(x))){
        reject("invalid-view",op.name+" requires a protected GET by identity with @readResponse and collections or aggregates",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind:"view"},capability:cap.name,responseMapping,statuses});continue;
    }
    const rankedMeta=metadata(p,"rankedTransaction",op) as unknown as string[]|undefined;
    const rankedCollectionMeta=metadata(p,"rankedCollectionTransaction",op) as unknown as string[]|undefined;
    const pendingJobMeta=metadata(p,"partitionedPendingJob",op) as unknown as string[]|undefined;
    if(rankedMeta!==undefined&&kind!=="rankedTransaction"||rankedCollectionMeta!==undefined&&kind!=="rankedCollectionTransaction"||pendingJobMeta!==undefined&&kind!=="partitionedPendingJob"){reject("invalid-ranked-transaction",op.name+" requires matching behavior",op);continue;}
    if(kind==="rankedTransaction"||kind==="rankedCollectionTransaction"||kind==="partitionedPendingJob"){
      const meta=kind==="rankedTransaction"?rankedMeta:kind==="rankedCollectionTransaction"?rankedCollectionMeta:pendingJobMeta;
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const input=http.parameters.body?.bodyKind==="single"&&http.parameters.body.type.kind==="Model"?http.parameters.body.type:undefined;
      const output=http.responses.find(r=>r.statusCodes===(kind==="partitionedPendingJob"?202:200))?.responses[0]?.body?.type;
      try{
        if(!meta||meta.length!==1||diagnostics.length||http.verb!=="post"||!input?.name||output?.kind!=="Model"||
           http.parameters.parameters.length||op.parameters.properties.size!==1||responseMapping||cap.name==="public"||
           Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||statuses.join(",")!==(kind==="rankedTransaction"?"200,400,401,403,404,409":kind==="partitionedPendingJob"?"202,400,401,403,409":"200,400,401,403,409"))throw Error("protected POST and exact declared status set");
        const spec:unknown=JSON.parse(meta[0]);
        operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind,spec},capability:cap.name,statuses,request:input.name});
        rankedModels.set(op.name,{input,output,source:op,kind});
      }catch(e){reject("invalid-ranked-transaction",op.name+" "+String(e),op);}
      continue;
    }
    const windowMeta=metadata(p,"windowedDistinctAggregate",op) as unknown as string[]|undefined;
    if(windowMeta!==undefined&&kind!=="windowedDistinctAggregate"){
      reject("invalid-windowed-aggregate",op.name+" requires matching behavior",op);continue;
    }
    if(kind==="windowedDistinctAggregate"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const body=http.parameters.body?.bodyKind==="single"&&http.parameters.body.type.kind==="Model"?http.parameters.body.type:undefined;
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      let spec:unknown;
      try{
        if(!windowMeta||windowMeta.length!==1)throw Error("exactly one decorator");
        spec=JSON.parse(windowMeta[0]);
        const candidate:IrOperation={name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"windowedDistinctAggregate",windowedDistinctAggregate:{profile:"windowed-distinct-aggregate/v1",spec}},capability:cap.name,statuses,request:body?.name};
        if(diagnostics.length||http.verb!=="post"||!body||!body.name||http.parameters.parameters.length||op.parameters.properties.size!==1||responseMapping||cap.name==="public"||
          Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||statuses.join(",")!=="200,400,401,403,404,409")throw Error("protected POST with closed JSON input and declared 200/400/401/403/404/409");
        // Validate after all read operations are collected; this first pass checks
        // the exact request and response property names against the descriptor.
        const raw=spec as {criteria?:{parameter:string;field:string}[];threshold?:{parameter:string;min:number;max:number};result?:string};
        if(!Array.isArray(raw?.criteria)||!raw.threshold||typeof raw.result!=="string")throw Error("descriptor shape");
        const names=[...raw.criteria.map(x=>x.parameter),raw.threshold.parameter];
        if(new Set(names).size!==names.length||body.properties.size!==names.length)throw Error("input shape");
        for(const criterion of raw.criteria){
          const prop=body.properties.get(criterion.parameter),column=entity.fields.find(f=>f.name===criterion.field);
          const wire=prop?typeOfField(prop):null;
          if(!prop||prop.optional||!wire||wire.nullable||wire.choices||!column||wire.type!==column.type||
             getPattern(p,prop)!==undefined)throw Error("criterion "+criterion.parameter);
          const min=wire.type==="string"?getMinLength(p,prop):getMinValue(p,prop),max=wire.type==="string"?getMaxLength(p,prop):getMaxValue(p,prop);
          const expectedMin=wire.type==="string"?column.minLength:column.min,expectedMax=wire.type==="string"?column.maxLength:column.max;
          if((min!==undefined&&min!==expectedMin)||(max!==undefined&&max!==expectedMax))throw Error("criterion bounds "+criterion.parameter);
        }
        const threshold=body.properties.get(raw.threshold.parameter);
        if(!threshold||threshold.optional||typeOfField(threshold)?.type!=="int32"||typeOfField(threshold)?.nullable||
          getMinValue(p,threshold)!==raw.threshold.min||getMaxValue(p,threshold)!==raw.threshold.max)throw Error("threshold bounds");
        if(!variants.some(v=>{if(v.kind!=="Model"||v.properties.size!==1)return false;const f=v.properties.get(raw.result!);return !!f&&!f.optional&&typeOfField(f)?.type==="int32"&&!typeOfField(f)?.nullable&&getMinValue(p,f)===undefined&&getMaxValue(p,f)===undefined;}))throw Error("single required int32 result");
        operations.push(candidate);
      }catch(e){reject("invalid-windowed-aggregate",op.name+" "+String(e),op);}
      continue;
    }
    if(kind==="selectOne"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      // Each @selectOne is one alternative set of criteria (S27). With several,
      // the request picks the alternative whose parameters are exactly the
      // ones present; parameters shared by every alternative are required.
      const metas=(metadata(p,"selectOne",op) as unknown as Record<string,string>[]|undefined)??[];
      const columnFor=(path:string)=>{
        const parts=path.split(".");
        if(parts.length===1)return entity.fields.find(x=>x.name===parts[0]);
        const ref=entity.fields.find(x=>x.name===parts[0]&&x.reference);
        return parts.length===2&&ref?declared.get(ref.reference!.target)?.fields.find(x=>x.name===parts[1]):undefined;
      };
      const comparable=(x?:IrField)=>!!x&&x.required&&!x.nullable&&!x.ownerManaged&&!x.readCapability&&!x.assignedReviewer;
      // "param=path" binds a parameter to a root field or to "ref.field"; a bare name is both.
      const alternatives=metas.map(meta=>({meta,specs:(typeof meta?.criteria==="string"?meta.criteria.split(","):[]).map(item=>{const [param,path=param]=item.split("=");return {param,path};}),
        order:entity.fields.find(x=>x.name===meta?.orderField)}));
      const names=[...new Set(alternatives.flatMap(a=>a.specs.map(s=>s.param)))];
      const shared=names.filter(n=>alternatives.every(a=>a.specs.some(s=>s.param===n)));
      const pathOf=new Map<string,string>();
      let inconsistent=false;
      for(const a of alternatives)for(const s of a.specs){if(pathOf.has(s.param)&&pathOf.get(s.param)!==s.path)inconsistent=true;pathOf.set(s.param,s.path);}
      const keySets=alternatives.map(a=>[...a.specs.map(s=>s.param)].sort().join(","));
      // Criteria come from query parameters (GET) or from the properties of a
      // single JSON body (read-only POST, as some source protocols define reads).
      const post=http.verb==="post";
      const bodyModel=post&&http.parameters.body?.bodyKind==="single"&&http.parameters.body.type.kind==="Model"?http.parameters.body.type:undefined;
      const bound=names.map(name=>{
        const prop=post?bodyModel?.properties.get(name):op.parameters.properties.get(name),column=columnFor(pathOf.get(name)!),t=prop?typeOfField(prop):null;
        return !!prop&&prop.optional===!shared.includes(name)&&!!t&&!t.nullable&&!!column&&comparable(column)&&t.type===column.type&&["string","int32"].includes(column.type)&&
          !metadata(p,"queryFilter",prop);
      });
      const problems:[boolean,string][]=[
        [diagnostics.length>0||http.path.includes("{")||(post?!bodyModel||bodyModel.properties.size!==names.length||http.parameters.parameters.length>0:http.verb!=="get"||http.parameters.body!==undefined),
          "a GET with query criteria or a POST with a body of exactly the criteria, and no path parameters"],
        [!metas.length||metas.length>4||!responseMapping||responseMapping.count!==undefined,"1–4 @selectOne with a single-row @readResponse"],
        [cap.name==="public","a protected capability"],
        [Object.entries(behavior).some(([k,v])=>v!==undefined&&!["kind","entity"].includes(k))||!!metadata(p,"transition",op)||!!metadata(p,"queryOrder",op),"no other behavior metadata"],
        [alternatives.some(a=>{const c=a.specs.map(s=>s.param);return c.length<1||c.length>4||new Set(c).size!==c.length||a.specs.some(s=>![s.param,...s.path.split(".")].every(n=>/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(n)));})||
          names.length>8||inconsistent||new Set(keySets).size!==keySets.length,"1–4 distinct criteria per alternative, the same field for a repeated parameter and a different parameter set per alternative"],
        [bound.some(ok=>!ok),"each criterion a parameter or body property typed like a required string/int32 root field, required exactly when every alternative uses it"],
        [post?op.parameters.properties.size!==1:op.parameters.properties.size!==names.length||!http.parameters.parameters.every(x=>x.type==="query"),"only criteria parameters"],
        [alternatives.some(a=>!comparable(a.order)||!["string","int32","utcDateTime"].includes(a.order!.type)),"a required string/int32/utcDateTime order field"],
        [alternatives.some(a=>!["asc","desc"].includes(String(a.meta?.direction))||!["first","last","lowerMedian","only"].includes(String(a.meta?.position))),"asc/desc and first/last/lowerMedian/only"],
        [![200,400,401,403,404,...(alternatives.some(a=>a.meta?.position==="only")?[409]:[])].every(x=>statuses.includes(x)),"200/400/401/403/404 responses (and 409 for only)"]];
      const problem=problems.find(([bad])=>bad);
      if(problem){reject("invalid-select-one",op.name+" requires "+problem[1],op);continue;}
      const selects=alternatives.map(a=>({criteria:a.specs.map(s=>({parameter:s.param,field:s.path})),order:{field:a.order!.name,direction:a.meta.direction as "asc"|"desc"},
        position:a.meta.position as "first"|"last"|"lowerMedian"|"only",...(post?{source:"body" as const}:{})}));
      // Decorators apply bottom-up: keep source order for a stable IR.
      selects.reverse();
      operations.push({name:op.name,entity:entity.name,method:post?"POST":"GET",path:http.path,
        behavior:selects.length===1?{kind:"selectOne",select:selects[0]}:{kind:"selectOne",alternatives:selects},
        capability:cap.name,responseMapping,statuses,...(post&&bodyModel?{request:bodyModel.name}:{})});continue;
    }
    // Candidate profile: bounded integer minor units; no application generation until both adapters support it.
    // The pure preview is not a CRUD mutation and cannot bind persisted values.
    // This intentionally accepts only an explicit, bounded string-integer wire contract.
    if(kind==="atomicHistory"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const identity=op.parameters.properties.get(entity.publicIdentity),limit=op.parameters.properties.get("limit"),offset=op.parameters.properties.get("offset");
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>{
        if(v.kind!=="Model"||v.properties.size!==2)return false;
        const items=v.properties.get("items"),more=v.properties.get("hasMore"),row=items?.type.kind==="Model"?items.type.indexer?.value:undefined;
        return !!items&&!items.optional&&getMaxItems(p,items)===50&&row?.kind==="Model"&&row.properties.size>=3&&row.properties.size<=12&&
          [...row.properties.values()].every(f=>!f.optional&&typeOfField(f)?.type==="string"&&!typeOfField(f)?.nullable&&getMinLength(p,f)===1&&getMaxLength(p,f)===40)&&!!more&&!more.optional&&more.type.kind==="Scalar"&&more.type.name==="boolean";
      });
      if(diagnostics.length||http.verb!=="get"||http.parameters.body||op.parameters.properties.size!==3||!identity||identity.optional||getPattern(p,identity)!==COMMAND_ID_PATTERN||getMinLength(p,identity)!==1||getMaxLength(p,identity)!==40||
        !limit||limit.optional||typeOfField(limit)?.type!=="int32"||getMinValue(p,limit)!==1||getMaxValue(p,limit)!==50||!offset||offset.optional||typeOfField(offset)?.type!=="int32"||getMinValue(p,offset)!==0||getMaxValue(p,offset)!==1000000||
        statuses.join(",")!=="200,400,401,403,404"||typeof behavior.field!=="string"||typeof behavior.input!=="string"||!success||cap.name==="public"||!!metadata(p,"atomicCommand",op)){
        reject("invalid-atomic-history",op.name+" requires protected bounded read wire and immutable source binding",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind:"atomicHistory",field:behavior.field,input:behavior.input},capability:cap.name,statuses});continue;
    }
    if(kind==="ownedCollectionDelete"||kind==="ownedCollectionReplace"){
      const deleting=kind==="ownedCollectionDelete";
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const key=entity.fields.find(f=>f.name===entity.publicIdentity);
      const parameter=op.parameters.properties.get(entity.publicIdentity);
      const same=(a:IrField,b?:ModelProperty)=>{const x=b?field(p,b):null;return !!x&&x.type===a.type&&x.required===a.required&&x.nullable===a.nullable&&x.min===a.min&&x.max===a.max&&x.minLength===a.minLength&&x.maxLength===a.maxLength&&x.pattern===undefined&&!x.choices;};
      const creator=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="create"&&metadata(p,"behavior",o)?.entity===entity.name&&metadata(p,"createDetails",o));
      const cfg=creator.length===1?metadata(p,"createDetails",creator[0]):undefined;
      const child=cfg?declared.get(String(cfg.childEntity)):undefined;
      const rows=cfg&&dto?.kind==="Model"?dto.properties.get(String(cfg.rowsField)):undefined;
      const element=rows?.type.kind==="Model"?rows.type.indexer?.value:undefined;
      const headers=entity.fields.filter(f=>f.name!==entity.publicIdentity);
      const details=child?.fields.filter(f=>f.name!==cfg?.parentField);
      const deleteField=deleting&&typeof behavior.field==="string"&&dto?.kind==="Model"?dto.properties.get(behavior.field):undefined;
      const item=deleteField?.type.kind==="Model"?deleteField.type.indexer?.value:undefined;
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=deleting||variants.some(v=>v===models.find(m=>m.name===entity.name));
      const extras=["relatedEffect","atomicCommand","exactTable","completedOrderDuration","groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      const wireOk=deleting?
        dto?.kind==="Model"&&dto.properties.size===1&&!!deleteField&&!deleteField.optional&&getMinItems(p,deleteField)===1&&getMaxItems(p,deleteField)===20&&item?.kind==="Scalar"&&item.name==="string":
        dto?.kind==="Model"&&dto.properties.size===headers.length+1&&headers.every(f=>same(f,dto.properties.get(f.name)))&&!!rows&&!rows.optional&&getMinItems(p,rows)===1&&getMaxItems(p,rows)===20&&element?.kind==="Model"&&!!details&&element.properties.size===details.length&&details.every(f=>same(f,element.properties.get(f.name)))&&!!key&&!!parameter&&!parameter.optional&&typeOfField(parameter)?.type==="string"&&!typeOfField(parameter)?.nullable;
      if(diagnostics.length||!cfg||!child||!wireOk||!success||(!deleting&&behavior.field!==undefined)||behavior.input!==undefined||
         http.verb!==(deleting?"post":"put")||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||
         op.parameters.properties.size!==(deleting?1:2)||statuses.join(",")!==(deleting?"204,400,401,403,404,409":"200,400,401,403,404,409")||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-owned-collection",op.name+" must bind a checked bounded parent collection and exact lifecycle wire",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:deleting?"POST":"PUT",path:http.path,behavior:{kind:kind as Kind,...(deleting?{input:String(behavior.field)}:{})},capability:cap.name,statuses,request:dto!.kind==="Model"?dto!.name:undefined});continue;
    }
    const related=metadata(p,"relatedEffect",op);
    if(kind==="atomicRelatedDecrement"||related){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const rawDiff=related?.difference;
      if(rawDiff!==undefined&&(!rawDiff||typeof rawDiff!=="object"||!["compareField","suppliedField","resultField"].every(k=>typeof (rawDiff as Record<string,unknown>)[k]==="string"))){
        reject("invalid-related-decrement",op.name+" requires a complete typed difference binding",op);continue;
      }
      const diff=rawDiff as {compareField:string;suppliedField:string;resultField:string}|undefined;
      const key=dto?.kind==="Model"&&dto.properties.size===(diff?2:1)?[...dto.properties.values()].find(f=>typeOfField(f)?.type==="string"):undefined;
      const supplied=diff&&dto?.kind==="Model"?dto.properties.get(diff.suppliedField):undefined;
      const identity=entity.fields.find(f=>f.name===entity.publicIdentity);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>{if(v.kind!=="Model"||v.properties.size!==1)return false;
        const f=v.properties.get(diff?diff.resultField:"updated");return !!f&&!f.optional&&typeOfField(f)?.type==="int32"&&!typeOfField(f)?.nullable&&getMinValue(p,f)===(diff?0:1)&&getMaxValue(p,f)===(diff?2147483647:20);});
      const extras=["atomicCommand","exactTable","completedOrderDuration","groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="atomicRelatedDecrement"||!related||typeof related.targetRef!=="string"||typeof related.amountField!=="string"||typeof related.targetField!=="string"||
         behavior.field!==undefined||behavior.input!==undefined||diagnostics.length||http.verb!=="post"||dto?.kind!=="Model"||
         (diff&&(![diff.compareField,diff.suppliedField,diff.resultField].every(x=>typeof x==="string")||!supplied||supplied.optional||typeOfField(supplied)?.type!=="int32"||typeOfField(supplied)?.nullable||getMinValue(p,supplied)!==0||getMaxValue(p,supplied)!==2147483647))||
         http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||op.parameters.properties.size!==1||
         !key||key.optional||typeOfField(key)?.type!=="string"||typeOfField(key)?.nullable||typeOfField(key)?.choices||
         getMinLength(p,key)!==identity?.minLength||getMaxLength(p,key)!==identity?.maxLength||getPattern(p,key)!==undefined||
         !success||statuses.join(",")!=="200,400,401,403,409"||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-related-decrement",op.name+" requires a bounded parent identity, exact result count and explicit related effect",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"atomicRelatedDecrement",relatedEffect:{targetRef:related.targetRef,amountField:related.amountField,targetField:related.targetField,input:key.name,...(diff?{difference:{compareField:diff.compareField,suppliedField:diff.suppliedField,resultField:diff.resultField}}:{})}},capability:cap.name,statuses,request:dto.name});continue;
    }
    // F3: a pure typed calculation by an owner-provided implementation.
    if(metadata(p,"extension",op)&&kind!=="compute"){reject("invalid-extension",op.name+" @extension requires compute behavior",op);continue;}
    // F4: a stored row recomputed from its declared derivations (@derive), under its shared level.
    if(kind==="recompute"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const success=modelOfType(http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type);
      const keyField=entity.fields.find(f=>f.name===entity.publicIdentity);
      const params=[...op.parameters.properties.values()];
      if(diagnostics.length||http.verb!=="post"||http.parameters.body||params.length!==1||!http.path.endsWith("}")&&!/\{[A-Za-z][A-Za-z0-9_]*\}\//.test(http.path)||
         typeOfField(params[0])?.type!==keyField?.type||success!==models.find(m=>m.name===entity.name)||
         statuses.join(",")!=="200,401,403,404,422"||cap.name==="public"||!metadata(p,"derive",op)){
        reject("invalid-recompute",op.name+" must POST to one row by its identity with no body, answer the row with 200/401/403/404/422 under a granted capability, and derive its fields (@derive)",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"recompute"},capability:cap.name,statuses});continue;
    }
    if(kind==="compute"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const ext=metadata(p,"extension",op),dto=modelOfType(declaredInput(p,op));
      const success=modelOfType(http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type);
      const scalars=(m:Model|undefined,answer:boolean)=>{
        if(!m||m.indexer||m.properties.size<1||m.properties.size>8)return null;
        const out:IrComputeField[]=[];
        for(const prop of m.properties.values()){
          const t=typeOfField(prop),f=field(p,prop);
          if(!t||!f||t.nullable||!["string","int32","boolean"].includes(t.type)||(answer&&prop.optional)||declaredDefault(prop)!==undefined||
             (t.type==="string"&&!t.choices&&(f.maxLength===undefined||f.maxLength>4000))||(t.type==="int32"&&(f.min===undefined||f.max===undefined)))return null;
          out.push({name:prop.name,type:t.type as IrComputeField["type"],required:!prop.optional,
            ...(f.min!==undefined?{min:f.min}:{}),...(f.max!==undefined?{max:f.max}:{}),
            ...(f.minLength!==undefined?{minLength:f.minLength}:{}),...(f.maxLength!==undefined?{maxLength:f.maxLength}:{}),
            ...(f.pattern!==undefined?{pattern:f.pattern}:{}),...(t.choices?{choices:t.choices.map(c=>c.value)}:{})});
        }
        return out;
      };
      const input=scalars(dto,false),output=scalars(success,true);
      const name=ext?.name,version=ext?.version;
      const extras=["editFields","transition","audit","queryOrder","patchTogether","relatedEffect","atomicCommand","requestEnvelope","responseEnvelope","respondWith","batchOf"];
      if(diagnostics.length||typeof name!=="string"||!/^[a-z][a-z0-9-]{1,47}$/.test(name)||typeof version!=="string"||!/^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/.test(version)||
         http.verb!=="post"||http.path.includes("{")||op.parameters.properties.size!==1||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||
         !input||!output||cap.name==="public"||statuses.join(",")!=="200,400,401,403,422"||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-extension",op.name+" must POST 1–8 bounded scalars (string with a maximum length, int32 with both bounds, boolean or enum) and answer 1–8 required ones "+
          "with 200/400/401/403/422 under a granted capability, naming an extension (lower-case name, major.minor version)",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"compute",extension:{name,version,input,output}},capability:cap.name,statuses,request:dto!.name});continue;
    }
    // F2: a guarded single-row write applied to many rows in one transaction.
    if(metadata(p,"batchOf",op)&&kind!=="batch"){reject("orphan-batch",op.name+" @batchOf requires batch behavior",op);continue;}
    if(kind==="batch"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op),of=metadata(p,"batchOf",op)?.operation;
      const props=dto?.kind==="Model"?[...dto.properties.values()]:[];
      const ids=props.find(f=>f.type.kind==="Model"&&!!f.type.indexer),changes=props.find(f=>f!==ids);
      const item=ids?.type.kind==="Model"?ids.type.indexer?.value:undefined;
      const identity=entity.fields.find(f=>f.name===entity.publicIdentity);
      const itemType=item?.kind==="Scalar"?item.name:undefined;
      const max=ids?getMaxItems(p,ids):undefined;
      const entityModel=models.find(m=>m.name===entity.name);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const listed=variants.some(v=>{const m=modelOfType(v);if(!m||m.properties.size!==1)return false;const f=m.properties.get("items");
        return !!f&&!f.optional&&f.type.kind==="Model"&&f.type.indexer?.value===entityModel;});
      const removing=statuses.includes(204);
      const extras=["editFields","transition","audit","queryOrder","patchTogether","relatedEffect","atomicCommand","requestEnvelope","responseEnvelope","respondWith"];
      if(typeof of!=="string"||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(of)||diagnostics.length||http.verb!=="post"||http.path.includes("{")||
         dto?.kind!=="Model"||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||op.parameters.properties.size!==1||
         !ids||ids.optional||props.length>2||(changes&&(changes.optional||changes.type.kind!=="Model"||changes.type.indexer))||
         getMinItems(p,ids)!==1||max===undefined||!Number.isInteger(max)||max<1||max>100||
         !identity||itemType!==({int32:"int32",string:"string"} as Record<string,string>)[identity.type]||
         (itemType==="string"&&(getMinLength(p,item as never)!==undefined||getMaxLength(p,item as never)!==undefined))||
         (removing?statuses.includes(200)||!!changes:!listed||!statuses.includes(200))||
         ![400,401,403,404,409].every(c=>statuses.includes(c))||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-batch",op.name+" must POST a bounded list of 1..100 identities (and, for an edit, the change model of the single write) "+
          "and answer the written rows as items (or 204 for a removal) with 400/401/403/404/409",op);continue;
      }
      batchChanges.set(op.name,changes?.type);
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,
        behavior:{kind:"batch",batch:{of,ids:ids.name,...(changes?{changes:changes.name}:{}),max}},capability:cap.name,statuses,request:dto.name});continue;
    }
    if(kind==="atomicBatchIncrement"){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const rows=typeof behavior.input==="string"&&dto?.kind==="Model"?dto.properties.get(behavior.input):undefined;
      const row=rows?.type.kind==="Model"?rows.type.indexer?.value:undefined;
      const props=row?.kind==="Model"?[...row.properties.values()]:[];
      const key=props.find(f=>typeOfField(f)?.type==="string"),amount=props.find(f=>typeOfField(f)?.type==="int32");
      const identity=entity.fields.find(f=>f.name===entity.publicIdentity);
      const maxRows=rows?getMaxItems(p,rows):undefined,amountMax=amount?getMaxValue(p,amount):undefined;
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>{if(v.kind!=="Model"||v.properties.size!==1)return false;
        const f=v.properties.get("updated");return !!f&&!f.optional&&typeOfField(f)?.type==="int32"&&!typeOfField(f)?.nullable&&getMinValue(p,f)===1&&getMaxValue(p,f)===maxRows;});
      const extras=["atomicCommand","exactTable","completedOrderDuration","groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(diagnostics.length||http.verb!=="post"||dto?.kind!=="Model"||dto.properties.size!==1||
         http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||op.parameters.properties.size!==1||
         !rows||rows.optional||getMinItems(p,rows)!==1||maxRows===undefined||!Number.isInteger(maxRows)||maxRows<1||maxRows>100||
         props.length!==2||!key||!amount||key.optional||amount.optional||typeOfField(key)?.nullable||typeOfField(key)?.choices||typeOfField(amount)?.nullable||
         getMinLength(p,key)!==identity?.minLength||getMaxLength(p,key)!==identity?.maxLength||getPattern(p,key)!==undefined||
         getMinValue(p,amount)!==1||amountMax===undefined||!Number.isInteger(amountMax)||amountMax<1||amountMax>2147483647||
         typeof behavior.field!=="string"||typeof behavior.input!=="string"||!success||
         statuses.join(",")!=="200,400,401,403,409"||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-batch-increment",op.name+" requires bounded typed rows, identity and positive amount, exact result count and protected command",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"atomicBatchIncrement",field:behavior.field,input:behavior.input,batchIncrement:{key:key.name,amount:amount.name,maxRows,amountMax}},capability:cap.name,statuses,request:dto.name});continue;
    }
    const atomic=metadata(p,"atomicCommand",op);
    if(kind==="atomicCommand"||atomic){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const scalar=(f:ModelProperty|undefined,kind:string)=>!!f&&!f.optional&&typeOfField(f)?.type==="string"&&!typeOfField(f)?.nullable&&
        getPattern(p,f)===(kind==="id"?COMMAND_ID_PATTERN:COMMAND_INTEGER_PATTERN)&&getMinLength(p,f)===1&&getMaxLength(p,f)===(kind==="id"?40:32);
      let spec:unknown,binding:ReturnType<typeof bindAtomicCommand>|undefined;
      try{
        if(typeof atomic?.plan!=="string"||atomic.plan.length>65536)throw Error("plan size");
        spec=JSON.parse(atomic.plan);binding=bindAtomicCommand(entities,spec,entity.name);
      }catch{ /* diagnostic below */ }
      const success=binding&&variants.some(v=>{
        if(v.kind!=="Model"||v.properties.size!==(binding!.plan.appendCollections.length?4:3)||!scalar(v.properties.get("command"),"id")||!scalar(v.properties.get("actor"),"id"))return false;
        const collections=binding!.plan.appendCollections;
        if(collections.length){
          const cs=v.properties.get("collections");
          if(!cs||cs.optional||cs.type.kind!=="Model"||cs.type.properties.size!==collections.length)return false;
          for(const c of collections){
            const f=cs.type.properties.get(c.table.slice("pia_append_".length));
            const row=f?.type.kind==="Model"?f.type.indexer?.value:undefined;
            if(!f||f.optional||getMinItems(p,f)!==1||getMaxItems(p,f)!==c.countMax||row?.kind!=="Model"||
              row.properties.size!==c.columns.length||!c.columns.every(col=>scalar(row.properties.get(col.name),"int")))return false;
          }
        }
        const effects=v.properties.get("effects");
        if(!effects||effects.optional||effects.type.kind!=="Model"||effects.type.properties.size!==Object.keys(binding!.resultRows).length)return false;
        return Object.entries(binding!.resultRows).every(([alias,fields])=>{
          const row=effects.type.kind==="Model"?effects.type.properties.get(alias):undefined;
          return !!row&&!row.optional&&row.type.kind==="Model"&&row.type.properties.size===fields.length&&fields.every(n=>{
            const f=row.type.kind==="Model"?row.type.properties.get(n):undefined;
            return !!f&&!f.optional&&typeOfField(f)?.type==="string"&&!typeOfField(f)?.nullable&&getMinLength(p,f)===1&&getMaxLength(p,f)===40;
          });
        });
      });
      const extras=["exactTable","completedOrderDuration","groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="atomicCommand"||!binding||!success||dto?.kind!=="Model"||dto.properties.size!==binding.parameters.length+1||!scalar(dto.properties.get("command"),"id")||
        !binding.parameters.every(x=>scalar(dto.properties.get(x.name),x.type))||diagnostics.length||http.verb!=="post"||http.parameters.body?.bodyKind!=="single"||
        http.parameters.body.type!==dto||op.parameters.properties.size!==1||statuses.join(",")!=="200,400,401,403,404,409"||
        !cap.name.endsWith(".command")||behavior.field!==undefined||behavior.input!==undefined||extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-atomic-command",op.name+" requires bounded logical resources, linked scope, typed request/response and independent command authority",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"atomicCommand",atomicCommand:{profile:"atomic-command-v1",spec}},capability:cap.name,statuses,request:dto.name});continue;
    }
    const exactTable=metadata(p,"exactTable",op);
    if(kind==="exactTablePreview"||exactTable){
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const scalar=(f:ModelProperty|undefined)=>!!f&&!f.optional&&typeOfField(f)?.type==="string"&&!typeOfField(f)?.nullable&&
        getPattern(p,f)===INTEGER_WIRE_PATTERN&&getMinLength(p,f)===1&&getMaxLength(p,f)===INTEGER_WIRE_MAX;
      const matches=(m:Model,names:readonly string[])=>m.properties.size===names.length&&names.every(n=>scalar(m.properties.get(n)));
      let spec:unknown,plan:ReturnType<typeof compileExactTable>|undefined;
      try {
        if(typeof exactTable?.plan!=="string"||exactTable.plan.length>65536)throw Error("plan size");
        spec=JSON.parse(exactTable.plan);
        plan=compileExactTable(spec);
      }catch{ /* report diagnostic below */ }
      const success=plan&&variants.some(v=>{
        if(v.kind!=="Model"||v.properties.size!==1)return false;
        const items=v.properties.get("items"),row=items?.type.kind==="Model"?items.type.indexer?.value:undefined;
        return !!items&&!items.optional&&getMinItems(p,items)===1&&getMaxItems(p,items)===256&&row?.kind==="Model"&&matches(row,plan!.columns.map(c=>c.name));
      });
      const extras=["atomicCommand","completedOrderDuration","groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      const reads=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="get"&&metadata(p,"behavior",o)?.entity===entity.name);
      if(kind!=="exactTablePreview"||!plan||!success||dto?.kind!=="Model"||!matches(dto,plan.parameterNames)||
        diagnostics.length||http.verb!=="post"||!/^\/api\/[A-Za-z0-9_/-]+$/.test(http.path)||/\s/.test(http.path)||http.path.startsWith("/api/_protocolia")||http.path.startsWith("/api/auth")||http.path==="/api/session"||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||
        op.parameters.properties.size!==1||statuses.join(",")!=="200,400,401,403"||
        reads.length!==1||metadata(p,"capability",reads[0])?.name!==cap.name||cap.name==="public"||
        entity.fields.some(f=>f.ownerManaged||f.readCapability)||behavior.field!==undefined||behavior.input!==undefined||
        extras.some(k=>!!metadata(p,k,op))){
        reject("invalid-exact-table",op.name+" requires a checked bounded exact integer plan, exact body/row wire, and entity read authority",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"exactTablePreview",exactTable:{profile:"exact-table-v1",spec}},capability:cap.name,statuses,request:dto.name});continue;
    }
    const duration=metadata(p,"completedOrderDuration",op);
    if(kind==="completedOrderDurationPage"||duration){
      const placementName=String(duration?.placement??""),receiptName=String(duration?.receipt??"");
      const placements=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="placeGroupedDocument");
      const receipts=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="receiveFrozenOrder");
      const reports=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="completedOrderDurationPage"||metadata(p,"completedOrderDuration",o));
      const placement=placements.length===1?placements[0]:undefined;
      const receipt=receipts.length===1?receipts[0]:undefined;
      const placementMeta=placement?metadata(p,"groupedPlacement",placement):undefined;
      const receiptMeta=receipt?metadata(p,"frozenReceipt",receipt):undefined;
      const pv=typeof placementMeta?.bindings==="string"?placementMeta.bindings.split(","):[];
      const rv=typeof receiptMeta?.bindings==="string"?receiptMeta.bindings.split(","):[];
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const params=op.parameters.properties;
      const required=(m:Model,k:string,t:string)=>{const f=m.properties.get(k),v=f?typeOfField(f):null;return !!f&&!f.optional&&v?.type===t&&!v.nullable&&!v.choices;};
      const bounded=(n:string,min:number,max:number)=>{const f=params.get(n);return !!f&&f.optional&&typeOfField(f)?.type==="int32"&&getMinValue(p,f)===min&&getMaxValue(p,f)===max;};
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>{
        if(v.kind!=="Model"||v.properties.size!==4)return false;
        const items=v.properties.get("items"),row=items?.type.kind==="Model"?items.type.indexer?.value:undefined;
        return !!items&&!items.optional&&row?.kind==="Model"&&row.properties.size===4&&
          ["supplier","sampleCount","elapsedMicroseconds","averageSeconds"].every(k=>required(row,k,"string"))&&
          required(v,"total","string")&&required(v,"limit","int32")&&required(v,"offset","int32");
      });
      const extra=["groupedPlacement","groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="completedOrderDurationPage"||!duration||reports.length!==1||
        ![placementName,receiptName].every(n=>/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n))||
        placement?.name!==placementName||receipt?.name!==receiptName||pv.length!==23||rv.length!==15||pv[0]!==entity.name||
        !placement||!receipt||metadata(p,"behavior",placement)?.entity!==rv[0]||
        diagnostics.length||http.verb!=="get"||http.parameters.body!==undefined||
        [...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join(",")!==entity.publicIdentity||
        params.size!==3||!required(op.parameters,entity.publicIdentity,"string")||!bounded("limit",1,50)||!bounded("offset",0,1000000)||
        statuses.join(",")!=="200,400,401,403,404,409"||!success||cap.name==="public"||
        cap.name.endsWith(".tenant")||cap.name.endsWith(".decide.checked")||behavior.field!==undefined||behavior.input!==undefined||extra.some(k=>!!metadata(p,k,op))){
        reject("invalid-completed-order-duration",op.name+" requires a bounded GET bound to immutable grouped placement and unique receipt",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind:"completedOrderDurationPage",durationReport:{profile:"local-completed-order-duration-v0",placement:placementName,receipt:receiptName}},capability:cap.name,statuses});continue;
    }
    const groupedPlacement=metadata(p,"groupedPlacement",op);
    if(kind==="placeGroupedDocument"||groupedPlacement){
      const keys=["enterprise","store","supplier","product","enrollment","stock","storeEnterprise","productSupplier","enrollmentEnterprise","enrollmentSupplier","stockStore","stockProduct","quantity","minimum","maximum","line","batch","orderStore","orderSupplier","orderedAt","lineParent","lineProduct","lineUnits"] as const;
      const values=typeof groupedPlacement?.bindings==="string"?groupedPlacement.bindings.split(","):[];
      const c=Object.fromEntries(keys.map((k,i)=>[k,values[i]])) as Record<typeof keys[number],string>;
      const enterprise=declared.get(c.enterprise),store=declared.get(c.store),supplier=declared.get(c.supplier),product=declared.get(c.product),enrollment=declared.get(c.enrollment),stock=declared.get(c.stock),line=declared.get(c.line);
      const get=(e:IrEntity|undefined,n:string)=>e?.fields.find(f=>f.name===n);
      const simple=(f:IrField|undefined)=>!!f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&
        f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField;
      const text=(f:IrField|undefined,unique=false)=>simple(f)&&f?.type==="string"&&f.unique===unique&&f.minLength===1&&f.maxLength===40&&!f.greaterThanField;
      const plain=(f:IrField|undefined,unique=false)=>text(f,unique)&&!f?.reference;
      const fk=(f:IrField|undefined,e:IrEntity|undefined)=>!!e&&text(f)&&f?.reference?.target===e.name&&f.reference.onDelete==="restrict";
      const int=(f:IrField|undefined,min:number,max:number)=>simple(f)&&f?.type==="int32"&&!f.unique&&!f.reference&&f.min===min&&f.max===max;
      const entities=[enterprise,store,supplier,product,enrollment,stock,entity,line];
      const exact=(e:IrEntity|undefined,names:string[])=>!!e&&new Set(names).size===names.length&&e.fields.length===names.length&&names.every(n=>!!get(e,n));
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(x=>x.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op),props=dto?.kind==="Model"?dto.properties:undefined;
      const row=props?.get("lines"),item=row?.type.kind==="Model"&&row.type.indexer?.value.kind==="Model"?row.type.indexer.value:undefined;
      const dtoField=(f:ModelProperty|undefined)=>f?field(p,f)??undefined:undefined;
      const model=models.find(m=>m.name===entity.name);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>v.kind==="Model"&&v.properties.size===2&&
        [...v.properties.values()].some(prop=>prop.type.kind==="Number"&&prop.type.value===201&&!prop.optional)&&
        [...v.properties.values()].some(prop=>{if(prop.optional||prop.type.kind!=="Model"||prop.type.properties.size!==1)return false;
          const items=prop.type.properties.get("items");return !!items&&!items.optional&&items.type.kind==="Model"&&items.type.indexer?.value===model;}));
      const other=["groupedStock","frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="placeGroupedDocument"||!groupedPlacement||values.length!==keys.length||values.some(v=>!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v))||
        entities.some(e=>!e||!plain(get(e,e.publicIdentity),true)||e.fields.some(f=>f.ownerManaged||f.readCapability))||new Set(entities.map(e=>e?.name)).size!==8||
        !fk(get(store,c.storeEnterprise),enterprise)||!fk(get(product,c.productSupplier),supplier)||!fk(get(enrollment,c.enrollmentEnterprise),enterprise)||!fk(get(enrollment,c.enrollmentSupplier),supplier)||
        !fk(get(stock,c.stockStore),store)||!fk(get(stock,c.stockProduct),product)||
        enrollment?.uniqueTogether?.join(",")!==[c.enrollmentEnterprise,c.enrollmentSupplier].join(",")||stock?.uniqueTogether?.join(",")!==[c.stockStore,c.stockProduct].join(",")||
        !int(get(stock,c.quantity),0,1000000)||!int(get(stock,c.minimum),0,999999)||!int(get(stock,c.maximum),1,1000000)||get(stock,c.maximum)?.greaterThanField!==c.minimum||
        !exact(entity,[entity.publicIdentity,c.batch,c.orderStore,c.orderSupplier,c.orderedAt])||!plain(get(entity,c.batch))||
        !fk(get(entity,c.orderStore),store)||!fk(get(entity,c.orderSupplier),supplier)||!simple(get(entity,c.orderedAt))||get(entity,c.orderedAt)?.type!=="utcDateTime"||get(entity,c.orderedAt)?.reference||get(entity,c.orderedAt)?.unique||
        entity.uniqueTogether?.join(",")!==[c.batch,c.orderSupplier].join(",")||
        !line||!exact(line,[line.publicIdentity,c.lineParent,c.lineProduct,c.lineUnits])||!fk(get(line,c.lineParent),entity)||!fk(get(line,c.lineProduct),product)||!int(get(line,c.lineUnits),1,100)||line.uniqueTogether?.join(",")!==[c.lineParent,c.lineProduct].join(",")||
        !props||props.size!==3||!plain(dtoField(props.get(c.batch)))||!plain(dtoField(props.get(c.orderStore)))||!item||item.properties.size!==2||!plain(dtoField(item.properties.get("product")))||!int(dtoField(item.properties.get("units")),1,100)||
        !row||row.optional||getMinItems(p,row)!==1||getMaxItems(p,row)!==20||
        diagnostics.length||http.verb!=="post"||http.path.includes("{")||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||op.parameters.properties.size!==1||
        statuses.join(",")!=="201,400,401,403,409"||!success||cap.name==="public"||behavior.field!==undefined||behavior.input!==undefined||other.some(k=>!!metadata(p,k,op))||
        relevant.some(o=>o!==op&&[entity.name,line?.name].includes(String(metadata(p,"behavior",o)?.entity))&&!["get","listPage","queryPage"].includes(String(metadata(p,"behavior",o)?.kind)))){
        reject("invalid-grouped-placement",op.name+" requires normalized supplier routing, immutable grouped documents and exact bounded input",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"placeGroupedDocument",groupedPlacement:{...c,profile:"local-grouped-placement-v0"}},capability:cap.name,statuses,request:dto?.kind==="Model"?dto.name:undefined});continue;
    }
    const groupedStock=metadata(p,"groupedStock",op);
    if(kind==="groupedStockPage"||groupedStock){
      const keys=["enterprise","store","stock","enterpriseRef","storeRef","group","quantity"] as const;
      const values=typeof groupedStock?.bindings==="string"?groupedStock.bindings.split(","):[];
      const c=Object.fromEntries(keys.map((k,i)=>[k,values[i]])) as Record<typeof keys[number],string>;
      const store=declared.get(c.store),stock=declared.get(c.stock);
      const get=(e:IrEntity|undefined,n:string)=>e?.fields.find(f=>f.name===n);
      const clean=(f:IrField|undefined)=>!!f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.initial&&!f.choices&&!f.pattern;
      const fk=(f:IrField|undefined,e:IrEntity|undefined)=>!!e&&clean(f)&&f?.type==="string"&&!f.unique&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
      const amount=get(stock,c.quantity),group=get(stock,c.group);
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const params=op.parameters.properties;
      const bounded=(n:string,min:number,max:number)=>{const f=params.get(n);return !!f&&f.optional&&typeOfField(f)?.type==="int32"&&getMinValue(p,f)===min&&getMaxValue(p,f)===max;};
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>{
        if(v.kind!=="Model"||v.properties.size!==4)return false;
        const items=v.properties.get("items"),row=items?.type.kind==="Model"?items.type.indexer?.value:undefined;
        const required=(m:typeof v,k:string,t:string)=>{const f=m.properties.get(k);return !!f&&!f.optional&&typeOfField(f)?.type===t;};
        return !!items&&!items.optional&&row?.kind==="Model"&&row.properties.size===2&&required(row,"product","string")&&required(row,"units","string")&&
          required(v,"total","string")&&required(v,"limit","int32")&&required(v,"offset","int32");
      });
      const other=["frozenReceipt","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="groupedStockPage"||!groupedStock||values.length!==keys.length||values.some(v=>!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v))||
        c.enterprise!==entity.name||!store||!stock||new Set([entity.name,store.name,stock.name]).size!==3||
        [entity,store,stock].some(e=>e.fields.some(f=>f.ownerManaged||f.readCapability))||
        !fk(get(store,c.enterpriseRef),entity)||!fk(get(stock,c.storeRef),store)||!clean(group)||group?.type!=="string"||group.unique||group.reference||
        !clean(amount)||amount?.type!=="int32"||amount.min!==0||!Number.isInteger(amount.max)||amount.unique||amount.reference||
        stock.uniqueTogether?.join(",")!==[c.storeRef,c.group].join(",")||
        diagnostics.length||http.verb!=="get"||http.parameters.body!==undefined||
        [...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join(",")!==entity.publicIdentity||
        params.size!==3||!params.has(entity.publicIdentity)||!bounded("limit",1,50)||!bounded("offset",0,1000000)||
        statuses.join(",")!=="200,400,401,403,404"||!success||cap.name==="public"||behavior.field!==undefined||behavior.input!==undefined||other.some(k=>!!metadata(p,k,op))){
        reject("invalid-grouped-stock",op.name+" requires a scoped two-FK grouped stock report with exact string totals",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"GET",path:http.path,behavior:{kind:"groupedStockPage",groupedStock:{...c,profile:"grouped-stock-local-v0"}},capability:cap.name,statuses});continue;
    }
    const receipt=metadata(p,"frozenReceipt",op);
    if(kind==="receiveFrozenOrder"&&typeof receipt?.bindings==="string"&&receipt.bindings.split(",").length===15){
      const keys=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","orderedAt","receiptOrder","receivedAt","confirmation"] as const;
      const values=receipt.bindings.split(",");
      const c=Object.fromEntries(keys.map((k,i)=>[k,values[i]])) as Record<typeof keys[number],string>;
      const order=declared.get(c.order),line=declared.get(c.line),stock=declared.get(c.stock),scope=declared.get(c.scope);
      const get=(e:IrEntity|undefined,n:string)=>e?.fields.find(f=>f.name===n);
      const simple=(f:IrField|undefined)=>!!f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
      const text=(f:IrField|undefined,unique=false)=>simple(f)&&f?.type==="string"&&f.unique===unique&&f.minLength===1&&f.maxLength===40;
      const plain=(f:IrField|undefined,unique=false)=>text(f,unique)&&!f?.reference;
      const fk=(f:IrField|undefined,e:IrEntity|undefined,unique=false)=>!!e&&text(f,unique)&&f?.reference?.target===e.name&&f.reference.onDelete==="restrict";
      const placements=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="placeGroupedDocument");
      const placement=placements.length===1?metadata(p,"groupedPlacement",placements[0]):undefined;
      const pv=typeof placement?.bindings==="string"?placement.bindings.split(","):[];
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(x=>x.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op),props=dto?.kind==="Model"?dto.properties:undefined;
      const dtoField=(n:string)=>props?.get(n)?field(p,props.get(n)!)??undefined:undefined;
      const confirmation=props?.get(c.confirmation);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const model=models.find(m=>m.name===entity.name);
      const success=variants.some(v=>v.kind==="Model"&&v.properties.size===2&&[...v.properties.values()].some(prop=>prop.type===model&&!prop.optional)&&[...v.properties.values()].some(prop=>prop.type.kind==="Number"&&prop.type.value===201&&!prop.optional));
      const other=["groupedPlacement","groupedStock","pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(values.some(v=>!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v))||!order||!line||!stock||!scope||new Set([entity.name,order.name,line.name,stock.name,scope.name]).size!==5||
        pv.length!==23||metadata(p,"behavior",placements[0])?.entity!==order.name||
        [pv[15],pv[5],pv[1],pv[17],pv[10],pv[20],pv[21],pv[11],pv[22],pv[12],pv[19]].join(",")!==[c.line,c.stock,c.scope,c.orderScope,c.stockScope,c.lineParent,c.lineProduct,c.stockProduct,c.lineQuantity,c.stockQuantity,c.orderedAt].join(",")||
        !plain(get(entity,entity.publicIdentity),true)||entity.fields.length!==3||new Set([entity.publicIdentity,c.receiptOrder,c.receivedAt]).size!==3||!fk(get(entity,c.receiptOrder),order,true)||!simple(get(entity,c.receivedAt))||get(entity,c.receivedAt)?.type!=="utcDateTime"||get(entity,c.receivedAt)?.unique||get(entity,c.receivedAt)?.reference||
        entity.uniqueTogether||entity.uniqueWhen||entity.overdueAlert||entity.recipientIdentity||
        !props||props.size!==3||!plain(dtoField(entity.publicIdentity))||!plain(dtoField(c.receiptOrder))||!confirmation||confirmation.optional||confirmation.type.kind!=="String"||confirmation.type.value!=="complete"||
        diagnostics.length||http.verb!=="post"||http.path.includes("{")||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||op.parameters.properties.size!==1||statuses.join(",")!=="201,400,401,403,409"||!success||cap.name==="public"||behavior.field!==undefined||behavior.input!==undefined||other.some(k=>!!metadata(p,k,op))||
        relevant.some(o=>o!==op&&metadata(p,"behavior",o)?.entity===entity.name&&!["get","listPage"].includes(String(metadata(p,"behavior",o)?.kind)))){
        reject("invalid-placed-receipt",op.name+" requires immutable grouped placement and unique complete receipt",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"receiveFrozenOrder",frozenReceipt:{...c,profile:"local-placed-v1"}},capability:cap.name,statuses,request:dto?.kind==="Model"?dto.name:undefined});continue;
    }
    if(kind==="receiveFrozenOrder"||receipt){
      const keys=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","state","receiptOrder","reviewedVersion","receivedAt","confirmation"] as const;
      const values=typeof receipt?.bindings==="string"?receipt.bindings.split(","):[];
      const c=Object.fromEntries(keys.map((k,i)=>[k,values[i]])) as Record<typeof keys[number],string>;
      const order=declared.get(c.order),line=declared.get(c.line),stock=declared.get(c.stock),scope=declared.get(c.scope);
      const get=(e:IrEntity|undefined,n:string)=>e?.fields.find(f=>f.name===n);
      const identity=(e:IrEntity|undefined)=>get(e,e?.publicIdentity??"");
      const simple=(f:IrField|undefined)=>!!f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.choices&&!f.pattern&&
        f.initial===undefined&&!f.fixedInitial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField;
      const str=(f:IrField|undefined,unique=false)=>simple(f)&&f?.type==="string"&&f.unique===unique&&f.minLength===1&&f.maxLength===40;
      const plain=(f:IrField|undefined,unique=false)=>str(f,unique)&&!f?.reference;
      const fk=(f:IrField|undefined,target:IrEntity|undefined,unique=false)=>!!target&&str(f,unique)&&f?.reference?.target===target.name&&f.reference.onDelete==="restrict";
      const quantity=(f:IrField|undefined,min:number)=>simple(f)&&f?.type==="int32"&&!f.unique&&!f.reference&&f.min===min&&Number.isInteger(f.max)&&f.max!>=min&&f.max!<=2147483647;
      const creators=relevant.filter(o=>{const b=metadata(p,"behavior",o);return b?.entity===c.order&&b.kind==="create";});
      const details=creators.length===1?metadata(p,"createDetails",creators[0]):undefined;
      const versioned=creators.length===1?metadata(p,"versionedDetails",creators[0]):undefined;
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(x=>x.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op),props=dto?.kind==="Model"?dto.properties:undefined;
      const dtoField=(n:string)=>props?.get(n)?field(p,props.get(n)!)??undefined:undefined;
      const confirmation=props?.get(c.confirmation);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const model=models.find(m=>m.name===entity.name);
      const success=variants.some(v=>v.kind==="Model"&&v.properties.size===2&&
        [...v.properties.values()].some(prop=>prop.type===model&&!prop.optional)&&
        [...v.properties.values()].some(prop=>prop.type.kind==="Number"&&prop.type.value===201&&!prop.optional));
      const ids=[entity.publicIdentity,c.receiptOrder,c.reviewedVersion,c.receivedAt];
      const extraDecorators=["pricedDocument","audit","reserve","release","createDetails","versionedDetails","replaceDetails","moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact","transition","patchTogether","queryOrder","detailSum","relatedSum"];
      if(kind!=="receiveFrozenOrder"||!receipt||values.length!==keys.length||values.some(v=>!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v))||
        !order||!line||!stock||!scope||new Set([entity.name,order.name,line.name,stock.name,scope.name]).size!==5||
        ![order,line,stock,scope,entity].every(e=>plain(identity(e),true))||
        !details||details.childEntity!==line.name||details.parentField!==c.lineParent||versioned?.closeField!==c.state||versioned?.closeState!=="closed"||
        get(order,c.state)?.initial!=="draft"||!fk(get(order,c.orderScope),scope)||!fk(get(stock,c.stockScope),scope)||
        !fk(get(line,c.lineParent),order)||!simple(get(line,c.lineProduct))||get(line,c.lineProduct)?.type!=="string"||get(line,c.lineProduct)?.reference||
        !plain(get(stock,c.stockProduct))||stock.uniqueTogether?.join(",")!==[c.stockScope,c.stockProduct].join(",")||
        !quantity(get(line,c.lineQuantity),1)||!quantity(get(stock,c.stockQuantity),0)||
        new Set(ids).size!==4||entity.fields.length!==4||!ids.every(n=>!!get(entity,n))||entity.uniqueTogether||entity.uniqueWhen||entity.overdueAlert||entity.recipientIdentity||
        !fk(get(entity,c.receiptOrder),order,true)||!quantity(get(entity,c.reviewedVersion),1)||get(entity,c.reviewedVersion)?.max!==2147483647||
        !simple(get(entity,c.receivedAt))||get(entity,c.receivedAt)?.type!=="utcDateTime"||get(entity,c.receivedAt)?.unique||get(entity,c.receivedAt)?.reference||
        !props||props.size!==4||!plain(dtoField(entity.publicIdentity))||!plain(dtoField(c.receiptOrder))||!quantity(dtoField(c.reviewedVersion),1)||dtoField(c.reviewedVersion)?.max!==2147483647||
        !confirmation||confirmation.optional||confirmation.type.kind!=="String"||confirmation.type.value!=="complete"||
        diagnostics.length||http.verb!=="post"||http.path.includes("{")||http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||
        op.parameters.properties.size!==1||statuses.join(",")!=="201,400,401,403,409"||!success||cap.name==="public"||behavior.field!==undefined||behavior.input!==undefined||
        extraDecorators.some(d=>!!metadata(p,d,op))||relevant.some(other=>other!==op&&metadata(p,"behavior",other)?.entity===entity.name&&
          !["get","listPage"].includes(String(metadata(p,"behavior",other)?.kind)))){
        reject("invalid-frozen-receipt",op.name+" requires a frozen versioned source, unique receipt and exact reviewed-version input",op);continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,behavior:{kind:"receiveFrozenOrder",frozenReceipt:{...c,profile:"local-frozen-v1"}},capability:cap.name,statuses,request:dto?.kind==="Model"?dto.name:undefined});continue;
    }
    const priced=metadata(p,"pricedDocument",op);
    if(kind==="commitPricedDocument"||priced){
      const keys=["catalogScope","catalogUnits","catalogPrice","documentScope","tender","total","change",
        "parentRef","catalogRef","lineUnits","linePrice","subtotal","rows"] as const;
      const values=typeof priced?.bindings==="string"?priced.bindings.split(","):[];
      const cfg=Object.fromEntries(keys.map((k,i)=>[k,values[i]])) as Record<typeof keys[number],string>;
      const expectedPrice=values.length===14?values[13]:undefined;
      const catalog=declared.get(String(priced?.catalogEntity));
      const child=declared.get(String(priced?.childEntity));
      const lookup=(e:IrEntity|undefined,n:string)=>e?.fields.find(x=>x.name===n);
      const identity=(e:IrEntity|undefined)=>lookup(e,e?.publicIdentity??"");
      const simple=(x:IrField|undefined)=>!!x&&x.required&&!x.nullable&&!x.ownerManaged&&!x.readCapability&&
        !x.initial&&!x.fixedInitial&&!x.choices&&!x.pattern&&!x.requiredWhen&&!x.forbidWhen&&
        !x.afterField&&!x.greaterThanField&&!x.computedSum&&!x.computedProduct&&!x.computedRoundedProduct&&!x.computedDiscountedTotal;
      const str=(x:IrField|undefined,unique=false)=>simple(x)&&x?.type==="string"&&
        x.unique===unique&&x.minLength===1&&x.maxLength===40;
      const integer=(x:IrField|undefined,min:number,max:number)=>simple(x)&&x?.type==="int32"&&
        !x.unique&&!x.reference&&x.min===min&&x.max===max;
      const reference=(x:IrField|undefined,e:IrEntity|undefined)=>str(x)&&!!e&&
        x?.reference?.target===e.name&&x.reference.onDelete==="restrict";
      const plain=(x:IrField|undefined,unique=false)=>str(x,unique)&&!x?.reference;
      const exactNames=(e:IrEntity|undefined,ns:string[])=>!!e&&new Set(ns).size===ns.length&&
        e.fields.length===ns.length&&ns.every(n=>!!lookup(e,n));
      const cleanEntity=(e:IrEntity|undefined)=>!!e&&!e.uniqueWhen&&!e.overdueAlert&&!e.recipientIdentity;
      const catalogScopeField=lookup(catalog,cfg.catalogScope);
      const documentScopeField=lookup(entity,cfg.documentScope);
      const scope=declared.get(catalogScopeField?.reference?.target??"");
      const lookupName=catalog?.uniqueTogether?.[1]??"";
      const plainDescription=(f:IrField)=>simple(f)&&f.type==="string"&&!f.unique&&!f.reference&&
        f.minLength===1&&Number.isInteger(f.maxLength)&&f.maxLength!>=1&&f.maxLength!<=120;
      // A scope may have one immutable parent only when an explicit grouped
      // report declares the same hierarchy and stock bindings.
      const hierarchyOps=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="groupedStockPage");
      const hierarchy=hierarchyOps.length===1?metadata(p,"groupedStock",hierarchyOps[0]):undefined;
      const hierarchyValues=typeof hierarchy?.bindings==="string"?hierarchy.bindings.split(","):[];
      const enterprise=declared.get(hierarchyValues[0]??"");
      const scopeRefs=scope?.fields.filter(f=>f.reference)??[];
      // Normalized sale is a separate bounded candidate, not a relaxation of the old profile.
      const groupedOps=relevant.filter(o=>metadata(p,"behavior",o)?.kind==="placeGroupedDocument");
      const grouped=groupedOps.length===1?metadata(p,"groupedPlacement",groupedOps[0]):undefined;
      const gv=typeof grouped?.bindings==="string"?grouped.bindings.split(","):[];
      const groupedParent=declared.get(gv[0]??""),groupedProduct=declared.get(gv[3]??"");
      const normalized=gv.length===23&&!!catalog&&!!scope&&!!groupedParent&&!!groupedProduct&&
        gv[1]===scope.name&&gv[5]===catalog.name&&gv[10]===cfg.catalogScope&&gv[11]===lookupName&&gv[12]===cfg.catalogUnits&&
        scopeRefs.length===1&&scopeRefs[0].name===gv[6]&&reference(scopeRefs[0],groupedParent)&&
        reference(lookup(catalog,lookupName),groupedProduct)&&plain(identity(groupedParent),true)&&
        integer(lookup(catalog,gv[13]),0,999999)&&lookup(catalog,gv[14])?.greaterThanField===gv[13]&&
        lookup(catalog,gv[14])?.type==="int32"&&lookup(catalog,gv[14])?.min===1&&lookup(catalog,gv[14])?.max===1000000&&
        new Set([lookupName,cfg.catalogScope,cfg.catalogUnits,cfg.catalogPrice,gv[13],gv[14],catalog.publicIdentity]).size===7;
      const parentBinding=scopeRefs.length===1&&!!enterprise&&!!scope&&!!catalog&&
        new Set([enterprise.name,scope.name,catalog.name,entity.name,child?.name]).size===5&&
        hierarchyValues.join(",")===[enterprise.name,scope.name,catalog.name,scopeRefs[0].name,cfg.catalogScope,lookupName,cfg.catalogUnits].join(",")&&
        reference(scopeRefs[0],enterprise)&&plain(identity(enterprise),true);
      const baseCatalog=[catalog?.publicIdentity??"",cfg.catalogScope,cfg.catalogUnits,cfg.catalogPrice];
      const scoped=!!catalog&&!!child&&!!scope&&new Set([catalog.name,child.name,entity.name,scope.name]).size===4&&
        cleanEntity(scope)&&!scope.uniqueTogether&&scope.fields.length>=1&&scope.fields.length<=4&&
        plain(identity(scope),true)&&scope.fields.filter(f=>f.name!==scope.publicIdentity).every(f=>plainDescription(f)||((parentBinding||normalized)&&f===scopeRefs[0]))&&
        reference(catalogScopeField,scope)&&reference(documentScopeField,scope)&&
        catalog.uniqueTogether?.join(",")===[cfg.catalogScope,lookupName].join(",")&&
        !baseCatalog.includes(lookupName)&&(plain(lookup(catalog,lookupName))||normalized)&&
        new Set(baseCatalog).size===4&&baseCatalog.every(n=>!!lookup(catalog,n))&&
        catalog.fields.length>=5&&catalog.fields.length<=8&&
        catalog.fields.filter(f=>!baseCatalog.includes(f.name)&&f.name!==lookupName).every(f=>plainDescription(f)||(normalized&&[gv[13],gv[14]].includes(f.name)));
      const flat=!!catalog&&!catalog.uniqueTogether&&exactNames(catalog,baseCatalog)&&
        plain(catalogScopeField)&&plain(documentScopeField);
      const [http,diagnostics]=getHttpOperation(p,op);
      const statuses=http.responses.map(x=>x.statusCodes).filter((x):x is number=>typeof x==="number").sort((a,b)=>a-b);
      const dto=declaredInput(p,op);
      const props=dto?.kind==="Model"?dto.properties:undefined;
      const row=props?.get(cfg.rows);
      const item=row?.type.kind==="Model"&&row.type.indexer?.value.kind==="Model"?row.type.indexer.value:undefined;
      const dtoString=(p1:ModelProperty|undefined)=>!!p1&&plain(field(p,p1)??undefined);
      const dtoInt=(p1:ModelProperty|undefined,min:number,max:number)=>!!p1&&integer(field(p,p1)??undefined,min,max);
      const sourceModel=models.find(m=>m.name===entity.name);
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const success=variants.some(v=>v.kind==="Model"&&v.properties.size===2&&
        [...v.properties.values()].some(prop=>prop.type===sourceModel&&!prop.optional)&&
        [...v.properties.values()].some(prop=>prop.type.kind==="Number"&&prop.type.value===201&&!prop.optional));
      const extraDecorators=["audit","reserve","release","createDetails","versionedDetails","replaceDetails",
        "moveUnits","moveBatch","reverseUnits","reverseBatch","debitExact","reverseExact","reconcileExact",
        "transition","patchTogether","queryOrder","detailSum","relatedSum"];
      const readOnly=["get","listPage","queryPage","health","auditPage"];
      const unsafe=relevant.some(other=>{
        if(other===op)return false;
        const b=metadata(p,"behavior",other);
        if(!b)return true;
        if(b.entity===entity.name||b.entity===child?.name)return !readOnly.includes(String(b.kind));
        if(b.entity===catalog?.name)return ![...readOnly,"create"].includes(String(b.kind))&&
          !(b.kind==="patchFields"&&b.field===cfg.catalogPrice&&b.input===cfg.catalogPrice);
        return false;
      });
      if(kind!=="commitPricedDocument"||!priced||(values.length!==keys.length&&!(values.length===14&&scoped))||
        values.some(v=>!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(v))||
        !catalog||!child||(normalized&&!expectedPrice)||new Set([catalog.name,child.name,entity.name]).size!==3||
        ![catalog,child,entity].every(cleanEntity)||entity.uniqueTogether||(!flat&&!scoped)||
        !exactNames(entity,[entity.publicIdentity,cfg.documentScope,cfg.tender,cfg.total,cfg.change])||
        !exactNames(child,[child.publicIdentity,cfg.parentRef,cfg.catalogRef,cfg.lineUnits,cfg.linePrice,cfg.subtotal])||
        ![catalog,child,entity].every(e=>plain(identity(e),true))||
        !integer(lookup(catalog,cfg.catalogUnits),0,1000000)||!integer(lookup(catalog,cfg.catalogPrice),1,100000)||
        !integer(lookup(entity,cfg.tender),0,2000000000)||!integer(lookup(entity,cfg.total),1,2000000000)||
        !integer(lookup(entity,cfg.change),0,2000000000)||
        !reference(lookup(child,cfg.parentRef),entity)||!reference(lookup(child,cfg.catalogRef),catalog)||
        child.uniqueTogether?.join(",")!==[cfg.parentRef,cfg.catalogRef].join(",")||
        !integer(lookup(child,cfg.lineUnits),1,1000)||!integer(lookup(child,cfg.linePrice),1,100000)||
        !integer(lookup(child,cfg.subtotal),1,100000000)||
        !props||props.size!==4||!dtoString(props.get(entity.publicIdentity))||
        !dtoString(props.get(cfg.documentScope))||!dtoInt(props.get(cfg.tender),0,2000000000)||
        !row||row.optional||getMinItems(p,row)!==1||getMaxItems(p,row)!==20||
        !item||item.properties.size!==(expectedPrice?3:2)||!dtoString(item.properties.get(cfg.catalogRef))||
        !dtoInt(item.properties.get(cfg.lineUnits),1,1000)||
        (expectedPrice!==undefined&&(!expectedPrice||[cfg.catalogRef,cfg.lineUnits].includes(expectedPrice)||!dtoInt(item.properties.get(expectedPrice),1,100000)))||
        diagnostics.length||http.verb!=="post"||http.path.includes("{")||
        http.parameters.body?.bodyKind!=="single"||http.parameters.body.type!==dto||
        op.parameters.properties.size!==1||statuses.join(",")!=="201,400,401,403,409"||!success||
        cap.name==="public"||!/^[_a-zA-Z][_a-zA-Z0-9.:-]{0,127}$/.test(cap.name)||
        behavior.field!==undefined||behavior.input!==undefined||
        extraDecorators.some(d=>!!metadata(p,d,op))||unsafe){
        reject("invalid-priced-document",op.name+" requires the bounded local-int32-v0 priced-document profile, exact DTOs and immutable document/line ownership",op);
        continue;
      }
      operations.push({name:op.name,entity:entity.name,method:"POST",path:http.path,
        behavior:{kind:"commitPricedDocument",pricedDocument:{catalogEntity:catalog.name,childEntity:child.name,
          ...cfg,maxRows:20,profile:normalized?"local-int32-normalized-v2":scoped?"local-int32-scoped-v1":"local-int32-v0",...(scoped?{scopeEntity:scope!.name,lookupField:lookupName}:{ }),...(expectedPrice?{expectedPrice}:{})}},capability:cap.name,statuses,request:dto?.kind==="Model"?dto.name:undefined});
      continue;
    }
    const f = typeof behavior.field==="string" ? behavior.field : undefined;
    const input = typeof behavior.input==="string" ? behavior.input : undefined;
    // GEN-5: a patchFields with @editFields and no single field edits several
    // declared columns at once (PATCH: any non-empty subset; PUT: all of them).
    const genericEdit=kind==="patchFields"&&!!metadata(p,"editFields",op)&&!entity.resourceAlias&&f===undefined&&input===undefined;
    if ((kind === "atomicIncrement" || kind === "patchFields"&&!genericEdit) &&
      (!f || !input || !entity.fields.some((x)=>x.name===f))) {
      reject("behavior-field",op.name+" must bind a real entity field and input",op);continue;
    }
    if (kind === "atomicIncrement" && entity.fields.find((x)=>x.name===f)?.type !== "int32") {
      reject("atomic-type",op.name+" atomicIncrement requires an int32 field",op);continue;
    }
    const auditMeta = metadata(p,"audit",op);
    let auditFields: string[] | undefined;
    if (auditMeta) {
      const list = typeof auditMeta.fields==="string" ? auditMeta.fields.split(",") : [];
      const allowed = new Set(entity.fields.map(x=>x.name));
      const versionedParentCreator=relevant.find(candidate=>{
        const source=metadata(p,"createDetails",candidate);
        return String(source?.childEntity??"")===entity.name&&
          !!metadata(p,"versionedDetails",candidate)&&
          metadata(p,"behavior",candidate)?.kind==="create";
      });
      const parentFk=versionedParentCreator?
        String(metadata(p,"createDetails",versionedParentCreator)?.parentField??""):null;
      const versionedDetailDelete=kind==="delete"&&!!parentFk;
      if (!["create","transition","reassignReference","patchFields"].includes(kind)&&!versionedDetailDelete ||
          !list.length || list.length>8 ||
          list.some(x=>x.length===0 || x.trim()!==x || !allowed.has(x)) ||
          new Set(list).size!==list.length ||
          (["transition","reassignReference","patchFields"].includes(kind) && (list.length!==1 || list[0]!==f)) ||
          (["create","delete"].includes(kind) && list.includes(entity.publicIdentity)) ||
          (kind==="delete"&&(!versionedDetailDelete||!list.includes(parentFk!)))) {
        reject("invalid-audit",op.name+" must explicitly allowlist 1–8 supported entity fields (transition: state field only)",op);
        continue;
      }
      auditFields=list;
    }
    const release = metadata(p,"release",op);
    if (release) {
      const stock = declared.get(String(release.stockEntity));
      const available = stock?.fields.find(x=>x.name===release.availableField);
      const relation = entity.fields.find(x=>x.name===release.referenceField);
      const amount = entity.fields.find(x=>x.name===release.quantityField);
      const state = entity.fields.find(x=>x.name===f);
      const trans = metadata(p,"transition",op);
      if (kind!=="transition" || !state || !state.initial || trans?.from!==state.initial ||
          !stock || stock===entity || !available || available.type!=="int32" ||
          !available.required || available.nullable || (available.min??-1)<0 ||
          !relation || !relation.reference || relation.reference.target!==stock.name ||
          relation.type!=="string" || !relation.required || relation.nullable ||
          !amount || amount.type!=="int32" || !amount.required || amount.nullable ||
          (amount.min??-1)<1) {
        reject("invalid-release",op.name+" must release an initial-state reservation with positive units and a declared stock FK",op);
        continue;
      }
    }
    const reconciliation=metadata(p,"reconcileExact",op);
    if(kind==="reconcileExact"){
      const opening=entity.fields.find(x=>x.name===reconciliation?.openingField);
      const balance=entity.fields.find(x=>x.name===reconciliation?.availableField);
      const child=declared.get(String(reconciliation?.childEntity));
      const foreign=child?.fields.find(x=>x.name===reconciliation?.referenceField);
      const amount=child?.fields.find(x=>x.name===reconciliation?.amountField);
      const status=child?.fields.find(x=>x.name===reconciliation?.stateField);
      // A read-only provider-proof projection is permitted only when the child
      // has a mandatory server-fixed "unverified" value. It never asserts settlement.
      const proofField=child?.fields.find(x=>x.name===reconciliation?.unverifiedProofField);
      if(reconciliation?.unverifiedProofField!==undefined&&
        (typeof reconciliation.unverifiedProofField!=="string"||
         !/^[A-Za-z][A-Za-z0-9_]*$/.test(reconciliation.unverifiedProofField)||
         !proofField||proofField.type!=="string"||!proofField.required||
         proofField.nullable||proofField.fixedInitial!==true||
         proofField.initial!=="unverified")){
        reject("invalid-unverified-proof",op.name+
          " requires a mandatory server-fixed unverified child field",op);
        continue;
      }
      // This CSV is only a bounded list of *field identifiers*. It is not an
      // expression language and cannot inject SQL or runtime JavaScript.
      const chargeText=reconciliation?.chargeSource;
      const chargeNames=typeof chargeText==="string"?
        chargeText.split(",").map(x=>x.trim()):[];
      const charges=chargeNames.map(name=>entity.fields.find(x=>x.name===name));
      const sourceMutation=ops.some(candidate=>{
        const behavior=metadata(p,"behavior",candidate);
        return behavior?.entity===entity.name&&
          (behavior.kind==="patchTogether"||behavior.kind==="delete"||
           behavior.kind==="patchFields"&&
             [...chargeNames,opening?.name,balance?.name].includes(String(behavior.field)));
      });
      const unsafeCharge=chargeText!==undefined&&(
        typeof chargeText!=="string"||chargeNames.length<1||chargeNames.length>4||
        new Set(chargeNames).size!==chargeNames.length||
        chargeNames.some(name=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(name))||
        charges.some(charge=>!charge||charge===opening||charge===balance||
          charge.type!=="decimal"||!charge.required||charge.nullable||
          !charge.decimal||charge.decimal.min!=="0"||
          charge.decimal.scale!==opening?.decimal?.scale||
          charge.decimal.precision>(opening?.decimal?.precision??0)||
          charge.reference!==undefined||charge.initial!==undefined||
          charge.computedSum!==undefined||charge.computedProduct!==undefined||
          charge.computedRoundedProduct!==undefined||
          charge.computedDiscountedTotal!==undefined)||
        sourceMutation);
      if(reconciliation?.serverOnly!==undefined&&reconciliation.serverOnly!==true&&
        reconciliation.serverOnly!==false || reconciliation?.serverOnly===true&&!reconciliation.chargeSource){
        reject("invalid-server-only-balance",op.name+" serverOnly requires an immutable source-declared charge",op);
        continue;
      }
      if(reconciliation?.lifecycle!==undefined&&
        reconciliation.lifecycle!==true&&reconciliation.lifecycle!==false||
        reconciliation?.lifecycle===true&&
          (reconciliation.serverOnly!==true||chargeNames.length===0)){
        reject("invalid-exact-lifecycle",op.name+
          " lifecycle snapshot requires true server-only exact charge-source initialization",op);
        continue;
      }
      if(reconciliation?.adjustmentJournal!==undefined&&reconciliation.adjustmentJournal!==true ||
        reconciliation?.adjustmentJournal===true&&reconciliation.adjustmentPreview!==true){
        reject("invalid-exact-adjustment-journal",op.name+
          " adjustment journal requires the explicit source-backed itemized preview",op);
        continue;
      }
      if(reconciliation?.adjustmentPreview!==undefined&&reconciliation.adjustmentPreview!==true){
        reject("invalid-exact-adjustment-preview",op.name+" preview must be explicit true on a reviewed itemized ledger",op);
        continue;
      }
      if(reconciliation?.adjustmentPreview===true){
        const creators=ops.filter(candidate=>
          metadata(p,"behavior",candidate)?.entity===entity.name&&
          metadata(p,"behavior",candidate)?.kind==="create"&&
          !!metadata(p,"createDetails",candidate)?.chargeAmountField);
        const financial=creators.length===1?metadata(p,"createDetails",creators[0]):undefined;
        const total=entity.fields.find(x=>x.name===financial?.chargeTotalField);
        if(!financial||creators.length!==1||!total?.decimal?.max||
           financial.chargeTotalField!==reconciliation.chargeSource||
           reconciliation.serverOnly!==true||reconciliation.lifecycle!==true){
          reject("invalid-exact-adjustment-preview",op.name+
            " requires one immutable itemized source with bounded exact maximum and lifecycle",op);
          continue;
        }
      }
      if(unsafeCharge){
        reject("invalid-exact-charge-source",op.name+
          " requires one immutable nonnegative exact decimal charge with compatible scale; no balance/source patches",op);
        continue;
      }
      if(!reconciliation||!opening||!balance||opening===balance||
        opening.type!=="decimal"||balance.type!=="decimal"||!opening.decimal||!balance.decimal||
        !opening.required||opening.nullable||!balance.required||balance.nullable||
        opening.decimal.min!=="0"||balance.decimal.min!=="0"||
        opening.decimal.precision!==balance.decimal.precision||
        opening.decimal.scale!==balance.decimal.scale||
        !child||child===entity||!foreign?.reference||foreign.reference.target!==entity.name||
        !foreign.required||foreign.nullable||!amount||amount.type!=="decimal"||
        !status||status.initial!==reconciliation.postedState||
        reconciliation.postedState===reconciliation.reversedState||
        !Object.entries(reconciliation).filter(([k])=>k!=="serverOnly"&&k!=="chargeSource"&&k!=="lifecycle"&&k!=="adjustmentPreview"&&k!=="adjustmentJournal")
          .every(([,x])=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]*$/.test(x))||
        f||input||auditMeta||release||metadata(p,"reserve",op)||metadata(p,"debitExact",op)||
        metadata(p,"reverseExact",op)||metadata(p,"transition",op)||
        op.parameters.properties.has("input")){
        reject("invalid-exact-reconciliation",op.name+" requires bounded exact opening/available fields and a matching decimal child ledger",op);
        continue;
      }
    }else if(reconciliation){
      reject("orphan-exact-reconciliation",op.name+" @reconcileExact must annotate reconcileExact behavior",op);continue;
    }
    const fullDetail=metadata(p,"detailSum",op);
    if(kind==="sumDetails"){
      const child=declared.get(String(fullDetail?.childEntity));
      const relation=child?.fields.find(x=>x.name===fullDetail?.parentField);
      const quantity=child?.fields.find(x=>x.name===fullDetail?.quantityField);
      if(!child||child===entity||!relation?.reference||
        relation.reference.target!==entity.name||!relation.required||relation.nullable||
        quantity?.type!=="int32"||!quantity.required||quantity.nullable||
        (quantity.min??0)<1||f!==undefined||input!==undefined||auditMeta||release||
        metadata(p,"transition",op)||metadata(p,"reserve",op)){
        reject("invalid-detail-sum",op.name+
          " requires an immutable required parent FK and a required positive int32 child quantity",op);
        continue;
      }
    }else if(fullDetail){
      reject("orphan-detail-sum",op.name+" @detailSum requires sumDetails behavior",op);continue;
    }
    const aggregate=metadata(p,"relatedSum",op);
    if(kind==="sumRelated"){
      const child=declared.get(String(aggregate?.childEntity));
      const relation=child?.fields.find(x=>x.name===aggregate?.referenceField);
      const amount=child?.fields.find(x=>x.name===aggregate?.quantityField);
      const state=child?.fields.find(x=>x.name===aggregate?.stateField);
      if(!child||child===entity||!relation?.reference||
         relation.reference.target!==entity.name||!relation.required||relation.nullable||
         !amount||amount.type!=="int32"||!amount.required||amount.nullable||(amount.min??0)<1||
         !state||state.type!=="string"||!state.required||state.nullable||
         state.initial!==aggregate?.activeState||
         !/^[a-z][a-z0-9_-]{0,63}$/.test(String(aggregate?.activeState))||
         f!==undefined||input!==undefined||auditMeta||release||
         metadata(p,"transition",op)||metadata(p,"reserve",op)){
        reject("invalid-related-sum",op.name+" requires a required positive int32 child quantity "+
          "with a FK to the parent and a guarded active state",op);continue;
      }
    }else if(aggregate){
      reject("orphan-related-sum",op.name+" @relatedSum requires sumRelated behavior",op);continue;
    }
    const reservation = metadata(p,"reserve",op);
    const replaceMarker=metadata(p,"replaceDetails",op);
    if((kind==="replaceDetails")!==!!replaceMarker){
      reject("replace-details-declaration",op.name+
        " requires @replaceDetails exactly on a replaceDetails behavior",op);continue;
    }
    const details=metadata(p,"createDetails",op);
    const versioned=metadata(p,"versionedDetails",op);
    if(versioned&&!details){
      reject("orphan-versioned-details",op.name+" @versionedDetails requires @createDetails",op);
      continue;
    }
    let detailConfig:{childEntity:string;parentField:string;rowsField:string;maxRows:number;
      versioned?:boolean;closeField?:string;closeState?:string;
      chargeAmountField?:string;chargeTotalField?:string}|undefined;
    if(details&&entity.accessVia){
      // F4: a document of a row under shared access and its lines, created in
      // one transaction by a PostgreSQL function (packages/adapters/derivation.mjs).
      const child=declared.get(String(details.childEntity));
      const relation=child?.fields.find(x=>x.name===details.parentField);
      const rowName=String(details.rowsField??"");
      const dto=modelOfType(declaredInput(p,op));
      const rowProp=dto?.properties.get(rowName);
      const item=modelOfType((rowProp?.type as Model|undefined)?.indexer?.value);
      const targets=((metadata(p,"derive",op)?.list??[]) as {field:string}[]).map(d=>String(d.field));
      const plainField=(x:IrField,derived:Set<string>)=>!x.serverIdentity&&!x.ownerManaged&&x.serverTimestamp===undefined&&x.stampedWhen===undefined&&
        !x.computedSum&&!x.computedProduct&&!x.computedRoundedProduct&&!x.computedDiscountedTotal&&x.type!=="list"&&x.type!=="object"&&!derived.has(x.name);
      const parentInput=entity.fields.filter(x=>plainField(x,new Set(targets.filter(t=>!t.includes(".")))));
      const childInput=child?.fields.filter(x=>x.name!==details.parentField&&plainField(x,new Set(targets.filter(t=>t.startsWith(rowName+".")).map(t=>t.slice(rowName.length+1)))))??[];
      const matches=(fields:IrField[],m:Model|undefined,extra:string[])=>!!m&&!m.indexer&&
        [...m.properties.keys()].every(n=>extra.includes(n)||fields.some(f=>f.name===n))&&
        fields.every(f=>{const prop=m.properties.get(f.name),actual=prop?field(p,prop):undefined;
          if(!prop)return !f.required||f.default!==undefined;
          return !!actual&&actual.type===f.type&&actual.nullable===f.nullable&&(!prop.optional||!f.required||f.default!==undefined)&&actual.min===f.min&&actual.max===f.max&&
            actual.minLength===f.minLength&&actual.maxLength===f.maxLength&&actual.pattern===f.pattern&&JSON.stringify(actual.decimal)===JSON.stringify(f.decimal)&&
            JSON.stringify((actual.choices??[]).map(c=>c.value))===JSON.stringify((f.choices??[]).map(c=>c.value));});
      const maxRows=rowProp?getMaxItems(p,rowProp):undefined;
      const valid=kind==="create"&&f===undefined&&input===undefined&&!!child&&child!==entity&&!!relation&&
        child.accessVia?.field===relation.name&&relation.reference?.target===entity.name&&relation.required&&!relation.nullable&&
        ["cascade","restrict"].includes(relation.reference.onDelete)&&/^[A-Za-z][A-Za-z0-9_]*$/.test(rowName)&&
        !entity.fields.some(x=>x.name===rowName)&&!!rowProp&&!rowProp.optional&&(getMinItems(p,rowProp)??-1)===1&&
        maxRows!==undefined&&maxRows>=1&&maxRows<=50&&childInput.length>0&&
        matches(parentInput,dto,[rowName])&&matches(childInput,item,[])&&
        !relevant.some(x=>metadata(p,"behavior",x)?.kind==="create"&&metadata(p,"behavior",x)?.entity===child.name)&&
        !["versionedDetails","moveUnits","moveBatch","reserve","debitExact","reverseExact","reverseBatch","audit"].some(k=>metadata(p,k,op))&&
        details.chargeAmountField===undefined&&details.chargeTotalField===undefined;
      if(!valid){
        reject("invalid-create-details",op.name+" creates a document of a shared row with 1–50 lines reached through it, whose request repeats the stored fields the server does not derive",op);
        continue;
      }
      detailConfig={childEntity:child!.name,parentField:String(details.parentField),rowsField:rowName,maxRows:maxRows!};
    }else if(details){
      const child=declared.get(String(details.childEntity));
      const relation=child?.fields.find(x=>x.name===details.parentField);
      const rowName=String(details.rowsField??"");
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      const rowProp=props?.get(rowName);
      const array=rowProp?.type;
      const item=array?.kind==="Model"&&array.indexer?.value.kind==="Model"?
        array.indexer.value:undefined;
      const itemProps=item?.properties;
      const itemized=details.chargeAmountField!==undefined||details.chargeTotalField!==undefined;
      const moneyField=child?.fields.find(x=>x.name===details.chargeAmountField);
      const totalField=entity.fields.find(x=>x.name===details.chargeTotalField);
      const reconOps=ops.filter(candidate=>{
        const b=metadata(p,"behavior",candidate);
        return b?.entity===entity.name&&b.kind==="reconcileExact";
      });
      const recon=reconOps.length===1?metadata(p,"reconcileExact",reconOps[0]):undefined;
      const derivedFields=itemized?new Set([String(details.chargeTotalField),
        String(recon?.openingField),String(recon?.availableField)]):new Set<string>();
      const itemizedSafe=!itemized||(
        typeof details.chargeAmountField==="string"&&
        typeof details.chargeTotalField==="string"&&
        /^[A-Za-z][A-Za-z0-9_]*$/.test(details.chargeAmountField)&&
        /^[A-Za-z][A-Za-z0-9_]*$/.test(details.chargeTotalField)&&
        !versioned&&!!recon&&recon.serverOnly===true&&recon.lifecycle===true&&
        recon.chargeSource===details.chargeTotalField&&
        !!totalField&&totalField.type==="decimal"&&totalField.required&&!totalField.nullable&&
        !!totalField.decimal&&totalField.decimal.min==="0"&&
        !!moneyField&&moneyField.type==="decimal"&&moneyField.required&&!moneyField.nullable&&
        !!moneyField.decimal&&moneyField.decimal.min==="0"&&
        moneyField.decimal.scale===totalField.decimal.scale&&
        moneyField.decimal.precision<=totalField.decimal.precision&&
        !moneyField.computedSum&&!moneyField.computedProduct&&
        !moneyField.computedRoundedProduct&&!moneyField.computedDiscountedTotal&&
        !moneyField.reference&&!totalField.reference&&
        !totalField.computedSum&&!totalField.computedProduct&&
        !totalField.computedRoundedProduct&&!totalField.computedDiscountedTotal&&
        !ops.some(candidate=>{
          const b=metadata(p,"behavior",candidate);
          if(!b)return false;
          return b.entity===child?.name&&
            !["create","get","listPage","queryPage","auditPage","health"].includes(String(b.kind))||
            b.entity===entity.name&&
            (b.kind==="patchTogether"||b.kind==="delete"||
              b.kind==="patchFields"&&derivedFields.has(String(b.field)));
        })
      );
      const reqFields=entity.fields.filter(x=>!x.computedSum&&!x.computedProduct&&
        !x.computedRoundedProduct&&!x.computedDiscountedTotal&&x.initial===undefined&&
        !derivedFields.has(x.name));
      const childFields=child?.fields.filter(x=>x.name!==details.parentField&&
        !x.computedSum&&!x.computedProduct&&!x.computedRoundedProduct&&!x.computedDiscountedTotal);
      const sameField=(a:IrField,b?:ModelProperty)=>{const parsed=b?field(p,b):undefined;
        return !!parsed&&a.type===parsed.type&&a.required===parsed.required&&
          a.nullable===parsed.nullable&&a.min===parsed.min&&a.max===parsed.max&&
          a.minLength===parsed.minLength&&a.maxLength===parsed.maxLength&&
          a.pattern===parsed.pattern&&
          JSON.stringify(a.decimal)===JSON.stringify(parsed.decimal)&&
          JSON.stringify(a.choices)===JSON.stringify(parsed.choices);};
      // Ordinary shared catalog identities may participate in a bounded,
      // non-versioned header/detail create. Keep ownership, tenant and exact
      // ledger composition out of this profile; PostgreSQL enforces every FK.
      const extraReferences=child?.fields.filter(x=>x.reference&&x.name!==details.parentField)??[];
      const secondarySafe=extraReferences.length===0||(
        !versioned&&!itemized&&extraReferences.length<=2&&
        !entity.fields.some(x=>x.ownerManaged||x.readCapability)&&
        !child?.fields.some(x=>x.ownerManaged||x.readCapability)&&
        !ops.some(candidate=>String(metadata(p,"capability",candidate)?.name??"").endsWith(".tenant"))&&
        extraReferences.every(x=>{
          const target=declared.get(x.reference!.target);
          const key=target?.fields.find(f=>f.name===target.publicIdentity);
          return !!target&&target!==entity&&target!==child&&
            !target.fields.some(f=>f.ownerManaged||f.readCapability||f.reference)&&
            !!key&&key.type==="string"&&key.required&&!key.nullable&&key.unique&&
            x.type==="string"&&x.required&&!x.nullable&&
            x.reference?.onDelete==="restrict"&&
            (x.maxLength??255)>=(key.maxLength??255);
        })
      );
      const valid=kind==="create"&&f===undefined&&input===undefined&&
        itemizedSafe&&secondarySafe&&
        /^[A-Za-z][A-Za-z0-9_]*$/.test(rowName)&&
        !!child&&child!==entity&&!!relation&&
        relation.type==="string"&&relation.required&&!relation.nullable&&
        relation.reference?.target===entity.name&&relation.reference?.onDelete==="restrict"&&
        !entity.fields.some(x=>x.name===rowName||x.ownerManaged)&&
        !child.fields.some(x=>x.ownerManaged||x.initial!==undefined)&&
        !!props&&props.size===reqFields.length+1&&
        reqFields.every(x=>sameField(x,props.get(x.name)))&&
        !!rowProp&&!rowProp.optional&&!!itemProps&&
        (getMinItems(p,rowProp)??-1)===1&&(getMaxItems(p,rowProp)??-1)===20&&
        !!childFields&&childFields.length>0&&
        itemProps.size===childFields.length&&
        childFields.every(x=>sameField(x,itemProps.get(x.name)))&&
        !metadata(p,"moveUnits",op)&&!metadata(p,"moveBatch",op)&&
        !metadata(p,"reserve",op)&&!metadata(p,"debitExact",op)&&
        !metadata(p,"reverseExact",op)&&!metadata(p,"reverseBatch",op)&&
        relevant.filter(x=>metadata(p,"behavior",x)?.kind==="create"&&
          metadata(p,"behavior",x)?.entity===entity.name).length===1;
      if(!valid){
        reject("invalid-create-details",op.name+
          " requires @minItems(1) @maxItems(20) typed nested child rows, "+
          " matching DTOs, and required restrict FK from child to parent",op);
        continue;
      }
      detailConfig={childEntity:child!.name,
        parentField:String(details.parentField),rowsField:rowName,maxRows:20,
        ...(itemized?{chargeAmountField:String(details.chargeAmountField),
          chargeTotalField:String(details.chargeTotalField)}:{}),
        ...(versioned?{versioned:true,
          ...(versioned.closeField!==undefined?{closeField:String(versioned.closeField)}:{}),
          ...(versioned.closeState!==undefined?{closeState:String(versioned.closeState)}:{})
        }:{})};
    }
    const movement = metadata(p,"moveUnits",op);
    const multiMovement = metadata(p,"moveBatch",op);
    let batchLegs:{sourceField:string;targetField:string;quantityField:string}[]|undefined;
    if(multiMovement){
      const raw=String(multiMovement.legs??"");
      const parts=raw.split(";");
      const entries=parts.map(triple=>triple.split(","));
      const stock=declared.get(String(multiMovement.stockEntity));
      const available=stock?.fields.find(x=>x.name===multiMovement.availableField);
      const dto=declaredInput(p,op);
      const props=dto?.kind==="Model"?dto.properties:undefined;
      const names=[entity.publicIdentity,...entries.flat()];
      const matched=!!props&&names.every(n=>{
        const original=entity.fields.find(x=>x.name===n);
        const prop=props.get(n);
        const actual=prop?field(p,prop):undefined;
        return !!original&&!!actual&&!prop?.optional&&!actual.nullable&&
          original.type===actual.type&&original.min===actual.min&&
          original.max===actual.max&&original.minLength===actual.minLength&&
          original.maxLength===actual.maxLength&&original.pattern===actual.pattern;
      });
      if(kind!=="create"||f!==undefined||input!==undefined||reservation||movement||
        metadata(p,"reserve",op)||release||metadata(p,"reverseUnits",op)||
        metadata(p,"debitExact",op)||metadata(p,"reverseExact",op)||
        metadata(p,"transition",op)||parts.length<2||parts.length>4||
        entries.some(x=>x.length!==3)||new Set(names).size!==names.length||
        names.some(x=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(x))||
        !stock||stock===entity||stock.fields.some(x=>x.ownerManaged)||
        entity.fields.some(x=>x.ownerManaged)||
        !available||available.type!=="int32"||!available.required||available.nullable||
        available.min!==0||available.max!==undefined&&available.max>2147483647||
        available.reference||available.computedSum||available.computedProduct||
        available.computedRoundedProduct||available.computedDiscountedTotal||
        !matched||entries.some(([from,to,quantity])=>{
          const s=entity.fields.find(x=>x.name===from),t=entity.fields.find(x=>x.name===to);
          const q=entity.fields.find(x=>x.name===quantity);
          return [s,t].some(x=>!x||x.type!=="string"||!x.required||x.nullable||
            x.reference?.target!==stock.name||x.reference.onDelete!=="restrict")||
            !q||q.type!=="int32"||!q.required||q.nullable||(q.min??0)<1;
        })){
        reject("invalid-move-batch",op.name+
          " needs 2–4 unique triples of typed positive quantities and required parent FKs with matching DTO",op);
        continue;
      }
      batchLegs=entries.map(([sourceField,targetField,quantityField])=>
        ({sourceField,targetField,quantityField}));
    }
    const reverseBatchMeta=metadata(p,"reverseBatch",op);
    let reverseBatchLegs:{sourceField:string;targetField:string;quantityField:string}[]|undefined;
    if(reverseBatchMeta){
      const raw=String(reverseBatchMeta.legs??"");
      const triples=raw.split(";").map(v=>v.split(","));
      const stock=declared.get(String(reverseBatchMeta.stockEntity));
      const available=stock?.fields.find(v=>v.name===reverseBatchMeta.availableField);
      const state=entity.fields.find(v=>v.name===f);
      const initial=entity.fields.filter(v=>v.initial!==undefined);
      const trans=metadata(p,"transition",op);
      const creators=relevant.filter(x=>{
        const meta=metadata(p,"behavior",x);
        const batch=metadata(p,"moveBatch",x);
        return meta?.kind==="create"&&meta?.entity===entity.name&&
          batch?.stockEntity===reverseBatchMeta.stockEntity&&
          batch?.availableField===reverseBatchMeta.availableField&&
          batch?.legs===reverseBatchMeta.legs;
      });
      const allReverse=relevant.filter(x=>!!metadata(p,"reverseBatch",x));
      const createInput=(creators[0]?declaredInput(p,creators[0]):undefined);
      const prohibited=relevant.filter(x=>{
        const behavior=metadata(p,"behavior",x);
        return behavior?.entity===entity.name&&(
          !["create","get","listPage","queryPage","auditPage","transition","health"]
            .includes(String(behavior.kind))||
          behavior.kind==="transition"&&x!==op||
          behavior.kind==="create"&&x!==creators[0]);
      });
      const distinct=[entity.publicIdentity,...triples.flat()];
      if(kind!=="transition"||!state||state.type!=="string"||
        !state.required||state.nullable||state.initial!=="posted"||
        initial.length!==1||initial[0]!==state||
        trans?.from!=="posted"||trans?.to!=="reversed"||
        !auditFields||auditFields.length!==1||auditFields[0]!==f||
        creators.length!==1||allReverse.length!==1||prohibited.length>0||
        createInput?.kind!=="Model"||createInput.properties.has(state.name)||
        f===entity.publicIdentity||input!==undefined||release||reservation||
        movement||multiMovement||metadata(p,"reverseUnits",op)||
        metadata(p,"debitExact",op)||metadata(p,"reverseExact",op)||
        !stock||stock===entity||stock.fields.some(v=>v.ownerManaged)||
        entity.fields.some(v=>v.ownerManaged)||
        !available||available.type!=="int32"||available.nullable||
        !available.required||available.min!==0||
        triples.length<2||triples.length>4||
        triples.some(v=>v.length!==3)||new Set(distinct).size!==distinct.length||
        distinct.some(v=>!/^[A-Za-z][A-Za-z0-9_]*$/.test(v))||
        triples.some(([source,target,units])=>{
          const a=entity.fields.find(v=>v.name===source);
          const b=entity.fields.find(v=>v.name===target);
          const c=entity.fields.find(v=>v.name===units);
          return [a,b].some(v=>!v||!v.required||v.nullable||
            v.type!=="string"||v.reference?.target!==stock.name||
            v.reference.onDelete!=="restrict")||
            !c||c.type!=="int32"||!c.required||c.nullable||(c.min??0)<1;
        })){
        reject("invalid-reverse-batch",op.name+
          " requires a unique matching immutable 2–4-leg journal, posted-to-reversed state transition and audit",op);
        continue;
      }
      reverseBatchLegs=triples.map(([sourceField,targetField,quantityField])=>({
        sourceField,targetField,quantityField
      }));
    }
    const reverseMovement = metadata(p,"reverseUnits",op);
    if(reverseMovement){
      const stock=declared.get(String(reverseMovement.stockEntity));
      const available=stock?.fields.find(x=>x.name===reverseMovement.availableField);
      const source=entity.fields.find(x=>x.name===reverseMovement.sourceField);
      const target=entity.fields.find(x=>x.name===reverseMovement.targetField);
      const quantity=entity.fields.find(x=>x.name===reverseMovement.quantityField);
      const state=entity.fields.find(x=>x.name===f);
      const trans=metadata(p,"transition",op);
      const sameRule=(x:any)=>["stockEntity","availableField","sourceField","targetField","quantityField"]
        .every(name=>x?.[name]===reverseMovement[name]);
      const creators=relevant.filter(x=>metadata(p,"behavior",x)?.kind==="create"&&
        metadata(p,"behavior",x)?.entity===entity.name&&sameRule(metadata(p,"moveUnits",x)));
      const creator=creators[0];
      const createDto=(creator?declaredInput(p,creator):undefined);
      const initFields=entity.fields.filter(x=>x.initial!==undefined);
      const invalidOps=relevant.filter(x=>metadata(p,"behavior",x)?.entity===entity.name &&
        !["create","get","listPage","transition","health"].includes(String(metadata(p,"behavior",x)?.kind)));
      const reverseOps=relevant.filter(x=>metadata(p,"reverseUnits",x));
      if(kind!=="transition"||!state||initFields.length!==1||initFields[0]!==state||
        state.type!=="string"||!state.required||state.nullable||state.initial!=="posted"||
        trans?.from!=="posted"||trans?.to!=="reversed"||
        !auditFields||auditFields.length!==1||auditFields[0]!==f||
        !stock||stock===entity||stock.fields.some(x=>x.ownerManaged)||
        entity.fields.some(x=>x.ownerManaged)||!available||
        available.type!=="int32"||!available.required||available.nullable||
        available.min!==0||!source||!target||source===target||
        [source,target].some(x=>x.type!=="string"||!x.required||x.nullable||
          x.reference?.target!==stock.name)||!quantity||quantity.type!=="int32"||
        !quantity.required||quantity.nullable||(quantity.min??0)<1||
        creators.length!==1||reverseOps.length!==1||invalidOps.length>0||
        createDto?.kind!=="Model"||createDto.properties.has(state.name)||
        release||reservation||movement||metadata(p,"debitExact",op)||metadata(p,"reverseExact",op)){
        reject("invalid-reverse-units",op.name+
          " requires a unique reversible move, immutable posted state, audited posted-to-reversed transition and no bypass mutations",op);
        continue;
      }
    }
    // B8: contract-only transfer between two distinct parent records, plus one immutable journal row.
    if(movement){
      const stock=declared.get(String(movement.stockEntity));
      const available=stock?.fields.find(x=>x.name===movement.availableField);
      const source=entity.fields.find(x=>x.name===movement.sourceField);
      const target=entity.fields.find(x=>x.name===movement.targetField);
      const amount=entity.fields.find(x=>x.name===movement.quantityField);
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      const all=[entity.publicIdentity,String(movement.sourceField),String(movement.targetField),
        String(movement.quantityField)];
      const dtoMatches=!!props&&all.every(n=>{
        const prop=props.get(n),original=entity.fields.find(x=>x.name===n);
        const parsed=prop?field(p,prop):undefined;
        return !!original&&!!parsed&&!prop?.optional&&
          parsed.type===original.type&&!parsed.nullable&&
          parsed.min===original.min&&parsed.max===original.max&&
          parsed.minLength===original.minLength&&parsed.maxLength===original.maxLength&&
          parsed.pattern===original.pattern;
      });
      if(kind!=="create"||f!==undefined||input!==undefined||reservation||release||
          metadata(p,"debitExact",op)||metadata(p,"reverseExact",op)||
          metadata(p,"transition",op)||!stock||stock===entity||
          stock.fields.some(x=>x.ownerManaged)||entity.fields.some(x=>x.ownerManaged)||
          !available||available.type!=="int32"||!available.required||available.nullable||
          available.min!==0||available.max!==undefined&&available.max>2147483647||
          available.reference||available.computedSum||available.computedProduct||
          available.computedRoundedProduct||available.computedDiscountedTotal||
          !source||!target||source===target||!amount||
          [source,target].some(x=>x.type!=="string"||!x.required||x.nullable||
            x.reference?.target!==stock.name||x.reference.onDelete!=="restrict")||
          amount.type!=="int32"||!amount.required||amount.nullable||
          (amount.min??-1)<1||!dtoMatches||new Set(all).size!==4){
        reject("invalid-move-units",op.name+" requires two distinct required parent FKs, positive int32 units, matching request DTO and nonnegative unowned stock",op);
        continue;
      }
    }
    const exactDebit = metadata(p,"debitExact",op);
    if(exactDebit){
      const wallet=declared.get(String(exactDebit.stockEntity));
      const balance=wallet?.fields.find(x=>x.name===exactDebit.availableField);
      const reference=entity.fields.find(x=>x.name===exactDebit.referenceField);
      const amount=entity.fields.find(x=>x.name===exactDebit.quantityField);
      const payload=declaredInput(p,op);
      const props=payload?.kind==="Model"?payload.properties:undefined;
      const requestAmount=props?.get(String(exactDebit.quantityField));
      const requestReference=props?.get(String(exactDebit.referenceField));
      const requestId=props?.get(entity.publicIdentity);
      const bound=balance?.decimal,charge=amount?.decimal;
      if(kind!=="create"||f!==undefined||input!==undefined||reservation||release||
        metadata(p,"transition",op)||!wallet||wallet===entity||!balance||!amount||
        balance.type!=="decimal"||amount.type!=="decimal"||!bound||!charge||
        !balance.required||balance.nullable||!amount.required||amount.nullable||
        bound.min!=="0"||charge.min===undefined||decimalUnits(charge.min,charge.scale)===undefined||
        decimalUnits(charge.min,charge.scale)!<=0n||bound.scale!==charge.scale||
        bound.precision<charge.precision||balance.computedProduct||balance.computedRoundedProduct||
        balance.computedDiscountedTotal||balance.computedSum||amount.computedProduct||
        amount.computedRoundedProduct||amount.computedDiscountedTotal||amount.computedSum||
        !reference||reference.reference?.target!==wallet.name||!reference.required||reference.nullable||
        !requestReference||requestReference.optional||typeOfField(requestReference)?.type!=="string"||
        !requestAmount||requestAmount.optional||typeOfField(requestAmount)?.type!=="decimal"||
        !requestId||requestId.optional||typeOfField(requestId)?.type!=="string"){
        reject("invalid-exact-debit",op.name+" requires two required exact decimals with equal scale, positive debit, nonnegative balance, and a required parent FK",op);
        continue;
      }
    }
    if (reservation) {
      if (kind !== "create" || f !== undefined || input !== undefined) {
        reject("reserve-behavior",op.name+" @reserve must annotate a create operation",op);
        continue;
      }
      const stock = declared.get(String(reservation.stockEntity));
      const available = stock?.fields.find(x=>x.name===reservation.availableField);
      const relation = entity.fields.find(x=>x.name===reservation.referenceField);
      const amount = entity.fields.find(x=>x.name===reservation.quantityField);
      const payload = declaredInput(p,op);
      const requestAmount = payload?.kind === "Model" ?
        payload.properties.get(String(reservation.quantityField)) : undefined;
      const requestRelation = payload?.kind === "Model" ?
        payload.properties.get(String(reservation.referenceField)) : undefined;
      const requestIdentity = payload?.kind === "Model" ?
        payload.properties.get(entity.publicIdentity) : undefined;
      if (!stock || stock===entity || !available || available.type!=="int32" ||
          !available.required || available.nullable || (available.min??-1)<0 ||
          !relation || relation.type!=="string" || !relation.reference ||
          relation.reference.target!==stock.name || !relation.required || relation.nullable ||
          !amount || amount.type!=="int32" || !amount.required || amount.nullable ||
          (amount.min??-1)<1 || payload?.kind!=="Model" ||
          !requestAmount || requestAmount.optional || typeOfField(requestAmount)?.type!=="int32" ||
          (getMinValue(p,requestAmount)??-1)<1 || !requestRelation ||
          requestRelation.optional || typeOfField(requestRelation)?.type!=="string" ||
          !requestIdentity || requestIdentity.optional ||
          typeOfField(requestIdentity)?.type!=="string") {
        reject("invalid-reserve",op.name+
          " must bind a required positive reservation amount and FK to a nonnegative stock field, with matching request inputs",op);
        continue;
      }
      // No arbitrary SQL or business expressions: only validated identifiers and integer fields.
    }
    const exactReverse=metadata(p,"reverseExact",op);
    if(exactReverse){
      const state=entity.fields.find(x=>x.name===f);
      const origin=metadata(p,"transition",op);
      if(kind!=="transition"||!state?.initial||origin?.from!==state.initial||
        input!==undefined||release||metadata(p,"reserve",op)||metadata(p,"debitExact",op)||
        !auditFields||auditFields.length!==1||auditFields[0]!==f||
        !Object.values(exactReverse).every(x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]*$/.test(x))){
        reject("invalid-exact-reversal",op.name+" requires a guarded initial-state transition, typed balance binding and state audit",op);
        continue;
      }
    }
    // GEN-5: a typed boolean transition flips a required (or defaulted) non-null
    // boolean between its two literal values; no request body.
    const booleanState=kind==="transition"&&f?entity.fields.find((x)=>x.name===f):undefined;
    if (kind === "transition" && booleanState?.type==="boolean") {
      const trans = metadata(p,"transition",op);
      const from = String(trans?.from), to = String(trans?.to);
      // The state starts at its declared default: a create never supplies it.
      if (booleanState.nullable || booleanState.required || booleanState.default===undefined ||
          !["true","false"].includes(from) || !["true","false"].includes(to) || from===to ||
          input !== undefined || op.parameters.properties.has("input")) {
        reject("invalid-transition",op.name+" must flip a non-null boolean with a declared default between \"true\" and \"false\", without a request body",op);
        continue;
      }
    }else if (kind === "transition") {
      const state = f ? entity.fields.find((x)=>x.name===f) : undefined;
      const trans = metadata(p,"transition",op);
      const from = trans?.from, to = trans?.to;
      const validValue = (value: unknown) => typeof value === "string" &&
        /^[a-z][a-z0-9_-]{0,63}$/.test(value) && value.length > 0 && value.length >= (state?.minLength ?? 1) &&
        value.length <= (state?.maxLength ?? 255);
      if (!state || state.type !== "string" || !state.initial ||
          state.nullable || !state.required || !validValue(from) || !validValue(to) ||
          from === to || input !== undefined || op.parameters.properties.has("input")) {
        reject("invalid-transition",op.name+" must declare @transition(from,to) on an @initial string field, without a request body",op);
        continue;
      }
    }
    if (kind === "patchFields" && entity.fields.find((x)=>x.name===f)?.initial !== undefined) {
      reject("state-bypass",op.name+" cannot patch an @initial state field; use @transition",op);continue;
    }
    if (metadata(p,"transition",op) && kind !== "transition") {
      reject("orphan-transition",op.name+" uses @transition without transition behavior",op);continue;
    }
    if (kind === "atomicIncrement" || kind === "patchFields"&&!genericEdit) {
      const outer = declaredInput(p,op);
      const payload=outer;
      if (payload?.kind !== "Model" || !payload.properties.has(input!)) {
        reject("behavior-input",op.name+" input field "+ input +" not found in request model",op);
        continue;
      }
      const value = payload.properties.get(input!)!;
      if(kind==="patchFields"&&auditFields){
        const old=payload.properties.get("expected");
        const parsed=old?field(p,old):undefined;
        const incoming=field(p,value);
        const target=entity.fields.find(x=>x.name===f);
        const scalarMatch=(v:IrField|undefined|null)=>!!v&&!!target&&
          v.type===target.type&&v.nullable===target.nullable&&
          (target.type==="string"?
            v.minLength===target.minLength&&v.maxLength===target.maxLength&&
            v.pattern===target.pattern:
            v.min===target.min&&v.max===target.max);
        if(payload.properties.size!==2||!old||old.optional||value.optional||
          !target||!["string","int32"].includes(target.type)||
          target.reference||target.initial!==undefined||
          (target.nullable?target.type!=="string":!target.required)||
          target.ownerManaged||target.choices||target.computedSum||
          target.computedProduct||target.computedRoundedProduct||target.computedDiscountedTotal||
          (target.type==="int32"&&((target.min??0)<1||
            (target.max??2147483647)>1000000000))||
          !scalarMatch(incoming)||!scalarMatch(parsed)||
          incoming?.choices!==undefined||parsed?.choices!==undefined){
          reject("invalid-audited-patch",op.name+
            " needs string (optionally nullable) or required positive bounded int32 plus matching required expected value",op);
          continue;
        }
      }
      if (kind === "atomicIncrement" &&
        (typeOfField(value)?.type !== "int32" || (getMinValue(p,value) ?? -1) < 1)) {
        reject("increment-input",op.name+" amount must be positive int32",op);continue;
      }
    }
    if(kind==="reassignReference"){
      const relation=f?entity.fields.find(x=>x.name===f):undefined;
      const payload=declaredInput(p,op);
      const expected=payload?.kind==="Model"?payload.properties.get("expected"):undefined;
      const target=payload?.kind==="Model"?payload.properties.get(input??""):undefined;
      if(!relation?.reference||relation.type!=="string"||!relation.required||relation.nullable||
          f===entity.publicIdentity||input!==f||relation.initial!==undefined||
          payload?.kind!=="Model"||payload.properties.size!==2||!expected||!target||
          expected.optional||target.optional||typeOfField(expected)?.type!=="string"||
          typeOfField(target)?.type!=="string"||!auditFields||
          auditFields.length!==1||auditFields[0]!==f||
          metadata(p,"transition",op)||metadata(p,"reserve",op)||metadata(p,"release",op)){
        reject("invalid-reference-reassignment",op.name+
          " requires an existing required FK, one audited field and a body with required expected/current FK values",op);
        continue;
      }
    }
    const projectedFilterProperties=[...op.parameters.properties.values()].filter(prop=>metadata(p,"queryFilter",prop));
    const projectedFilterProfile=kind==="listPage"&&cap.name==="public"&&!!responseMapping&&projectedFilterProperties.length>0;
    const projectedSort=kind==="listPage"&&cap.name==="public"&&responseMapping?metadata(p,"queryOrder",op):undefined;
    if(projectedSort&&responseMapping){
      const column=entity.fields.find(x=>x.name===projectedSort.field);
      const direction=projectedSort.direction;
      if(!column||!responseMapping.fields.includes(column.name)||!column.required||column.nullable||
         column.reference||column.ownerManaged||column.readCapability||(direction!=="asc"&&direction!=="desc")){
        reject("projected-query-order",op.name+" requires asc or desc on a published required non-null root scalar",op);continue;
      }
      responseMapping.sort={field:column.name,direction};
    }
    if(projectedFilterProfile&&responseMapping){
      const filters:NonNullable<NonNullable<IrOperation["responseMapping"]>["filters"]>=[];
      const safeFilter=(v:string)=>/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v)&&!["constructor","prototype","limit","offset"].includes(v);
      for(const prop of projectedFilterProperties){
        const meta=metadata(p,"queryFilter",prop),path=String(meta?.path??""),segments=path.split(".");
        const rel=responseMapping.related,col=responseMapping.collection,through=responseMapping.through;
        const projection=[rel,col,through].find(x=>x?.name===segments[0]);
        const target=projection&&projection===rel&&rel?declared.get(entity.fields.find(f=>f.name===rel.reference)?.reference?.target??""):
          projection&&projection===col&&col?declared.get(col.child):projection&&projection===through&&through?declared.get(declared.get(through.link)?.fields.find(f=>f.name===through.targetReference)?.reference?.target??""):undefined;
        const tags=entity.resourceTags,membership=entity.resourceMembership;
        const tagFilter=!!tags&&segments.length===1&&segments[0]===tags.name;
        const account=rel?declared.get(entity.fields.find(f=>f.name===rel.reference)?.reference?.target??""):undefined;
        const memberFilter=!!membership&&segments.length===2&&segments[0]===membership.relation&&account?.account?.identityMode==="generated"&&rel?.fields.includes(segments[1]);
        const memberField=memberFilter?account?.fields.find(f=>f.name===segments[1]&&f.unique&&f.name!==account?.publicIdentity&&f.name!==account?.account?.login):undefined;
        const actual=tagFilter?{type:"string",required:true,nullable:false,reference:undefined,readCapability:undefined,ownerManaged:false}:memberFilter?memberField:segments.length===1&&responseMapping.fields.includes(segments[0])?entity.fields.find(f=>f.name===segments[0]):
          projection&&projection===through&&(through?.mode==="scalar"||through?.mode==="scalarAll")?segments.length===1?target?.fields.find(f=>f.name===through.fields[0]):undefined:
          segments.length===2&&projection&&projection.fields.includes(segments[1])?target?.fields.find(f=>f.name===segments[1]):undefined;
        const minLength=getMinLength(p,prop),maxLength=getMaxLength(p,prop);
        if(!safeFilter(prop.name)||!prop.optional||meta?.operator!=="eq"||meta?.group!==undefined||!actual||actual.type!=="string"||actual.nullable||!actual.required||actual.reference||actual.readCapability||actual.ownerManaged||
          typeOfField(prop)?.type!=="string"||typeOfField(prop)?.nullable||getPattern(p,prop)!==undefined||
          minLength===undefined||maxLength===undefined||!Number.isInteger(minLength)||!Number.isInteger(maxLength)||minLength<1||maxLength>256||minLength>maxLength||(tagFilter&&maxLength>tags!.maxLength)||(memberFilter&&maxLength>(memberField?.maxLength??255))){
          reject("projected-query-filter",op.name+"."+prop.name+" requires optional bounded exact equality on an explicitly projected string",op);
          break;
        }
        filters.push({parameter:prop.name,path,operator:"eq",minLength,maxLength});
      }
      if(filters.length!==projectedFilterProperties.length||filters.length>8){
        reject("projected-query-shape",op.name+" requires 1–8 bounded filters",op);continue;
      }
      responseMapping.filters=filters.sort((a,b)=>a.parameter.localeCompare(b.parameter,"en"));
    }
    if(kind!=="queryPage"&&!projectedFilterProfile&&((!projectedSort&&metadata(p,"queryOrder",op))||
       [...op.parameters.properties.values()].some(prop=>metadata(p,"queryFilter",prop)||metadata(p,"querySort",prop)))){
      reject("orphan-query-decorator",op.name+" applies query decorators to a non-query operation",op);
      continue;
    }
    // GEN-3: declared transport forms. They change only the successful wire;
    // the behaviour, its guards, authorization and error responses stay as
    // in the canonical form, so no compatibility shape can widen access.
    let wire:IrOperation["wire"];
    // F1: a declared HTTP binding is checked as its canonical form and served
    // as declared (see declaredBinding); the IR records both.
    const [http0raw]=getHttpOperation(p,op);
    const binding=declaredBinding(kind,http0raw);
    if(binding)bindings.set(op.name,binding);
    const http0=binding?{...http0raw,verb:binding.canonical}:http0raw;
    const statuses0=http0.responses.map(r=>r.statusCodes).filter((x):x is number=>typeof x==="number");
    {
      const roleOf=(prop:ModelProperty)=>metadata(p,"pageRole",prop) as {role?:unknown;base?:unknown}|undefined;
      const okBody=modelOfType(http0.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type);
      const params=[...op.parameters.properties.values()];
      const paramRoles=params.filter(x=>roleOf(x));
      const bodyRoles=okBody?[...okBody.properties.values()].filter(x=>roleOf(x)):[];
      if(paramRoles.length||bodyRoles.length){
        const pageKind=kind==="listPage"||kind==="queryPage";
        const one=(list:ModelProperty[],role:string)=>{const found=list.filter(x=>roleOf(x)?.role===role);return found.length===1?found[0]:undefined;};
        const query=(prop:ModelProperty|undefined)=>!!prop&&http0.parameters.parameters.some(x=>x.type==="query"&&x.param===prop);
        const int=(prop:ModelProperty|undefined)=>!!prop&&typeOfField(prop)?.type==="int32"&&!typeOfField(prop)?.nullable;
        const index=one(params,"index"),size=one(params,"size");
        const base=index?roleOf(index)?.base??0:undefined;
        const indexMin=index?getMinValue(p,index):undefined,indexMax=index?getMaxValue(p,index):undefined;
        const sizeMin=size?getMinValue(p,size):undefined,sizeMax=size?getMaxValue(p,size):undefined;
        const indexDefault=index?declaredDefault(index):undefined,sizeDefault=size?declaredDefault(size):undefined;
        const responseRoles=["items","index","size","total","pages","first","last"];
        const items=okBody?one([...okBody.properties.values()],"items"):undefined;
        const row=items?.type.kind==="Model"?items.type.indexer?.value:undefined;
        const named=(role:string)=>okBody?one([...okBody.properties.values()],role)?.name:undefined;
        const bad=!pageKind||responseMapping!==undefined||paramRoles.length!==2||!index||!size||
          params.some(x=>x.name==="limit"||x.name==="offset")||(kind==="listPage"&&params.length!==2)||
          !query(index)||!query(size)||!index.optional||!size.optional||!int(index)||!int(size)||
          (base!==0&&base!==1)||roleOf(size)?.base!==undefined||
          indexMin!==base||!Number.isInteger(indexMax)||indexMax!<base!||indexDefault!==base||
          !Number.isInteger(sizeMin)||!Number.isInteger(sizeMax)||sizeMin!<1||sizeMax!>100||sizeMin!>sizeMax!||
          typeof sizeDefault!=="number"||!Number.isInteger(sizeDefault)||sizeDefault<sizeMin!||sizeDefault>sizeMax!||
          (indexMax!-base!)*sizeMax!>1000000||
          !okBody||okBody.properties.size!==bodyRoles.length||!items||items.optional||!named("total")||row?.kind!=="Model"||row.name!==entity.name||
          bodyRoles.some(x=>{const r=roleOf(x);return typeof r?.role!=="string"||!responseRoles.includes(r.role)||r.base!==undefined||x.optional||
            bodyRoles.filter(y=>roleOf(y)?.role===r.role).length!==1||
            (r.role==="items"?false:["first","last"].includes(r.role)?typeOfField(x)?.type!=="boolean"||!!typeOfField(x)?.nullable:!int(x));});
        if(bad){
          reject("invalid-page-wire",op.name+" page/size transport requires a listPage or queryPage with optional int32 query parameters \"index\" (min = its base 0 or 1, default = base, bounded max) and \"size\" (1..100 bounds, default inside), no limit/offset, at most 1000000 rows reachable, and a 200 body whose every property has one distinct role: required items of the entity, a required int32 total, and optional roles int32 index/size/pages or boolean first/last",op);
          continue;
        }
        wire={page:{index:index!.name,size:size!.name,base:base as 0|1,indexMax:indexMax!,sizeMin:sizeMin!,sizeMax:sizeMax!,sizeDefault:sizeDefault as number,items:items!.name,
          ...Object.fromEntries((["index","size","total","pages","first","last"] as const).map(r=>[r==="index"?"number":r==="size"?"sizeField":r,named(r)]).filter(([,v])=>v!==undefined))}};
      }
    }
    if(kind==="delete"&&statuses0.includes(200)){
      const reply=modelOfType(http0.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type);
      const literals=reply?[...reply.properties.values()]:[];
      const literal=(t:Type)=>t.kind==="String"||t.kind==="Boolean"||t.kind==="Number";
      if(statuses0.includes(204)||literals.length<1||literals.length>8||literals.some(x=>x.optional||!literal(x.type)||!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(x.name))){
        reject("invalid-delete-acknowledgment",op.name+" answers either 204 without a body or 200 with one to eight required constant literal properties",op);
        continue;
      }
      wire={...wire,acknowledgment:Object.fromEntries(literals.map(x=>[x.name,(x.type as unknown as {value:string|number|boolean}).value]))};
    }
    if((kind==="patchFields"||kind==="patchTogether")&&http0.verb==="put"&&!(kind==="patchFields"&&metadata(p,"editFields",op))){
      const body=modelOfType(http0.parameters.body?.type);
      if(!body||!body.properties.size||[...body.properties.values()].some(x=>x.optional)){
        reject("invalid-replacement",op.name+" may use PUT only when its body requires every edited field",op);
        continue;
      }
      wire={...wire,replacement:true};
    }
    // GEN-4: a path parameter may name the parent row through a required
    // restrict reference of the entity, by the parent's identity or another
    // unique field of it on a collection read. It comes first in the path; a keyed operation also
    // names its own row. Whole-contract conditions (immutable reference,
    // identities never reused, parent read authority) are checked once all
    // operations are known.
    const parentProps=[...op.parameters.properties.values()].filter(x=>metadata(p,"parentPath",x));
    if(parentProps.length){
      const prop=parentProps[0],meta=metadata(p,"parentPath",prop);
      const fk=entity.fields.find(x=>x.name===String(meta?.field??""));
      const parent=fk?.reference?declared.get(fk.reference.target):undefined;
      const key=parent?.fields.find(x=>x.name===String(meta?.key??parent.publicIdentity));
      const names=[...http0.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const keyed=["get","patchFields","transition","delete"].includes(kind);
      const bound=http0.parameters.parameters.some(x=>x.type==="path"&&x.name===prop.name&&x.param===prop);
      const type=typeOfField(prop);
      if(parentProps.length!==1||!["create","get","patchFields","transition","delete","queryPage"].includes(kind)||
         entity.account||entity.resourceAlias||entity.fields.some(x=>x.readCapability||x.ownerManaged&&(x.ownerScope!=="writes"||x.reference))||
         !fk?.reference||fk.reference.onDelete!=="restrict"||!fk.required||fk.nullable||fk.name===entity.publicIdentity||
         !parent||parent.account||parent.resourceAlias||parent.name===entity.name||parent.fields.some(x=>x.readCapability||x.ownerManaged&&(x.ownerScope!=="writes"||x.reference))||
         !key||!(key.name===parent.publicIdentity||key.unique&&kind==="queryPage")||key.nullable||!key.required&&key.name!==parent.publicIdentity||
         !["string","int32"].includes(key.type)||!bound||prop.optional||type?.type!==key.type||type.nullable||
         !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(prop.name)||names[0]!==prop.name||names.length!==(keyed?2:1)||
         op.parameters.properties.has(fk.name)&&fk.name!==prop.name){
        reject("invalid-parent-path",op.name+" "+prop.name+" must be the first path parameter of a create, get, edit, transition, delete or queryPage and name the parent through a required restrict reference, by its identity (or, on a queryPage, a unique required field) of the same type",op);
        continue;
      }
      wire={...wire,parent:{parameter:prop.name,field:fk.name,key:key.name}};
    }
    // GEN-3: a plain read, edit, transition or delete addresses its row by its
    // one path parameter. The name is free: a parameter named otherwise than
    // the public identity, of the same type, is bound to it explicitly and both
    // runtimes read the declared name. Any other mismatch stays refused.
    if(["get","patchFields","patchTogether","transition","delete"].includes(kind)&&!entity.account&&!entity.resourceAlias){
      const names=[...http0.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).filter(x=>x!==wire?.parent?.parameter);
      if(names.length===1&&names[0]!==entity.publicIdentity){
        const param=op.parameters.properties.get(names[0]),id=entity.fields.find(x=>x.name===entity.publicIdentity);
        const bound=http0.parameters.parameters.some(x=>x.type==="path"&&x.name===names[0]&&x.param===param);
        const type=param&&!param.optional&&bound?typeOfField(param)?.type:undefined;
        if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(names[0])||!id||!["string","int32"].includes(id.type)||type!==id.type||
           op.parameters.properties.has(entity.publicIdentity)){
          reject("invalid-path-binding",op.name+" path parameter "+names[0]+" must have the type of "+entity.name+"."+entity.publicIdentity+" to address the row",op);
          continue;
        }
        wire={...wire,pathIdentity:names[0]};
      }
    }
    let queryFilters: NonNullable<IrOperation["behavior"]["filters"]>|undefined;
    let querySort: {field:string;direction:"asc"|"desc"}|undefined;
    let querySortable: {parameter:string;fields:string[]}|undefined;
    if(kind==="queryPage"){
      const sort=metadata(p,"queryOrder",op);
      const sortField=entity.fields.find(x=>x.name===sort?.field);
      const filterProperties=[...op.parameters.properties.values()].filter(x=>!!metadata(p,"queryFilter",x));
      const linkProperties=[...op.parameters.properties.values()].filter(x=>!!metadata(p,"linkFilter",x));
      const sortProperties=[...op.parameters.properties.values()].filter(x=>!!metadata(p,"querySort",x));
      const paging=wire?.page?[wire.page.index,wire.page.size]:["limit","offset"];
      const allowed=new Set([...paging,...filterProperties.map(x=>x.name),...linkProperties.map(x=>x.name),
        ...sortProperties.map(x=>x.name),...(wire?.parent?[wire.parent.parameter]:[])]);
      const pathNames=[...http0.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(f!==undefined||input!==undefined||auditMeta||reservation||release||
         metadata(p,"transition",op)||op.parameters.properties.has("input")||
         !sortField||!["asc","desc"].includes(String(sort?.direction))||
         !(filterProperties.length+linkProperties.length+(wire?.parent?1:0))||filterProperties.length+linkProperties.length>10||
         paging.some(x=>!op.parameters.properties.has(x))||
         [...op.parameters.properties.keys()].some(key=>!allowed.has(key))||
         filterProperties.some(prop=>!prop.optional||metadata(p,"parentPath",prop)||metadata(p,"querySort",prop))||
         sortProperties.length>1||sortProperties.some(prop=>!prop.optional||metadata(p,"linkFilter",prop)||metadata(p,"parentPath",prop))||
         linkProperties.some(prop=>metadata(p,"queryFilter",prop)||metadata(p,"parentPath",prop))||
         pathNames.length>1||pathNames.some(n=>n!==wire?.parent?.parameter&&!linkProperties.some(x=>x.name===n&&!x.optional))){
        reject("query-shape",op.name+" must be read-only, sorted and bind 1–10 optional typed query filters",op);
        continue;
      }
      queryFilters=[];
      for(const prop of filterProperties){
        const meta=metadata(p,"queryFilter",prop);
        const segments=String(meta?.path??"").split(".");
        const operator=String(meta?.operator??"");
        const group=meta?.group===undefined?undefined:String(meta.group);
        const via=segments.length===2?entity.fields.find(x=>x.name===segments[0]):undefined;
        const target=via?.reference?declared.get(via.reference.target):undefined;
        const actual=(segments.length===1?entity:target)?.fields.find(x=>x.name===segments.at(-1));
        // F2: "in" takes a list of the field's values; "isNull" a boolean.
        const listed=operator==="in"&&prop.type.kind==="Model"&&prop.type.name==="Array"&&prop.type.indexer?.value?
          typeOfField({...prop,type:prop.type.indexer.value} as ModelProperty):undefined;
        const propertyType=operator==="in"?listed:typeOfField(prop);
        // F2: "has" keeps rows whose reference list names the given item.
        const has=operator==="has"&&actual?.type==="list"&&!!actual.referenceList&&segments.length===1;
        const wantType=operator==="isNull"?"boolean":has?actual!.items!.type:actual?.type;
        const allowedFor=(t:string)=>has||({eq:["string","int32","utcDateTime","boolean"],ne:["string","int32","boolean"],
          gte:["int32","utcDateTime"],lte:["int32","utcDateTime"],contains:["string"],in:["string","int32"],
          isNull:["string","int32","utcDateTime","boolean"]} as Record<string,string[]>)[operator]?.includes(t);
        if(segments.length>2||!actual||
           (segments.length===2&&(!via?.reference||!target))||
           propertyType?.type!==wantType||propertyType?.nullable||!allowedFor(actual.type)||
           (operator==="isNull"&&actual.required&&!actual.nullable)||
           (group!==undefined&&(!/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(group)))){
          reject("query-filter",op.name+"."+prop.name+" is not a typed, whitelisted local/one-hop FK filter",op);
          break;
        }
        // F4: a declared default applies when the parameter is absent (an "eq"
        // filter of a boolean, a whole number or a text choice).
        const dv=(prop as {defaultValue?:{valueKind?:string;value?:unknown}}).defaultValue;
        let fallback:string|undefined;
        if(dv!==undefined){
          const v=dv.valueKind==="BooleanValue"||dv.valueKind==="StringValue"?dv.value:dv.valueKind==="NumericValue"?Number((dv.value as {asNumber?:()=>number})?.asNumber?.()):undefined;
          if(operator!=="eq"||group!==undefined||!(typeof v==="boolean"&&actual.type==="boolean"||typeof v==="string"&&actual.type==="string"||Number.isInteger(v)&&actual.type==="int32")){
            reject("query-filter",op.name+"."+prop.name+" may default only as an ungrouped eq filter of its field's type",op);
            break;
          }
          fallback=String(v);
        }
        queryFilters.push({parameter:prop.name,field:actual.name,
          ...(via?{via:via.name}:{}),operator:operator as "eq"|"ne"|"gte"|"lte"|"contains"|"in"|"isNull"|"has",type:has?actual.items!.type:actual.type,
          ...(group!==undefined?{group}:{}),...(fallback!==undefined?{default:fallback}:{})});
      }
      if(queryFilters.length!==filterProperties.length)continue;
      // F2: a group combines at least two filters.
      const groups=new Map<string,number>();
      for(const x of queryFilters)if(x.group)groups.set(x.group,(groups.get(x.group)??0)+1);
      if([...groups.values()].some(n=>n<2)){
        reject("query-filter-group",op.name+" names a filter group with a single filter",op);
        continue;
      }
      // GEN-4: link filters relate the listed rows to another entity through a
      // link entity with one required restrict reference to each.
      for(const prop of linkProperties){
        const meta=metadata(p,"linkFilter",prop);
        const link=declared.get(String(meta?.link??""));
        const source=link?.fields.find(x=>x.name===String(meta?.source??""));
        const target=link?.fields.find(x=>x.name===String(meta?.target??""));
        const other=target?.reference?declared.get(target.reference.target):undefined;
        const key=other?.fields.find(x=>x.name===String(meta?.key??other.publicIdentity));
        const type=typeOfField(prop);
        const onPath=pathNames.includes(prop.name);
        const bound=!onPath||http0.parameters.parameters.some(x=>x.type==="path"&&x.name===prop.name&&x.param===prop);
        const restrict=(x:IrField|undefined)=>!!x?.reference&&x.reference.onDelete==="restrict"&&x.required&&!x.nullable;
        if(!link||link===entity||link.account||link.resourceAlias||link.fields.some(x=>x.ownerManaged||x.readCapability)||
           !restrict(source)||source!.reference!.target!==entity.name||!restrict(target)||target===source||
           !other||other.account||other.resourceAlias||other.fields.some(x=>x.ownerManaged||x.readCapability)||
           !key||!(key.name===other.publicIdentity||key.unique)||key.nullable||!["string","int32"].includes(key.type)||
           type?.type!==key.type||type.nullable||!bound||onPath===prop.optional||
           !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(prop.name)){
          reject("invalid-link-filter",op.name+"."+prop.name+" must relate "+entity.name+" to another entity through a link entity with one required restrict reference to each, by the other entity's identity or a unique field of the same type",op);
          break;
        }
        queryFilters.push({parameter:prop.name,field:key.name,operator:"eq",type:key.type,
          link:{entity:link.name,source:source!.name,target:target!.name},...(onPath?{path:true as const}:{})});
      }
      if(queryFilters.length!==filterProperties.length+linkProperties.length)continue;
      querySort={field:sortField.name,direction:sort?.direction as "asc"|"desc"};
      if(sortProperties.length){
        const prop=sortProperties[0];
        const names=String(metadata(p,"querySort",prop)?.fields??"").split(",").map(x=>x.trim());
        const t=typeOfField(prop);
        if(t?.type!=="string"||t.nullable||names.length<1||names.length>8||new Set(names).size!==names.length||
           names.some(n=>{const x=entity.fields.find(f=>f.name===n);return !x||!["string","int32","utcDateTime","boolean","decimal"].includes(x.type)||x.readCapability||x.ownerManaged;})){
          reject("query-sort",op.name+"."+prop.name+" must be an optional string choosing among 1–8 distinct scalar fields of "+entity.name,op);
          continue;
        }
        querySortable={parameter:prop.name,fields:names};
      }
    }
    if(kind==="auditPage"){
      if(f!==undefined||input!==undefined||op.parameters.properties.has("input")||
         metadata(p,"transition",op)||metadata(p,"reserve",op)||
         metadata(p,"release",op)||auditMeta){
        reject("audit-query-shape",op.name+" must be a read-only auditPage without mutation metadata",op);
        continue;
      }
    }
    const [httpDeclared, diagnostics] = getHttpOperation(p,op);
    if (diagnostics.length) {
      reject("http",op.name+" has invalid TypeSpec HTTP binding",op);continue;
    }
    const http=binding?{...httpDeclared,verb:binding.canonical}:httpDeclared;
    const statuses = http.responses.map((x)=>x.statusCodes).filter(
      (x):x is number => typeof x === "number").map(x=>binding?.success===x?201:x).sort((a,b)=>a-b);
    if (!statuses.some((x)=>x>=200 && x<300)) {
      reject("http-status",op.name+" is missing a success status",op);continue;
    }
    if(kind==="lookupExactAdjustment"){
      const writers=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.kind==="adjustExact"&&
        metadata(p,"behavior",candidate)?.entity===entity.name);
      const writer=writers.length===1?writers[0]:undefined;
      const writerPath=writer?getHttpOperation(p,writer)[0]?.path:undefined;
      const journal=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.kind==="reconcileExact"&&
        metadata(p,"behavior",candidate)?.entity===entity.name&&
        metadata(p,"reconcileExact",candidate)?.adjustmentJournal===true);
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const params=[...op.parameters.properties.keys()];
      if(!writer||journal.length!==1||
        metadata(p,"capability",writer)?.name!==cap.name||cap.name==="public"||
        relevant.filter(candidate=>metadata(p,"behavior",candidate)?.kind==="lookupExactAdjustment"&&
          metadata(p,"behavior",candidate)?.entity===entity.name).length!==1||
        http.verb!=="get"||http.parameters.body!==undefined||
        http.path!==writerPath+"/{adjustmentId}"||
        keys.join(",")!==entity.publicIdentity+",adjustmentId"||
        params.length!==2||!params.includes(entity.publicIdentity)||!params.includes("adjustmentId")||
        ![200,400,401,403,404].every(code=>statuses.includes(code))||
        f!==undefined||input!==undefined||auditMeta||metadata(p,"transition",op)||
        metadata(p,"debitExact",op)||metadata(p,"reverseExact",op)){
        reject("invalid-exact-adjustment-lookup",op.name+
          " requires bounded authenticated GET of the immutable journal with adjustment authority",op);
        continue;
      }
    }
    if(kind==="adjustExact"){
      const recons=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.kind==="reconcileExact"&&
        metadata(p,"behavior",candidate)?.entity===entity.name);
      const ledger=recons.length===1?metadata(p,"reconcileExact",recons[0]):undefined;
      const creators=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.kind==="create"&&
        metadata(p,"behavior",candidate)?.entity===entity.name&&
        !!metadata(p,"createDetails",candidate)?.chargeAmountField);
      const detail=creators.length===1?metadata(p,"createDetails",creators[0]):undefined;
      const charge=entity.fields.find(x=>x.name===detail?.chargeTotalField);
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      const id=props?.get("adjustmentId"),delta=props?.get("delta"),reason=props?.get("reason");
      const expectedDecimalNames=["expectedOpening","expectedAvailable","expectedReversedTotal"];
      const expectedDecimalValid=expectedDecimalNames.every(name=>{
        const prop=props?.get(name);
        if(!prop||prop.optional)return false;
        const value=field(p,prop),wire=getEncode(p,prop);
        return value?.type==="decimal"&&value.decimal?.precision===charge?.decimal?.precision&&
          value.decimal?.scale===charge?.decimal?.scale&&
          value.decimal?.min==="0.00"&&value.decimal?.max===charge?.decimal?.max&&
          wire?.type.name==="string"&&wire.encoding===undefined;
      });
      const countFields:[string,number][]=[["expectedPostingCount",16],["expectedAdjustmentCount",3]];
      const expectedCountValid=countFields.every(([name,max])=>{
        const prop=props?.get(name);
        return !!prop&&!prop.optional&&typeOfField(prop)?.type==="string"&&
          getMinLength(p,prop)===1&&getMaxLength(p,prop)===max;
      });
      const exact=delta?field(p,delta):undefined;
      const encoding=delta?getEncode(p,delta):undefined;
      const roles=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.entity===entity.name&&
        ["create","get","auditPage"].includes(String(metadata(p,"behavior",candidate)?.kind)))
        .map(candidate=>metadata(p,"capability",candidate)?.name);
      const count=relevant.filter(candidate=>
        metadata(p,"behavior",candidate)?.entity===entity.name&&
        metadata(p,"behavior",candidate)?.kind==="adjustExact").length;
      if(!ledger||ledger.adjustmentJournal!==true||!detail||creators.length!==1||
        detail.chargeTotalField!==ledger.chargeSource||!charge?.decimal?.max||
        count!==1||cap.name==="public"||roles.includes(cap.name)||
        http.verb!=="post"||http.parameters.body?.bodyKind!=="single"||
        !http.path.endsWith("/{"+entity.publicIdentity+"}/adjustments")||
        [...http.path.matchAll(/\{([^}]+)\}/g)].length!==1||
        ![201,400,401,403,404,409].every(x=>statuses.includes(x))||
        !props||props.size!==8||!expectedDecimalValid||!expectedCountValid||
        !id||id.optional||typeOfField(id)?.type!=="string"||
        getMinLength(p,id)!==8||getMaxLength(p,id)!==64||
        !reason||reason.optional||typeOfField(reason)?.type!=="string"||
        getMinLength(p,reason)!==12||getMaxLength(p,reason)!==240||
        !delta||delta.optional||exact?.type!=="decimal"||!exact.decimal||
        exact.decimal.precision!==charge.decimal.precision||
        exact.decimal.scale!==charge.decimal.scale||
        exact.decimal.min!=="-"+charge.decimal.max||
        exact.decimal.max!==charge.decimal.max||
        encoding?.type.name!=="string"||encoding.encoding!==undefined||
        f!==undefined||input!==undefined||auditMeta||metadata(p,"transition",op)||
        metadata(p,"reserve",op)||metadata(p,"debitExact",op)||
        metadata(p,"reverseExact",op)||metadata(p,"release",op)){
        reject("invalid-exact-adjustment",op.name+
          " requires reviewed itemized journal, independent capability and strict signed DTO",op);
        continue;
      }
    }
    if(details&&(http.verb!=="post"||http.parameters.body?.bodyKind!=="single"||
      ![201,400,401,403,409].every(x=>statuses.includes(x)))){
      reject("create-details-http",op.name+" requires POST JSON with 201/400/401/403/409",op);
      continue;
    }
    if(kind==="queryPage" && (http.verb!=="get"||http.parameters.body!==undefined||
         (http.path.includes("{")&&!(wire?.parent||queryFilters?.some(x=>x.path)))||!statuses.includes(200)||!statuses.includes(400)||
         (http.path.includes("{")&&!statuses.includes(404)))){
      reject("query-http",op.name+" must be bounded GET with 200/400 (and 404 for a parent or link path key) and no body or other path keys",op);
      continue;
    }
    if(kind==="inboxPage"||kind==="ackNotification"){
      const read=kind==="inboxPage";
      const allowed=read?["limit","offset"]:["notificationId"];
      const params=[...op.parameters.properties.keys()];
      const expected="/api/notifications/"+entity.name.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+
        (read?"":"/{notificationId}/ack");
      if(!entity.recipientIdentity||f||input||Object.keys(behavior).some(k=>!["kind","entity","field","input"].includes(k))||
         auditMeta||reservation||release||metadata(p,"transition",op)||metadata(p,"queryOrder",op)||
         http.parameters.body||http.verb!==(read?"get":"post")||http.path!==expected||
         params.length!==allowed.length||params.some(k=>!allowed.includes(k))||
         ![200,400,401,403,...(read?[]:[404])].every(code=>statuses.includes(code))){
        reject("recipient-inbox-shape",op.name+" requires explicit recipient identity and bounded inbox/ack HTTP binding",op);continue;
      }
    }
    if(kind==="auditPage"){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const allowedParams=new Set(["limit","offset",entity.publicIdentity]);
      if(http.verb!=="get"||http.parameters.body!==undefined||
         !statuses.includes(200)||!statuses.includes(400)||!statuses.includes(404)||
         keys.length!==1||keys[0]!==entity.publicIdentity||
         [...op.parameters.properties.keys()].some(x=>!allowedParams.has(x))||
         !op.parameters.properties.has("limit")||!op.parameters.properties.has("offset")){
        reject("audit-query-http",op.name+" requires bounded GET audit page, identity path, 200/400/404 and no body",op);continue;
      }
    }
    if(kind==="reassignReference" && (http.verb!=="patch"||
        http.parameters.body?.bodyKind!=="single"||
        ![200,400,404,409].every(status=>statuses.includes(status))||
        [...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]).join(",")!==entity.publicIdentity)){
      reject("reassign-http",op.name+" requires PATCH by identity, a JSON body and 200/400/404/409 responses",op);
      continue;
    }
    if(kind==="reconcileExact"){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const lifecycle=metadata(p,"reconcileExact",op)?.lifecycle===true;
      const preview=metadata(p,"reconcileExact",op)?.adjustmentPreview===true;
      const names=["openingBalance","available","postedTotal","reversedTotal","expectedAvailable","difference","postingCount","balanced",
        ...(lifecycle?["coverageState"]:[]),
        ...(preview?["adjustmentPreviewEligible","maxSafeDecrease","maxSafeIncrease"]:[]),
        ...(metadata(p,"reconcileExact",op)?.adjustmentJournal===true?["adjustmentCount"]:[]),
        ...(metadata(p,"reconcileExact",op)?.unverifiedProofField!==undefined?
          ["unverifiedPostedTotal","unverifiedPostingCount"]:[])];
      const variants=op.returnType.kind==="Union"?[...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      const shape=variants.some(v=>v.kind==="Model"&&v.properties.size===names.length&&
        names.every(n=>{
          const prop=v.properties.get(n),type=prop?.type;
          return !!prop&&!prop.optional&&(n==="balanced"||n==="adjustmentPreviewEligible"?
            type?.kind==="Scalar"&&type.name==="boolean":typeOfField(prop)?.type==="string");
        }));
      if(http.verb!=="get"||http.parameters.body||keys.length!==1||
        keys[0]!==entity.publicIdentity||op.parameters.properties.size!==1||
        ![200,401,403,404].every(s=>statuses.includes(s))||!shape){
        reject("exact-reconciliation-http",op.name+" needs keyed GET with typed eight-field snapshot and 200/401/403/404",op);
        continue;
      }
    }
    if(kind==="sumDetails"){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      const results=op.returnType.kind==="Union"?
        [...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      if(http.verb!=="get"||http.parameters.body!==undefined||
         keys.length!==1||keys[0]!==entity.publicIdentity||
         op.parameters.properties.size!==1||
         !op.parameters.properties.has(entity.publicIdentity)||
         ![200,401,403,404].every(code=>statuses.includes(code))||
         !results.some(m=>m.kind==="Model"&&m.properties.size===1&&
           (m.properties.get("totalUnits")?typeOfField(m.properties.get("totalUnits")!):undefined)?.type==="string"&&
           m.properties.get("totalUnits")?.optional===false)){
        reject("detail-sum-http",op.name+" requires identity-keyed GET and {totalUnits:string}",op);
        continue;
      }
    }
    if(kind==="sumRelated"){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(http.verb!=="get"||http.parameters.body!==undefined||
        keys.length!==1||keys[0]!==entity.publicIdentity||
        ![200,401,403,404].every(code=>statuses.includes(code))||
        op.parameters.properties.size!==1||
        !op.parameters.properties.has(entity.publicIdentity)){
        reject("related-sum-http",op.name+" needs GET keyed by parent identity, 200/401/403/404 and no body",op);
        continue;
      }
      // Reject contract response drift: exactly one required string named totalUnits.
      const responses=op.returnType.kind==="Union"?
        [...op.returnType.variants.values()].map(v=>v.type):[op.returnType];
      if(!responses.some(r=>r.kind==="Model"&&r.properties.size===1&&
        (r.properties.get("totalUnits")?typeOfField(r.properties.get("totalUnits")!):undefined)?.type==="string"&&
        r.properties.get("totalUnits")?.optional===false)){
        reject("related-sum-response",op.name+" must return {totalUnits: string} as the success body",op);
        continue;
      }
    }
    if(kind==="replaceDetails"){
      const identity=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(http.verb!=="put"||identity.length!==1||identity[0]!==entity.publicIdentity||
        http.parameters.body?.bodyKind!=="single"||
        ![200,400,401,403,404,409].every(x=>statuses.includes(x))||
        auditFields||f!==undefined||input!==undefined||detailConfig||
        metadata(p,"transition",op)||reservation||release){
        reject("replace-details-http",op.name+
          " requires identity-keyed PUT, bounded typed body and 200/400/401/403/404/409",op);
        continue;
      }
    }
    if(kind==="patchFields"&&auditFields&&
       (http.verb!=="patch"||![200,400,401,403,404,409].every(s=>statuses.includes(s)))){
      reject("audited-patch-http",op.name+" must declare 200/400/401/403/404/409",op);
      continue;
    }
    if (kind === "delete" && ((!statuses.includes(204)&&!wire?.acknowledgment) || http.verb !== "delete" ||
      (auditFields && (![400,401,403,404,409].every(s=>statuses.includes(s))||
        http.parameters.body!==undefined)))) {
      reject("delete-http",op.name+" must DELETE and return 204 (or a declared 200 acknowledgment)",op);continue;
    }
    if(reverseMovement){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      if(![200,400,401,403,404,409].every(x=>statuses.includes(x))||
        http.verb!=="post"||http.parameters.body!==undefined||
        keys.length!==1||keys[0]!==entity.publicIdentity){
        reject("reverse-units-http",op.name+" must be keyed POST with no body and 200/400/401/403/404/409",op);
        continue;
      }
    }
    if (kind === "transition" && (!statuses.includes(200) || !statuses.includes(409) || !["post","put","patch"].includes(http.verb) ||
         http.parameters.body !== undefined)) {
      reject("transition-http",op.name+" must POST (or a declared PUT/PATCH) without request body and return 200",op);continue;
    }
    if (exactDebit && (!statuses.includes(400)||!statuses.includes(409)||
        http.parameters.body?.bodyKind!=="single")){
      reject("exact-debit-http",op.name+" requires POST create with 201/400/409 and typed body",op);continue;
    }
    if(movement && (![201,400,401,403,409].every(x=>statuses.includes(x))||
        http.verb!=="post"||http.parameters.body?.bodyKind!=="single")){
      reject("move-units-http",op.name+" must declare POST 201/400/401/403/409 with one typed body",op);
      continue;
    }
    if(reverseBatchMeta){
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(v=>v[1]);
      if(http.verb!=="post"||http.parameters.body!==undefined||keys.length!==1||
        keys[0]!==entity.publicIdentity||
        ![200,400,401,403,404,409].every(x=>statuses.includes(x))){
        reject("reverse-batch-http",op.name+
          " must be keyed POST without body and declare 200/400/401/403/404/409",op);
        continue;
      }
    }
    if(multiMovement&&(![201,400,401,403,409].every(x=>statuses.includes(x))||
        http.verb!=="post"||http.parameters.body?.bodyKind!=="single")){
      reject("move-batch-http",op.name+" must be POST with typed 201/400/401/403/409",op);
      continue;
    }
    if (reservation && (!statuses.includes(400) || !statuses.includes(409) ||
         http.parameters.body?.bodyKind!=="single")) {
      reject("reserve-http",op.name+" requires POST body with declared 201, 400 and 409 responses",op);
      continue;
    }
    if (kind === "create" && (!statuses.includes(201) || http.verb !== "post")) {
      reject("create-http",op.name+" must POST and return 201",op);continue;
    }
    // A scalar compound-key update is a single atomic PostgreSQL UPDATE.
    // The constraint arbitrates races; generated runtimes translate 23505 to
    // HTTP 409. Do not permit FK reassignment through the ordinary patch path.
    if(kind==="patchFields"&&entity.uniqueTogether?.includes(f??"")){
      const keyField=entity.fields.find(x=>x.name===f);
      const model=declaredInput(p,op);
      const props=model?.kind==="Model"?model.properties:undefined;
      const fieldProp=props?.get(String(input));
      const actual=fieldProp?field(p,fieldProp):undefined;
      const expected=keyField;
      if(!expected||!actual||!statuses.includes(409)||
         !statuses.includes(400)||!statuses.includes(404)||
         http.verb!=="patch"||input!==f||!props||props.size!==1||
         !expected.required||expected.nullable||expected.type!=="string"||
         expected.reference||expected.ownerManaged||expected.initial!==undefined||
         expected.computedSum||expected.computedProduct||
         expected.computedRoundedProduct||expected.computedDiscountedTotal||
         actual.type!==expected.type||!actual.required||actual.nullable||
         actual.minLength!==expected.minLength||
         actual.maxLength!==expected.maxLength||
         actual.pattern!==expected.pattern||
         JSON.stringify(actual.choices)!==JSON.stringify(expected.choices)){
        reject("unique-together-patch-invalid",op.name+
          " must PATCH one non-FK required string compound-key field, preserve DTO constraints and declare 400/404/409",op);
        continue;
      }
    }
    if(kind==="create"&&entity.referenceTogether?.mode==="derive"){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      const derived=entity.referenceTogether.local.slice(1);
      if(!props||derived.some(n=>props.has(n))){
        reject("derived-reference-request",op.name+" must omit server-derived reference attributes",op);continue;
      }
      const key=entity.referenceTogether.local[0],expected=entity.fields.find(f=>f.name===key);
      const prop=props.get(key),actual=prop?field(p,prop):undefined;
      if(!expected||!actual||actual.type!=="string"||!actual.required||actual.nullable||
         actual.minLength!==expected.minLength||actual.maxLength!==expected.maxLength){
        reject("derived-reference-request",op.name+" must preserve the identity reference input",op);continue;
      }
    }
    if(kind==="create"&&entity.uniqueTogether){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      let mismatch=false;
      for(const name of entity.uniqueTogether){
        const expected=entity.fields.find(x=>x.name===name)!;
        if(expected.ownerManaged||entity.referenceTogether?.mode==="derive"&&entity.referenceTogether.local.slice(1).includes(name))continue; // Server binds trusted attributes.
        const actualProp=props?.get(name);
        const actual=actualProp?field(p,actualProp):undefined;
        if(!actual||actual.type!==expected.type||!actual.required||actual.nullable||
          actual.minLength!==expected.minLength||actual.maxLength!==expected.maxLength||
          actual.min!==expected.min||actual.max!==expected.max||
          JSON.stringify(actual.decimal)!==JSON.stringify(expected.decimal)||
          JSON.stringify(actual.choices)!==JSON.stringify(expected.choices)||
          actual.pattern!==expected.pattern){
          reject("unique-together-request-mismatch",op.name+
            " must preserve compound unique key field "+name+" in CREATE DTO",op);
          mismatch=true;break;
        }
      }
      if(mismatch)continue;
    }
    // Create payloads must preserve time types and optionality for ordering rules.
    if(kind==="create"){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      let mismatch=false;
      for(const order of entity.fields.filter(field=>field.afterField!==undefined)){
        const source=entity.fields.find(field=>field.name===order.afterField);
        if(!source){mismatch=true;break;}
        for(const expected of [order,source]){
          const actual=props?.get(expected.name);
          const parsed=actual?typeOfField(actual):undefined;
          if(!actual||parsed?.type!=="utcDateTime"||parsed.nullable!==expected.nullable||
             actual.optional===expected.required){
            reject("after-field-request-mismatch",op.name+" cannot weaken temporal field "+expected.name,op);
            mismatch=true;break;
          }
        }
        if(mismatch)break;
      }
      if(mismatch)continue;
    }
    // CREATE payloads must preserve both operands' type, decimal wire encoding, bounds and optionality.
    if(kind==="create"){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      let mismatch=false;
      for(const compared of entity.fields.filter(field=>field.greaterThanField!==undefined)){
        const source=entity.fields.find(field=>field.name===compared.greaterThanField);
        for(const expected of [compared,source].filter(Boolean) as IrField[]){
          const dto=props?.get(expected.name);
          const actual=dto?field(p,dto):undefined;
          const encoding=dto?getEncode(p,dto):undefined;
          if(!dto||actual?.type!==expected.type||actual.nullable!==expected.nullable||
            dto.optional===expected.required||
            (expected.type==="int32"&&(actual.min!==expected.min||actual.max!==expected.max))||
            (expected.type==="decimal"&&(JSON.stringify(actual.decimal)!==JSON.stringify(expected.decimal)||
              encoding?.type.name!=="string"||encoding.encoding!==undefined))){
            reject("greater-than-request-mismatch",op.name+
              " must preserve compared field "+expected.name,op);
            mismatch=true;break;
          }
        }
        if(mismatch)break;
      }
      if(mismatch)continue;
    }
    // Exact decimal fields must retain encoding and constraints in CREATE input DTOs.
    if(kind==="create"){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      let mismatch=false;
      // Read every declared TypeSpec operation: CREATE may precede the
      // reconciliation operation, so partially built IR must not decide DTO shape.
      const sourceBoundReconcile=ops.find(candidate=>
        metadata(p,"behavior",candidate)?.kind==="reconcileExact"&&
        metadata(p,"behavior",candidate)?.entity===entity.name&&
        metadata(p,"reconcileExact",candidate)?.serverOnly===true);
      const serverOnlyLedger=sourceBoundReconcile?
        metadata(p,"reconcileExact",sourceBoundReconcile):undefined;
      const declaredLines=metadata(p,"createDetails",op);
      const serverOnlyFields=new Set<string>(serverOnlyLedger?
        [String(serverOnlyLedger.openingField),String(serverOnlyLedger.availableField),
          ...(declaredLines?.chargeTotalField!==undefined?
            [String(declaredLines.chargeTotalField)]:[])]:[]);
      if(serverOnlyLedger&&[...serverOnlyFields].some(name=>props?.has(name))){
        reject("server-only-request-spoof",op.name+" must omit both server-derived balances from CREATE DTO",op);
        continue;
      }
      // F4: a value the server derives (@derive) is never in the request.
      const derivedHere=new Set(((metadata(p,"derive",op)?.list??[]) as {field:string}[]).map(d=>String(d.field)));
      for(const exact of entity.fields.filter(field=>field.type==="decimal"&&!field.computedProduct&&!field.computedRoundedProduct&&!field.computedDiscountedTotal&&!serverOnlyFields.has(field.name)&&!derivedHere.has(field.name))){
        const dto=props?.get(exact.name);
        const actual=dto?field(p,dto):undefined;
        const expected=exact.decimal;
        const encoding=dto?getEncode(p,dto):undefined;
        // F4: an optional value may be left out of the request (it starts empty).
        if(!dto&&!exact.required)continue;
        if(!dto||!actual||actual.type!=="decimal"||
           dto.optional!==!exact.required||actual.nullable!==exact.nullable||
           JSON.stringify(actual.decimal)!==JSON.stringify(expected)||
           encoding?.type.name!=="string"||encoding.encoding!==undefined){
          reject("decimal-request-mismatch",op.name+" must preserve decimal encoding and exact bounds for "+exact.name,op);
          mismatch=true;break;
        }
      }
      if(mismatch)continue;
      for(const computed of entity.fields.filter(field=>field.computedProduct||field.computedRoundedProduct||field.computedDiscountedTotal))
        if(props?.has(computed.name)){
          reject("computed-product-request",op.name+
            " must not accept read-only computed field "+computed.name,op);
          mismatch=true;
        }
      if(mismatch)continue;
    }
    // Source-declared enum membership must not be weakened in an HTTP request DTO.
    if(kind==="create"||kind==="patchFields"){
      const request=declaredInput(p,op);
      const props=request?.kind==="Model"?request.properties:undefined;
      let mismatch=false;
      // A declared account role is assigned by the database default and by
      // administration, never by the create request (checked by the account profile).
      for(const choiceField of entity.fields.filter(field=>
        field.choices?.length&&(kind==="create"||field.name===f)&&field.name!==entity.account?.roles?.field)){
        const dto=props?.get(choiceField.name);
        const dtoChoices=dto?typeOfField(dto)?.choices:undefined;
        if((!dto&&choiceField.required&&choiceField.initial===undefined)||dto&&(
           !dtoChoices||dto.optional!==!choiceField.required||
           dtoChoices.map(x=>x.value).join("\\0")!==choiceField.choices!.map(x=>x.value).join("\\0"))){
          reject("enum-request-mismatch",op.name+" request field "+choiceField.name+
            " must preserve TypeSpec enum values and optionality",op);
          mismatch=true;break;
        }
      }
      if(mismatch)continue;
    }
    if(kind==="create"||kind==="patchFields"){
      const guarded=entity.fields.filter(x=>x.requiredWhen||x.forbidWhen);
      const dto=declaredInput(p,op);
      const properties=dto?.kind==="Model"?dto.properties:undefined;
      let mismatch=false;
      for(const target of guarded){
        if(kind==="patchFields"&&(target.name===f||target.requiredWhen?.field===f||target.forbidWhen?.field===f)){
          reject("conditional-patch-unsupported",op.name+
            " cannot patch conditional field or its enum trigger without a transactional rule-aware update",op);
          mismatch=true;break;
        }
        if(kind==="create"&&target.requiredWhen){
          const payload=properties?.get(target.name);
          if(!payload||!payload.optional||typeOfField(payload)?.type!=="string"||
            typeOfField(payload)?.choices||typeOfField(payload)?.nullable){
            reject("conditional-request-mismatch",op.name+
              " must preserve optional plain string field "+target.name+" in create DTO",op);
            mismatch=true;break;
          }
        }
        if(kind==="create"&&target.forbidWhen){
          const payload=properties?.get(target.name);
          const parsed=payload?typeOfField(payload):undefined;
          if(!payload||!payload.optional||parsed?.type!=="string"||parsed.nullable||
             JSON.stringify(parsed.choices??[])!==JSON.stringify(target.choices??[])){
            reject("forbid-request-mismatch",op.name+" must preserve optional "+target.name,op);
            mismatch=true;break;
          }
        }
      }
      if(mismatch)continue;
    }
    if(kind==="transition"){
      const state=entity.fields.find(field=>field.name===f);
      const allowed=state?.choices?.map(choice=>choice.value);
      if(allowed&&(!allowed.includes(String(metadata(p,"transition",op)?.from))||
         !allowed.includes(String(metadata(p,"transition",op)?.to)))){
        reject("enum-transition",op.name+" state transition contains a value absent from declared enum",op);
        continue;
      }
    }
    // B7: a single SQL UPDATE for all 2–4 members of a compound business key.
    // The database constraint arbitrates concurrent writers; no read-before-write.
    const patchSpec=metadata(p,"patchTogether",op);
    let patchNames:string[]|undefined;
    if(kind==="patchTogether"){
      const raw=patchSpec?.fields;
      const names=typeof raw==="string"?raw.split(",").map(x=>x.trim()):[];
      const expected=entity.uniqueTogether;
      const dto=declaredInput(p,op);
      const props=dto?.kind==="Model"?dto.properties:undefined;
      const keys=[...http.path.matchAll(/\{([^}]+)\}/g)].map(x=>x[1]);
      let valid=!!expected&&expected.length>=2&&expected.length<=4&&names.length===expected.length&&
        names.join(",")===expected.join(",")&&
        f===undefined&&input===undefined&&
        (http.verb==="patch"||http.verb==="put")&&http.parameters.body?.bodyKind==="single"&&
        keys.length===1&&keys[0]===entity.publicIdentity&&
        [200,400,401,403,404,409].every(code=>statuses.includes(code))&&
        !!props&&props.size===names.length&&names.every(n=>props.has(n))&&
        !entity.uniqueWhen;
      for(const n of names){
        const source=entity.fields.find(x=>x.name===n);
        const target=props?.get(n);
        const actual=target?field(p,target):undefined;
        if(!source||!actual||source.type!=="string"||!source.required||source.nullable||
          source.unique||source.reference||source.ownerManaged||source.readCapability||
          source.initial!==undefined||source.requiredWhen||source.forbidWhen||
          source.computedSum||source.computedProduct||source.computedRoundedProduct||
          source.computedDiscountedTotal||source.afterField||source.greaterThanField||
          target?.optional||actual.type!==source.type||actual.nullable||
          actual.minLength!==source.minLength||actual.maxLength!==source.maxLength||
          actual.pattern!==source.pattern||
          JSON.stringify(actual.choices)!==JSON.stringify(source.choices))
          valid=false;
      }
      if(!valid){
        reject("invalid-patch-together",op.name+
          " must PATCH exactly the 2–4 required editable string compound-key fields "+
          "with matching DTO constraints and 200/400/401/403/404/409",op);
        continue;
      }
      patchNames=names;
    }else if(patchSpec){
      reject("orphan-patch-together",op.name+" @patchTogether requires patchTogether behavior",op);
      continue;
    }
    // Canonical operation constraints; equal-bound contracts retain old IR.
    const createIntegerBounds: NonNullable<IrOperation["createIntegerBounds"]> = [];
    const bodyModel=http.parameters.body?.bodyKind==="single"?http.parameters.body.type:undefined;
    if(kind==="create"&&bodyModel?.kind==="Model"){
      for(const target of entity.fields.filter(x=>x.type==="int32"&&!x.nullable)){
        const prop=bodyModel.properties.get(target.name);
        if(!prop||typeOfField(prop)?.type!=="int32"||typeOfField(prop)?.nullable)continue;
        const min=target.min??-2147483648,max=target.max??2147483647;
        const inputMin=getMinValue(p,prop)??min,inputMax=getMaxValue(p,prop)??max;
        const lower=Math.max(min,inputMin),upper=Math.min(max,inputMax);
        if(!Number.isInteger(inputMin)||!Number.isInteger(inputMax)||inputMin>inputMax||lower>upper){
          reject("invalid-create-integer-bounds",op.name+"."+target.name+" has incompatible input bounds",prop);
          continue;
        }
        if(lower!==min||upper!==max)createIntegerBounds.push({field:target.name,min:lower,max:upper});
      }
    }
    // Only operations of versioned documents record the If-Match precondition,
    // so the IR of every other contract is unchanged.
    const document=entity.versioned||entity.versionedBy!==undefined;
    const ifMatch=document&&http.parameters.parameters.some(x=>x.type==="header"&&String(x.name).toLowerCase()==="if-match"&&!x.param.optional);
    operations.push({
      name:op.name,entity:entity.name,method:http.verb.toUpperCase(),path:http.path,
      ...(ifMatch?{precondition:"ifMatch" as const}:{}),
      ...(wire?{wire}:{}),
      ...(responseMapping?{responseMapping}:{}),
      ...(metadata(p,"editFields",op)?{editFields:String(metadata(p,"editFields",op)!.fields).split(",").map(x=>x.trim())}:{}),
      ...(createIntegerBounds.length?{createIntegerBounds:createIntegerBounds.sort((a,b)=>a.field.localeCompare(b.field,"en"))}:{}),
      behavior:{kind:kind as Kind,...(f?{field:f}:{}),...(patchNames?{input:patchNames.join(",")}:input?{input}:{}),...(auditFields?{audit:auditFields}:{}),
        ...(queryFilters?{filters:queryFilters,sort:querySort,...(querySortable?{sortable:querySortable}:{})}:{}),
        ...(kind==="transition" ? {
          from:String(metadata(p,"transition",op)?.from),
          to:String(metadata(p,"transition",op)?.to)
        } : {}),
        ...(release ? {release:{
          stockEntity:String(release.stockEntity),
          availableField:String(release.availableField),
          referenceField:String(release.referenceField),
          quantityField:String(release.quantityField)
        }} : {}),
        ...(aggregate ? {relatedSum:{
          childEntity:String(aggregate.childEntity),
          referenceField:String(aggregate.referenceField),
          quantityField:String(aggregate.quantityField),
          stateField:String(aggregate.stateField),
          activeState:String(aggregate.activeState)
        }} : {}),
        ...(reconciliation ? {reconcileExact:{
          openingField:String(reconciliation.openingField),
          availableField:String(reconciliation.availableField),
          childEntity:String(reconciliation.childEntity),
          referenceField:String(reconciliation.referenceField),
          amountField:String(reconciliation.amountField),
          stateField:String(reconciliation.stateField),
          postedState:String(reconciliation.postedState),
          reversedState:String(reconciliation.reversedState),
          ...(reconciliation.chargeSource!==undefined?
            (String(reconciliation.chargeSource).includes(",")?
              {chargeSources:String(reconciliation.chargeSource).split(",").map(v=>v.trim())}:
              {chargeSource:String(reconciliation.chargeSource)}):{}),
          ...(reconciliation.serverOnly===true?{serverOnly:true}:{}),
          ...(reconciliation.lifecycle===true?{lifecycle:true}:{}),
          ...(reconciliation.adjustmentPreview===true?{adjustmentPreview:true}:{}),
          ...(reconciliation.adjustmentJournal===true?{adjustmentJournal:true}:{}),
          ...(reconciliation.unverifiedProofField!==undefined?
            {unverifiedProofField:String(reconciliation.unverifiedProofField)}:{})
        }} : {}),
        ...(exactReverse ? {reverseExact:{
          stockEntity:String(exactReverse.stockEntity),
          availableField:String(exactReverse.availableField),
          referenceField:String(exactReverse.referenceField),
          quantityField:String(exactReverse.quantityField)
        }} : {}),
        ...(exactDebit ? {debitExact:{
          stockEntity:String(exactDebit.stockEntity),
          availableField:String(exactDebit.availableField),
          referenceField:String(exactDebit.referenceField),
          quantityField:String(exactDebit.quantityField)
        }} : {}),
        ...(reservation ? {reserve:{
          stockEntity:String(reservation.stockEntity),
          availableField:String(reservation.availableField),
          referenceField:String(reservation.referenceField),
          quantityField:String(reservation.quantityField)
        }} : {}),
        ...(detailConfig ? {createDetails:detailConfig} : {}),
        ...(fullDetail ? {detailSum:{
          childEntity:String(fullDetail.childEntity),
          parentField:String(fullDetail.parentField),
          quantityField:String(fullDetail.quantityField)
        }} : {}),
        ...(movement ? {moveUnits:{
          stockEntity:String(movement.stockEntity),
          availableField:String(movement.availableField),
          sourceField:String(movement.sourceField),
          targetField:String(movement.targetField),
          quantityField:String(movement.quantityField)
        }} : {}),
        ...(multiMovement ? {moveBatch:{
          stockEntity:String(multiMovement.stockEntity),
          availableField:String(multiMovement.availableField),
          legs:batchLegs!
        }} : {}),
        ...(reverseBatchMeta ? {reverseBatch:{
          stockEntity:String(reverseBatchMeta.stockEntity),
          availableField:String(reverseBatchMeta.availableField),
          legs:reverseBatchLegs!
        }} : {}),
        ...(reverseMovement ? {reverseUnits:{
          stockEntity:String(reverseMovement.stockEntity),
          availableField:String(reverseMovement.availableField),
          sourceField:String(reverseMovement.sourceField),
          targetField:String(reverseMovement.targetField),
          quantityField:String(reverseMovement.quantityField)
        }} : {})},
      capability:String(cap.name), statuses,
      ...(http.parameters.body?.bodyKind === "single" &&
        http.parameters.body.type.kind === "Model" ?
        {request:http.parameters.body.type.name}:{}),
    });
  }
  // Clock lifecycle opts into only a closed, protected single-field patch.
  const clockPatch=(o:IrOperation):boolean=>{
    const e=entities.find(x=>x.name===o.entity),b=o.behavior;
    if(b.kind!=="patchFields"||!e)return false;
    const fields=e.fields.filter(f=>f.serverTimestamp!==undefined);
    const f=e.fields.find(f=>f.name===b.field),create=operations.find(x=>x.entity===e.name&&x.behavior.kind==="create");
    const reads=operations.filter(x=>x.entity===e.name&&["get","listPage"].includes(x.behavior.kind));
    const patch=ops.find(x=>x.name===o.name),dto=(patch?declaredInput(p,patch):undefined);
    const prop=dto?.kind==="Model"&&f?dto.properties.get(f.name):undefined,parsed=prop?field(p,prop):undefined;
    return fields.length===2&&fields.filter(f=>f.serverTimestamp==="update").length===1&&fields.filter(f=>f.serverTimestamp===true).length===1&&
      operations.filter(x=>x.entity===e.name&&x.behavior.kind==="patchFields").length===1&&
      Object.keys(b).sort().join(",")==="field,input,kind"&&!!f&&f.type==="string"&&f.required&&(!f.nullable||(f.minLength===undefined&&f.maxLength===undefined))&&!f.unique&&!f.reference&&!f.ownerManaged&&!f.readCapability&&!f.pattern&&f.serverTimestamp===undefined&&
      f.name!==e.publicIdentity&&b.input===f.name&&
      reads.length===2&&reads.every(x=>x.capability==="public"&&x.responseMapping?.fields.includes(f.name))&&
      o.path===reads.find(x=>x.behavior.kind==="get")?.path&&o.method==="PATCH"&&o.capability!=="public"&&o.capability===create?.capability&&
      [200,400,401,403,404].every(n=>o.statuses.includes(n))&&dto?.kind==="Model"&&dto.properties.size===1&&
      !!parsed&&parsed.required&&parsed.nullable===f.nullable&&parsed.type==="string"&&!parsed.pattern&&!parsed.choices&&parsed.minLength===f.minLength&&parsed.maxLength===f.maxLength;
  };
  const ordinaryClockOp=(o:IrOperation)=>clockPatch(o)||["get","listPage","create","delete","health"].includes(o.behavior.kind)&&Object.keys(o.behavior).every(k=>k==="kind");
  // Ordinary create-only clock contracts are unchanged.
  for(const entity of entities){
    const generated=entity.fields.filter(f=>f.serverTimestamp!==undefined);
    if(!generated.length)continue;
    // Stable owned resources are checked after response/DTO binding by compileOwnerScopes.
    if(entity.resourceAlias)continue;
    const model=models.find(m=>m.name===entity.name)!;
    const own=operations.filter(o=>o.entity===entity.name);
    const create=own.filter(o=>o.behavior.kind==="create");
    const reads=own.filter(o=>["get","listPage"].includes(o.behavior.kind));
    const declaration=create.length===1?ops.find(o=>o.name===create[0].name):undefined;
    const dto=(declaration?declaredInput(p,declaration):undefined);
    const permitted=["name","type","required","nullable","unique","serverTimestamp","uiLabel","uiHelp","uiSection","uiPlaceholder"];
    if(generated.length>2||generated.some(f=>(f.serverTimestamp!==true&&f.serverTimestamp!=="update")||f.type!=="utcDateTime"||!f.required||f.nullable||f.unique||f.name===entity.publicIdentity||Object.keys(f).some(k=>!permitted.includes(k)))||
       operations.some(o=>!ordinaryClockOp(o))||
       (generated.some(f=>f.serverTimestamp==="update")&&!own.some(clockPatch))||
       Object.keys(entity).some(k=>!["name","publicIdentity","fields"].includes(k))||
       create.length!==1||create[0].capability==="public"||create[0].method!=="POST"||dto?.kind!=="Model"||
       generated.some(f=>dto?.kind==="Model"&&dto.properties.has(f.name))||
       reads.length!==2||new Set(reads.map(o=>o.behavior.kind)).size!==2||
       reads.some(o=>o.capability!=="public"||!o.responseMapping||generated.some(f=>!o.responseMapping!.fields.includes(f.name)))){
      reject("invalid-server-timestamp",entity.name+" requires 1–2 required ordinary UTC clock fields, explicit public GET pair and protected CREATE DTO omitting generated fields",model);
    }
  }
  // A partial unique index is only safe when a finite-state transition moves
  // into and out of the indexed state, and no patch/reassignment can mutate its
  // key outside that declarative workflow. PostgreSQL, not the UI, arbitrates races.
  for(const entity of entities.filter(e=>e.uniqueWhen)){
    const rule=entity.uniqueWhen!;
    const transitions=operations.filter(o=>o.entity===entity.name&&
      o.behavior.kind==="transition"&&o.behavior.field===rule.stateField);
    const enters=transitions.filter(o=>o.behavior.to===rule.activeState);
    const exits=transitions.filter(o=>o.behavior.from===rule.activeState);
    const unsafe=operations.some(o=>o.entity===entity.name&&(
      (o.behavior.kind==="patchFields"&&
       (rule.fields.includes(o.behavior.field??"")||o.behavior.field===rule.stateField))||
      (o.behavior.kind==="reassignReference"&&rule.fields.includes(o.behavior.field??""))));
    if(enters.length!==1||exits.length!==1||unsafe){
      reject("unique-when-lifecycle",entity.name+
        " needs exactly one entering and one exiting transition, and no direct PATCH/reassignment of partial-key fields",
        models.find(m=>m.name===entity.name)!);
    }
  }
  // S1a: isolated ownership must cover every exposed operation, not just GET.
  for(const entity of entities.filter(e=>e.fields.some(f=>f.ownerManaged))){
    const owner=entity.fields.find(f=>f.ownerManaged)!;
    const entityOps=operations.filter(o=>o.entity===entity.name&&!["health","resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind));
    const scopedRead=entity.fields.filter(f=>f.readCapability);
    if(scopedRead.some(f=>entityOps.some(o=>o.capability===f.readCapability)||
      entityOps.some(o=>o.behavior.field===f.name)))
      reject("invalid-field-read-capability",entity.name+" needs independent read capability not reusable as operation or PATCH capability",models.find(m=>m.name===entity.name)!);
    const patches=entityOps.filter(o=>o.behavior.kind==="patchFields"&&!(o.editFields!==undefined&&o.behavior.field===undefined&&!entity.resourceAlias));
    const invalidPatch=patches.some(o=>{
      const target=entity.fields.find(x=>x.name===o.behavior.field);
      return !target||target.name===owner.name||target.name===entity.publicIdentity||
        target.type!=="string"||!target.required||target.nullable||target.reference||
        target.initial!==undefined||target.choices||target.computedSum||
        target.computedProduct||target.computedRoundedProduct||target.computedDiscountedTotal||
        target.requiredWhen||target.forbidWhen||target.pattern||
        o.behavior.input!==target.name||o.capability==="public"||
        o.capability===entityOps.find(x=>x.behavior.kind==="get")?.capability||
        o.capability===entityOps.find(x=>x.behavior.kind==="create")?.capability||
        !(o.statuses.includes(400)||entity.resourceAlias&&o.statuses.includes(422))||![200,401,403,404].every(status=>o.statuses.includes(status))||
        !!o.behavior.audit||!!o.behavior.reserve||!!o.behavior.release;
    });
    // S26: with owner scope "writes" the owner may also delete the row.
    // GEN-5: the owner (or a declared override) may also edit several fields at
    // once, drive a transition and remove the row, under either scope; with
    // scope "writes", rows readable by grant may also be searched.
    const related=entityOps.some(o=>["relate","unrelate"].includes(o.behavior.kind));
    const guarded=(o:IrOperation)=>o.behavior.kind==="patchFields"&&o.editFields!==undefined&&o.behavior.field===undefined&&!entity.resourceAlias||
      o.behavior.kind==="transition"&&!entity.fields.some(f=>f.assignedReviewer)&&!o.behavior.audit&&!o.precondition||
      o.behavior.kind==="delete"&&!entity.resourceAlias||
      o.behavior.kind==="queryPage"&&owner.ownerScope==="writes"||
      // F2: a batch of one of these guarded writes (checked by batchPlans).
      o.behavior.kind==="batch"||
      // F3: a pure calculation reads and writes no row.
      o.behavior.kind==="compute";
    if(entityOps.some(o=>!["create","get","listPage","patchFields","relate","unrelate",...(owner.ownerScope==="writes"?["delete"]:[])].includes(o.behavior.kind)&&
      !guarded(o)&&
      !(o.behavior.kind==="transition"&&entity.fields.some(f=>f.assignedReviewer)))||
      // A relation junction (S25) may have no create of its own.
      ["create","get","listPage"].some(k=>{const n=entityOps.filter(o=>o.behavior.kind===k).length;return k==="create"&&related?n>1:n!==1;})||
      patches.length>1||invalidPatch)
      reject("owner-unsupported-behavior",entity.name+" requires create/get/listPage and at most one independently authorized owner-guarded string PATCH",models.find(m=>m.name===entity.name)!);
    for(const patch of ops.filter(o=>patches.some(x=>x.name===o.name))){
      const meta=metadata(p,"behavior",patch);
      const target=entity.fields.find(x=>x.name===meta?.field);
      const outer=declaredInput(p,patch);
      const edit=entityOps.find(o=>o.name===patch.name)?.editFields;
      const request=outer;
      if(edit){
        const valid=!!entity.resourceAlias&&request?.kind==="Model"&&request.properties.size===edit.length&&edit.every(n=>{
          const p0=request.properties.get(n),tags=entity.resourceTags;
          if(tags&&n===tags.name)return !!p0?.optional&&p0.type.kind==="Model"&&p0.type.name==="Array"&&p0.type.indexer?.value?.kind==="Scalar"&&p0.type.indexer.value.name==="string"&&getMaxItems(p,p0)===tags.maximum&&(getMinItems(p,p0)??0)===0;
          const expected=entity.fields.find(x=>x.name===n),actual=p0?field(p,p0):undefined;
          return !!expected&&!!actual&&!!p0?.optional&&actual.type==="string"&&!actual.nullable&&actual.minLength===expected.minLength&&actual.maxLength===expected.maxLength&&!actual.pattern&&!actual.choices;
        });
        if(!valid)reject("owner-edit-dto",patch.name+" must declare exactly the optional editable fields with identical constraints",patch);
        continue;
      }
      const prop=request?.kind==="Model"?request.properties.get(target?.name??""):undefined;
      const parsed=prop?field(p,prop):undefined;
      if(request?.kind!=="Model"||request.properties.size!==1||!prop||prop.optional||
        !target||parsed?.type!==target.type||parsed?.nullable!==target.nullable||
        parsed.minLength!==target.minLength||parsed.maxLength!==target.maxLength||
        parsed.pattern!==target.pattern||parsed.choices||
        Object.keys(metadata(p,"ownerIdentity",prop)??{}).length>0)
        reject("owner-field-dto",patch.name+" must patch exactly its authorized field with unchanged constraints",patch);
    }
    for(const operation of ops.filter(o=>entityOps.some(x=>x.name===o.name)&&metadata(p,"behavior",o)?.kind==="create")){
      const outer=declaredInput(p,operation);
      const payload=outer;
      if(payload?.kind!=="Model"||payload.properties.has(owner.name))
        reject("owner-request-spoof",operation.name+" client request must omit server-managed "+owner.name,operation);
    }
  }
  // A B2.5 exact reversal must be paired with one original debit. It cannot
  // be bypassed by a second transition, reassigning its FK or deleting the ledger.
  for(const reverse of operations.filter(o=>o.behavior.reverseExact)){
    const r=reverse.behavior.reverseExact!;
    const originals=operations.filter(o=>o.entity===reverse.entity&&o.behavior.debitExact&&
      Object.entries(r).every(([key,value])=>(o.behavior.debitExact as unknown as Record<string,string>)[key]===value));
    const alternative=operations.some(o=>o.entity===reverse.entity&&
      ((o.behavior.kind==="transition"&&o!==reverse&&
        (o.behavior.field===reverse.behavior.field||o.behavior.from===reverse.behavior.to))||
      o.behavior.kind==="delete"||o.behavior.kind==="reassignReference"));
    if(originals.length!==1||alternative){
      reject("exact-reversal-lifecycle",reverse.name+" needs exactly one matching debit and terminal reversal, with no ledger deletion or reassignment",ops.find(o=>o.name===reverse.name)!);
    }
  }
  // B17.5b: do not derive collection replacement from its HTTP route.
  // It is a deliberate, separately marked operation on a versioned parent
  // with an identical bounded DTO to the nested children accepted at creation.
  for(const replacement of operations.filter(o=>o.behavior.kind==="replaceDetails")){
    const matches=operations.filter(o=>o.entity===replacement.entity&&
      o.behavior.createDetails?.versioned);
    const original=matches[0],plan=original?.behavior.createDetails;
    const parent=entities.find(x=>x.name===replacement.entity);
    const child=entities.find(x=>x.name===plan?.childEntity);
    const source=ops.find(x=>x.name===replacement.name)!;
    const payload=declaredInput(p,source);
    const props=payload?.kind==="Model"?payload.properties:undefined;
    const row=plan&&props?.get(plan.rowsField);
    const array=row?.type;
    const model=array?.kind==="Model"&&array.indexer?.value.kind==="Model"?
      array.indexer.value:undefined;
    const item=model?.properties;
    const eligible=child?.fields.filter(f=>f.name!==plan?.parentField&&!f.computedSum&&
      !f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal);
    const sameField=(a:IrField,b?:ModelProperty)=>{
      const parsed=b?field(p,b):undefined;
      return !!parsed&&a.type===parsed.type&&a.required===parsed.required&&
        a.nullable===parsed.nullable&&a.min===parsed.min&&a.max===parsed.max&&
        a.minLength===parsed.minLength&&a.maxLength===parsed.maxLength&&
        a.pattern===parsed.pattern&&
        JSON.stringify(a.choices)===JSON.stringify(parsed.choices)&&
        JSON.stringify(a.decimal)===JSON.stringify(parsed.decimal);
    };
    const createChild=operations.find(o=>o.entity===child?.name&&o.behavior.kind==="create");
    const deleteChild=operations.find(o=>o.entity===child?.name&&o.behavior.kind==="delete");
    if(matches.length!==1||
      operations.filter(o=>o.entity===replacement.entity&&o.behavior.kind==="replaceDetails").length!==1||
      !parent||!plan||!child||!createChild||!deleteChild||
      replacement.capability!==original.capability||
      createChild.capability!==deleteChild.capability||
      !createChild.behavior.audit?.includes(plan.parentField)||
      !deleteChild.behavior.audit?.includes(plan.parentField)||
      !props||props.size!==1||!row||row.optional||
      getMinItems(p,row)!==1||getMaxItems(p,row)!==plan.maxRows||
      !item||!eligible||item.size!==eligible.length||
      eligible.some(f=>!sameField(f,item.get(f.name)))){
      reject("invalid-replace-details",replacement.name+
        " must replace exactly 1..20 typed children of one versioned parent, with both child audits and parent-write permission",source);
    }
  }
  // GEN-4: a parent-scoped address is checked before the write, so the parent
  // a row belongs to must never change: the reference is written only by the
  // create, and the row's identity is never reused by another row (assigned
  // by the database, or the entity has no delete). The caller must also be
  // able to read the parent (and, through a link, the link and its target).
  {
    const readsOf=(name:string)=>operations.filter(o=>o.entity===name&&o.behavior.kind==="get");
    const edits=(o:IrOperation,field:string)=>{
      const fields=(o.behavior as unknown as {fields?:unknown}).fields;
      return o.behavior.kind!=="create"&&(o.behavior.field===field||Array.isArray(fields)&&fields.includes(field)||
        o.behavior.kind==="reassignReference");
    };
    for(const o of operations){
      const e=declared.get(o.entity),source=sourceOperations.get(o.name)!;
      const scope=o.wire?.parent;
      if(scope&&e){
        const fk=e.fields.find(x=>x.name===scope.field),parent=declared.get(fk?.reference?.target??"");
        const identity=e.fields.find(x=>x.name===e.publicIdentity);
        if(!parent||readsOf(parent.name).length!==1||
           operations.some(x=>x.entity===e.name&&edits(x,scope.field))||
           !identity?.serverIdentity&&operations.some(x=>x.entity===e.name&&x.behavior.kind==="delete")){
          reject("invalid-parent-path",o.name+" requires one parent read, a reference written only by the create and row identities that are never reused (server-assigned, or no delete)",source);
        }
      }
      for(const filter of o.behavior.filters??[]){
        if(!filter.link)continue;
        const link=declared.get(filter.link.entity),target=declared.get(link?.fields.find(x=>x.name===filter.link!.target)?.reference?.target??"");
        if(!link||!target||readsOf(link.name).length!==1||readsOf(target.name).length!==1)
          reject("invalid-link-filter",o.name+" requires one read of the link entity and one of its target",source);
      }
    }
  }
  // B16: a declared dynamic detail may expose up to three independent
  // audited, optimistic, distinct scalar-field editors; never owner-scoped.
  // optimistic, audited text patch. Never allow direct FK/identity rewrites.
  for(const creator of operations.filter(o=>o.behavior.createDetails)){
    const cfg=creator.behavior.createDetails!;
    if(cfg.versioned){
      const createChild=operations.find(x=>x.entity===cfg.childEntity&&x.behavior.kind==="create");
      const audit=createChild?.behavior.audit??[];
      if(!audit.length||!audit.includes(cfg.parentField)){
        reject("versioned-details-audit",creator.name+
          " requires a declared child create audit containing the parent FK",ops.find(o=>o.name===creator.name)!);
      }
      const parent=entities.find(e=>e.name===creator.entity);
      const child=entities.find(e=>e.name===cfg.childEntity);
      if(cfg.closeField!==undefined||cfg.closeState!==undefined){
        const state=parent?.fields.find(f=>f.name===cfg.closeField);
        const closes=operations.filter(o=>o.entity===creator.entity&&
          o.behavior.kind==="transition");
        const close=closes[0];
        const allowed=operations.filter(o=>o.entity===creator.entity&&
          ["create","get","listPage","queryPage","auditPage","sumDetails","replaceDetails","health","transition"].includes(o.behavior.kind));
        if(!state||!state.initial||state.type!=="string"||!state.required||state.nullable||
          !cfg.closeState||!/^([a-z][a-z0-9_-]{0,63})$/.test(cfg.closeState)||
          cfg.closeState===state.initial||
          (state.choices&&!state.choices.some(x=>x.value===cfg.closeState))||
          closes.length!==1||close?.behavior.field!==cfg.closeField||
          close?.behavior.from!==state.initial||close?.behavior.to!==cfg.closeState||
          close?.behavior.audit?.length!==1||close.behavior.audit[0]!==cfg.closeField||
          close?.capability!==creator.capability||close.method!=="POST"||
          ![200,400,401,403,404,409].every(s=>close.statuses.includes(s))||
          allowed.length!==operations.filter(o=>o.entity===creator.entity).length){
          reject("invalid-versioned-close",creator.name+
            " requires exactly one audited initial-to-terminal transition with parent-write authority",
          ops.find(o=>o.name===creator.name)!);
        }
      }
      if(parent?.fields.some(f=>f.name==="documentVersion"||f.name==="document_version")||
        child?.fields.some(f=>f.name==="documentVersion"||f.name==="document_version")||
        operations.some(o=>o.entity===creator.entity&&o.behavior.kind==="delete")){
        reject("invalid-versioned-details",creator.name+
          " cannot collide with the generated document version or remove its parent",ops.find(o=>o.name===creator.name)!);
      }
    }
    const patches=operations.filter(o=>o.entity===cfg.childEntity&&o.behavior.kind==="patchFields");
    if(patches.length>3||
       new Set(patches.map(o=>o.behavior.field)).size!==patches.length||
       new Set(patches.map(o=>o.capability)).size!==patches.length)
      reject("detail-edit-duplicate",creator.name+
        " requires at most three distinct audited editable child fields",ops.find(o=>o.name===creator.name)!);
    for(const mut of operations.filter(o=>o.entity===cfg.childEntity&&
      !["create","get","listPage","queryPage","auditPage","health"].includes(o.behavior.kind))){
      if(cfg.versioned&&mut.behavior.kind==="delete"&&
        mut.behavior.audit?.includes(cfg.parentField)&&
        mut.behavior.audit.length>=1&&mut.behavior.audit.length<=8)continue;
      const child=entities.find(x=>x.name===cfg.childEntity);
      const field=child?.fields.find(x=>x.name===mut.behavior.field);
      if(mut.behavior.kind!=="patchFields"||!field||
        field.name===child?.publicIdentity||field.name===cfg.parentField||
        !["string","int32"].includes(field.type)||
        (field.type==="int32"&&((field.min??0)<1||
          (field.max??2147483647)>1000000000))||
        field.reference||!field.required||field.nullable||
        field.initial!==undefined||mut.behavior.audit?.length!==1||
        mut.behavior.audit[0]!==field.name||
        !mut.capability||mut.capability==="public"||
        mut.capability===operations.find(o=>o.entity===cfg.childEntity&&
          o.behavior.kind==="get")?.capability)
        reject("detail-edit-lifecycle",mut.name+
          " cannot mutate a child except an optimistic audited bounded scalar field",
          ops.find(o=>o.name===mut.name)!);
    }
  }
  // B14: the sum is linked to exactly one bounded dynamic detail creator, not an arbitrary join.
  for(const summary of operations.filter(x=>x.behavior.kind==="sumDetails")){
    const cfg=summary.behavior.detailSum!;
    const creator=operations.filter(x=>x.entity===summary.entity&&
      x.behavior.kind==="create"&&
      x.behavior.createDetails?.childEntity===cfg.childEntity&&
      x.behavior.createDetails?.parentField===cfg.parentField);
    const headRead=operations.find(x=>x.entity===summary.entity&&x.behavior.kind==="get");
    const childRead=operations.find(x=>x.entity===cfg.childEntity&&x.behavior.kind==="get");
    if(creator.length!==1||!headRead||!childRead||
      summary.capability!==headRead.capability||
      childRead.capability==="public")
      reject("detail-sum-lifecycle",summary.name+
        " needs one matching @createDetails and both non-public reader capabilities",
        ops.find(x=>x.name===summary.name)!);
  }
  // A B2.4 summary is not a free-form join. Only summarize an authoritative
  // reserve/cancel lifecycle with matching child read permissions and state.
  for(const summary of operations.filter(o=>o.behavior.kind==="sumRelated")){
    const cfg=summary.behavior.relatedSum!;
    const reader=operations.find(o=>o.entity===cfg.childEntity&&o.behavior.kind==="get");
    const reservations=operations.filter(o=>o.entity===cfg.childEntity&&o.behavior.reserve&&
      o.behavior.reserve.stockEntity===summary.entity&&
      o.behavior.reserve.referenceField===cfg.referenceField&&
      o.behavior.reserve.quantityField===cfg.quantityField);
    const cancellations=operations.filter(o=>o.entity===cfg.childEntity&&o.behavior.release&&
      o.behavior.release.stockEntity===summary.entity&&
      o.behavior.release.referenceField===cfg.referenceField&&
      o.behavior.release.quantityField===cfg.quantityField&&
      o.behavior.kind==="transition"&&o.behavior.field===cfg.stateField&&
      o.behavior.from===cfg.activeState);
    const parentReader=operations.find(o=>o.entity===summary.entity&&o.behavior.kind==="get");
    if(!reader||reader.capability==="public"||!parentReader||
       summary.capability!==parentReader.capability||reservations.length!==1||cancellations.length!==1)
      reject("related-sum-lifecycle",summary.name+
        " requires a matching reserve/release lifecycle and two non-public entity readers",
        ops.find(x=>x.name===summary.name)!);
  }
  const inboxKinds=["inboxPage","ackNotification"];
  for(const entity of entities){
    const inboxOps=operations.filter(o=>o.entity===entity.name&&inboxKinds.includes(o.behavior.kind));
    if(!entity.recipientIdentity&&!inboxOps.length)continue;
    const pages=inboxOps.filter(o=>o.behavior.kind==="inboxPage"),acks=inboxOps.filter(o=>o.behavior.kind==="ackNotification");
    const source=entities.some(e=>e.overdueAlert&&e.fields.find(f=>f.name===e.overdueAlert?.recipientField)?.reference?.target===entity.name);
    if(!entity.recipientIdentity||!source||pages.length!==1||acks.length!==1||
       inboxOps.some(o=>o.capability==="public"||operations.some(other=>!inboxKinds.includes(other.behavior.kind)&&other.capability===o.capability))||
       pages[0]?.capability===acks[0]?.capability){
      reject("recipient-inbox-permissions",entity.name+" needs one independently authorized inbox/ack pair and a recipient source",models.find(m=>m.name===entity.name)!);
    }
  }
  for(const entity of entities){
    const auditPages=operations.filter(o=>o.entity===entity.name&&o.behavior.kind==="auditPage");
    if(auditPages.length>1)reject("audit-query-duplicate",entity.name+" declares multiple audit readers",models.find(m=>m.name===entity.name)!);
    for(const page of auditPages){
      const create=operations.find(o=>o.entity===entity.name&&o.behavior.kind==="create");
      const get=operations.find(o=>o.entity===entity.name&&o.behavior.kind==="get");
      if(!operations.some(o=>o.entity===entity.name&&o.behavior.audit?.length)||
         page.capability==="public"||!/^[_a-zA-Z][_a-zA-Z0-9.:-]{0,127}$/.test(page.capability)||
         page.capability===create?.capability||page.capability===get?.capability)
        reject("audit-query-capability",page.name+" needs audited operations and a separate non-public audit capability",models.find(m=>m.name===entity.name)!);
    }
  }
  // Only a successfully bound worker may own a lifecycle without HTTP transitions.
  const pendingWorkerStates=new Map<string,string>();
  for(const op of operations.filter(o=>o.behavior.kind==="partitionedPendingJob")){
    try{
      const plan=bindPartitionedPendingJob({entities,operations},op.name);
      pendingWorkerStates.set(plan.entity,plan.stateField);
    }catch(e){reject("invalid-ranked-transaction",op.name+" "+String(e),rankedModels.get(op.name)!.source);}
  }
  for (const entity of entities) {
    for (const state of entity.fields.filter((x)=>x.initial !== undefined)) {
      const transitions=operations.filter((o)=>o.entity===entity.name &&
        o.behavior.kind==="transition" && o.behavior.field===state.name);
      if(state.fixedInitial){
        const mutation=operations.some(o=>o.entity===entity.name&&
          (o.behavior.kind==="transition"&&o.behavior.field===state.name||
           o.behavior.kind==="patchFields"&&o.behavior.field===state.name||
           o.behavior.kind==="patchTogether"||
           o.behavior.kind==="delete"));
        if(state.type!=="string"||!state.required||state.nullable||state.unique||
          state.reference!==undefined||state.ownerManaged||state.computedSum||
          state.computedProduct||state.computedRoundedProduct||state.computedDiscountedTotal||
          state.initial===undefined||!/^[a-z][a-z0-9_-]{0,63}$/.test(state.initial)||
          state.initial.length<(state.minLength??1)||
          state.initial.length>(state.maxLength??255)||
          mutation||transitions.length||
          metadata(p,"initial",models.find(m=>m.name===entity.name)!.properties.get(state.name)!)!==undefined)
          reject("invalid-fixed-initial",entity.name+"."+state.name+
            " requires an immutable server-only constant without transitions or patch/delete",models.find((m)=>m.name===entity.name)!);
        continue;
      }
      // S28: a job's state is moved by the job processor, not by transitions.
      if (!transitions.length && (entity.deferred?.state===state.name||pendingWorkerStates.get(entity.name)===state.name)) continue;
      if (!transitions.length) {
        reject("orphan-initial",entity.name+"."+state.name+" has @initial but no transitions",models.find((m)=>m.name===entity.name)!);
      }
      const names=new Set<string>();
      for (const operation of transitions) {
        const key=operation.behavior.from+"->"+operation.behavior.to;
        if(names.has(key))reject("duplicate-transition",entity.name+"."+state.name+" has duplicated "+key,models.find((m)=>m.name===entity.name)!);
        names.add(key);
      }
    }
  }
  for (const op of operations.filter(o=>o.behavior.release)) {
    const release=op.behavior.release!;
    const matchingCreates=operations.filter(o=>o.entity===op.entity &&
      o.behavior.kind==="create" && o.behavior.reserve &&
      Object.entries(release).every(([key,value])=>
        (o.behavior.reserve as unknown as Record<string,string>)[key]===value));
    const reverse=operations.find(o=>o.entity===op.entity &&
      o.behavior.kind==="transition" && o.behavior.field===op.behavior.field &&
      o.behavior.from===op.behavior.to);
    if (matchingCreates.length!==1 || reverse) {
      reject("release-invariant",op.name+
        " must have exactly one matching @reserve create operation and a terminal destination state",
        ops.find(x=>x.name===op.name)!);
    }
  }
  // A143: terminal state must be a real TypeSpec transition target.
  for(const e of entities.filter(e=>e.overdueAlert)){
    const policy=e.overdueAlert!;
    if(!operations.some(op=>op.entity===e.name&&op.behavior.kind==="transition"&&
         op.behavior.field===policy.stateField&&op.behavior.to===policy.terminalState)||
       operations.some(op=>op.entity===e.name&&op.behavior.kind==="transition"&&
         op.behavior.field===policy.stateField&&op.behavior.from===policy.terminalState)){
      reject("overdue-terminal",e.name+" overdue terminal state must be declared by a transition",
        models.find(m=>m.name===e.name)!);
    }
  }
  if(entities.some(e=>e.fields.some(f=>f.assignedReviewer))){
    try{compileOwnerScopes({entities,operations});}
    catch(e){reject("invalid-assigned-review",String(e),models[0]);}
  }
  try{validateAtomicCommandBindings({entities,operations});}
  catch(e){reject("invalid-atomic-composition",String(e),models[0]);}
  // F2: a batch reuses one guarded write of the same record kind; an edit
  // batch carries that operation's own change model.
  if(operations.some(o=>o.behavior.kind==="batch")){
    try{batchPlans({entities,operations});}
    catch(e){reject("invalid-batch",String(e),models[0]);}
    for(const o of operations.filter(o=>o.behavior.kind==="batch")){
      const inner=sourceOperations.get(o.behavior.batch!.of);
      const body=inner?getHttpOperation(p,inner)[0].parameters.body:undefined;
      if(!inner||(batchChanges.get(o.name)??undefined)!==(body?.bodyKind==="single"&&body.type.kind==="Model"?body.type:undefined))
        reject("invalid-batch",o.name+" must carry exactly the change model of "+o.behavior.batch!.of,sourceOperations.get(o.name)!);
    }
  }
  // F2: a directed link kept together with its declared inverse.
  if(entities.some(e=>e.inverseLink)){
    try{inverseLinkPlans({entities,operations});}
    catch(e){reject("invalid-inverse-link",String(e),models[0]);}
  }
  // F2: a moment the server records when a boolean of the same row turns true.
  if(entities.some(e=>e.fields.some(f=>f.stampedWhen!==undefined))){
    try{stampedFieldPlans({entities,operations});}
    catch(e){reject("invalid-stamped-field",String(e),models[0]);}
    for(const o of operations){
      const e=entities.find(x=>x.name===o.entity),stamped=new Set((e?.fields??[]).filter(f=>f.stampedWhen!==undefined).map(f=>f.name));
      if(!stamped.size||!sourceOperations.get(o.name))continue;
      const body=getHttpOperation(p,sourceOperations.get(o.name)!)[0].parameters.body;
      const props=body?.type.kind==="Model"?[...body.type.properties.keys()]:[];
      if(props.some(n=>stamped.has(n)))reject("invalid-stamped-field",o.name+" cannot carry a field the server records",sourceOperations.get(o.name)!);
    }
  }
  // F4: the shared level an operation needs; checked against the shared access model below.
  for(const [name,source] of sourceOperations){
    const level=metadata(p,"accessLevel",source)?.level;
    if(level===undefined)continue;
    const o=operations.find(x=>x.name===name);
    if(!o||!["write","admin"].includes(String(level))){reject("invalid-access-level",name+" @accessLevel names write or admin on an operation of a shared record",source);continue;}
    o.accessLevel=String(level) as "write"|"admin";
  }
  // F4: derivations and conditions, checked by the derivation model.
  for(const [name,source] of sourceOperations){
    const derive=metadata(p,"derive",source)?.list as {field:string;expression:string}[]|undefined;
    const require=metadata(p,"require",source)?.list as {expression:string;message:string;scope?:string}[]|undefined;
    if(!derive&&!require)continue;
    const o=operations.find(x=>x.name===name);
    if(!o||!["create","recompute"].includes(o.behavior.kind)){reject("invalid-derivation",name+" @derive and @require belong to a create or a recompute",source);continue;}
    if(derive)o.derive=derive.map(d=>({target:String(d.field),expression:String(d.expression)}));
    if(require)o.require=require.map(r=>({expression:String(r.expression),message:String(r.message),...(r.scope!==undefined?{scope:String(r.scope)}:{})}));
    const e=entities.find(x=>x.name===o.entity);
    if(!e?.accessVia){reject("invalid-derivation",name+" derives on a row reached through a shared record (@accessVia)",source);continue;}
    if(o.behavior.kind==="recompute"&&(o.derive??[]).some(d=>d.target.includes("."))){reject("invalid-derivation",name+" recomputes fields of its own row",source);continue;}
    try{derivationModel({entities,operations},o);}
    catch(error){reject("invalid-derivation",name+": "+String(error),source);continue;}
    // A derived field is never edited by a client.
    for(const d of o.derive??[]){
      const parts=d.target.split("."),details=o.behavior.createDetails;
      const owner=parts.length===1?e.name:details&&parts[0]===details.rowsField?details.childEntity:e.fields.find(f=>f.name===parts[0])?.reference?.target;
      const field=parts[parts.length-1];
      for(const other of operations)if(other.entity===owner&&other.behavior.kind==="patchFields"&&(other.editFields?.includes(field)||other.behavior.field===field))
        reject("invalid-derivation",name+" derives "+d.target+", which "+other.name+" edits",source);
    }
    // The request never carries what the server derives.
    if(o.behavior.kind==="create"){
      const dto=modelOfType(declaredInput(p,source)),rows=o.behavior.createDetails?.rowsField;
      const item=rows?modelOfType((dto?.properties.get(rows)?.type as Model|undefined)?.indexer?.value):undefined;
      for(const d of o.derive??[]){
        const [a,b]=d.target.split(".");
        if(b===undefined&&dto?.properties.has(a)||rows&&a===rows&&item?.properties.has(b))reject("invalid-derivation",name+" request carries the derived "+d.target,source);
      }
    }
  }
  // F4: a unit declaration names exactly the choices of its enum.
  for(const m of models)for(const prop of m.properties.values())
    if(prop.type.kind==="Enum"&&metadata(p,"unitScale",prop.type)&&!entities.find(e=>e.name===m.name)?.fields.find(f=>f.name===prop.name)?.unitScale)
      reject("invalid-unit-scale",m.name+"."+prop.name+" @unitScale declares each value of its enum once, in families of units with positive factors",prop);
  // F2: per-record access, groups and rows reached through relations.
  if(entities.some(e=>e.accessGrant||e.accessVia)||operations.some(o=>o.accessLevel)||entities.some(e=>e.fields.some(f=>f.readLevel))){
    try{sharedAccessModel({entities,operations});}
    catch(e){reject("invalid-shared-access",String(e),models[0]);}
  }
  try{intervalExclusionSql({entities,operations});}
  catch(e){reject("invalid-non-overlapping",String(e),models[0]);}
  try{compoundReferenceSql({entities,operations});}
  catch(e){reject("invalid-reference-together",String(e),models[0]);}
  // S26: account credentials, issued tokens and one-property body envelopes.
  {
    // GEN-5: an override names who besides the owner may change or remove a row:
    // holders of one capability and, for removal only, the owner of the row's
    // parent (its one reference to a "writes" owned entity, whose parent path
    // operations name it). Only on a "writes" owner, whose rows are readable.
    for(const e of entities)for(const f of e.fields.filter(x=>x.ownerOverride)){
      const o=f.ownerOverride!,parents=e.fields.filter(x=>x.reference&&entities.find(t=>t.name===x.reference!.target)?.fields.some(y=>y.ownerManaged&&y.ownerScope==="writes")&&
        // GEN-7: a reference to a row anyone may read, not named by a parent path, is no parent.
        operations.some(o=>o.entity===e.name&&o.wire?.parent?.field===x.name));
      const used=operations.some(x=>x.entity===e.name&&x.behavior.kind==="delete");
      if(!f.ownerManaged||f.ownerScope!=="writes"||f.reference||e.account||e.resourceAlias||
         !/^[a-z][a-z0-9]*(?:[._:-][a-z0-9]+)*$/.test(o.capability)||o.capability.length>128||
         operations.some(x=>x.entity===e.name&&x.capability===o.capability)||
         o.parentOwner!==undefined&&(o.parentOwner!=="delete"||parents.length!==1||!used))
        reject("invalid-owner-override",e.name+"."+f.name+" @ownerOverride needs a \"writes\" owner, a capability not used by the entity's own operations and, for parentOwner \"delete\", one reference to a \"writes\" owned parent and a delete",models.find(m=>m.name===e.name)??models[0]);
    }
    for(const e of entities)for(const f of e.fields)if(f.ownerScope!==undefined&&(f.ownerScope!=="writes"||!f.ownerManaged))
      reject("invalid-owner-scope",e.name+"."+f.name+" @ownerIdentity scope must be \"writes\"",models.find(m=>m.name===e.name)??models[0]);
    const accounts=entities.filter(e=>e.account);
    for(const e of accounts){
      const a=e.account!,login=e.fields.find(f=>f.name===a.login);
      const id=e.fields.find(f=>f.name===e.publicIdentity);
      if(a.identityMode!==undefined&&(a.identityMode!=="generated"||!id||id.type!=="string"||!id.required||id.nullable||!id.unique||id.ownerManaged||id.reference||id.pattern||id.choices||id.initial!==undefined||id.minLength!==36||id.maxLength!==36||a.login===id.name))
        reject("invalid-account-identity",e.name+" generated identity requires a distinct immutable 36-character string key",models.find(m=>m.name===e.name)??models[0]);
      if(accounts.length>1||!login||login.type!=="string"||!login.required||login.nullable||!login.unique||login.ownerManaged||
         !a.capabilities.length||a.capabilities.length>32||new Set(a.capabilities).size!==a.capabilities.length||
         a.capabilities.some(c=>!/^[A-Za-z][A-Za-z0-9._-]{0,100}$/.test(c)||c==="public"||/\.(tenant|checked)$/.test(c))||!["Bearer","Token"].includes(a.scheme))
        reject("invalid-account",e.name+" @account requires one entity, a unique required string login field, 1–32 grant names and Bearer or Token",models.find(m=>m.name===e.name)??models[0]);
    }
    const modelOf=(t:Type|undefined):Model|undefined=>t?.kind==="Model"&&!t.indexer?t:undefined;
    for(const o of operations){
      const source=sourceOperations.get(o.name);
      if(!source)continue;
      const req=metadata(p,"requestEnvelope",source),res=metadata(p,"responseEnvelope",source),tok=metadata(p,"issueToken",source);
      const [http]=getHttpOperation(p,source);
      const unwrap=(m:Model|undefined,name:unknown)=>{
        if(name===undefined)return m;
        const only=m&&m.properties.size===1?m.properties.get(String(name)):undefined;
        return only&&!only.optional?modelOf(only.type):undefined;
      };
      const ok=(v:unknown)=>v===undefined||typeof v==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v);
      const body=unwrap(modelOf(http.parameters.body?.type),req?.name);
      const success=http.responses.find(r=>r.statusCodes===200||r.statusCodes===201)?.responses[0]?.body?.type;
      const result=unwrap(modelOf(success),res?.name);
      const passwords=body?[...body.properties.values()].filter(x=>metadata(p,"password",x)):[];
      const account=entities.find(e=>e.name===o.entity)?.account;
      const accountModel=models.find(m=>m.name===o.entity);
      const managed=accountModel&&metadata(p,"managedIdentity",accountModel);
      const lookup=metadata(p,"loginBy",source);
      const loginInput=lookup?String(lookup.input??""):account?.login??"";
      const loginProp=body?.properties.get(loginInput);
      const localLogin=o.behavior.kind==="login"&&account?.identityMode==="generated"&&!managed;
      const tokenOnly=localLogin&&tok!==undefined&&result?.properties.size===1&&result.properties.has(String(tok.field));
      const schemeField=tok?.schemeField;
      const tokenOps=["login","currentAccount","updateAccount"].includes(o.behavior.kind)||o.behavior.kind==="create"&&!!account;
      const problems=[
        !ok(req?.name)||!ok(res?.name)||!ok(tok?.field),
        req!==undefined&&(!http.parameters.body||!body),
        res!==undefined&&!result,
        passwords.length>1||(passwords.length===1&&(!account||!["create","login","updateAccount"].includes(o.behavior.kind)||passwords[0].optional!==(o.behavior.kind==="updateAccount")||typeOfField(passwords[0])?.type!=="string")),
        (o.behavior.kind==="login"||o.behavior.kind==="create"&&!!account)&&passwords.length!==1,
        o.behavior.kind==="login"&&(body?.properties.size!==2||!loginProp||(lookup!==undefined&&(!localLogin||loginProp.optional||typeOfField(loginProp)?.type!=="string"||typeOfField(loginProp)?.nullable))),
        lookup!==undefined&&!localLogin,
        schemeField!==undefined&&(!localLogin||!ok(schemeField)||schemeField===tok?.field||!result||result.properties.size!==2||!result.properties.has(String(schemeField))),
        tok!==undefined&&(!tokenOps||!result||typeOfField(result.properties.get(String(tok.field))!)?.type!=="string"),
        tokenOps&&tok===undefined&&o.behavior.kind!=="currentAccount"&&!(o.behavior.kind==="create"&&account?.identityMode==="generated"&&!managed)
      ];
      if(problems.some(Boolean)){reject("invalid-account-operation",o.name+" requires a valid credential body and declared token response; envelopes are optional and, when declared, must have one property",source);continue;}
      if(lookup!==undefined){o.loginLookup={input:loginInput,fields:String(lookup.fields??"").split(",").map(s=>s.trim())};}
      // GEN-1: a generated local account's sign-up may acknowledge without a
      // token, and sign-up or the current-account read may publish a closed
      // subset of the profile. The identity and owner-managed columns stay out.
      if(["create","currentAccount"].includes(o.behavior.kind)&&account?.identityMode==="generated"&&!managed){
        const entity=entities.find(e=>e.name===o.entity)!;
        const props=result?[...result.properties.values()]:[];
        const literal=(t:Type)=>t.kind==="String"||t.kind==="Boolean"||t.kind==="Number";
        if(o.behavior.kind==="create"&&tok===undefined&&props.length&&props.every(x=>literal(x.type))){
          if(props.length>8||props.some(x=>x.optional||!ok(x.name))){reject("invalid-account-reply",o.name+" acknowledgment requires one to eight required literal fields",source);continue;}
          o.accountReply={acknowledgment:Object.fromEntries(props.map(x=>[x.name,(x.type as unknown as {value:string|number|boolean}).value]))};
        }else{
          const keys=props.map(x=>x.name).filter(n=>n!==(tok?String(tok.field):undefined));
          const profile=entity.fields.filter(f=>f.name!==entity.publicIdentity&&!f.ownerManaged).map(f=>f.name);
          const bad=props.some(x=>x.optional)||(tok!==undefined&&!result?.properties.has(String(tok.field)))||
            keys.some(k=>{const f=entity.fields.find(f=>f.name===k),t=typeOfField(result!.properties.get(k)!);
              return !f||!profile.includes(k)||!t||t.type!==f.type||!!t.nullable!==!!f.nullable;})||
            (tok===undefined&&!keys.length)||!result;
          if(bad){reject("invalid-account-reply",o.name+" must answer with required profile fields of "+entity.name+" (no identity), an optional declared token, or a constant acknowledgment",source);continue;}
          if(tok===undefined||keys.slice().sort().join()!==profile.slice().sort().join())o.accountReply={fields:keys};
        }
      }
      if(tokenOnly||schemeField!==undefined){
        const keys=[String(tok?.field),...(schemeField!==undefined?[String(schemeField)]:[])];
        if(!result||result.properties.size!==keys.length||keys.some(k=>{const f=result.properties.get(k);return !f||f.optional||typeOfField(f)?.type!=="string"||typeOfField(f)?.nullable;})){reject("invalid-account-operation",o.name+" requires a closed token response with required string fields",source);continue;}
        o.tokenResponse=schemeField===undefined?{}:{schemeField:String(schemeField)};
      }
      const respond=metadata(p,"respondWith",source);
      if(respond){
        const target=operations.find(x=>x.name===String(respond.operation));
        const fk=entities.find(e=>e.name===o.entity)?.fields.find(f=>f.name===o.behavior.field);
        const resource=entities.find(e=>e.name===o.entity)?.resourceAlias;
        const localMutation=!!resource&&["create","patchFields","resourceRelate","resourceUnrelate"].includes(o.behavior.kind)&&target?.entity===o.entity&&target.capability==="public"&&!!target.responseMapping&&!res;
        if(!target||target.behavior.kind!=="get"||(!localMutation&&(!["relate","unrelate"].includes(o.behavior.kind)||target.entity!==fk?.reference?.target))){
          reject("invalid-respond-with",o.name+" @respondWith requires a relation GET or a checked resource mutation and its own public GET",source);continue;
        }
        o.respondWith=target.name;
      }else if(["relate","unrelate","resourceRelate","resourceUnrelate"].includes(o.behavior.kind)){
        reject("invalid-respond-with",o.name+" requires @respondWith naming the GET of its related row",source);continue;
      }
      if(o.behavior.kind==="updateAccount"&&(!body||!body.properties.size||[...body.properties.values()].some(f=>!f.optional))){
        reject("invalid-account-update",o.name+" requires a closed optional-field update DTO",source);continue;
      }
      const normalization=metadata(p,"normalizeEmptyToNull",source);
      if(normalization){
        const names=String(normalization.fields??"").split(",").map(s=>s.trim()),entity=entities.find(e=>e.name===o.entity);
        if(o.behavior.kind!=="updateAccount"||entity?.account?.identityMode!=="generated"||!body||names.length>8||new Set(names).size!==names.length||names.some(n=>!body.properties.has(n)||!entity.fields.some(f=>f.name===n&&f.type==="string"&&f.nullable&&!f.unique&&!f.reference&&!f.ownerManaged&&f.initial===undefined))){reject("invalid-empty-normalization",o.name+" requires explicitly selected nullable account edit fields",source);continue;}
        o.emptyToNull=names.sort();
      }
      if(passwords.length)o.password=passwords[0].name;
      // GEN-1: a sign-up or account edit may declare its own password bounds;
      // undeclared bounds keep the reviewed default of 8 to 256 characters.
      if(passwords.length&&o.behavior.kind!=="login"){
        const min=getMinLength(p,passwords[0]),max=getMaxLength(p,passwords[0]);
        if(min!==undefined||max!==undefined){
          const bounds={min:min??8,max:max??256};
          if(!Number.isInteger(bounds.min)||!Number.isInteger(bounds.max)||bounds.min<1||bounds.max>1024||bounds.min>bounds.max){reject("invalid-password-bounds",o.name+" password bounds must satisfy 1 <= minLength <= maxLength <= 1024",source);continue;}
          o.passwordBounds=bounds;
        }
      }
      if(tok)o.issueToken=String(tok.field);
      if(req)o.requestEnvelope=String(req.name);
      if(res)o.responseEnvelope=String(res.name);
      try{accountLoginWire({entities},o);}catch(error){reject("invalid-account-operation",String(error),source);}
    }
  }
  // Register the closed managed-identity candidate only after password/token
  // metadata has been collected. Both targets still reject this profile
  // until the new issuer and administrative boundary are wired.
  for(const m of models){
    const meta=metadata(p,"managedIdentity",m);
    if(meta===undefined)continue;
    try{
      const e=entities.find(e=>e.name===m.name),specs=meta.specs;
      if(!e||!Array.isArray(specs)||specs.length!==1||typeof specs[0]!=="string")throw Error("one descriptor on an entity");
      e.managedIdentity=JSON.parse(specs[0]);
      if(e.managedIdentity===null)throw Error("null descriptor");
    }catch(error){reject("invalid-account",m.name+" "+String(error),m);}
  }
  try{
    const managed=bindManagedIdentity({entities,operations});
    const contextualPolicy=bindManagedContextualPolicy({entities,operations});
    if(managed){
      const source=sourceOperations.get(managed.loginOperation)!;
      const [http]=getHttpOperation(p,source);
      const input=http.parameters.body?.type,output=http.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type;
      const wire=(m:Type|undefined,depth=0):Record<string,unknown>=>{
        if(depth>2||m?.kind!=="Model"||m.baseModel||m.indexer)throw Error("plain identity DTO");
        const properties:Record<string,unknown>={};
        for(const prop of m.properties.values()){
          if(prop.type.kind==="Model"&&prop.type.name==="Array"&&prop.type.indexer?.value.kind==="Model"){
            const max=getMaxItems(p,prop);
            if(max===undefined||max>100||getEncode(p,prop))throw Error("bounded identity directory array");
            properties[prop.name]={type:"array",maxItems:max,items:wire(prop.type.indexer.value,depth+1)};continue;
          }
          if(prop.type.kind==="Model"&&!prop.type.indexer&&prop.type.name!=="Array"){properties[prop.name]=wire(prop.type,depth+1);continue;}
          const f=field(p,prop);
          // Decimals travel as JSON strings; a nullable value is anyOf its schema and null, as the OpenAPI emitter writes it.
          if(!f||!["string","int32","decimal"].includes(f.type)||(f.type==="decimal")!==!!getEncode(p,prop))throw Error("plain identity field");
          const leaf:Record<string,unknown>=f.type==="decimal"?{type:"string",format:"decimal"}:{type:f.type==="int32"?"integer":"string",...(f.minLength===undefined?{}:{minLength:f.minLength}),...(f.maxLength===undefined?{}:{maxLength:f.maxLength}),...(f.pattern===undefined?{}:{pattern:f.pattern}),...(f.choices?{enum:f.choices.map(c=>c.value)}:{})};
          const bounds={...(f.min===undefined?{}:{minimum:f.min}),...(f.max===undefined?{}:{maximum:f.max})};
          properties[prop.name]=f.nullable?{anyOf:[leaf,{type:"null"}],...bounds}:{...leaf,...bounds};
        }
        return {type:"object",properties,required:[...m.properties.values()].filter(p=>!p.optional).map(p=>p.name)};
      };
      const paths:Record<string,unknown>={[http.path]:{post:{requestBody:{required:true,content:{"application/json":{schema:wire(input)}}},responses:{"200":{content:{"application/json":{schema:wire(output)}}},"400":{},"401":{}}}}};
      if(managed.provisionOperation&&managed.logoutOperation){
        const [pr]=getHttpOperation(p,sourceOperations.get(managed.provisionOperation)!);
        const [lo]=getHttpOperation(p,sourceOperations.get(managed.logoutOperation)!);
        paths[pr.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(pr.parameters.body?.type)}}},responses:{"204":{},"400":{},"401":{},"403":{},"409":{}}}};
        paths[lo.path]={post:{responses:{"204":{},"400":{},"401":{},"403":{}}}};
      }
      if(managed.passwordResetRequestOperation){
        for(const [name,codes] of [[managed.passwordResetRequestOperation,["204","400","404","409"]],[managed.passwordResetCompleteOperation!,["204","400","401","410"]]] as const){
          const [rs]=getHttpOperation(p,sourceOperations.get(name)!);
          paths[rs.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(rs.parameters.body?.type)}}},responses:Object.fromEntries(codes.map(c=>[c,{}]))}};
        }
      }
      if(managed.passwordChangeOperation){
        const [ch]=getHttpOperation(p,sourceOperations.get(managed.passwordChangeOperation)!);
        paths[ch.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(ch.parameters.body?.type)}}},responses:{"204":{},"400":{},"401":{},"403":{}}}};
      }
      for(const name of Object.values(managed.adminOperations??{})){
        const [operation]=getHttpOperation(p,sourceOperations.get(name)!);
        const declared=operations.find(o=>o.name===name)!;
        const responses:Record<string,unknown>={};
        for(const status of declared.statuses){
          responses[String(status)]=status===200?{content:{"application/json":{schema:wire(operation.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type)}}}:{};
        }
        paths[operation.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(operation.parameters.body?.type)}}},responses}};
      }
      assertManagedIdentityLoginSchema({entities,operations},{paths});
      // Every contextual family shares one wire shape: a closed JSON body on POST and the family's status set.
      for(const entry of contextualPolicy.operations){
        const family=MANAGED_CONTEXTUAL_FAMILIES.find(f=>f.family===entry.family)!;
        const [ctx]=getHttpOperation(p,sourceOperations.get(entry.operation)!);
        const success=family.body?wire(ctx.responses.find(r=>r.statusCodes===family.success)?.responses[0]?.body?.type):undefined;
        paths[ctx.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(ctx.parameters.body?.type)}}},responses:managedContextualWireResponses(entry.family,success)}};
        family.assert(entry.scopeIr,entry.operation,{paths});
      }
      // The transaction log read: a closed window in, a bounded newest-first page out.
      const log=bindManagedTransactionLog({entities,operations});
      if(log){
        const [lg]=getHttpOperation(p,sourceOperations.get(log.operation)!);
        paths[lg.path]={post:{requestBody:{required:true,content:{"application/json":{schema:wire(lg.parameters.body?.type)}}},responses:{"200":{content:{"application/json":{schema:wire(lg.responses.find(r=>r.statusCodes===200)?.responses[0]?.body?.type)}}},"400":{},"401":{},"403":{}}}};
        assertManagedTransactionLogSchema({entities,operations},{paths});
      }
    }
  }catch(error){reject("invalid-account",String(error),models[0]);}
  try{accountRelationshipPlans({entities,operations});}
  catch(e){reject("invalid-account-projection",String(e),models[0]);}
  for(const e of entities.filter(e=>e.resourceAlias)){
    const create=operations.find(o=>o.entity===e.name&&o.behavior.kind==="create"),source=create&&sourceOperations.get(create.name);
    const outer=source&&getHttpOperation(p,source)[0].parameters.body?.type;
    const dto=create?.requestEnvelope&&outer?.kind==="Model"?outer.properties.get(create.requestEnvelope)?.type:outer;
    const keys=dto?.kind==="Model"?dto.properties:undefined;
    const sourceProp=keys?.get(e.resourceAlias!.source),sourceField=e.fields.find(f=>f.name===e.resourceAlias!.source),input=sourceProp?field(p,sourceProp):undefined;
    if(!keys||keys.has(e.publicIdentity)||keys.has(e.resourceAlias!.field)||e.fields.some(f=>f.serverTimestamp!==undefined&&keys.has(f.name))||!sourceField||!input||input.type!=="string"||!input.required||input.nullable||input.minLength!==sourceField.minLength||input.maxLength!==sourceField.maxLength||(create?.requestEnvelope&&!create.respondWith))
      reject("invalid-resource-alias-dto",e.name+" create must omit the generated identity and alias and include its source",source??models[0]);
  }
  for(const e of entities.filter(e=>e.resourceTags)){
    const t=e.resourceTags!,create=operations.find(o=>o.entity===e.name&&o.behavior.kind==="create"),source=create&&sourceOperations.get(create.name);
    const outer=source&&getHttpOperation(p,source)[0].parameters.body?.type;
    const dto=create?.requestEnvelope&&outer?.kind==="Model"?outer.properties.get(create.requestEnvelope)?.type:outer;
    const prop=dto?.kind==="Model"?dto.properties.get(t.name):undefined,item=prop?.type.kind==="Model"?prop.type.indexer?.value:undefined;
    if(!e.resourceAlias||!prop?.optional||getMaxItems(p,prop)!==t.maximum||item?.kind!=="Scalar"||item.name!=="string")reject("invalid-resource-tags",e.name+" requires an optional bounded string array on its projected create DTO",source??models[0]);
  }
  for(const o of operations.filter(o=>o.editFields!==undefined&&(o.behavior.field!==undefined||entities.find(e=>e.name===o.entity)?.resourceAlias)))if(o.behavior.kind!=="patchFields"||!["PATCH","PUT"].includes(o.method)||!o.respondWith||!entities.find(e=>e.name===o.entity)?.resourceAlias)
    reject("invalid-edit-fields",o.name+" requires a projected stable-resource PATCH or PUT",sourceOperations.get(o.name)??models[0]);
  // GEN-5: a multi-column edit of plain declared fields, in one UPDATE. PATCH
  // takes any non-empty subset (every DTO property optional), PUT replaces them
  // all (every DTO property required). Each DTO property repeats the stored
  // field's type and constraints; identity, owner, state, derived, server and
  // sensitive fields stay out, and so does a field that a transition drives.
  for(const o of operations.filter(o=>o.editFields!==undefined&&o.behavior.field===undefined&&!entities.find(e=>e.name===o.entity)?.resourceAlias)){
    const e=entities.find(x=>x.name===o.entity)!,source=sourceOperations.get(o.name)!,dto=modelOfType(declaredInput(p,source));
    const names=o.editFields!,put=o.method==="PUT";
    const driven=new Set(operations.filter(x=>x.entity===e.name&&x.behavior.kind==="transition").map(x=>x.behavior.field));
    // A child's parent comes from the path on create and never moves (GEN-4).
    const parentFields=new Set(operations.filter(x=>x.entity===e.name&&x.wire?.parent).map(x=>x.wire!.parent!.field));
    const bad=o.behavior.kind!=="patchFields"||!["PATCH","PUT"].includes(o.method)||!names.length||names.length>16||new Set(names).size!==names.length||
      e.account||e.managedIdentity||e.versioned||e.versionedBy||e.resourceTags||e.resourceMembership||e.resourceChildren||(e.uniqueTogether&&names.some(n=>e.uniqueTogether!.includes(n)))||e.uniqueWhen||e.nonOverlapping||e.referenceTogether||e.deferred||
      o.behavior.audit||o.behavior.input!==undefined||o.respondWith||o.precondition||o.capability==="public"||
      ![200,400,404].every(c=>o.statuses.includes(c))||!dto||dto.properties.size!==names.length||
      names.some(n=>{
        const f=e.fields.find(x=>x.name===n),prop=dto.properties.get(n);
        // GEN-6: a structured value is replaced whole; the DTO repeats its shape or item bounds.
        if(f&&prop&&(f.type==="object"||f.type==="list")){
          const value=structuredField(p,prop,()=>{});
          return !value||prop.optional!==!put||value.type!==f.type||value.nullable!==f.nullable||driven.has(f.name)||parentFields.has(f.name)||
            JSON.stringify(value.shape)!==JSON.stringify(f.shape)||JSON.stringify(value.items)!==JSON.stringify(f.items)||value.minItems!==f.minItems||value.maxItems!==f.maxItems;
        }
        const actual=prop?field(p,prop):undefined;
        return !f||!prop||!actual||n===e.publicIdentity||f.ownerManaged||f.serverIdentity||f.serverTimestamp!==undefined||f.readCapability||f.assignedReviewer||
          f.initial!==undefined||f.fixedInitial||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||
          f.requiredWhen||f.forbidWhen||f.afterField||f.greaterThanField||driven.has(f.name)||parentFields.has(f.name)||
          // F4: an exact decimal is edited with the same precision, scale and bounds as stored.
          JSON.stringify(actual.decimal)!==JSON.stringify(f.decimal)||
          !["string","int32","boolean","utcDateTime","decimal"].includes(f.type)||prop.optional!==!put||actual.type!==f.type||actual.nullable!==f.nullable||
          actual.min!==f.min||actual.max!==f.max||actual.minLength!==f.minLength||actual.maxLength!==f.maxLength||actual.pattern!==f.pattern||
          JSON.stringify(actual.choices)!==JSON.stringify(f.choices)||actual.ownerManaged||actual.reference;
      });
    if(bad)reject("invalid-edit-fields",o.name+" must PATCH (all optional) or PUT (all required) exactly its listed plain editable fields with the stored types and constraints",source);
  }
  if(entities.some(e=>e.resourceAlias||e.resourceTags||e.resourceMembership||e.resourceChildren||e.fields.some(f=>f.ownerManaged&&f.reference))||operations.some(o=>["resourceRelate","resourceUnrelate","resourceChildCreate","resourceChildList","resourceChildDelete","resourceTagList","resourceFeed"].includes(o.behavior.kind))){
    try{compileOwnerScopes({entities,operations});}
    catch(e){reject("invalid-local-account-owner",String(e),models[0]);}
  }
  // Task menu entries (presentation only) for operations that have a UI form.
  const TASK_KINDS=new Set(["create","listPage","patchFields","patchTogether","transition","delete","reset","view","selectOne",
    "ownedCollectionDelete","ownedCollectionReplace","atomicBatchIncrement","atomicRelatedDecrement",
    // S29b: related toggles, delimited text import and export are user actions
    // with a form too (path-only, text area or download).
    "relate","unrelate","importRecords","exportRecords"]);
  const taskLabels=new Set<string>();
  let startupTask=false;
  for(const o of operations){
    const source=sourceOperations.get(o.name);
    const meta=source?metadata(p,"uiTask",source):undefined;
    if(!meta)continue;
    const label=typeof meta.label==="string"?meta.label.trim():"",order=meta.order===undefined?100:Number(meta.order);
    if(!TASK_KINDS.has(o.behavior.kind)||o.capability==="public"||label.length<1||label.length>80||/[\u0000-\u001f<>]/.test(label)||
       !Number.isInteger(order)||order<0||order>999||taskLabels.has(label.toLowerCase())){
      reject("invalid-ui-task",o.name+" requires a protected operation with a UI form, a unique 1–80 character label and an order 0–999",source!);continue;
    }
    const mode=meta.mode;
    if(mode!==undefined&&!(
      mode==="saveFile"&&o.behavior.kind==="exportRecords"||
      mode==="startupWhenEmpty"&&!startupTask&&o.behavior.kind==="importRecords"&&
      operations.filter(x=>x.entity===o.entity&&x.behavior.kind==="listPage"&&x.capability!=="public").length===1
    )){
      reject("invalid-ui-task",o.name+" file task mode requires a text export or one startup import with a protected list operation",source!);continue;
    }
    if(mode==="startupWhenEmpty")startupTask=true;
    taskLabels.add(label.toLowerCase());
    o.uiTask={label,order,...(mode===undefined?{}:{mode:mode as "startupWhenEmpty"|"saveFile"})};
  }
  try{bindProtectedCollections({entities,operations});}
  catch(e){reject("invalid-read-collection",String(e),models[0]);}
  try{deferredPlans({entities,operations});}
  catch(e){reject("invalid-deferred",String(e),models[0]);}
  // Validate the same closed schema shape against TypeSpec before the OpenAPI
  // emitter, and again against the emitted OpenAPI at generation.
  const rankedShape=(m:Model,depth=0,collections=false):unknown=>{
    if(depth>2||m.indexer||m.baseModel)throw Error("plain bounded model");
    const properties:Record<string,unknown>=Object.create(null);
    for(const prop of m.properties.values()){
      if(prop.type.kind==="Model"){
        if(collections&&prop.type.name==="Array"&&prop.type.indexer?.value?.kind==="Model"){
          const min=getMinItems(p,prop),max=getMaxItems(p,prop);
          properties[prop.name]={type:"array",items:rankedShape(prop.type.indexer.value,depth+1,collections),...(min===undefined?{}:{minItems:min}),...(max===undefined?{}:{maxItems:max})};
        }else properties[prop.name]=rankedShape(prop.type,depth+1,collections);
        continue;
      }
      const f=typeOfField(prop);
      if(!f||f.nullable||f.choices||getPattern(p,prop)!==undefined)throw Error("plain scalar "+prop.name);
      const enc=getEncode(p,prop);
      if(f.type==="decimal"?(enc?.type.name!=="string"||enc.encoding!==undefined):!!enc&&f.type!=="utcDateTime")throw Error("wire encoding "+prop.name);
      const v:Record<string,unknown>={type:f.type==="int32"?"integer":"string"};
      if(f.type==="int32")v.format="int32";
      if(f.type==="utcDateTime")v.format="date-time";
      if(f.type==="decimal")v.format="decimal";
      const bounds=f.type==="string"?[["minLength",getMinLength(p,prop)],["maxLength",getMaxLength(p,prop)]]:f.type==="int32"?[["minimum",getMinValue(p,prop)],["maximum",getMaxValue(p,prop)]]:[];
      for(const [k,b] of bounds)if(typeof k==="string"&&b!==undefined)v[k]=b;
      properties[prop.name]=v;
    }
    return {type:"object",properties:{...properties},required:[...m.properties.values()].filter(p=>!p.optional).map(p=>p.name)};
  };
  for(const [name,model] of rankedModels)try{
    if(model.kind==="rankedTransaction")assertRankedWireSchemas(rankedWirePlan({entities,operations},name),rankedShape(model.input),rankedShape(model.output));
    else if(model.kind==="rankedCollectionTransaction")assertRankedCollectionSchemas(bindRankedCollectionCommand({entities,operations},name),rankedShape(model.input,0,true),rankedShape(model.output,0,true));
    else assertPartitionedPendingJobSchemas(bindPartitionedPendingJob({entities,operations},name),rankedShape(model.input),rankedShape(model.output));
  }catch(e){reject("invalid-ranked-transaction",name+" "+String(e),model.source);}
  try{windowedDistinctAggregatePlans({entities,operations});}
  catch(e){reject("invalid-windowed-aggregate",String(e),models[0]);}
  try{selectedReadPlans({entities,operations});}
  catch(e){reject("invalid-select-one",String(e),models[0]);}
  try{versionedDocuments({entities,operations});}
  catch(e){reject("invalid-versioned-document",String(e),models[0]);}
  try{resetPlans({entities,operations});}
  catch(e){reject("invalid-reset",String(e),models[0]);}
  try{cardinalitySql({entities,operations});}
  catch(e){reject("invalid-max-cardinality",String(e),models[0]);}
  try{batchIncrementPlans({entities,operations});}
  catch(e){reject("invalid-batch-increment",String(e),models[0]);}
  try{relatedDecrementPlans({entities,operations});}
  catch(e){reject("invalid-related-decrement",String(e),models[0]);}
  try{ownedCollectionPlans({entities,operations});}
  catch(e){reject("invalid-owned-collection",String(e),models[0]);}
  // S27c: an operation may declare an external error body: one object property
  // holding a map of string arrays, answered exactly as declared. Only the
  // statuses the runtime already raises are accepted, and each status once.
  {
    const EXTERNAL_ERROR_STATUS=new Set([400,401,403,404,409,422]);
    const stringArray=(t:Type|undefined):boolean=>t?.kind==="Model"&&t.name==="Array"&&
      t.indexer?.value?.kind==="Scalar"&&t.indexer.value.name==="string";
    for(const o of operations){
      const source=sourceOperations.get(o.name);
      if(!source)continue;
      const [http]=getHttpOperation(p,source);
      const rules=(metadata(p,"errorMessage",source) as unknown as {status:number;key:string;message:string;code?:string}[]|undefined)??[];
      const bodies:NonNullable<IrOperation["errorBodies"]>=[];
      for(const response of http.responses){
        const status=response.statusCodes;
        if(typeof status!=="number"||!EXTERNAL_ERROR_STATUS.has(status)||!o.statuses.includes(status))continue;
        // GEN-7: bodies whose model names its refusal cause are shaped refusals.
        const shaped=response.responses.filter(c=>{
          const model=c.properties.find(x=>x.kind==="statusCode")?.property.model;
          return !!model&&!!metadata(p,"refusal",model);
        });
        for(const content of shaped){
          const model=content.properties.find(x=>x.kind==="statusCode")!.property.model!;
          const cause=String(metadata(p,"refusal",model)?.cause);
          const shape=refusalShape(p,status,cause,content.body?.type);
          if(typeof shape==="string"){reject("invalid-refusal-body",o.name+" "+model.name+": "+shape,source);continue;}
          if(bodies.some(b=>b.cause===cause)){reject("ambiguous-error-body",o.name+" declares two bodies for refusal "+cause,source);continue;}
          bodies.push({status,envelope:"",cause:cause as NonNullable<NonNullable<IrOperation["errorBodies"]>[number]["cause"]>,fields:shape});
        }
        if(shaped.length)continue;
        const body=response.responses[0]?.body?.type;
        if(body?.kind!=="Model"||body.indexer||body.properties.size!==1)continue;
        const [envelope,property]=[...body.properties.entries()][0];
        const map=property.type;
        if(!/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(envelope)||map.kind!=="Model"||!map.indexer||
           map.indexer.key?.kind!=="Scalar"||map.indexer.key.name!=="string"||!stringArray(map.indexer.value))
          continue;
        if(bodies.some(b=>b.status===status||b.cause===DEFAULT_REFUSAL_CAUSE[status])){reject("ambiguous-error-body",o.name+" declares two bodies for HTTP "+status,source);continue;}
        if([401,403].includes(status)&&!rules.some(r=>r.status===status))continue;
        bodies.push({status,envelope});
      }
      const seen=new Set<string>();
      for(const rule of rules){
        // A shaped body's own message names its cause; other rules word its issues.
        const candidates=bodies.filter(b=>b.status===rule.status);
        const body=candidates.find(b=>b.cause!==undefined&&b.cause===rule.code&&b.fields?.some(f=>f.role==="message"&&f.name===rule.key))??
          candidates.find(b=>b.cause===undefined||b.cause==="validation"&&b.fields?.some(f=>f.role==="issues")),key=rule.key,code=rule.code;
        const selector=String(rule.status)+":"+String(code??"default")+":"+(code===undefined?"":String(key));
        if(!body||typeof key!=="string"||!(key==="*"&&code!==undefined||/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)&&!["constructor","prototype","__proto__"].includes(key))||
          typeof rule.message!=="string"||!rule.message.trim()||rule.message.length>160||/[\x00-\x1f\x7f]/.test(rule.message)||
          (code!==undefined&&(typeof code!=="string"||! /^[a-z][a-z0-9_]{0,39}$/.test(code)))||
          seen.has(selector)||rules.length>64){
          reject("invalid-error-message",o.name+" requires a unique bounded error message on a declared error-map status",source);continue;
        }
        seen.add(selector);
        (body.messages??=[]).push({key,message:rule.message,...(code!==undefined?{code}:{})});
      }
      for(const b of bodies)if(b.cause!==undefined&&bodies.some(x=>x.cause===undefined&&(x.status===b.status&&DEFAULT_REFUSAL_CAUSE[b.status]===b.cause||DEFAULT_REFUSAL_CAUSE[x.status]===b.cause)))
        reject("ambiguous-error-body",o.name+" declares an error map and a shaped body for refusal "+b.cause,source);
      for(const body of bodies)body.messages?.sort((a,b)=>(a.code??"").localeCompare(b.code??"")||a.key.localeCompare(b.key));
      if(['login','updateAccount'].includes(o.behavior.kind)&&!o.statuses.includes(400)&&!bodies.some(b=>b.status===422))reject('invalid-account-operation',o.name+' requires an explicit external validation error body for 422',source);
      if(entities.find(e=>e.name===o.entity)?.resourceAlias&&o.statuses.includes(422)&&!o.statuses.includes(400)&&!bodies.some(b=>b.status===422))reject("invalid-resource-validation-status",o.name+" requires a declared 422 error map",source);
      if(bodies.length)o.errorBodies=bodies.sort((a,b)=>a.status-b.status);
    }
  }
  for(const o of operations){
    const source=sourceOperations.get(o.name),meta=source?metadata(p,"uiPublication",source):undefined;
    if(meta){const csv=(v:unknown)=>String(v??"").split(",").map(s=>s.trim());o.uiPublication={brand:String(meta.brand??""),routes:csv(meta.routes),fields:csv(meta.fields),profileFields:csv(meta.profileFields),tokenStorage:String(meta.tokenStorage??""),debug:String(meta.debug??""),pageSize:Number(meta.pageSize)};}
  }
  try{publicationUiManifest({entities,operations});}catch(e){reject("invalid-ui-publication",String(e),models[0]);}
  if (invalid) return undefined;
  // F1: every check above ran on the canonical form of a declared binding.
  // Record the declared verb and success status that the targets serve:
  for(const o of operations){
    const b=bindings.get(o.name);if(!b)continue;
    // op.method and op.statuses keep the canonical behaviour; wire.method
    // and wire.success are the transport the targets serve it with.
    o.wire={...(o.wire??{}),...(b.declared!==b.canonical?{method:b.declared.toUpperCase() as "POST"|"PUT"}:{}),...(b.success!==undefined?{success:b.success}:{})};
  }
  return {
    irVersion:"vnext-a0.1",
    namespace:models[0].namespace?.name || "Unknown",
    entities:entities.sort((a,b)=>a.name.localeCompare(b.name)),
    operations:operations.sort((a,b)=>a.name.localeCompare(b.name)),
  };
}

// F1: one capability check per target before anything is emitted. The
// compiled IR and the contract's OpenAPI go through each target's generator
// into a disposable directory; any refusal becomes a compile error on the
// refused operation (or the namespace), so a contract the compiler accepts is
// a contract both targets generate. An explicit "analysis-only" emitter option
// keeps the IR for research and writes the refusals to
// target-capability-report.json; the CLI never builds such a project.
const CHECKED_TARGETS=["nestjs","modular-spring"] as const;
async function targetCapabilities(context: EmitContext, ir: IrDocument){
  const [api]=await getOpenAPI3(context.program,{"openapi-versions":["3.1.0"]});
  const document=JSON.parse(JSON.stringify((api as {document?:unknown})?.document??{}));
  return CHECKED_TARGETS.map(target=>checkTarget(target,ir,document) as {target:string;ok:boolean;diagnostics:{operation?:string;entity?:string;message:string}[]});
}
export async function $onEmit(context: EmitContext): Promise<void> {
  const ir = compileDomain(context.program);
  if (!ir || context.program.compilerOptions.noEmit) return;
  const analysisOnly=(context.options as Record<string,unknown>|undefined)?.["analysis-only"]===true;
  const capabilities=await targetCapabilities(context,ir);
  const refusals=capabilities.filter(c=>!c.ok);
  if(refusals.length){
    const ops=new Map<string,Operation>();const models=new Map<string,Model>();
    navigateProgram(context.program,{operation(o){ops.set(o.name,o);},model(m){if(metadata(context.program,"entity",m))models.set(m.name,m);}});
    for(const r of refusals)for(const d of r.diagnostics){
      const target=(d.operation&&ops.get(d.operation))||(d.entity&&models.get(d.entity))||models.values().next().value||context.program.getGlobalNamespaceType();
      context.program.reportDiagnostic({code:"protocolia-target-capability",severity:analysisOnly?"warning":"error",
        message:"Target "+r.target+" refuses this contract"+(d.operation?" at operation "+d.operation:d.entity?" at entity "+d.entity:"")+": "+d.message,target});
    }
    if(!analysisOnly)return;
  }
  if(analysisOnly)await emitFile(context.program,{path:resolvePath(context.emitterOutputDir,"target-capability-report.json"),
    content:JSON.stringify({analysisOnly:true,note:"Analysis only: this IR is not a buildable application contract",targets:capabilities},null,2)+"\n"});
  const plan = planJhipster(ir);
  const out = context.emitterOutputDir;
  // Fail-closed for IR semantic defects. JDL is an explicitly partial projection.
  await emitFile(context.program,{
    path:resolvePath(out,"ir.json"),content:JSON.stringify(ir,null,2)+"\n",
  });
  if(plan.canEmitJdl){
    await emitFile(context.program,{
      path:resolvePath(out,"entities.jdl"),content:emitJdl(ir),
    });
    await emitFile(context.program,{
      path:resolvePath(out,"jhipster-app.jdl"),content:emitJhipsterApplicationJdl(ir),
    });
  }else{
    // Never leave a previously emitted scaffold that describes a different
    // contract. Adapter-local limitations must not block the canonical IR.
    for(const file of ["entities.jdl","jhipster-app.jdl"])
      try{
        await context.program.host.rm(resolvePath(out,file),{recursive:false});
      }catch(error){
        if((error as {code?:string}).code!=="ENOENT")throw error;
      }
  }
  await emitFile(context.program,{
    path:resolvePath(out,"jhipster-capability-report.json"),
    content:JSON.stringify(plan,null,2)+"\n",
  });
}
