import React,{useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

// Local grouped placement: the server decides supplier eligibility and grouping.
// The catalog shows a page of scoped stock, not a complete low-stock report.
export default function GroupedPlacementPanel({resource,resources,auth,capabilities,onCommitted}){
 const op=resource.operations.placeGroupedDocument,p=op?.behavior?.groupedPlacement;
 const find=n=>resources.find(r=>r.entity.name===n);
 const stock=find(p?.stock),scopeResource=find(p?.store),line=find(p?.line);
 const query=stock?.operations.queryPage,orderQuery=resource.operations.queryPage,lineQuery=line?.operations.queryPage;
 const filter=(o,f)=>o?.behavior?.filters?.find(x=>x.field===f&&x.operator==="eq"&&!x.via)?.parameter;
 const scopeFilter=filter(query,p?.stockStore),batchFilter=filter(orderQuery,p?.batch),lineFilter=filter(lineQuery,p?.lineParent);
 const permits=[op,query,orderQuery,lineQuery,resource.operations.get,line?.operations.get,...[p?.enterprise,p?.store,p?.supplier,p?.product,p?.enrollment,p?.stock].map(n=>find(n)?.operations.get)];
 const allowed=Boolean(p?.profile==="local-grouped-placement-v0"&&scopeFilter&&batchFilter&&lineFilter&&permits.every(o=>o&&capabilities.includes(o.capability)));
 const [scope,setScope]=useState(""),[batch,setBatch]=useState(""),[page,setPage]=useState(null),[selected,setSelected]=useState([]),[amounts,setAmounts]=useState({}),[busy,setBusy]=useState(false),[phase,setPhase]=useState("idle"),[message,setMessage]=useState(""),[orders,setOrders]=useState([]);
 const running=useRef(false);
 if(!allowed)return null;
 async function request(o,{key="",params,body}={}){
  const path=o.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,encodeURIComponent(key))+(params?"?"+new URLSearchParams(params):"");
  const r=await authenticatedFetch(path,{method:o.method,headers:{Authorization:auth,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=Error("HTTP "+r.status);e.status=r.status;throw e;}return r.json();
 }
 async function work(fn){if(running.current)return;running.current=true;setBusy(true);setMessage("");try{await fn();}catch(e){setMessage(e.message||"No se pudo completar la consulta.");}finally{running.current=false;setBusy(false);}}
 async function catalog(offset){
  setPage(null);setAmounts({});
  const x=await request(query,{params:{[scopeFilter]:scope,limit:"25",offset:String(offset)}});
  if(!Array.isArray(x.items)||!Number.isSafeInteger(x.total)||x.total<0||x.limit!==25||x.offset!==offset||x.items.length>25||
   x.items.some(r=>r[p.stockStore]!==scope||typeof r[p.stockProduct]!=="string"||![p.quantity,p.minimum,p.maximum].every(k=>Number.isInteger(r[k])&&r[k]>=0)||r[p.maximum]<=r[p.minimum])||
   new Set(x.items.map(r=>r[p.stockProduct])).size!==x.items.length)throw Error("Catálogo inválido.");
  setPage(x);
 }
 async function start(e){e.preventDefault();await work(async()=>{
  if(!scope.trim()||scope.length>40)throw Error("Ingresá una sucursal válida.");
  const record=await request(scopeResource.operations.get,{key:scope});
  if(record[scopeResource.entity.publicIdentity]!==scope)throw Error("Sucursal inválida.");
  setBatch(crypto.randomUUID());setSelected([]);setOrders([]);await catalog(0);setPhase("select");
 });}
 function add(row){
  const product=row[p.stockProduct],units=Number(amounts[product]??"");
  if(!Number.isInteger(units)||units<1||units>100||selected.length>=20||selected.some(x=>x.product===product)){setMessage("Elegí entre 1 y 100 unidades, sin repetir productos (máximo 20).");return;}
  setMessage("");setSelected([...selected,{product,units}]);
 }
 async function verify(returned){
  const x=await request(orderQuery,{params:{[batchFilter]:batch,limit:"50",offset:"0"}});
  if(x.total===0&&Array.isArray(x.items)&&x.items.length===0){setMessage("No se encontró el lote. No generes otro pedido sin verificar el resultado.");return;}
  const id=resource.entity.publicIdentity;
  if(!Array.isArray(x.items)||x.total!==x.items.length||x.total<1||x.total>20||new Set(x.items.map(r=>r[id])).size!==x.total||new Set(x.items.map(r=>r[p.orderSupplier])).size!==x.total||
   x.items.some(r=>r[p.batch]!==batch||r[p.orderStore]!==scope||typeof r[id]!=="string"||typeof r[p.orderSupplier]!=="string"||!Number.isFinite(Date.parse(r[p.orderedAt]))))throw Error("No se pudo verificar el lote persistido.");
  if(returned&&(!Array.isArray(returned.items)||returned.items.length!==x.total||!x.items.every(r=>returned.items.some(a=>a[id]===r[id]&&a[p.orderSupplier]===r[p.orderSupplier]))))throw Error("La respuesta no coincide con el lote persistido.");
  const persisted=[];
  for(const order of x.items){
   const detail=await request(lineQuery,{params:{[lineFilter]:order[id],limit:"50",offset:"0"}});
   if(!Array.isArray(detail.items)||detail.total!==detail.items.length||detail.total<1||detail.total>20||detail.items.some(r=>r[p.lineParent]!==order[id]))throw Error("Detalle persistido incompleto.");
   for(const r of detail.items)persisted.push({product:r[p.lineProduct],units:r[p.lineUnits]});
  }
  if(persisted.length!==selected.length||new Set(persisted.map(r=>r.product)).size!==persisted.length||!selected.every(r=>persisted.some(a=>a.product===r.product&&a.units===r.units)))throw Error("Los productos persistidos no coinciden con la selección.");
  setOrders(x.items);setPhase("done");onCommitted?.();
 }
 async function submit(e){e.preventDefault();await work(async()=>{
  if(!selected.length)return;setPhase("uncertain");
  try{const result=await request(op,{body:{[p.batch]:batch,[p.orderStore]:scope,lines:selected}});await verify(result);}
  catch(e){if([400,401,403,409].includes(e.status)){setMessage("Pedido rechazado o en conflicto. Consultá el lote antes de intentar otra operación.");return;}throw e;}
 });}
 function reset(){setPhase("idle");setPage(null);setSelected([]);setOrders([]);setBatch("");setMessage("");}
 return <section className="panel priced-panel" data-testid="placement-panel" aria-label="Colocar pedidos">
  <h2>Colocar pedidos</h2><p className="muted">Seleccioná productos y cantidades. El servidor agrupa por proveedor habilitado. Colocar un pedido no modifica existencias ni envía mensajes externos.</p>
  {message&&<p role="status" data-testid="placement-message">{message}</p>}
  {phase==="idle"&&<form onSubmit={start}><label className="field">Sucursal<input data-testid="placement-scope" required maxLength={40} value={scope} disabled={busy} onChange={e=>setScope(e.target.value)}/></label><button data-testid="placement-start" disabled={busy}>Consultar catálogo</button></form>}
  {phase!=="idle"&&<p>Lote: <span data-testid="placement-batch">{batch}</span> · Sucursal: {scope}</p>}
  {phase==="select"&&<>
   {page&&<><p>Productos de esta página. Bajo mínimo si existencias &lt; mínimo.</p><div className="priced-lines">{page.items.map(r=>{
    const product=r[p.stockProduct],low=r[p.quantity]<r[p.minimum];
    return <div className="priced-line" key={product} data-testid={"placement-product-"+product}><span><strong>{product}</strong> · {r[p.quantity]} disponibles / mínimo {r[p.minimum]} {low&&<strong data-testid="placement-low">Bajo mínimo</strong>}</span><label>Cantidad<input aria-label={"Cantidad "+product} type="number" min={1} max={100} step={1} value={amounts[product]??""} disabled={busy} onChange={e=>setAmounts({...amounts,[product]:e.target.value})}/></label><button type="button" disabled={busy||selected.some(x=>x.product===product)} onClick={()=>add(r)}>Agregar {product}</button></div>;
   })}</div><div className="toolbar"><button type="button" disabled={busy||page.offset===0} onClick={()=>work(()=>catalog(Math.max(0,page.offset-25)))}>Anterior</button><span>Página {page.offset/25+1} · {page.total} productos</span><button type="button" disabled={busy||page.offset+25>=page.total||page.offset+25>1000000} onClick={()=>work(()=>catalog(page.offset+25))}>Siguiente</button></div></>}
   <form onSubmit={submit}><h3>Selección</h3>{selected.map(r=><div className="priced-line" key={r.product}><span>{r.product}: {r.units}</span><button type="button" disabled={busy} onClick={()=>setSelected(selected.filter(x=>x.product!==r.product))}>Quitar {r.product}</button></div>)}<button data-testid="placement-submit" disabled={busy||!selected.length}>Confirmar pedidos locales</button><button type="button" className="ghost" disabled={busy} onClick={reset}>Cancelar</button></form>
  </>}
  {phase==="uncertain"&&<><p role="alert">Resultado sin verificar. No crees otro lote.</p><button data-testid="placement-verify" disabled={busy} onClick={()=>work(()=>verify())}>Consultar lote</button></>}
  {phase==="done"&&<section data-testid="placement-success"><h3>Pedidos registrados</h3>{orders.map(r=><div className="priced-line" data-testid="placement-order" key={r[resource.entity.publicIdentity]}><span>{r[p.orderSupplier]}</span><strong data-testid="placement-order-id">{r[resource.entity.publicIdentity]}</strong></div>)}<button data-testid="placement-new" onClick={reset}>Nuevo pedido</button></section>}
 </section>;
}
