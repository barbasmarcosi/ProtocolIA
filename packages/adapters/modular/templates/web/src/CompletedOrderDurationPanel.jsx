import React,{useEffect,useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

const exact=s=>typeof s==="string"&&/^(0|[1-9][0-9]*)$/.test(s);
const decimal=s=>typeof s==="string"&&/^(0|[1-9][0-9]*)\.[0-9]{6}$/.test(s);
const keys=(v,expected)=>v&&typeof v==="object"&&Object.keys(v).sort().join(",")===expected;
function validPage(v,limit,offset){
 return keys(v,"items,limit,offset,total")&&exact(v.total)&&v.limit===limit&&v.offset===offset&&Array.isArray(v.items)&&
 v.items.length<=limit&&v.items.every(row=>keys(row,"averageSeconds,elapsedMicroseconds,sampleCount,supplier")&&
 typeof row.supplier==="string"&&row.supplier.length>0&&exact(row.sampleCount)&&row.sampleCount!=="0"&&exact(row.elapsedMicroseconds)&&decimal(row.averageSeconds))&&
 new Set(v.items.map(row=>row.supplier)).size===v.items.length&&
 (v.items.length===0?BigInt(offset)>=BigInt(v.total):BigInt(offset+v.items.length)<=BigInt(v.total));
}
export default function CompletedOrderDurationPanel({resource,auth,capabilities}){
 const op=resource.operations.completedOrderDurationPage;
 const grants=op?.requiredRead;
 const permitted=Boolean(op?.behavior?.durationReport?.profile==="local-completed-order-duration-v0"&&
 Array.isArray(grants)&&grants.length>0&&[op.capability,...grants].every(c=>typeof c==="string"&&capabilities.includes(c)));
 const [code,setCode]=useState(""),[limit,setLimit]=useState(25),[selected,setSelected]=useState(""),[page,setPage]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const running=useRef(null);
 useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
 if(!permitted)return null;
 const clear=()=>{setPage(null);setSelected("");setError("");};
 async function load(key,size,offset){
  if(running.current)return;
  const controller=new AbortController();running.current=controller;
  setBusy(true);clear();
  try{
   if(!key.trim()||key.length>40)throw Error("Ingresá un código válido.");
   const path=op.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,encodeURIComponent(key));
   const r=await authenticatedFetch(path+"?"+new URLSearchParams({limit:String(size),offset:String(offset)}),{method:"GET",headers:{Authorization:auth},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
   if(r.status===404)throw Error("No se encontró la organización.");
   if(r.status===409)throw Error("Hay pedidos con fechas inconsistentes. No se puede calcular el reporte.");
   if(!r.ok)throw Error("No se pudo consultar el reporte (HTTP "+r.status+").");
   const result=await r.json();
   if(!validPage(result,size,offset))throw Error("Respuesta de reporte inválida.");
   if(!controller.signal.aborted){setSelected(key);setPage(result);}
  }catch(e){if(!controller.signal.aborted)setError(e.message||"No se pudo consultar el reporte.");}
  finally{if(running.current===controller){running.current=null;setBusy(false);}}
 }
 return <section className="panel priced-panel" aria-label="Duración de pedidos completados" data-testid="duration-panel">
  <h2>Duración de pedidos completados</h2>
  <p className="muted">Tiempo entre la colocación y la recepción registrada de cada pedido, agrupado por proveedor. No incluye pedidos pendientes ni mide por separado el transporte externo. Cada página refleja una consulta actual.</p>
  <form className="priced-scan" onSubmit={e=>{e.preventDefault();load(code,limit,0);}}>
   <label className="field">Código de organización<input data-testid="duration-code" value={code} maxLength={40} required disabled={busy} onChange={e=>{setCode(e.target.value);clear();}}/></label>
   <label className="field">Proveedores por página<select data-testid="duration-limit" value={limit} disabled={busy} onChange={e=>{setLimit(Number(e.target.value));clear();}}>{[1,10,25,50].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <button data-testid="duration-load" disabled={busy}>Consultar reporte</button>
  </form>
  {busy&&<p role="status">Consultando pedidos completados…</p>}
  {error&&<p role="alert" data-testid="duration-error">{error}</p>}
  {page&&<>
   <p>Organización: <strong data-testid="duration-scope">{selected}</strong> · Proveedores: <strong data-testid="duration-total">{page.total}</strong></p>
   {page.items.length===0?<p data-testid="duration-empty">No hay pedidos completados en esta página.</p>:<div className="scroll" tabIndex={0} role="region" aria-label="Duraciones por proveedor" style={{overflowX:"auto"}}><table data-testid="duration-results"><thead><tr><th scope="col">Proveedor</th><th scope="col">Pedidos completados</th><th scope="col">Tiempo total (µs)</th><th scope="col">Promedio (s)</th></tr></thead><tbody>{page.items.map(row=><tr key={row.supplier}><td>{row.supplier}</td><td>{row.sampleCount}</td><td>{row.elapsedMicroseconds}</td><td>{row.averageSeconds}</td></tr>)}</tbody></table></div>}
   <div className="toolbar">
    <button type="button" className="ghost" data-testid="duration-prev" disabled={busy||page.offset===0} onClick={()=>load(selected,page.limit,Math.max(0,page.offset-page.limit))}>Anterior</button>
    <span data-testid="duration-page">Página {Math.floor(page.offset/page.limit)+1}</span>
    <button type="button" className="ghost" data-testid="duration-next" disabled={busy||page.offset+page.limit>1000000||BigInt(page.offset+page.limit)>=BigInt(page.total)} onClick={()=>load(selected,page.limit,page.offset+page.limit)}>Siguiente</button>
    <button type="button" className="ghost" data-testid="duration-refresh" disabled={busy} onClick={()=>load(selected,page.limit,page.offset)}>Actualizar</button>
   </div>
  </>}
 </section>;
}
