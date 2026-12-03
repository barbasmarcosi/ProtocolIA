// Local elapsed-time report over independently checked immutable placement and
// receipt. Candidate adapter boundary; no external delivery or HTTP claims.
import {runtimeGroupedPlacement} from "./grouped-placement.mjs";
const fail=()=>{throw Error("UNSAFE_DELIVERY_REPORT");};
const q=n=>{if(typeof n!=="string"||!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n))fail();return '"'+n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const table=e=>'public.'+q(e.name);
export function planDeliveryReport(ir,api){
 const p=runtimeGroupedPlacement(ir,api);
 if(!p?.receipt||p.receipt.op.behavior.frozenReceipt.profile!=="local-placed-v1")fail();
 const k=p.op.behavior.groupedPlacement,c=p.receipt.op.behavior.frozenReceipt;
 const get=n=>ir.entities.find(e=>e.name===n);
 const enterprise=get(k.enterprise),store=get(k.store),supplier=get(k.supplier),order=p.order,journal=p.receipt.entity;
 const E=table(enterprise),S=table(store),U=table(supplier),O=table(order),J=table(journal);
 const eid=q(enterprise.publicIdentity),sid=q(store.publicIdentity),uid=q(supplier.publicIdentity),oid=q(order.publicIdentity);
 const se=q(k.storeEnterprise),os=q(k.orderStore),ou=q(k.orderSupplier),at=q(k.orderedAt),jo=q(c.receiptOrder),rt=q(c.receivedAt);
 // Each completed order contributes exactly one sample, not one sample per line.
 // PostgreSQL timestamptz has microsecond resolution; extract uses numeric.
 const sql="WITH completed AS (SELECT o."+ou+" COLLATE \"C\" AS supplier, (extract(epoch FROM (j."+rt+"-o."+at+"))*1000000)::numeric(30,0) AS micros "+
 "FROM "+O+" o JOIN "+J+" j ON j."+jo+"=o."+oid+" JOIN "+S+" s ON o."+os+"=s."+sid+" JOIN "+U+" u ON o."+ou+"=u."+uid+" WHERE s."+se+"=$1), "+
 "grouped AS (SELECT supplier,count(*)::text AS samples,sum(micros)::text AS elapsed,round(sum(micros)/(count(*)::numeric*1000000),6)::text AS average FROM completed GROUP BY supplier), "+
 "page AS (SELECT * FROM grouped ORDER BY supplier LIMIT $2 OFFSET $3) "+
 "SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM "+E+" e WHERE e."+eid+"=$1) THEN NULL WHEN EXISTS(SELECT 1 FROM completed WHERE micros<0) THEN jsonb_build_object('status','invalid-chronology') "+
 "ELSE jsonb_build_object('status','ready','items',COALESCE((SELECT jsonb_agg(jsonb_build_object('supplier',supplier,'sampleCount',samples,'elapsedMicroseconds',elapsed,'averageSeconds',average) ORDER BY supplier) FROM page),'[]'::jsonb),'total',(SELECT count(*)::text FROM grouped),'limit',$2,'offset',$3) END;";
 const grants=[];
 for(const e of [enterprise,store,supplier,order,journal]){
  const r=ir.operations.filter(o=>o.entity===e.name&&o.behavior.kind==="get");
  if(r.length!==1||!r[0].capability||r[0].capability==="public")fail();grants.push(r[0].capability);
 }
 return {sql,requiredRead:[...new Set(grants)],profile:"local-completed-order-duration-v0"};
}

