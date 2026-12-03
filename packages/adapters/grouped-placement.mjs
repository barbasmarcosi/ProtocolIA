import {runtimePlacedReceipt} from "./frozen-order-receipt.mjs";
import {planReplenishment} from "./replenishment-plan.mjs";
const fail=()=>{throw Error("UNSAFE_GROUPED_PLACEMENT");};
const ident=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n);
const snake=n=>{if(!ident(n))fail();return n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase();};
const q=n=>'"'+snake(n)+'"',table=e=>'public.'+q(e.name);
const get=(e,n)=>e?.fields.find(f=>f.name===n);
const clean=f=>f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&f.initial===undefined&&!f.fixedInitial&&!f.pattern&&!f.choices&&!f.requiredWhen&&!f.forbidWhen&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.afterField&&!f.greaterThanField;
const str=(f,unique=false)=>clean(f)&&f.type==="string"&&f.unique===unique&&f.minLength===1&&f.maxLength===40;
const plain=(f,unique=false)=>str(f,unique)&&!f.reference;
const ref=(f,e)=>str(f)&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
const exact=(e,keys)=>e&&new Set(keys.map(q)).size===keys.length&&e.fields.length===keys.length&&keys.every(k=>get(e,k))&&!e.uniqueWhen&&!e.overdueAlert&&!e.recipientIdentity;
const deref=(api,s)=>{if(!s?.$ref)return s;if(typeof s.$ref!=="string"||!s.$ref.startsWith("#/components/"))fail();return s.$ref.slice(2).split("/").reduce((v,k)=>Object.hasOwn(v??{},k)?v[k]:undefined,api);};
const shape=(api,s,keys)=>{const x=deref(api,s);if(x?.type!=="object"||Object.keys(x.properties??{}).sort().join(",")!==[...keys].sort().join(",")||x.required?.slice().sort().join(",")!==[...keys].sort().join(","))fail();return x.properties;};
const wireText=(api,s)=>{const x=deref(api,s);if(x?.type!=="string"||x.minLength!==1||x.maxLength!==40)fail();};
export function runtimeGroupedPlacement(ir,api){
 const ops=ir.operations.filter(o=>o.behavior?.kind==="placeGroupedDocument"||o.behavior?.groupedPlacement);
 if(!ops.length){if(ir.operations.some(o=>o.behavior?.frozenReceipt?.profile==="local-placed-v1"))fail();return null;}
 const op=ops[0],c=op.behavior.groupedPlacement;
 const baseKeys=["enterprise","store","supplier","product","enrollment","stock","storeEnterprise","productSupplier","enrollmentEnterprise","enrollmentSupplier","stockStore","stockProduct","quantity","minimum","maximum"];
 const keys=[...baseKeys,"line","batch","orderStore","orderSupplier","orderedAt","lineParent","lineProduct","lineUnits"];
 if(ops.length!==1||![8,9].includes(ir.entities.length)||!c||op.behavior.kind!=="placeGroupedDocument"||Object.keys(op.behavior).sort().join(",")!=="groupedPlacement,kind"||
  Object.keys(c).sort().join(",")!==[...keys,"profile"].sort().join(",")||c.profile!=="local-grouped-placement-v0"||!keys.every(k=>ident(c[k]))||
  op.method!=="POST"||op.path.includes("{")||op.statuses?.join(",")!=="201,400,401,403,409"||!op.capability||op.capability==="public"||
  ir.operations.some(o=>typeof o.capability!=="string"||o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))fail();
 const plan=planReplenishment(ir,Object.fromEntries(baseKeys.map(k=>[k,c[k]])));
 const entity=n=>ir.entities.find(e=>e.name===n);
 const order=entity(op.entity),line=entity(c.line),store=entity(c.store),supplier=entity(c.supplier),product=entity(c.product);
 const masters=baseKeys.slice(0,6).map(k=>entity(c[k]));
 if(!order||!line||new Set([...masters,order,line].map(e=>q(e.name))).size!==8||
  !exact(order,[order.publicIdentity,c.batch,c.orderStore,c.orderSupplier,c.orderedAt])||
  !exact(line,[line.publicIdentity,c.lineParent,c.lineProduct,c.lineUnits])||
  !plain(get(order,order.publicIdentity),true)||!plain(get(line,line.publicIdentity),true)||!plain(get(order,c.batch))||
  !ref(get(order,c.orderStore),store)||!ref(get(order,c.orderSupplier),supplier)||
  !clean(get(order,c.orderedAt))||get(order,c.orderedAt).type!=="utcDateTime"||get(order,c.orderedAt).unique||get(order,c.orderedAt).reference||
  !ref(get(line,c.lineParent),order)||!ref(get(line,c.lineProduct),product)||!clean(get(line,c.lineUnits))||get(line,c.lineUnits).type!=="int32"||
  get(line,c.lineUnits).min!==1||get(line,c.lineUnits).max!==100||get(line,c.lineUnits).unique||get(line,c.lineUnits).reference||
  order.uniqueTogether?.join(",")!==[c.batch,c.orderSupplier].join(",")||line.uniqueTogether?.join(",")!==[c.lineParent,c.lineProduct].join(","))fail();
 const own=e=>ir.operations.filter(o=>o.entity===e.name),kinds=e=>own(e).map(o=>o.behavior.kind).sort().join(",");
 if(kinds(order)!=="get,listPage,placeGroupedDocument,queryPage"||kinds(line)!=="get,listPage,queryPage")fail();
 // Master bindings are immutable through the generated API; stock price edit is
 // the only allowed master mutation besides creation and cannot affect routing.
 for(const e of masters){
  const expected=e.name===c.store?"create,get,health,listPage":e.name===c.stock?"create,get,listPage,patchFields,queryPage":"create,get,listPage";
  if(kinds(e)!==expected||e.uniqueWhen||e.overdueAlert||e.recipientIdentity)fail();
  for(const o of own(e)){
   const b=o.behavior,allowed=b.kind==="queryPage"?["kind","filters","sort"]:b.kind==="patchFields"?["kind","field","input","audit"]:["kind"];
   if(Object.keys(b).some(k=>!allowed.includes(k))||o.capability==="public"&&b.kind!=="health")fail();
   if(b.kind==="patchFields"&&(b.field===e.publicIdentity||[c.stockStore,c.stockProduct,c.quantity,c.minimum,c.maximum].includes(b.field)||b.input!==b.field||b.audit?.join(",")!==b.field))fail();
  }
 }
 for(const e of [order,line]){
  if(own(e).some(o=>o!==op&&(!["get","listPage","queryPage"].includes(o.behavior.kind)||o.capability==="public"||o.capability===op.capability||
   Object.keys(o.behavior).some(k=>!(o.behavior.kind==="queryPage"?["kind","filters","sort"]:["kind"]).includes(k)))))fail();
  const qr=own(e).find(o=>o.behavior.kind==="queryPage"),f=qr.behavior.filters?.[0],key=e===order?c.batch:c.lineParent;
  if(qr.behavior.filters?.length!==1||f?.field!==key||f.parameter!==key||f.operator!=="eq"||f.type!=="string"||f.via||qr.behavior.sort?.field!==e.publicIdentity||qr.behavior.sort?.direction!=="asc")fail();
 }
 if(ir.operations.some(o=>o!==op&&!ir.entities.some(e=>e.name===o.entity)))fail();
 const required=[...new Set([...plan.requiredRead,...[order,line].map(e=>own(e).find(o=>o.behavior.kind==="get").capability)])];
 if(required.includes(op.capability))fail();
 const ep=api?.paths?.[op.path]?.post;
 if(!ep||Object.keys(ep.responses??{}).sort().join(",")!=="201,400,401,403,409")fail();
 const request=deref(api,ep.requestBody);if(request?.required!==true)fail();
 const input=shape(api,request.content?.["application/json"]?.schema,[c.batch,c.orderStore,"lines"]);
 wireText(api,input[c.batch]);wireText(api,input[c.orderStore]);
 const arr=deref(api,input.lines);if(arr?.type!=="array"||arr.minItems!==1||arr.maxItems!==20)fail();
 const row=shape(api,arr.items,["product","units"]);wireText(api,row.product);
 const units=deref(api,row.units);if(units?.type!=="integer"||units.format!=="int32"||units.minimum!==1||units.maximum!==100)fail();
 const out=shape(api,deref(api,ep.responses["201"])?.content?.["application/json"]?.schema,["items"]);
 const items=deref(api,out.items),record=shape(api,items?.items,[order.publicIdentity,c.batch,c.orderStore,c.orderSupplier,c.orderedAt]);
 if(items?.type!=="array")fail();
 for(const k of [order.publicIdentity,c.batch,c.orderStore,c.orderSupplier])wireText(api,record[k]);
 const date=deref(api,record[c.orderedAt]);if(date?.type!=="string"||date.format!=="date-time")fail();
 const fn='public."protocolia_place_'+snake(op.name)+'"',O=table(order),L=table(line);
 const grouping=plan.grouping.replace(/;$/,"").replaceAll("$1","p_store").replaceAll("$2","p_rows");
 const sql=[
 "CREATE FUNCTION "+fn+"(p_batch text,p_store text,p_rows jsonb,p_actor text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$",
 "DECLARE grouped jsonb; group_row jsonb; line_row jsonb; result jsonb:='[]'::jsonb; order_id text; ordered_time timestamptz;",
 "BEGIN",
 " IF p_batch IS NULL OR length(p_batch) NOT BETWEEN 1 AND 40 OR btrim(p_batch)='' OR p_store IS NULL OR length(p_store) NOT BETWEEN 1 AND 40 OR btrim(p_store)='' OR p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 255 OR btrim(p_actor)='' OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid placement' USING ERRCODE='22023'; END IF;",
 " PERFORM pg_advisory_xact_lock(hashtextextended(p_batch,629117));",
 " IF EXISTS(SELECT 1 FROM "+O+" WHERE "+q(c.batch)+"=p_batch) THEN RAISE EXCEPTION 'duplicate placement' USING ERRCODE='23505'; END IF;",
 " grouped:=("+grouping+");",
 " IF grouped->>'status' IS DISTINCT FROM 'ready' THEN RAISE EXCEPTION 'invalid scoped selection' USING ERRCODE='23514'; END IF;",
 " ordered_time:=clock_timestamp();",
 " FOR group_row IN SELECT value FROM jsonb_array_elements(grouped->'groups') LOOP",
 "  order_id:=gen_random_uuid()::text;",
 "  INSERT INTO "+O+"("+[order.publicIdentity,c.batch,c.orderStore,c.orderSupplier,c.orderedAt].map(q).join(",")+") VALUES(order_id,p_batch,p_store,group_row->>'supplier',ordered_time);",
 "  FOR line_row IN SELECT value FROM jsonb_array_elements(group_row->'lines') LOOP",
 "   INSERT INTO "+L+"("+[line.publicIdentity,c.lineParent,c.lineProduct,c.lineUnits].map(q).join(",")+") VALUES(gen_random_uuid()::text,order_id,line_row->>'product',(line_row->>'units')::integer);",
 "  END LOOP;",
 "  INSERT INTO public.protocolia_audit_event(actor,entity_name,resource_id,operation_name,field_name,before_value,after_value) VALUES(p_actor,'"+order.name+"',order_id,'"+op.name+"','"+c.batch+"',NULL,p_batch);",
 "  result:=result||jsonb_build_array(jsonb_build_object('"+order.publicIdentity+"',order_id,'"+c.batch+"',p_batch,'"+c.orderStore+"',p_store,'"+c.orderSupplier+"',group_row->>'supplier','"+c.orderedAt+"',ordered_time));",
 " END LOOP;",
 " RETURN jsonb_build_object('items',result);",
 "END; $$;",
 "REVOKE ALL ON FUNCTION "+fn+"(text,text,jsonb,text) FROM PUBLIC;"
 ].join("\n");
 const placement={order,line,op,sql,wire:{functionName:fn,batch:c.batch,store:c.orderStore,required}};
 const receipt=runtimePlacedReceipt(ir,api,placement);
 if(ir.entities.length!==(receipt?9:8))fail();
 return {...placement,receipt};
}
