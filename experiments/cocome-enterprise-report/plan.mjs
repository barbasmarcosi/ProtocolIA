// Read-only, explicitly bound experiment, not generated HTTP.
// Sum all matching records BEFORE group pagination, under one MVCC snapshot.
const fail=()=>{throw Error("UNSAFE_GROUPED_STOCK_REPORT");};
const ident=n=>typeof n==="string"&&/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(n);
const q=n=>{if(!ident(n))fail();return '"'+n.replace(/([a-z0-9])([A-Z])/g,"$1_$2").toLowerCase()+'"';};
const table=e=>'public.'+q(e.name);
const field=(e,n)=>e?.fields.find(f=>f.name===n);
const basic=f=>f&&f.required&&!f.nullable&&!f.ownerManaged&&!f.readCapability&&!f.initial&&!f.computedSum&&!f.computedProduct&&!f.computedRoundedProduct&&!f.computedDiscountedTotal&&!f.requiredWhen&&!f.forbidWhen&&!f.choices&&!f.pattern;
const string=f=>basic(f)&&f.type==="string"&&f.minLength===1&&f.maxLength===40;
const identity=(e)=>{const f=field(e,e.publicIdentity);return string(f)&&f.unique&&!f.reference;};
const fk=(f,e)=>string(f)&&!f.unique&&f.reference?.target===e.name&&f.reference.onDelete==="restrict";
export function planGroupedStock(ir,b){
 const keys=["enterprise","store","stock","enterpriseRef","storeRef","group","quantity"];
 if(ir?.irVersion!=="vnext-a0.1"||!Array.isArray(ir.entities)||!Array.isArray(ir.operations)||!b||Object.keys(b).length!==keys.length||!keys.every(k=>ident(b[k])))fail();
 const get=n=>{const es=ir.entities.filter(e=>e.name===n);if(es.length!==1)fail();return es[0];};
 const [enterprise,store,stock]=[b.enterprise,b.store,b.stock].map(get);
 if(new Set([enterprise,store,stock].map(e=>q(e.name))).size!==3||
  [enterprise,store,stock].some(e=>!identity(e)||e.fields.some(f=>f.ownerManaged||f.readCapability)||new Set(e.fields.map(f=>q(f.name))).size!==e.fields.length))fail();
 const group=field(stock,b.group),quantity=field(stock,b.quantity);
 if(!fk(field(store,b.enterpriseRef),enterprise)||!fk(field(stock,b.storeRef),store)||
  !string(group)||group.reference||group.unique||!basic(quantity)||quantity.type!=="int32"||quantity.reference||quantity.unique||
  quantity.min!==0||!Number.isInteger(quantity.max)||quantity.max>2147483647||
  stock.uniqueTogether?.join(",")!==[b.storeRef,b.group].join(","))fail();
 const required=[];
 for(const e of [enterprise,store,stock]){
  const readers=ir.operations.filter(o=>o.entity===e.name&&o.behavior.kind==="get");
  if(readers.length!==1||readers[0].capability==="public"||typeof readers[0].capability!=="string")fail();required.push(readers[0].capability);
 }
 const E=table(enterprise),S=table(store),T=table(stock),eid=q(enterprise.publicIdentity),sid=q(store.publicIdentity),er=q(b.enterpriseRef),sr=q(b.storeRef),g=q(b.group),qty=q(b.quantity);
 const sql="WITH grouped AS (SELECT t."+g+" COLLATE \"C\" AS product, SUM(t."+qty+"::numeric)::text AS units FROM "+T+" t JOIN "+S+" s ON t."+sr+"=s."+sid+" WHERE s."+er+"=$1 GROUP BY 1), page AS (SELECT product,units FROM grouped ORDER BY product LIMIT $2 OFFSET $3) SELECT CASE WHEN EXISTS(SELECT 1 FROM "+E+" e WHERE e."+eid+"=$1) THEN jsonb_build_object('items',COALESCE((SELECT jsonb_agg(jsonb_build_object('product',product,'units',units) ORDER BY product) FROM page),'[]'::jsonb),'total',(SELECT count(*)::text FROM grouped),'limit',$2,'offset',$3) ELSE NULL END;";
 return {sql,requiredRead:[...new Set(required)],profile:"grouped-stock-local-v0"};
}
