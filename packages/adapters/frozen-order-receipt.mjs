// Bounded generated receipt plan. Bindings originate from the independently validated IR,
// never from a request. No production database grants.
const fail=()=>{throw Error("UNSAFE_RECEIPT_CANDIDATE");};
const name=n=>{if(typeof n!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n))fail();return n;};
const q=n=>'"'+name(n).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';
const table=e=>'public.'+q(e.name);
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const str=f=>f&&f.type==="string"&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability;
const integer=(f,min)=>f&&f.type==="int32"&&f.required&&!f.nullable&&!f.reference&&!f.ownerManaged&&!f.readCapability&&f.min===min&&Number.isSafeInteger(f.max)&&f.max>=min&&f.max<=2147483647;
const ref=(f,e)=>str(f)&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
const plain=f=>str(f)&&!f.reference;
function planReceipt(ir,b,pricedOp,receiptOp){
 if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||!Array.isArray(ir.operations)||!b)fail();
 const names=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","state"];
 if(Object.keys(b).length!==names.length||names.some(k=>!Object.hasOwn(b,k)))fail();
 names.forEach(k=>name(b[k]));
 const get=n=>{const es=ir.entities.filter(e=>e.name===n);if(es.length!==1)fail();return es[0];};
 const [order,line,stock,scope]=[b.order,b.line,b.stock,b.scope].map(get);
 if(new Set([order.name,line.name,stock.name,scope.name].map(q)).size!==4)fail();
 for(const e of [order,line,stock,scope]){
  if(!plain(field(e,e.publicIdentity))||!field(e,e.publicIdentity).unique||e.fields.some(f=>f.ownerManaged||f.readCapability)||new Set(e.fields.map(f=>q(f.name))).size!==e.fields.length)fail();
 }
 const own=e=>ir.operations.filter(o=>o.entity===e.name);
 const find=(e,k)=>own(e).filter(o=>o.behavior.kind===k);
 const creator=find(order,"create"),close=find(order,"transition");
 const plan=creator[0]?.behavior.createDetails;
 if(creator.length!==1||close.length!==1||!plan?.versioned||plan.maxRows!==20||
   plan.childEntity!==line.name||plan.parentField!==b.lineParent||plan.closeField!==b.state||plan.closeState!=="closed"||
   close[0].behavior.field!==b.state||close[0].behavior.from!=="draft"||close[0].behavior.to!=="closed"||
   close[0].behavior.audit?.join(",")!==b.state||close[0].capability!==creator[0].capability||
   field(order,b.state)?.initial!=="draft"||!ref(field(order,b.orderScope),scope)||!ref(field(stock,b.stockScope),scope)||
   !ref(field(line,b.lineParent),order)||!plain(field(line,b.lineProduct))||!plain(field(stock,b.stockProduct))||
   !integer(field(line,b.lineQuantity),1)||!integer(field(stock,b.stockQuantity),0)||
   stock.uniqueTogether?.join(",")!==[b.stockScope,b.stockProduct].join(","))fail();
 // No alternate stock mutation surface or non-versioned order/line mutation.
 if(own(stock).some(o=>!["create","get","listPage","queryPage","patchFields"].includes(o.behavior.kind)||
    o.behavior.kind==="patchFields"&&[stock.publicIdentity,b.stockScope,b.stockProduct,b.stockQuantity].includes(o.behavior.field))||
    own(order).some(o=>!["create","get","listPage","queryPage","sumDetails","transition","replaceDetails"].includes(o.behavior.kind))||
    own(line).some(o=>!["create","get","listPage","queryPage","patchFields","delete"].includes(o.behavior.kind))||
    find(line,"create").length!==1||!find(line,"create")[0].behavior.audit?.includes(b.lineParent))fail();
 // This limited experiment disallows any other operation targeting stock
 // via an effect annotation and does not pretend to certify arbitrary IR.
 const priced=pricedOp?.behavior?.pricedDocument;
 if(!priced||priced.profile!=="local-int32-scoped-v1"||priced.catalogEntity!==stock.name||priced.scopeEntity!==scope.name||
   priced.catalogScope!==b.stockScope||priced.lookupField!==b.stockProduct||priced.catalogUnits!==b.stockQuantity||!priced.expectedPrice)fail();
 for(const op of ir.operations){
  if(op===pricedOp||op===receiptOp)continue;
  if(!op.behavior||Object.values(op.behavior).some(v=>v&&typeof v==="object"&&
   (v.stockEntity===stock.name||v.catalogEntity===stock.name)))fail();
 }
 return {order,line,stock,scope,b:{...b},max:field(stock,b.stockQuantity).max};
}

