import React,{useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

// Exact numeric strings are intentionally kept as strings / BigInt, never Number.
export default function GroupedStockPanel({resource,resources,auth,capabilities}){
 const op=resource.operations.groupedStockPage,config=op?.behavior?.groupedStock;
 const permitted=Boolean(config&&[op,...[config.enterprise,config.store,config.stock].map(n=>resources.find(r=>r.entity.name===n)?.operations.get)].every(o=>o&&capabilities.includes(o.capability)));
 const [code,setCode]=useState(""),[selected,setSelected]=useState(""),[page,setPage]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const running=useRef(false);
 if(!permitted)return null;
 const exact=s=>typeof s==="string"&&/^(0|[1-9][0-9]*)$/.test(s);
 async function load(key,offset){
  if(running.current)return;
  running.current=true;setBusy(true);setError("");setPage(null);setSelected("");
  try{
   if(!key.trim()||key.length>40)throw Error("Ingresá un código válido.");
   const path=op.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,encodeURIComponent(key));
   const r=await authenticatedFetch(path+"?"+new URLSearchParams({limit:"25",offset:String(offset)}),{method:"GET",headers:{Authorization:auth},signal:AbortSignal.timeout(15000)});
   if(r.status===404)throw Error("No se encontró la empresa.");
   if(!r.ok)throw Error("No se pudo consultar el reporte (HTTP "+r.status+").");
   const result=await r.json();
   if(!exact(result.total)||result.limit!==25||result.offset!==offset||!Array.isArray(result.items)||
    result.items.length>25||result.items.some(x=>typeof x.product!=="string"||!exact(x.units))||
    new Set(result.items.map(x=>x.product)).size!==result.items.length||
    (result.items.length>0&&BigInt(offset+result.items.length)>BigInt(result.total)))throw Error("Respuesta de reporte inválida.");
   setSelected(key);setPage(result);
  }catch(e){setError(e.message||"No se pudo consultar el reporte.");}
  finally{running.current=false;setBusy(false);}
 }
 return <section className="panel priced-panel" aria-label="Reporte consolidado de existencias" data-testid="grouped-stock-panel">
  <h2>Reporte consolidado de existencias</h2>
  <p className="muted">Totales por producto de todas las sucursales de la empresa consultada. Cada página refleja una consulta actual al servidor.</p>
  <form onSubmit={e=>{e.preventDefault();load(code,0);}} className="priced-scan"><label className="field">Código de empresa<input data-testid="grouped-stock-code" value={code} maxLength={40} required onChange={e=>{setCode(e.target.value);setPage(null);setSelected("");setError("");}} disabled={busy}/></label><button disabled={busy} data-testid="grouped-stock-load">Consultar reporte</button></form>
  {busy&&<p role="status">Consultando existencias…</p>}
  {error&&<p role="alert" data-testid="grouped-stock-error">{error}</p>}
  {page&&<><p>Empresa: <strong data-testid="grouped-stock-enterprise">{selected}</strong> · Productos: <strong data-testid="grouped-stock-total">{page.total}</strong></p>
   {page.items.length===0?<p data-testid="grouped-stock-empty">No hay productos en esta página.</p>:<div style={{overflowX:"auto"}}><table data-testid="grouped-stock-results"><thead><tr><th>Producto</th><th>Unidades acumuladas</th></tr></thead><tbody>{page.items.map(r=><tr key={r.product}><td>{r.product}</td><td>{r.units}</td></tr>)}</tbody></table></div>}
   <div className="toolbar"><button type="button" className="ghost" data-testid="grouped-stock-prev" disabled={busy||page.offset===0} onClick={()=>load(selected,Math.max(0,page.offset-25))}>Anterior</button>
    <span data-testid="grouped-stock-page">Página {Math.floor(page.offset/25)+1}</span>
    <button type="button" className="ghost" data-testid="grouped-stock-next" disabled={busy||page.offset+25>1000000||BigInt(page.offset+25)>=BigInt(page.total)} onClick={()=>load(selected,page.offset+25)}>Siguiente</button>
    <button type="button" className="ghost" disabled={busy} onClick={()=>load(selected,page.offset)}>Actualizar</button></div>
  </>}
 </section>;
}
