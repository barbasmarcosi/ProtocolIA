// Local elapsed-time report over an independently checked immutable placement and
// receipt composition. No external delivery claims and no runtime endpoint yet.
import {runtimeGroupedPlacement} from "../../packages/adapters/grouped-placement.mjs";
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
