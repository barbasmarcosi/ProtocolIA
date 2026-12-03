import {compileGroupedStock} from "./grouped-stock.mjs";
import {runtimeGroupedPlacement} from "./grouped-placement.mjs";
import {compileCompletedOrderDuration} from "./completed-order-duration.mjs";
import {runtimeFrozenReceipt} from "./frozen-order-receipt.mjs";
import {assertCreateDetails} from "./create-details.mjs";
// Experimental shared planner for local-int32-v0. It is deliberately NOT activated
// in either HTTP adapter. IR and OpenAPI are independently checked before SQL emission.
const ident=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(x);
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();
const quote=x=>{if(!ident(x)||snake(x).length>63)throw Error("Invalid SQL identifier");return '"'+snake(x)+'"';};
const lit=x=>{if(!ident(x))throw Error("Invalid wire identifier");return "'"+x+"'";};
const fail=()=>{throw Error("Invalid priced-document candidate IR/OpenAPI");};
const keys=["catalogEntity","childEntity","catalogScope","catalogUnits","catalogPrice","documentScope","tender","total","change","parentRef","catalogRef","lineUnits","linePrice","subtotal","rows","maxRows","profile"];
const sameKeys=(obj,expected)=>!!obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).sort().join(",")===[...expected].sort().join(",");
const deref=(api,s)=>{
  if(!s?.$ref)return s;
  const path=s.$ref;
  if(typeof path!=="string"||!path.startsWith("#/components/schemas/")&&!path.startsWith("#/components/requestBodies/")&&!path.startsWith("#/components/responses/"))fail();
  return path.slice(2).split("/").reduce((a,k)=>Object.hasOwn(a??{},k)?a[k]:undefined,api);
};
const fields=(e,n)=>e?.fields?.find(f=>f.name===n);
const clean=f=>f&&f.required===true&&f.nullable===false&&!f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&!f.choices&&!f.pattern&&!f.requiredWhen&&!f.forbidWhen&&!f.afterField&&!f.greaterThanField&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal;
const str=(f,unique=false,ref)=>clean(f)&&f.type==="string"&&f.unique===unique&&f.minLength===1&&f.maxLength===40&&(ref?f.reference?.target===ref&&f.reference?.onDelete==="restrict":!f.reference);
const int=(f,min,max)=>clean(f)&&f.type==="int32"&&f.unique===false&&!f.reference&&f.min===min&&f.max===max;
const shape=(e,names)=>e&&Array.isArray(e.fields)&&e.fields.length===names.length&&new Set(names).size===names.length&&names.every(n=>fields(e,n))&&new Set(names.map(snake)).size===names.length&&!e.uniqueWhen&&!e.overdueAlert&&!e.recipientIdentity;
const wireObject=(api,s,expected)=>{
  const m=deref(api,s);
  if(m?.type!=="object"||!sameKeys(m.properties,expected)||!Array.isArray(m.required)||m.required.length!==expected.length||!expected.every(k=>m.required.includes(k)))fail();
  return m.properties;
};
const wireString=(api,s)=>{const m=deref(api,s);if(m?.type!=="string"||m.minLength!==1||m.maxLength!==40)fail();};
const wireInt=(api,s,min,max)=>{const m=deref(api,s);if(m?.type!=="integer"||m.format!=="int32"||m.minimum!==min||m.maximum!==max)fail();};
export function planPricedDocument(ir,api,operationName){
  if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||!Array.isArray(ir.operations))fail();
  const ops=ir.operations.filter(o=>o.name===operationName);
  if(ops.length!==1)fail();
  const op=ops[0],b=op.behavior,c=b?.pricedDocument;
  const normalized=c?.profile==="local-int32-normalized-v2",scoped=normalized||c?.profile==="local-int32-scoped-v1",expectedKeys=scoped?[...keys,"scopeEntity","lookupField",...(c.expectedPrice!==undefined?["expectedPrice"]:[])]:keys;
  if(b?.kind!=="commitPricedDocument"||!sameKeys(b,["kind","pricedDocument"])||!sameKeys(c,expectedKeys)||!["local-int32-v0","local-int32-scoped-v1","local-int32-normalized-v2"].includes(c.profile)||c.maxRows!==20||expectedKeys.filter(k=>!["profile","maxRows"].includes(k)).some(k=>!ident(c[k]))||!ident(op.name)||!ident(op.entity)||op.method!=="POST"||typeof op.path!=="string"||op.path.includes("{")||op.statuses?.join(",")!=="201,400,401,403,409"||!/^[_a-zA-Z][_a-zA-Z0-9.:-]{0,127}$/.test(op.capability??"")||op.capability==="public")fail();
  const get=n=>{const es=ir.entities.filter(e=>e.name===n);if(es.length!==1)fail();return es[0];};
  const doc=get(op.entity),cat=get(c.catalogEntity),line=get(c.childEntity);
  if(new Set([doc.name,cat.name,line.name].map(snake)).size!==3||[doc,cat,line].some(e=>!ident(e.publicIdentity)||!str(fields(e,e.publicIdentity),true)))fail();
  const dn=[doc.publicIdentity,c.documentScope,c.tender,c.total,c.change],cn=[cat.publicIdentity,c.catalogScope,c.catalogUnits,c.catalogPrice],ln=[line.publicIdentity,c.parentRef,c.catalogRef,c.lineUnits,c.linePrice,c.subtotal];
  const scope=scoped?get(c.scopeEntity):null;
  const description=f=>clean(f)&&f.type==="string"&&!f.unique&&!f.reference&&f.minLength===1&&Number.isInteger(f.maxLength)&&f.maxLength>=1&&f.maxLength<=120;
  const reportOps=ir.operations.filter(o=>o.behavior?.kind==="groupedStockPage"||o.behavior?.groupedStock);
  const reports=compileGroupedStock(ir,api);
  const scopeRefs=scope?.fields.filter(f=>f.reference)??[];
  let placement=null;
  if(normalized){
    if(!c.expectedPrice||ir.entities.length!==11||reportOps.length)fail();
    const saleNames=new Set([doc.name,line.name]);
    const source={...ir,entities:ir.entities.filter(e=>!saleNames.has(e.name)),operations:ir.operations.filter(o=>!saleNames.has(o.entity))};
    if(source.entities.some(e=>e.fields.some(f=>saleNames.has(f.reference?.target))))fail();
    if(new Set(ir.entities.map(e=>snake(e.name))).size!==11||new Set(ir.operations.map(o=>o.name)).size!==ir.operations.length||
      new Set(ir.operations.map(o=>o.method+" "+o.path)).size!==ir.operations.length)fail();
    const duration=compileCompletedOrderDuration(source,api);
    if(duration.size!==1)fail();
    placement=runtimeGroupedPlacement({...source,operations:source.operations.filter(o=>!duration.has(o.name))},api);
    const b=placement?.op.behavior.groupedPlacement;
    if(!placement?.receipt||!b||b.stock!==cat.name||b.store!==scope?.name||b.stockStore!==c.catalogScope||b.stockProduct!==c.lookupField||b.quantity!==c.catalogUnits||scopeRefs.length!==1||scopeRefs[0].name!==b.storeEnterprise||
      !str(fields(cat,c.lookupField),false,b.product)||!str(scopeRefs[0],false,b.enterprise)||
      !int(fields(cat,b.minimum),0,999999)||fields(cat,b.maximum)?.greaterThanField!==b.minimum||
      new Set([cat.publicIdentity,c.catalogScope,c.catalogUnits,c.catalogPrice,c.lookupField,b.minimum,b.maximum]).size!==7)fail();
    const saleOps=ir.operations.filter(o=>saleNames.has(o.entity));
    const own=e=>saleOps.filter(o=>o.entity===e.name);
    if(own(doc).map(o=>o.behavior.kind).sort().join(",")!=="commitPricedDocument,get,listPage"||
      own(line).map(o=>o.behavior.kind).sort().join(",")!=="get,listPage,queryPage")fail();
    for(const e of [doc,line]){
      const read=own(e).find(o=>o.behavior.kind==="get").capability;
      if(!read||read==="public"||read===op.capability||own(e).some(o=>o!==op&&(o.capability!==read||
        Object.keys(o.behavior).some(k=>!(o.behavior.kind==="queryPage"?["kind","filters","sort"]:["kind"]).includes(k)))))fail();
    }
    const query=own(line).find(o=>o.behavior.kind==="queryPage"),filter=query.behavior.filters?.[0];
    if(query.behavior.filters?.length!==1||filter?.field!==c.parentRef||filter.parameter!==c.parentRef||filter.operator!=="eq"||filter.type!=="string"||filter.via||
      query.behavior.sort?.field!==line.publicIdentity||query.behavior.sort?.direction!=="asc")fail();
    if(source.operations.some(o=>o.capability===op.capability)||ir.operations.some(o=>typeof o.capability!=="string"||o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))fail();
    const patch=source.operations.find(o=>o.entity===cat.name&&o.behavior.kind==="patchFields");
    if(patch?.behavior.field!==c.catalogPrice||patch.behavior.input!==c.catalogPrice||patch.behavior.audit?.join(",")!==c.catalogPrice)fail();
  }
  const reportOp=reportOps.length===1?reportOps[0]:null,rc=reportOp?.behavior.groupedStock;
  const parent=rc?get(rc.enterprise):null;
  const hierarchy=!!scope&&!!parent&&!!rc&&reports.size===1&&reports.has(reportOp.name)&&
    scopeRefs.length===1&&new Set([parent.name,scope.name,cat.name,doc.name,line.name].map(snake)).size===5&&
    rc.store===scope.name&&rc.stock===cat.name&&rc.enterpriseRef===scopeRefs[0].name&&
    rc.storeRef===c.catalogScope&&rc.group===c.lookupField&&rc.quantity===c.catalogUnits&&
    str(scopeRefs[0],false,parent.name)&&str(fields(parent,parent.publicIdentity),true)&&
    shape(parent,parent.fields.map(f=>f.name))&&!parent.uniqueTogether&&parent.fields.length<=4&&
    parent.fields.filter(f=>f.name!==parent.publicIdentity).every(description)&&
    ir.operations.filter(o=>o.entity===parent.name).map(o=>o.behavior.kind).sort().join(",")==="create,get,groupedStockPage,listPage"&&
    ir.operations.filter(o=>o.entity===parent.name&&o!==reportOp).every(o=>Object.keys(o.behavior).join(",")==="kind"&&o.capability&&o.capability!=="public");
  if(reportOps.length&&!hierarchy)fail();
  const extra=cat.fields.filter(f=>!cn.includes(f.name)&&f.name!==c.lookupField);
  const catalogShape=scoped?(
    scope&&new Set([scope.name,cat.name,doc.name,line.name].map(snake)).size===4&&
    ident(scope.publicIdentity)&&shape(scope,scope.fields.map(f=>f.name))&&!scope.uniqueTogether&&
    str(fields(scope,scope.publicIdentity),true)&&scope.fields.length>=1&&scope.fields.length<=4&&
    scope.fields.filter(f=>f.name!==scope.publicIdentity).every(f=>description(f)||((hierarchy||normalized)&&f===scopeRefs[0]))&&
    str(fields(cat,c.catalogScope),false,scope.name)&&str(fields(doc,c.documentScope),false,scope.name)&&
    cat.uniqueTogether?.join(",")===[c.catalogScope,c.lookupField].join(",")&&!cn.includes(c.lookupField)&&
    (normalized?!!placement:str(fields(cat,c.lookupField)))&&cat.fields.length>=5&&cat.fields.length<=8&&extra.every(f=>description(f)||(normalized&&[placement.op.behavior.groupedPlacement.minimum,placement.op.behavior.groupedPlacement.maximum].includes(f.name)))&&
    shape(cat,[...cn,c.lookupField,...extra.map(f=>f.name)])
  ):(!cat.uniqueTogether&&shape(cat,cn)&&str(fields(doc,c.documentScope))&&str(fields(cat,c.catalogScope)));
  if(!shape(doc,dn)||!catalogShape||!shape(line,ln)||doc.uniqueTogether||line.uniqueTogether?.join(",")!==[c.parentRef,c.catalogRef].join(",")||!int(fields(cat,c.catalogUnits),0,1000000)||!int(fields(cat,c.catalogPrice),1,100000)||
    !int(fields(doc,c.tender),0,2000000000)||!int(fields(doc,c.total),1,2000000000)||!int(fields(doc,c.change),0,2000000000)||
    !str(fields(line,c.parentRef),false,doc.name)||!str(fields(line,c.catalogRef),false,cat.name)||!int(fields(line,c.lineUnits),1,1000)||!int(fields(line,c.linePrice),1,100000)||!int(fields(line,c.subtotal),1,100000000))fail();
  const receipt=normalized?null:runtimeFrozenReceipt(ir,api,op);
  // No alternate mutation surface on document/line, nor hidden stock effects
  // from other operation metadata. This deliberately rejects broad composition.
  const read=["get","listPage","queryPage","health","auditPage"];
  for(const other of ir.operations){
    if(other===op||other===receipt?.op||other===placement?.receipt?.op||other===placement?.op)continue;
    const ob=other.behavior;
    if(!ob)fail();
    if(Object.values(ob).some(v=>v&&typeof v==="object"&&(v.stockEntity===cat.name||v.childEntity===line.name||v.childEntity===doc.name||v.catalogEntity===cat.name)))fail();
    if([doc.name,line.name].includes(other.entity)&&!read.includes(ob.kind))fail();
    if(other.entity===cat.name&&![...read,"create"].includes(ob.kind)&&!(ob.kind==="patchFields"&&ob.field===c.catalogPrice&&ob.input===c.catalogPrice))fail();
  }
  const ep=api?.paths?.[op.path]?.post;
  if(!ep||!sameKeys(ep.responses,["201","400","401","403","409"]))fail();
  const req=deref(api,ep.requestBody);
  if(req?.required!==true)fail();
  const input=wireObject(api,req.content?.["application/json"]?.schema,[doc.publicIdentity,c.documentScope,c.tender,c.rows]);
  wireString(api,input[doc.publicIdentity]);wireString(api,input[c.documentScope]);wireInt(api,input[c.tender],0,2000000000);
  const arr=deref(api,input[c.rows]);
  if(arr?.type!=="array"||arr.minItems!==1||arr.maxItems!==20)fail();
  const rowKeys=[c.catalogRef,c.lineUnits,...(c.expectedPrice?[c.expectedPrice]:[])];
  if(new Set(rowKeys).size!==rowKeys.length)fail();
  const row=wireObject(api,arr.items,rowKeys);wireString(api,row[c.catalogRef]);wireInt(api,row[c.lineUnits],1,1000);
  if(c.expectedPrice)wireInt(api,row[c.expectedPrice],1,100000);
  const response=deref(api,ep.responses["201"]);
  const out=wireObject(api,response?.content?.["application/json"]?.schema,dn);
  wireString(api,out[doc.publicIdentity]);wireString(api,out[c.documentScope]);wireInt(api,out[c.tender],0,2000000000);wireInt(api,out[c.total],1,2000000000);wireInt(api,out[c.change],0,2000000000);
  return {operation:op.name,capability:op.capability,doc,cat,line,scope,receipt,placement,hierarchy:hierarchy?{parent,reportOp}:null,config:{...c}};
}
export function pricedDocumentCandidateSql(plan, schema='priced_candidate'){
  if(!['priced_candidate','public'].includes(schema))fail();
  // Fixed laboratory schema. Never accept arbitrary SQL, names or schema from HTTP.
  const {doc,cat,line,config:c}=plan;
  const q=quote,L=lit,table=e=>schema+'.'+q(e.name);
  const d=table(doc),a=table(cat),l=table(line),id=q(doc.publicIdentity),cid=q(cat.publicIdentity),lid=q(line.publicIdentity);
  const name=(schema==='public'?'protocolia_commit_':'commit_')+snake(plan.operation);
  if(!/^[a-z][a-z0-9_]{0,62}$/.test(name))fail();
  const fn=schema+'."'+name+'"';
  // Use actual IR names and existing adapter snake-case naming convention.
  // All values passed as parameters; identifiers restricted and quoted.
  const grouped=`SELECT (value->>${L(c.catalogRef)}) COLLATE "C" AS cid, sum((value->>${L(c.lineUnits)})::integer)::integer AS n${c.expectedPrice?`,min((value->>${L(c.expectedPrice)})::integer) AS low_price,max((value->>${L(c.expectedPrice)})::integer) AS high_price`:""} FROM jsonb_array_elements(p_lines) GROUP BY 1 ORDER BY 1`;
  const sql=`CREATE FUNCTION ${fn}(p_id text,p_scope text,p_tender integer,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,${schema} AS $$
DECLARE r record; item jsonb; stock_count integer; stock_price integer; total_value bigint:=0;
BEGIN
 IF p_id IS NULL OR char_length(p_id) NOT BETWEEN 1 AND 40 OR btrim(p_id)='' OR p_scope IS NULL OR char_length(p_scope) NOT BETWEEN 1 AND 40 OR btrim(p_scope)='' OR p_tender IS NULL OR p_tender NOT BETWEEN 0 AND 2000000000 OR p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' THEN RAISE EXCEPTION 'invalid document' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'invalid lines' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   IF jsonb_typeof(item)<>'object' THEN RAISE EXCEPTION 'invalid line' USING ERRCODE='22023'; END IF;
   IF NOT (item ? ${L(c.catalogRef)} AND item ? ${L(c.lineUnits)}) OR (SELECT count(*) FROM jsonb_object_keys(item))<>${c.expectedPrice?3:2} OR jsonb_typeof(item->${L(c.catalogRef)})<>'string' OR char_length(item->>${L(c.catalogRef)}) NOT BETWEEN 1 AND 40 OR btrim(item->>${L(c.catalogRef)})='' OR jsonb_typeof(item->${L(c.lineUnits)})<>'number' OR (item->>${L(c.lineUnits)}) !~ '^([1-9][0-9]{0,2}|1000)$'${c.expectedPrice?` OR NOT (item ? ${L(c.expectedPrice)}) OR jsonb_typeof(item->${L(c.expectedPrice)})<>'number' OR (item->>${L(c.expectedPrice)}) !~ '^([1-9][0-9]{0,4}|100000)$'`:''} THEN RAISE EXCEPTION 'invalid line' USING ERRCODE='22023'; END IF;
 END LOOP;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id,4297));
 IF EXISTS(SELECT 1 FROM ${d} WHERE ${id}=p_id) THEN RAISE EXCEPTION 'duplicate document' USING ERRCODE='23505'; END IF;
 FOR r IN ${grouped} LOOP
   SELECT ${q(c.catalogUnits)},${q(c.catalogPrice)} INTO stock_count,stock_price FROM ${a} WHERE ${cid}=r.cid AND ${q(c.catalogScope)}=p_scope FOR UPDATE;
   IF NOT FOUND OR r.n>1000 OR stock_count<r.n THEN RAISE EXCEPTION 'catalog conflict' USING ERRCODE='23514'; END IF;
   ${c.expectedPrice?"IF r.low_price<>stock_price OR r.high_price<>stock_price THEN RAISE EXCEPTION 'reviewed price conflict' USING ERRCODE='23514'; END IF;":""}
   total_value:=total_value+stock_price::bigint*r.n;
 END LOOP;
 IF total_value NOT BETWEEN 1 AND 2000000000 OR p_tender<total_value THEN RAISE EXCEPTION 'tender conflict' USING ERRCODE='23514'; END IF;
 INSERT INTO ${d}(${id},${q(c.documentScope)},${q(c.tender)},${q(c.total)},${q(c.change)}) VALUES(p_id,p_scope,p_tender,total_value::integer,(p_tender-total_value)::integer);
 FOR r IN ${grouped} LOOP
   UPDATE ${a} SET ${q(c.catalogUnits)}=${q(c.catalogUnits)}-r.n WHERE ${cid}=r.cid AND ${q(c.catalogScope)}=p_scope RETURNING ${q(c.catalogPrice)} INTO STRICT stock_price;
   INSERT INTO ${l}(${lid},${q(c.parentRef)},${q(c.catalogRef)},${q(c.lineUnits)},${q(c.linePrice)},${q(c.subtotal)}) VALUES(gen_random_uuid()::text,p_id,r.cid,r.n,stock_price,stock_price*r.n);
 END LOOP;
 RETURN jsonb_build_object(${L(doc.publicIdentity)},p_id,${L(c.documentScope)},p_scope,${L(c.tender)},p_tender,${L(c.total)},total_value::integer,${L(c.change)},(p_tender-total_value)::integer);
END;
$$;
REVOKE ALL ON FUNCTION ${fn}(text,text,integer,jsonb) FROM PUBLIC;
`;
  return {functionName:fn,sql};
}

