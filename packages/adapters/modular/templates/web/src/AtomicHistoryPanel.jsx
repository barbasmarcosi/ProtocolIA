import React,{useEffect,useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";
const label=s=>s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const validId=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,40}$/.test(s);
export default function AtomicHistoryPanel({operation:op,identityField,auth,capabilities}){
 const permitted=capabilities.includes(op.capability)&&op.requiredRead.every(c=>capabilities.includes(c));
 const [identity,setIdentity]=useState(""),[loaded,setLoaded]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const active=useRef(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 if(!permitted)return null;
 async function query(offset,id=identity){
  if(!validId(id)){setError("Identificador inválido.");return;}
  active.current?.abort();const controller=new AbortController();active.current=controller;setBusy(true);setError("");setLoaded(null);
  try{
   const path=op.path.replace("{"+identityField+"}",encodeURIComponent(id));
   const r=await authenticatedFetch(path+"?limit=50&offset="+offset,{headers:{Authorization:auth},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
   if(!r.ok){if(!controller.signal.aborted)setError(r.status===404?"Registro no disponible.":r.status===403?"Consulta no autorizada.":"No se pudo consultar.");return;}
   const v=await r.json();
   if(!v||typeof v.hasMore!=="boolean"||!Array.isArray(v.items)||v.items.length>50||v.items.some(row=>!row||Object.keys(row).length!==op.columns.length||op.columns.some(k=>typeof row[k]!=="string"||row[k].length<1||row[k].length>40)))throw Error("Invalid history result");
   if(!controller.signal.aborted)setLoaded({id,offset,...v});
  }catch{if(!controller.signal.aborted)setError("No se pudo confirmar la consulta.");}
  finally{if(active.current===controller){active.current=null;setBusy(false);}}
 }
 return <section className="panel" data-testid={"atomic-history-"+op.name}>
  <h2>{label(op.behavior.input==="effects"?"cierres históricos":op.behavior.input==="journal"?"libro mayor":op.behavior.input)}</h2>
  <form className="fields" onSubmit={e=>{e.preventDefault();query(0);}}>
   <label className="field"><span>Identificador</span><input data-testid="history-id" required maxLength={40} value={identity} onChange={e=>{active.current?.abort();active.current=null;setBusy(false);setIdentity(e.target.value);setLoaded(null);setError("");}}/></label>
   <button type="submit" disabled={busy} data-testid="history-query">Consultar</button>
  </form>
  {busy&&<p role="status">Consultando…</p>}
  {error&&<p role="alert" data-testid="history-error">{error}</p>}
  {loaded&&<section data-testid="history-result"><p>{loaded.items.length?"Registros "+(loaded.offset+1)+"–"+(loaded.offset+loaded.items.length):"Sin movimientos"}</p>
   <div className="scroll" tabIndex={0} role="region" aria-label="Historial"><table><thead><tr>{op.columns.map(k=><th key={k} scope="col">{label(k)}</th>)}</tr></thead><tbody>{loaded.items.map((row,i)=><tr key={i}>{op.columns.map(k=><td key={k} data-testid={"history-"+i+"-"+k}>{row[k]}</td>)}</tr>)}</tbody></table></div>
   <button disabled={busy||loaded.offset===0} onClick={()=>query(Math.max(0,loaded.offset-50),loaded.id)}>Anterior</button>
   <button disabled={busy||!loaded.hasMore||loaded.offset>=1000000} onClick={()=>query(loaded.offset+50,loaded.id)}>Siguiente</button>
  </section>}
 </section>;
}