const deref=(api,s)=>{if(!s?.$ref)return s;if(typeof s.$ref!=="string"||!s.$ref.startsWith("#/components/"))fail();return s.$ref.slice(2).split("/").reduce((v,k)=>Object.hasOwn(v??{},k)?v[k]:undefined,api);};
const shape=(api,s,keys)=>{const x=deref(api,s);if(x?.type!=="object"||Object.keys(x.properties??{}).sort().join(",")!==[...keys].sort().join(",")||x.required?.slice().sort().join(",")!==[...keys].sort().join(","))fail();return x.properties;};
const wireString=(api,s)=>{const x=deref(api,s);if(x?.type!=="string"||x.minLength!==1||x.maxLength!==40)fail();};
const wireVersion=(api,s)=>{const x=deref(api,s);if(x?.type!=="integer"||x.format!=="int32"||x.minimum!==1||x.maximum!==2147483647)fail();};
export function runtimeFrozenReceipt(ir,api,pricedOp){
 const ops=ir.operations.filter(o=>o.behavior?.kind==="receiveFrozenOrder"||o.behavior?.frozenReceipt);
 if(!ops.length)return null;
 const op=ops[0],c=op.behavior.frozenReceipt;
 const baseKeys=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","state"];
 const keys=[...baseKeys,"receiptOrder","reviewedVersion","receivedAt","confirmation"];
 if(ops.length!==1||!pricedOp||!c||Object.keys(op.behavior).sort().join(",")!=="frozenReceipt,kind"||op.behavior.kind!=="receiveFrozenOrder"||
  Object.keys(c).sort().join(",")!==[...keys,"profile"].sort().join(",")||c.profile!=="local-frozen-v1"||
  op.method!=="POST"||op.path.includes("{")||op.statuses?.join(",")!=="201,400,401,403,409"||!op.capability||op.capability==="public")fail();
 keys.forEach(k=>name(c[k]));
 const plan=planReceipt(ir,Object.fromEntries(baseKeys.map(k=>[k,c[k]])),pricedOp,op);
 const receipt=ir.entities.find(e=>e.name===op.entity);
 const id=receipt?.publicIdentity,fields=[id,c.receiptOrder,c.reviewedVersion,c.receivedAt];
 if(!receipt||new Set([receipt.name,plan.order.name,plan.line.name,plan.stock.name,plan.scope.name,pricedOp.entity,pricedOp.behavior.pricedDocument.childEntity].map(q)).size!==7||
    receipt.fields.length!==4||new Set(fields.map(q)).size!==4||fields.some(k=>!field(receipt,k))||
    receipt.uniqueTogether||receipt.uniqueWhen||receipt.overdueAlert||receipt.recipientIdentity||
    receipt.fields.some(f=>f.ownerManaged||f.readCapability||f.initial!==undefined||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.pattern||f.choices||f.afterField||f.greaterThanField)||
    !plain(field(receipt,id))||!field(receipt,id).unique||field(receipt,id).minLength!==1||field(receipt,id).maxLength!==40||
    !ref(field(receipt,c.receiptOrder),plan.order)||!field(receipt,c.receiptOrder).unique||field(receipt,c.receiptOrder).minLength!==1||field(receipt,c.receiptOrder).maxLength!==40||
    !integer(field(receipt,c.reviewedVersion),1)||field(receipt,c.reviewedVersion).unique||field(receipt,c.reviewedVersion).max!==2147483647||
    field(receipt,c.receivedAt)?.type!=="utcDateTime"||!field(receipt,c.receivedAt).required||field(receipt,c.receivedAt).nullable||field(receipt,c.receivedAt).unique||field(receipt,c.receivedAt).reference)fail();
 const own=ir.operations.filter(o=>o.entity===receipt.name);
 if(own.map(o=>o.behavior.kind).sort().join(",")!=="get,listPage,receiveFrozenOrder"||
    own.some(o=>o!==op&&(Object.keys(o.behavior).join(",")!=="kind"||o.capability==="public"||o.capability===op.capability)))fail();
 // A receipt is an immutable terminal journal, not a parent for other writes.
 if(ir.entities.some(e=>e!==receipt&&e.fields.some(f=>f.reference?.target===receipt.name)))fail();
 const ep=api?.paths?.[op.path]?.post;
 if(!ep||Object.keys(ep.responses??{}).sort().join(",")!=="201,400,401,403,409")fail();
 const request=deref(api,ep.requestBody);
 if(request?.required!==true)fail();
 const input=shape(api,request.content?.["application/json"]?.schema,[id,c.receiptOrder,c.reviewedVersion,c.confirmation]);
 wireString(api,input[id]);wireString(api,input[c.receiptOrder]);wireVersion(api,input[c.reviewedVersion]);
 const confirm=deref(api,input[c.confirmation]);
 if(confirm?.type!=="string"||!(confirm.const==="complete"||Array.isArray(confirm.enum)&&confirm.enum.length===1&&confirm.enum[0]==="complete"))fail();
 const output=shape(api,deref(api,ep.responses["201"])?.content?.["application/json"]?.schema,fields);
 wireString(api,output[id]);wireString(api,output[c.receiptOrder]);wireVersion(api,output[c.reviewedVersion]);
 const date=deref(api,output[c.receivedAt]);if(date?.type!=="string"||date.format!=="date-time")fail();
 const grants=[];
 for(const e of [plan.order,plan.line,plan.stock,plan.scope]){
   const readers=ir.operations.filter(o=>o.entity===e.name&&o.behavior.kind==="get");
   if(readers.length!==1||!readers[0].capability||readers[0].capability==="public")fail();grants.push(readers[0].capability);
 }
 const stockWriter=ir.operations.find(o=>o.entity===plan.stock.name&&o.behavior.kind==="create")?.capability;
 if(!stockWriter||stockWriter==="public"||stockWriter===op.capability||grants.includes(op.capability))fail();grants.push(stockWriter);
 const sql=emitRuntimeReceipt({...plan,receipt,config:c,operation:op.name});
 return {entity:receipt,op,sql:sql.sql,wire:{functionName:sql.functionName,order:c.receiptOrder,version:c.reviewedVersion,confirmation:c.confirmation,required:[...new Set(grants)]}};
}
// Placement has already independently verified all master and immutable order/line
// surfaces. Reuse the same stock lock/update/audit emitter, not a second transaction.
export function runtimePlacedReceipt(ir,api,placement){
 const ops=ir.operations.filter(o=>o.behavior?.kind==="receiveFrozenOrder"||o.behavior?.frozenReceipt);
 if(!ops.length)return null;
 const op=ops[0],c=op.behavior.frozenReceipt,k=placement.op.behavior.groupedPlacement;
 const keys=["order","line","stock","scope","orderScope","stockScope","lineParent","lineProduct","stockProduct","lineQuantity","stockQuantity","orderedAt","receiptOrder","receivedAt","confirmation"];
 if(ops.length!==1||!c||op.behavior.kind!=="receiveFrozenOrder"||Object.keys(op.behavior).sort().join(",")!=="frozenReceipt,kind"||
  Object.keys(c).sort().join(",")!==[...keys,"profile"].sort().join(",")||c.profile!=="local-placed-v1"||
  op.method!=="POST"||op.path.includes("{")||op.statuses?.join(",")!=="201,400,401,403,409"||!op.capability||op.capability==="public")fail();
 keys.forEach(x=>name(c[x]));
 if([c.order,c.line,c.stock,c.scope,c.orderScope,c.stockScope,c.lineParent,c.lineProduct,c.stockProduct,c.lineQuantity,c.stockQuantity,c.orderedAt].join(",")!==
 [placement.order.name,placement.line.name,k.stock,k.store,k.orderStore,k.stockStore,k.lineParent,k.lineProduct,k.stockProduct,k.lineUnits,k.quantity,k.orderedAt].join(","))fail();
 const receipt=ir.entities.find(e=>e.name===op.entity),stock=ir.entities.find(e=>e.name===c.stock),scope=ir.entities.find(e=>e.name===c.scope);
 const id=receipt?.publicIdentity,fields=[id,c.receiptOrder,c.receivedAt];
 if(!receipt||!stock||!scope||ir.entities.length!==9||new Set(ir.entities.map(e=>q(e.name))).size!==9||[placement.order.name,placement.line.name,k.enterprise,k.store,k.stock,k.supplier,k.product,k.enrollment].includes(receipt.name)||
  receipt.fields.length!==3||new Set(fields.map(q)).size!==3||fields.some(x=>!field(receipt,x))||receipt.uniqueTogether||receipt.uniqueWhen||receipt.overdueAlert||receipt.recipientIdentity||
  receipt.fields.some(f=>f.ownerManaged||f.readCapability||f.initial!==undefined||f.computedSum||f.computedProduct||f.computedRoundedProduct||f.computedDiscountedTotal||f.requiredWhen||f.forbidWhen||f.pattern||f.choices||f.afterField||f.greaterThanField)||
  !plain(field(receipt,id))||!field(receipt,id).unique||field(receipt,id).minLength!==1||field(receipt,id).maxLength!==40||
  !ref(field(receipt,c.receiptOrder),placement.order)||!field(receipt,c.receiptOrder).unique||field(receipt,c.receiptOrder).minLength!==1||field(receipt,c.receiptOrder).maxLength!==40||
  field(receipt,c.receivedAt)?.type!=="utcDateTime"||!field(receipt,c.receivedAt).required||field(receipt,c.receivedAt).nullable||field(receipt,c.receivedAt).unique||field(receipt,c.receivedAt).reference)fail();
 const own=ir.operations.filter(o=>o.entity===receipt.name);
 if(own.map(o=>o.behavior.kind).sort().join(",")!=="get,listPage,receiveFrozenOrder"||
  own.some(o=>o!==op&&(Object.keys(o.behavior).join(",")!=="kind"||o.capability==="public"||o.capability===op.capability))||
  ir.entities.some(e=>e!==receipt&&e.fields.some(f=>f.reference?.target===receipt.name)))fail();
 const ep=api?.paths?.[op.path]?.post;
 if(!ep||Object.keys(ep.responses??{}).sort().join(",")!=="201,400,401,403,409")fail();
 const request=deref(api,ep.requestBody);if(request?.required!==true)fail();
 const input=shape(api,request.content?.["application/json"]?.schema,[id,c.receiptOrder,c.confirmation]);
 wireString(api,input[id]);wireString(api,input[c.receiptOrder]);
 const confirm=deref(api,input[c.confirmation]);if(confirm?.type!=="string"||!(confirm.const==="complete"||Array.isArray(confirm.enum)&&confirm.enum.length===1&&confirm.enum[0]==="complete"))fail();
 const output=shape(api,deref(api,ep.responses["201"])?.content?.["application/json"]?.schema,fields);
 wireString(api,output[id]);wireString(api,output[c.receiptOrder]);
 const date=deref(api,output[c.receivedAt]);if(date?.type!=="string"||date.format!=="date-time")fail();
 const stockWriter=ir.operations.find(o=>o.entity===stock.name&&o.behavior.kind==="create")?.capability;
 const grants=[...new Set([...placement.wire.required,stockWriter])];
 if(!stockWriter||stockWriter==="public"||grants.includes(op.capability)||op.capability===placement.op.capability)fail();
 const sql=emitRuntimeReceipt({order:placement.order,line:placement.line,stock,scope,b:c,max:field(stock,c.stockQuantity).max,receipt,config:c,operation:op.name});
 return {entity:receipt,op,sql:sql.sql,wire:{functionName:sql.functionName,order:c.receiptOrder,version:null,confirmation:c.confirmation,required:grants}};
}
function emitRuntimeReceipt(p){
 const {order,line,stock,b,max,receipt,config:c}=p,o=table(order),l=table(line),s=table(stock),journal=table(receipt);
 const placed=c.profile==="local-placed-v1";
 const oid=q(order.publicIdentity),sid=q(stock.publicIdentity),scope=q(b.orderScope),stScope=q(b.stockScope),product=q(b.stockProduct),quantity=q(b.stockQuantity),lineProduct=q(b.lineProduct),lineQuantity=q(b.lineQuantity),parent=q(b.lineParent),state=placed?null:q(b.state);
 const receiptId=q(receipt.publicIdentity),receiptOrder=q(c.receiptOrder),version=placed?null:q(c.reviewedVersion),at=q(c.receivedAt);
 const grouped="SELECT "+lineProduct+" AS product, sum("+lineQuantity+")::bigint AS units FROM "+l+" WHERE "+parent+"=p_order GROUP BY "+lineProduct;
 const fn='public."protocolia_receive_'+name(p.operation).replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';
 if(fn.length>71)fail();
 const sql=[
 'CREATE FUNCTION '+fn+'(p_id text,p_order text,p_version integer,p_confirmation text,p_actor text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$',
 'DECLARE current_scope text; current_state text; current_version integer; order_time timestamptz; expected_rows integer; matched integer:=0; r record; received_time timestamptz;',
 'BEGIN',
 " IF p_id IS NULL OR length(p_id) NOT BETWEEN 1 AND 40 OR btrim(p_id)='' OR p_order IS NULL OR length(p_order) NOT BETWEEN 1 AND 40 OR btrim(p_order)='' OR "+(placed?"p_version IS NOT NULL":"p_version IS NULL OR p_version<1")+" OR p_confirmation IS DISTINCT FROM 'complete' OR p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 255 OR btrim(p_actor)='' THEN RAISE EXCEPTION 'invalid confirmation' USING ERRCODE='22023'; END IF;",
 ...(placed?[
 ' SELECT '+scope+','+q(c.orderedAt)+' INTO current_scope,order_time FROM '+o+' WHERE '+oid+'=p_order FOR UPDATE;',
 " IF NOT FOUND OR order_time>clock_timestamp() THEN RAISE EXCEPTION 'unknown or future placed order' USING ERRCODE='23514'; END IF;"
 ]:[
 ' SELECT '+scope+','+state+',document_version INTO current_scope,current_state,current_version FROM '+o+' WHERE '+oid+'=p_order FOR UPDATE;',
 " IF NOT FOUND OR current_state<>'closed' OR current_version<>p_version THEN RAISE EXCEPTION 'order not frozen at reviewed version' USING ERRCODE='23514'; END IF;"
 ]),
 ' IF EXISTS(SELECT 1 FROM '+journal+' WHERE '+receiptOrder+'=p_order OR '+receiptId+'=p_id) THEN RAISE EXCEPTION \'already received\' USING ERRCODE=\'23505\'; END IF;',
 ' SELECT count(*) INTO expected_rows FROM ('+grouped+') g;',
 " IF expected_rows<1 OR expected_rows>20 THEN RAISE EXCEPTION 'invalid order lines' USING ERRCODE='23514'; END IF;",
 ' FOR r IN SELECT s.'+sid+' AS key,s.'+quantity+' AS available,g.units FROM '+s+' s JOIN ('+grouped+') g ON s.'+product+'=g.product WHERE s.'+stScope+'=current_scope ORDER BY s.'+sid+' COLLATE "C" FOR UPDATE OF s LOOP',
 "  IF r.units<1 OR r.available::bigint+r.units>"+max+" THEN RAISE EXCEPTION 'stock limit' USING ERRCODE='23514'; END IF;",
 '  matched:=matched+1;',
 ' END LOOP;',
 " IF matched<>expected_rows THEN RAISE EXCEPTION 'unresolved scoped product' USING ERRCODE='23514'; END IF;",
 ' UPDATE '+s+' s SET '+quantity+'=(s.'+quantity+'::bigint+g.units)::integer FROM ('+grouped+') g WHERE s.'+stScope+'=current_scope AND s.'+product+'=g.product;',
 ' INSERT INTO '+journal+'('+receiptId+','+receiptOrder+','+(placed?'':version+',')+at+') VALUES(p_id,p_order,'+(placed?'': 'p_version,')+'clock_timestamp()) RETURNING '+at+' INTO received_time;',
 " INSERT INTO public.protocolia_audit_event(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) VALUES(p_actor,'"+receipt.name+"',p_id,'"+p.operation+"','"+c.receiptOrder+"',NULL,p_order);",
 " RETURN jsonb_build_object('"+receipt.publicIdentity+"',p_id,'"+c.receiptOrder+"',p_order,"+(placed?"":"'"+c.reviewedVersion+"',p_version,")+"'"+c.receivedAt+"',received_time);",
 'END; $$;',
 'REVOKE ALL ON FUNCTION '+fn+'(text,text,integer,text,text) FROM PUBLIC;'
 ].join("\n");
 return {sql,functionName:fn};
}
