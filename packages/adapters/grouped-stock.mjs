// Read-only grouped report planner, reused by independently validated runtime.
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

const deref=(api,s)=>{if(!s?.$ref)return s;if(typeof s.$ref!=="string"||!s.$ref.startsWith("#/components/"))fail();return s.$ref.slice(2).split("/").reduce((v,k)=>Object.hasOwn(v??{},k)?v[k]:undefined,api);};
const object=(api,s,keys)=>{const m=deref(api,s);if(m?.type!=="object"||Object.keys(m.properties??{}).sort().join(",")!==[...keys].sort().join(",")||m.required?.slice().sort().join(",")!==[...keys].sort().join(","))fail();return m.properties;};
export function compileGroupedStock(ir,api){
 const result=new Map();
 for(const op of ir.operations.filter(o=>o.behavior?.kind==="groupedStockPage"||o.behavior?.groupedStock)){
  const c=op.behavior.groupedStock,keys=["enterprise","store","stock","enterpriseRef","storeRef","group","quantity"];
  if(!c||op.behavior.kind!=="groupedStockPage"||Object.keys(op.behavior).sort().join(",")!=="groupedStock,kind"||
    Object.keys(c).sort().join(",")!==[...keys,"profile"].sort().join(",")||c.profile!=="grouped-stock-local-v0"||
    c.enterprise!==op.entity||op.method!=="GET"||op.statuses?.join(",")!=="200,400,401,403,404"||op.capability==="public"||
    ir.operations.some(o=>typeof o.capability!=="string"||o.capability.endsWith(".tenant")||o.capability.endsWith(".decide.checked")))fail();
  const plan=planGroupedStock(ir,Object.fromEntries(keys.map(k=>[k,c[k]])));
  const e=ir.entities.find(e=>e.name===c.enterprise);
  if(plan.requiredRead[0]!==op.capability||[...op.path.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]).join(",")!==e.publicIdentity)fail();
  const endpoint=api?.paths?.[op.path]?.get;
  if(!endpoint||endpoint.requestBody||Object.keys(endpoint.responses??{}).sort().join(",")!=="200,400,401,403,404")fail();
  const params=endpoint.parameters?.map(p=>deref(api,p));
  if(params?.length!==3)fail();
  const id=params.find(p=>p.in==="path"&&p.name===e.publicIdentity);
  if(!id?.required||deref(api,id.schema)?.type!=="string")fail();
  for(const [n,min,max,def] of [["limit",1,50,25],["offset",0,1000000,0]]){
    const p=params.find(p=>p.in==="query"&&p.name===n),s=deref(api,p?.schema);
    if(!p||p.required===true||s?.type!=="integer"||s.format!=="int32"||s.minimum!==min||s.maximum!==max||s.default!==def)fail();
  }
  const output=object(api,deref(api,endpoint.responses["200"])?.content?.["application/json"]?.schema,["items","total","limit","offset"]);
  const items=deref(api,output.items),row=object(api,items?.items,["product","units"]);
  if(items?.type!=="array"||[row.product,row.units,output.total].some(s=>deref(api,s)?.type!=="string")||
   [output.limit,output.offset].some(s=>deref(api,s)?.type!=="integer"||deref(api,s)?.format!=="int32"))fail();
  const sql=plan.sql.replace(/;$/,"");
  if(result.has(op.name))fail();
  result.set(op.name,{sqlNest:sql,sqlSpring:sql.replaceAll("$1",":identity").replaceAll("$2",":limit").replaceAll("$3",":offset"),requiredRead:plan.requiredRead});
 }
 return result;
}
