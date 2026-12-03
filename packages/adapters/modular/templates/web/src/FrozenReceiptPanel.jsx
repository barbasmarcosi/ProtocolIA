import React,{useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";

// Generic local receipt workflow, derived from the frozenReceipt bindings.
// The operator checks physical delivery; the client never supplies stock deltas or timestamps.
export default function FrozenReceiptPanel({resource,resources,auth,capabilities,onCommitted}){
 const op=resource.operations.receiveFrozenOrder,p=op?.behavior?.frozenReceipt;
 const placed=p?.profile==="local-placed-v1";
 const getResource=n=>resources.find(r=>r.entity.name===n);
 const order=getResource(p?.order),line=getResource(p?.line),stock=getResource(p?.stock),scope=getResource(p?.scope);
 const query=line?.operations.queryPage;
 const filter=query?.behavior?.filters?.find(f=>f.field===p?.lineParent&&f.operator==="eq"&&!f.via);
 const permits=[op,resource.operations.get,order?.operations.get,line?.operations.get,query,stock?.operations.get,stock?.operations.create,scope?.operations.get];
 const placement=placed?order?.operations.placeGroupedDocument?.behavior?.groupedPlacement:null;
 const extra=placement?[placement.enterprise,placement.supplier,placement.product,placement.enrollment].map(n=>getResource(n)?.operations.get):[];
 const allowed=Boolean(p&&filter&&(!placed||placement)&&[...permits,...extra].every(o=>o&&capabilities.includes(o.capability)));
 const [code,setCode]=useState(""),[review,setReview]=useState(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const [phase,setPhase]=useState("idle"),[message,setMessage]=useState(""),[receipt,setReceipt]=useState(null);
 const running=useRef(false);
 if(!allowed)return null;
 async function request(o,{key="",params,body}={}){
  const path=o.path.replace(/\{[A-Za-z][A-Za-z0-9_]*\}/g,encodeURIComponent(key))+(params?"?"+new URLSearchParams(params):"");
  const r=await authenticatedFetch(path,{method:o.method,headers:{Authorization:auth,...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){const e=Error("HTTP "+r.status);e.status=r.status;throw e;}return r.json();
 }
 async function work(fn){if(running.current)return;running.current=true;setBusy(true);setMessage("");try{await fn();}catch(e){setMessage(e.message||"No se pudo completar la operación.");}finally{running.current=false;setBusy(false);}}
 function reset(){setCode("");setReview(null);setConfirmed(false);setReceipt(null);setPhase("idle");setMessage("");}
 async function load(event){event.preventDefault();await work(async()=>{
  setReview(null);setConfirmed(false);setPhase("idle");
  const head=await request(order.operations.get,{key:code});
  if(head[order.entity.publicIdentity]!==code||(placed?!Number.isFinite(Date.parse(head[p.orderedAt])):head[p.state]!=="closed"||!Number.isInteger(head.documentVersion)||head.documentVersion<1))throw Error(placed?"La orden debe estar colocada y tener una fecha válida.":"La orden debe estar cerrada y tener una versión válida.");
  const page=await request(query,{params:{[filter.parameter]:code,limit:"50",offset:"0"}});
  if(!Array.isArray(page.items)||page.total!==page.items.length||page.total<1||page.total>20||
   page.items.some(r=>r[p.lineParent]!==code||typeof r[p.lineProduct]!=="string"||!Number.isInteger(r[p.lineQuantity])||r[p.lineQuantity]<1))throw Error("No se pudo verificar el detalle completo de la orden.");
  setReview({id:crypto.randomUUID(),code,version:head.documentVersion,orderedAt:head[p.orderedAt],scope:head[p.orderScope],lines:page.items});
  setPhase("review");
 });}
 async function verifyRecord(record){
  if(record?.[resource.entity.publicIdentity]!==review.id||record[p.receiptOrder]!==review.code||(!placed&&record[p.reviewedVersion]!==review.version)||!Number.isFinite(Date.parse(record[p.receivedAt])))throw Error("El comprobante no coincide con la orden revisada. No repitas la recepción.");
  const stored=await request(resource.operations.get,{key:review.id});
  if(stored?.[resource.entity.publicIdentity]!==review.id||stored[p.receiptOrder]!==review.code||(!placed&&stored[p.reviewedVersion]!==review.version)||Date.parse(stored[p.receivedAt])!==Date.parse(record[p.receivedAt]))throw Error("No se pudo verificar el comprobante persistido.");
  setReceipt(stored);setPhase("committed");onCommitted?.();
 }
 async function submit(event){event.preventDefault();await work(async()=>{
  if(!review||!confirmed)return;
  setPhase("uncertain");
  try{const record=await request(op,{body:{[resource.entity.publicIdentity]:review.id,[p.receiptOrder]:review.code,...(!placed?{[p.reviewedVersion]:review.version}:{}),[p.confirmation]:"complete"}});await verifyRecord(record);}
  catch(e){if([400,401,403].includes(e.status)){setPhase("review");setConfirmed(false);throw Error("Recepción rechazada. Revisá datos y permisos.");}
   throw Error("Resultado pendiente o conflicto. Consultá el comprobante antes de repetir la recepción.");}
 });}
 async function verify(){await work(async()=>{
  let record;try{record=await request(resource.operations.get,{key:review.id});}
  catch(e){if(e.status===404){setConfirmed(false);setPhase("review");setMessage("No se encontró este comprobante. Verificá si la orden ya fue recibida antes de reintentar con la misma identidad.");return;}throw e;}
  await verifyRecord(record);
 });}
 return <section className="panel priced-panel" aria-label="Recepción de orden" data-testid="frozen-receipt-panel">
  <h2>Registrar recepción</h2><p className="muted">Confirmá únicamente una entrega física correcta y completa. No registra entregas parciales.</p>
  {message&&<p role="status" data-testid="receipt-message">{message}</p>}
  {phase==="idle"&&<form onSubmit={load}><label className="field">Código de orden<input data-testid="receipt-order" maxLength={40} required value={code} onChange={e=>setCode(e.target.value)}/></label><button data-testid="receipt-load" disabled={busy}>Consultar orden</button></form>}
  {review&&phase!=="committed"&&<><p>Orden <strong>{review.code}</strong> · Sucursal {review.scope} · {placed?"Colocada: "+review.orderedAt:"Versión "+review.version}</p><div data-testid="receipt-id">{review.id}</div><div className="priced-lines">{review.lines.map(r=><div className="priced-line" key={r[line.entity.publicIdentity]}><span>{r[p.lineProduct]}</span><strong>{r[p.lineQuantity]} unidades</strong></div>)}</div></>}
  {phase==="review"&&<form onSubmit={submit}><label><input type="checkbox" data-testid="receipt-confirm" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Verifiqué que todos los productos y cantidades coinciden con la entrega física.</label><div className="toolbar"><button data-testid="receipt-submit" disabled={busy||!confirmed}>Confirmar recepción</button><button className="ghost" type="button" disabled={busy} onClick={reset}>Cancelar</button></div></form>}
  {phase==="uncertain"&&<div><p role="alert">No se conoce el resultado definitivo. No generes otra recepción.</p><button data-testid="receipt-verify" disabled={busy} onClick={verify}>Consultar comprobante</button></div>}
  {phase==="committed"&&receipt&&<section className="priced-receipt" data-testid="receipt-success"><h3>Recepción registrada</h3><p>Orden: {receipt[p.receiptOrder]}</p><p>Comprobante: {receipt[resource.entity.publicIdentity]}</p><p>Fecha: {receipt[p.receivedAt]}</p><button data-testid="receipt-new" onClick={reset}>Nueva recepción</button></section>}
 </section>;
}