// Composition is intentionally limited to ordinary masters and independently
// validated versioned details. No other effectful operation may target a
// priced-document resource. This is not a general effect-composition engine.
function assertIndependentResources(ir,plan){
 const protectedNames=new Set([plan.doc.name,plan.cat.name,plan.line.name,...(plan.scope?[plan.scope.name]:[])]);
 if(plan.receipt)protectedNames.add(plan.receipt.entity.name);
 if(plan.hierarchy)protectedNames.add(plan.hierarchy.parent.name);
 const extras=ir.entities.filter(e=>!protectedNames.has(e.name));
 if(ir.entities.length>8&&(!plan.hierarchy||!plan.receipt||ir.entities.length!==9))fail();
 if(!extras.length)return;
 if(!plan.scope||ir.entities.length>(plan.hierarchy&&plan.receipt?9:8))fail();
 const allNames=new Set(ir.entities.map(e=>e.name));
 if(allNames.size!==ir.entities.length||new Set(ir.entities.map(e=>snake(e.name))).size!==ir.entities.length)fail();
 const extraNames=new Set(extras.map(e=>e.name));
 const allowedTargets=new Set([...extraNames,plan.scope.name]);
 const allowedKeys={
  create:["kind","audit","createDetails"],get:["kind"],listPage:["kind"],
  queryPage:["kind","filters","sort"],sumDetails:["kind","detailSum"],
  transition:["kind","field","from","to","audit"],replaceDetails:["kind"],
  patchFields:["kind","field","input","audit"],delete:["kind","audit"]
 };
 for(const e of extras){
  if(!ident(e.name)||e.uniqueWhen||e.overdueAlert||e.recipientIdentity||!Array.isArray(e.fields)||
    e.fields.some(f=>f.ownerManaged||f.readCapability||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||
      f.reference&&(!allowedTargets.has(f.reference.target)||f.reference.onDelete!=="restrict")))fail();
 }
 const extraOps=ir.operations.filter(o=>extraNames.has(o.entity));
 for(const o of extraOps){
  const b=o.behavior,keys=allowedKeys[b?.kind];
  if(!keys||Object.keys(b).some(k=>!keys.includes(k))||!o.capability||o.capability==="public")fail();
  if(b.kind==="create"&&b.createDetails){
   if(!b.createDetails.versioned||!extraNames.has(b.createDetails.childEntity)||b.createDetails.chargeAmountField||b.createDetails.chargeTotalField)fail();
   assertCreateDetails(ir,extras.find(e=>e.name===o.entity),o);
  }
  if(b.detailSum&&!extraNames.has(b.detailSum.childEntity))fail();
  if(b.filters?.some(f=>f.via))fail();
 }
 // Every extra resource must be an ordinary master, a reviewed versioned
 // parent, or its child. Do not allow arbitrary mutation lifecycles.
 for(const e of extras){
  const ops=extraOps.filter(o=>o.entity===e.name);
  const creators=ops.filter(o=>o.behavior.kind==="create");
  const parents=extraOps.filter(o=>o.behavior.createDetails?.childEntity===e.name);
  if(creators.length!==1||parents.length>1)fail();
  if(creators[0].behavior.createDetails){
   if(parents.length||ops.some(o=>!["create","get","listPage","queryPage","sumDetails","replaceDetails","transition"].includes(o.behavior.kind)))fail();
  }else if(parents.length){
   if(ops.some(o=>!["create","get","listPage","queryPage","patchFields","delete"].includes(o.behavior.kind)))fail();
  }else if(ops.some(o=>!["create","get","listPage","queryPage"].includes(o.behavior.kind)))fail();
 }
}
/** Executable opt-in: reviewed local priced document plus independently bounded resources. */
export function runtimePricedDocument(ir,api){
 const candidates=ir.operations?.filter(o=>o.behavior?.kind==="commitPricedDocument"||o.behavior?.pricedDocument)??[];
 if(!candidates.length){if(ir.operations?.some(o=>(o.behavior?.kind==="receiveFrozenOrder"||o.behavior?.frozenReceipt)&&o.behavior?.frozenReceipt?.profile!=="local-placed-v1"))fail();return null;}
 const op=candidates[0],c=op.behavior.pricedDocument;
 const kinds=(entity)=>ir.operations.filter(o=>o.entity===entity).map(o=>o.behavior.kind).sort().join(",");
 const normalized=c?.profile==="local-int32-normalized-v2",scoped=normalized||c?.profile==="local-int32-scoped-v1";
 if(candidates.length!==1||!c||ir.entities.length<(scoped?4:3)||(!scoped&&ir.entities.length!==3)||
   (scoped?kinds(c.scopeEntity)!=="create,get,health,listPage"||kinds(c.catalogEntity)!=="create,get,listPage,patchFields,queryPage":kinds(c.catalogEntity)!=="create,get,health,listPage,patchFields")||
   kinds(op.entity)!=="commitPricedDocument,get,listPage"||
   kinds(c.childEntity)!==(c.expectedPrice?"get,listPage,queryPage":"get,listPage"))
   throw Error("UNSUPPORTED_PRICED_DOCUMENT_RUNTIME: incomplete local demo profile");
 const plan=planPricedDocument(ir,api,op.name);
 if(!normalized)assertIndependentResources(ir,plan);
 else if(!plan.placement?.receipt)fail();
 const catalogWrite=ir.operations.find(o=>o.entity===plan.cat.name&&o.behavior.kind==="create").capability;
 if(!catalogWrite||catalogWrite==="public"||catalogWrite===op.capability)fail();
 const readers=ir.operations.filter(o=>["get","listPage"].includes(o.behavior.kind));
 if(readers.some(o=>[catalogWrite,op.capability,"public"].includes(o.capability)))fail();
 if(ir.operations.some(o=>typeof o.capability!=="string"||o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))fail();
 const patch=ir.operations.find(o=>o.entity===plan.cat.name&&o.behavior.kind==="patchFields");
 if(patch.behavior.field!==c.catalogPrice||patch.behavior.input!==c.catalogPrice||patch.capability!==catalogWrite||patch.behavior.audit?.join(",")!==c.catalogPrice)fail();
 const requiredRead=scoped?[...new Set([plan.scope.name,plan.cat.name].map(name=>ir.operations.find(o=>o.entity===name&&o.behavior.kind==="get").capability))]:[];
 if(scoped){
   const query=ir.operations.find(o=>o.entity===plan.cat.name&&o.behavior.kind==="queryPage");
   const filters=query.behavior.filters;
   if(query.capability!==ir.operations.find(o=>o.entity===plan.cat.name&&o.behavior.kind==="get").capability||
     !Array.isArray(filters)||![2,3].includes(filters.length)||
     (filters.length===3&&!filters.some(f=>f.field===c.catalogUnits&&f.operator==="lte"&&f.type==="int32"&&!f.via))||
     ![c.catalogScope,c.lookupField].every(field=>filters.some(f=>f.field===field&&f.parameter===field&&f.operator==="eq"&&f.type==="string"&&!f.via))||
     query.behavior.sort?.field!==plan.cat.publicIdentity||query.behavior.sort?.direction!=="asc")fail();
 }
 if(c.expectedPrice){
   const query=ir.operations.find(o=>o.entity===plan.line.name&&o.behavior.kind==="queryPage");
   const f=query?.behavior.filters?.[0];
   if(!scoped||query?.capability!==ir.operations.find(o=>o.entity===plan.line.name&&o.behavior.kind==="get").capability||
     query.behavior.filters?.length!==1||f?.field!==c.parentRef||f.parameter!==c.parentRef||f.operator!=="eq"||f.type!=="string"||f.via||
     query.behavior.sort?.field!==plan.line.publicIdentity||query.behavior.sort?.direction!=="asc")fail();
 }
 const emitted=pricedDocumentCandidateSql(plan,"public");
 return {...plan,...emitted,catalogWrite,wire:{functionName:emitted.functionName,scope:c.documentScope,tender:c.tender,rows:c.rows,catalogRef:c.catalogRef,units:c.lineUnits,catalogWrite,requiredRead,expectedPrice:c.expectedPrice??""}};
}
