// Read-only planner over a generated six-resource schema. No orders are written.
// Strict below-minStock is a benchmark assumption; operator selects quantities.
const fail=()=>{throw Error("UNSAFE_REPLENISHMENT_PLAN");};
const ident=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n);
const q=n=>{if(!ident(n))fail();return '"'+n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const table=e=>'public.'+q(e.name);
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const clean=f=>f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.initial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.choices&&!f.pattern;
const text=f=>clean(f)&&f.type==="string"&&f.minLength===1&&f.maxLength===40&&!f.greaterThanField&&!f.afterField;
const pk=e=>{const f=field(e,e.publicIdentity);return text(f)&&f.unique&&!f.reference;};
const fk=(f,e)=>text(f)&&!f.unique&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
const number=(f,min,max)=>clean(f)&&f.type==="int32"&&!f.unique&&!f.reference&&f.min===min&&f.max===max&&!f.afterField;
export function planReplenishment(ir,b){
 const keys=["enterprise","store","supplier","product","enrollment","stock","storeEnterprise","productSupplier","enrollmentEnterprise","enrollmentSupplier","stockStore","stockProduct","quantity","minimum","maximum"];
 if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||!Array.isArray(ir.operations)||!b||Object.keys(b).length!==keys.length||!keys.every(k=>ident(b[k])))fail();
 const get=n=>{const es=ir.entities.filter(e=>e.name===n);if(es.length!==1)fail();return es[0];};
 const [e,s,u,p,a,t]=keys.slice(0,6).map(k=>get(b[k]));
 if(new Set([e,s,u,p,a,t].map(v=>q(v.name))).size!==6||
 [e,s,u,p,a,t].some(v=>!pk(v)||v.fields.some(f=>f.ownerManaged||f.readCapability)||new Set(v.fields.map(f=>q(f.name))).size!==v.fields.length)||
 !fk(field(s,b.storeEnterprise),e)||!fk(field(p,b.productSupplier),u)||
 !fk(field(a,b.enrollmentEnterprise),e)||!fk(field(a,b.enrollmentSupplier),u)||
 !fk(field(t,b.stockStore),s)||!fk(field(t,b.stockProduct),p)||
 a.uniqueTogether?.join(",")!==[b.enrollmentEnterprise,b.enrollmentSupplier].join(",")||
 t.uniqueTogether?.join(",")!==[b.stockStore,b.stockProduct].join(",")||
 new Set([b.quantity,b.minimum,b.maximum]).size!==3||
 !number(field(t,b.quantity),0,1000000)||field(t,b.quantity).greaterThanField||
 !number(field(t,b.minimum),0,999999)||field(t,b.minimum).greaterThanField||
 !number(field(t,b.maximum),1,1000000)||field(t,b.maximum).greaterThanField!==b.minimum)fail();
 const grants=[];
 for(const v of [e,s,u,p,a,t]){
  const ops=ir.operations.filter(o=>o.entity===v.name&&o.behavior.kind==="get");
  if(ops.length!==1||typeof ops[0].capability!=="string"||ops[0].capability==="public"||ops[0].capability.endsWith(".tenant"))fail();
  grants.push(ops[0].capability);
 }
 const se=q(b.storeEnterprise),ps=q(b.productSupplier),ae=q(b.enrollmentEnterprise),au=q(b.enrollmentSupplier),ts=q(b.stockStore),tp=q(b.stockProduct),qty=q(b.quantity),min=q(b.minimum),max=q(b.maximum);
 const sid=q(s.publicIdentity),pid=q(p.publicIdentity),uid=q(u.publicIdentity);
 const catalog="SELECT t."+tp+" AS product,t."+qty+" AS available,t."+min+" AS minimum,t."+max+" AS maximum,p."+ps+" AS supplier, EXISTS(SELECT 1 FROM "+table(a)+" a WHERE a."+ae+"=s."+se+" AND a."+au+"=p."+ps+") AS eligible FROM "+table(t)+" t JOIN "+table(s)+" s ON s."+sid+"=t."+ts+" JOIN "+table(p)+" p ON p."+pid+"=t."+tp+" JOIN "+table(u)+" u ON u."+uid+"=p."+ps+" WHERE s."+sid+"=$1";
 const low="WITH catalog AS ("+catalog+") SELECT CASE WHEN EXISTS(SELECT 1 FROM "+table(s)+" WHERE "+sid+"=$1) THEN COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY product COLLATE \"C\") FROM catalog c WHERE available<minimum),'[]'::jsonb) ELSE NULL END;";
 // CASE bounds the casts; malformed rows cannot yield a partial supplier group.
 const grouping="WITH raw AS (SELECT value AS item FROM jsonb_array_elements(CASE WHEN jsonb_typeof($2)='array' THEN $2 ELSE '[]'::jsonb END)), "+
 "requested AS (SELECT item->>'product' AS product,CASE WHEN jsonb_typeof(item->'units')='number' AND item->>'units' ~ '^([1-9][0-9]?|100)$' THEN (item->>'units')::integer ELSE NULL END AS units, CASE WHEN jsonb_typeof(item)='object' THEN (SELECT count(*) FROM jsonb_object_keys(item))=2 AND item ? 'product' AND item ? 'units' AND jsonb_typeof(item->'product')='string' AND length(item->>'product') BETWEEN 1 AND 40 AND btrim(item->>'product')<>'' ELSE false END AS valid FROM raw), "+
 "catalog AS ("+catalog+"), resolved AS (SELECT r.product,r.units,c.supplier FROM requested r JOIN catalog c ON c.product=r.product WHERE c.eligible AND r.valid AND r.units IS NOT NULL), "+
 "groups AS (SELECT supplier,jsonb_agg(jsonb_build_object('product',product,'units',units) ORDER BY product COLLATE \"C\") AS lines FROM resolved GROUP BY supplier) "+
 "SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM "+table(s)+" WHERE "+sid+"=$1) THEN jsonb_build_object('status','unknown-store') "+
 "WHEN (SELECT count(*) FROM requested) NOT BETWEEN 1 AND 20 OR (SELECT count(DISTINCT product) FROM requested)<>(SELECT count(*) FROM requested) OR (SELECT count(*) FROM resolved)<>(SELECT count(*) FROM requested) THEN jsonb_build_object('status','invalid-selection') "+
 "ELSE jsonb_build_object('status','ready','groups',(SELECT jsonb_agg(to_jsonb(g) ORDER BY supplier COLLATE \"C\") FROM groups g)) END;";
 return {low,grouping,requiredRead:[...new Set(grants)]};
}