const deref=(api,s)=>{
 if(!s?.$ref)return s;
 if(typeof s.$ref!=="string"||!s.$ref.startsWith("#/components/"))fail();
 return s.$ref.slice(2).split("/").reduce((v,k)=>Object.hasOwn(v??{},k)?v[k]:undefined,api);
};
const exact=(obj,keys)=>obj&&Object.keys(obj).sort().join(",")===[...keys].sort().join(",");
const shape=(api,s,keys)=>{
 const m=deref(api,s);
 if(m?.type!=="object"||!exact(m.properties,keys)||m.required?.slice().sort().join(",")!==[...keys].sort().join(","))fail();
 return m.properties;
};
// Candidate adapter boundary: validates a future declarative operation against
// the independently checked source composition and its exact OpenAPI wire shape.
// It does not register a route or grant a capability.
export function compileCompletedOrderDuration(ir,api){
 if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.operations))fail();
 const reports=ir.operations.filter(o=>o.behavior?.kind==="completedOrderDurationPage"||o.behavior?.durationReport);
 if(!reports.length)return new Map();
 if(reports.length!==1)fail();
 const op=reports[0],b=op.behavior?.durationReport;
 const statusKeys=["200","400","401","403","404","409"];
 if(!exact(op.behavior,["kind","durationReport"])||op.behavior.kind!=="completedOrderDurationPage"||
  !exact(b,["profile","placement","receipt"])||b.profile!=="local-completed-order-duration-v0"||
  ![op.name,b.placement,b.receipt].every(n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n))||
  op.method!=="GET"||op.statuses?.join(",")!==statusKeys.join(",")||
  typeof op.capability!=="string"||!op.capability||op.capability==="public"||
  op.capability.endsWith(".tenant")||op.capability.endsWith(".decide.checked")||
  typeof op.path!=="string"||!op.path.startsWith("/")||
  ir.operations.some(o=>o!==op&&(o.name===op.name||(o.method===op.method&&o.path===op.path))))fail();
 // Strip ONLY this checked report before validating the bounded placement
 // composition; the original strict entity and operation allowlists stay intact.
 const source={...ir,operations:ir.operations.filter(o=>o!==op)};
 const p=runtimeGroupedPlacement(source,api);
 if(!p?.receipt||p.op.name!==b.placement||p.receipt.op.name!==b.receipt||
  p.op.behavior.groupedPlacement.enterprise!==op.entity)fail();
 const e=source.entities.find(x=>x.name===op.entity);
 if(!e||[...op.path.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]).join(",")!==e.publicIdentity)fail();
 const ep=api?.paths?.[op.path]?.get;
 if(!ep||ep.requestBody||!exact(ep.responses,statusKeys))fail();
 const params=ep.parameters?.map(s=>deref(api,s));
 if(params?.length!==3)fail();
 const id=params.find(p=>p?.in==="path"&&p.name===e.publicIdentity);
 if(!id?.required||deref(api,id.schema)?.type!=="string")fail();
 for(const [name,min,max,def] of [["limit",1,50,25],["offset",0,1000000,0]]){
  const param=params.find(p=>p?.in==="query"&&p.name===name),s=deref(api,param?.schema);
  if(!param||param.required===true||s?.type!=="integer"||s.format!=="int32"||s.minimum!==min||s.maximum!==max||s.default!==def)fail();
 }
 const out=shape(api,deref(api,ep.responses["200"])?.content?.["application/json"]?.schema,["items","total","limit","offset"]);
 const items=deref(api,out.items),row=shape(api,items?.items,["supplier","sampleCount","elapsedMicroseconds","averageSeconds"]);
 if(items?.type!=="array"||[row.supplier,row.sampleCount,row.elapsedMicroseconds,row.averageSeconds,out.total].some(s=>deref(api,s)?.type!=="string")||
  [out.limit,out.offset].some(s=>deref(api,s)?.type!=="integer"||deref(api,s)?.format!=="int32"))fail();
 const plan=planDeliveryReport(source,api),sql=plan.sql.replace(/;$/,"");
 return new Map([[op.name,{profile:plan.profile,sqlNest:sql,sqlSpring:sql.replaceAll("$1",":identity").replaceAll("$2",":limit").replaceAll("$3",":offset"),requiredRead:plan.requiredRead,capability:op.capability,invalidChronologyStatus:409}]]);
}
