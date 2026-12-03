import React,{useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

// Generic UI for the explicit scoped, reviewed-price document profile only.
// No domain-specific paths, entity names, or client authority over prices.
export default function PricedDocumentPanel({resource,resources,auth,capabilities,onCommitted}){
 const op=resource.operations.commitPricedDocument,p=op?.behavior?.pricedDocument;
 const catalog=resources.find(r=>r.entity.name===p?.catalogEntity);
 const scopeResource=resources.find(r=>r.entity.name===p?.scopeEntity);
 const child=resources.find(r=>r.entity.name===p?.childEntity);
 const permits=[op,catalog?.operations.create,catalog?.operations.queryPage,scopeResource?.operations.get,resource.operations.get,child?.operations.queryPage];
 const allowed=Boolean(p?.expectedPrice&&permits.every(o=>o&&capabilities.includes(o.capability)));
 const [scope,setScope]=useState(""),[code,setCode]=useState(""),[lines,setLines]=useState([]),[tender,setTender]=useState("");
 const [id,setId]=useState(""),[phase,setPhase]=useState("idle"),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null);
 const inFlight=useRef(false),scanRef=useRef(null);
 if(!allowed)return null;
 const total=lines.reduce((a,r)=>a+r.units*r.price,0),cash=tender===""?NaN:Number(tender);
 const getPath=(o,key)=>o.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,encodeURIComponent(key));
 async function request(o,{key="",query,body}={}){
  const url=getPath(o,key)+(query?"?"+new URLSearchParams(query):"");
  const response=await authenticatedFetch(url,{method:o.method,headers:{Authorization:auth,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  if(!response.ok){const e=Error("HTTP "+response.status);e.status=response.status;throw e;}
  return response.json();
 }
 async function work(fn){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setMessage("");
  try{await fn();}catch(e){setMessage(e.message||"No se pudo completar la operación.");}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function lookup(product){
  const result=await request(catalog.operations.queryPage,{query:{[p.catalogScope]:scope,[p.lookupField]:product,limit:"2",offset:"0"}});
  if(result.total!==1||!Array.isArray(result.items)||result.items.length!==1)throw Error("Código no encontrado o no unívoco.");
  const row=result.items[0],key=row[catalog.entity.publicIdentity],price=row[p.catalogPrice],available=row[p.catalogUnits];
  if(row[p.catalogScope]!==scope||row[p.lookupField]!==product||typeof key!=="string"||
     !Number.isInteger(price)||price<1||price>100000||!Number.isInteger(available)||available<0)throw Error("Respuesta de catálogo inválida.");
  const description=catalog.entity.fields.filter(f=>f.type==="string"&&![catalog.entity.publicIdentity,p.catalogScope,p.lookupField].includes(f.name)).map(f=>row[f.name]).filter(v=>typeof v==="string").join(" · ");
  return {key,product,price,available,description};
 }
 function reset(){setLines([]);setTender("");setId("");setCode("");setReceipt(null);setPhase("idle");setMessage("");}
 async function start(event){event.preventDefault();await work(async()=>{
  if(!scope.trim()||scope.length>40)throw Error("Ingresá un código válido.");
  const found=await request(scopeResource.operations.get,{key:scope});
  if(found[scopeResource.entity.publicIdentity]!==scope)throw Error("Ámbito no encontrado.");
  setId(crypto.randomUUID());setLines([]);setTender("");setReceipt(null);setPhase("scanning");setCode("");
 });}
 async function scan(event){event.preventDefault();await work(async()=>{
  if(!code.trim()||code.length>40)throw Error("Ingresá un código válido.");
  const row=await lookup(code);
  const old=lines.find(l=>l.key===row.key);
  if(old&&old.price!==row.price)throw Error("El precio cambió. Revisá los precios antes de agregar más unidades.");
  if(old&&old.units>=1000||(!old&&lines.length>=p.maxRows)||row.available<(old?.units??0)+1)throw Error("Cantidad fuera del límite o stock insuficiente.");
  setLines(old?lines.map(l=>l.key===row.key?{...l,units:l.units+1}:l):[...lines,{...row,units:1}]);setCode("");
 });scanRef.current?.focus();}
 async function review(){await work(async()=>{
  const refreshed=await Promise.all(lines.map(async l=>{const r=await lookup(l.product);if(r.key!==l.key||r.available<l.units)throw Error("El catálogo o la existencia cambió. Revisá las cantidades.");return {...r,units:l.units};}));
  setLines(refreshed);setTender("");setPhase("scanning");setMessage("Precios actualizados. Revisá el nuevo total.");
 });}
 const expectedRecord=()=>({[resource.entity.publicIdentity]:id,[p.documentScope]:scope,[p.tender]:cash,[p.total]:total,[p.change]:cash-total});
 async function confirmRecord(record){
  if(Object.entries(expectedRecord()).some(([k,v])=>record?.[k]!==v))throw Error("El comprobante no coincide con el documento revisado. No reintentes.");
  const page=await request(child.operations.queryPage,{query:{[p.parentRef]:id,limit:"50",offset:"0"}});
  if(page.total!==lines.length||page.items?.length!==lines.length||!lines.every(l=>page.items.some(r=>r[p.parentRef]===id&&r[p.catalogRef]===l.key&&r[p.lineUnits]===l.units&&r[p.linePrice]===l.price&&r[p.subtotal]===l.units*l.price)))
    throw Error("No se pudo verificar el detalle persistido. No reintentes el cobro.");
  setReceipt({record,lines:page.items});setPhase("committed");onCommitted?.();
 }
 async function verify(){await work(async()=>{
  try{const record=await request(resource.operations.get,{key:id});await confirmRecord(record);}
  catch(e){if(e.status===404){setPhase("payment");setMessage("No se encontró el comprobante. Podés reintentar con la misma identidad o revisar precios.");return;}
   setPhase("uncertain");throw e;}
 });}
 async function commit(event){event.preventDefault();await work(async()=>{
  if(!lines.length||!Number.isSafeInteger(cash)||cash<total||cash>2000000000)throw Error("Revisá el importe recibido.");
  // Unknown transport outcome must not generate a fresh document identity.
  setPhase("uncertain");
  let record;
  try{
   record=await request(op,{body:{[resource.entity.publicIdentity]:id,[p.documentScope]:scope,[p.tender]:cash,[p.rows]:lines.map(l=>({[p.catalogRef]:l.key,[p.lineUnits]:l.units,[p.expectedPrice]:l.price}))}});
  }catch(e){
   if(e.status===400||e.status===401||e.status===403){setPhase("payment");throw Error("Solicitud rechazada. Revisá datos y permisos.");}
   if(e.status===409){setMessage("Conflicto: verificá el comprobante antes de revisar precios o reintentar.");return;}
   throw Error("No se conoce el resultado del cobro. Consultá el comprobante antes de reintentar.");
  }
  await confirmRecord(record);
 });}
 return <section className="panel priced-panel" data-testid="priced-panel" aria-label="Documento valorizado">
  <h2>Registrar operación</h2><p className="muted">Flujo local de efectivo. Importes expresados en unidades monetarias mínimas. No procesa tarjetas.</p>
  {message&&<p role="status" data-testid="priced-message" className="message">{message}</p>}
  {phase==="idle"&&<form onSubmit={start}><label className="field">Código de {scopeResource.view??scopeResource.entity.name}<input data-testid="priced-scope" value={scope} maxLength={40} onChange={e=>setScope(e.target.value)} required/></label><button disabled={busy} data-testid="priced-start">Iniciar operación</button></form>}
  {phase!=="idle"&&<p className="muted">Código de ámbito: {scope} · Documento: <span data-testid="priced-id">{id}</span></p>}
  {phase==="scanning"&&<form onSubmit={scan} className="priced-scan"><label className="field">Código de producto o artículo<input ref={scanRef} data-testid="priced-code" value={code} maxLength={40} onChange={e=>setCode(e.target.value)} required/></label><button disabled={busy} data-testid="priced-add">Agregar</button></form>}
  {phase!=="idle"&&phase!=="committed"&&<><div className="priced-lines">{lines.map(l=><div className="priced-line" key={l.key}><span><strong>{l.product}</strong> {l.description}</span><span>{l.units} × {l.price} = {l.units*l.price}</span>{phase==="scanning"&&<button className="ghost" type="button" disabled={busy} aria-label={"Quitar "+l.product} onClick={()=>setLines(lines.filter(x=>x.key!==l.key))}>Quitar</button>}</div>)}</div><p className="priced-total">Total revisado: <strong data-testid="priced-total">{total}</strong></p></>}
  {phase==="scanning"&&<div className="toolbar"><button disabled={busy||!lines.length} data-testid="priced-finish" onClick={()=>setPhase("payment")}>Finalizar ingreso</button><button className="ghost" disabled={busy||!lines.length} onClick={review} data-testid="priced-review">Revisar precios</button><button className="ghost" disabled={busy} onClick={reset}>Descartar borrador</button></div>}
  {phase==="payment"&&<form onSubmit={commit}><label className="field">Importe recibido<input data-testid="priced-tender" type="number" min={total} max={2000000000} step="1" required value={tender} onChange={e=>setTender(e.target.value)}/></label><p>Cambio previsto: {Number.isSafeInteger(cash)&&cash>=total?cash-total:"—"}</p><div className="toolbar"><button data-testid="priced-commit" disabled={busy||!Number.isSafeInteger(cash)||cash<total}>Confirmar efectivo</button><button className="ghost" type="button" disabled={busy} onClick={review} data-testid="priced-review">Revisar precios</button><button className="ghost" type="button" disabled={busy} onClick={()=>setPhase("scanning")}>Volver</button></div></form>}
  {phase==="uncertain"&&<div><p role="alert">Resultado pendiente de verificación. No crees otro documento ni repitas el cobro.</p><button data-testid="priced-verify" disabled={busy} onClick={verify}>Consultar comprobante</button></div>}
  {phase==="committed"&&receipt&&<section className="priced-receipt" data-testid="priced-receipt" aria-label="Comprobante verificado"><h3>Comprobante registrado</h3><p>Documento {id}</p>{receipt.lines.map(l=><div className="priced-line" key={l[child.entity.publicIdentity]}><span>{l[p.catalogRef]}</span><span>{l[p.lineUnits]} × {l[p.linePrice]} = {l[p.subtotal]}</span></div>)}<p>Total: <strong data-testid="priced-receipt-total">{receipt.record[p.total]}</strong></p><p>Recibido: {receipt.record[p.tender]} · Cambio: <strong data-testid="priced-receipt-change">{receipt.record[p.change]}</strong></p><button data-testid="priced-new" onClick={reset}>Nueva operación</button></section>}
 </section>;
}
