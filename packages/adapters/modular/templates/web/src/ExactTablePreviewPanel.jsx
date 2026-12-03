import React,{useEffect,useRef,useState} from "react";
import {authenticatedFetch} from "./AuthSession.js";
const canonical=value=>typeof value==="string"&&value.length<=32&&/^(0|-?[1-9][0-9]*)$/.test(value)&&BigInt(value).toString()===value;
const bounded=(value,p)=>canonical(value)&&BigInt(value)>=BigInt(p.min)&&BigInt(value)<=BigInt(p.max);
const keyset=(v,names)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
const label=n=>n.replaceAll("_"," ").replace(/^./,s=>s.toUpperCase());
export default function ExactTablePreviewPanel({resource,auth,capabilities}){
 const op=resource.operations.exactTablePreview;
 const spec=op?.behavior?.exactTable?.spec;
 const permitted=Boolean(spec?.version==="exact-table/v1"&&capabilities.includes(op.capability));
 const [values,setValues]=useState({}),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const running=useRef(null);
 useEffect(()=>()=>{running.current?.abort();running.current=null;},[]);
 if(!permitted)return null;
 const clear=()=>{setResult(null);setError("");};
 async function calculate(){
  if(running.current)return;
  clear();
  const body=Object.fromEntries(spec.parameters.map(p=>[p.name,values[p.name]??""]));
  if(!spec.parameters.every(p=>bounded(body[p.name],p))){setError("Revisá los valores y sus límites.");return;}
  const c=new AbortController();running.current=c;setBusy(true);
  try{
   const r=await authenticatedFetch(op.path,{method:"POST",headers:{Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.any([c.signal,AbortSignal.timeout(15000)])});
   if(r.status===400)throw Error("Los valores no cumplen las condiciones del cálculo.");
   if(r.status===403)throw Error("No tenés permiso para calcular.");
   if(!r.ok)throw Error("No se pudo calcular (HTTP "+r.status+").");
   const value=await r.json();
   if(!keyset(value,["items"])||!Array.isArray(value.items)||value.items.length!==Number(body[spec.count])||
      !value.items.every(row=>keyset(row,spec.columns.map(p=>p.name))&&spec.columns.every(p=>bounded(row[p.name],p))))
      throw Error("Respuesta de cálculo inválida.");
   if(!c.signal.aborted)setResult(value.items);
  }catch(e){if(!c.signal.aborted)setError(e.message||"No se pudo calcular.");}
  finally{if(running.current===c){running.current=null;setBusy(false);}}
 }
 return <section className="panel priced-panel" aria-label="Vista previa de cálculo" data-testid="exact-table-panel">
   <h2>Vista previa de cálculo</h2>
   <p className="muted">Cálculo exacto sin guardar registros. Los valores son enteros según el contrato; consultá sus límites.</p>
   <form className="fields" onSubmit={e=>{e.preventDefault();calculate();}}>
    {spec.parameters.map(p=><label className="field" key={p.name}><span>{label(p.name)}</span>
      <input data-testid={"exact-input-"+p.name} type="text" inputMode={p.min.startsWith("-")?"text":"numeric"} maxLength={32} required disabled={busy}
       value={values[p.name]??""} onChange={e=>{setValues(prev=>({...prev,[p.name]:e.target.value}));clear();}}/>
      <span className="field-hint">{p.min} a {p.max}</span>
    </label>)}
    <button data-testid="exact-calculate" type="submit" disabled={busy}>{busy?"Calculando…":"Calcular"}</button>
   </form>
   {busy&&<p role="status">Calculando…</p>}
   {error&&<p role="alert" data-testid="exact-error">{error}</p>}
   {result&&<div className="scroll" tabIndex={0} role="region" aria-label="Resultado del cálculo" data-testid="exact-result">
     <p>{result.length} filas calculadas</p><table><thead><tr>{spec.columns.map(c=><th key={c.name} scope="col">{label(c.name)}</th>)}</tr></thead>
     <tbody>{result.map((row,i)=><tr key={i}>{spec.columns.map(c=><td key={c.name} data-testid={"exact-row-"+i+"-"+c.name}>{row[c.name]}</td>)}</tr>)}</tbody></table>
   </div>}
 </section>;
}
